import { PrismaClient } from "@prisma/client";
import { computeAnalytics } from "@/server/modules/analytics/analytics.service";
import { formatLocalDate, parseDateString } from "@/lib/dates";
import { formatINR, percentOf } from "@/lib/money";

function monthBounds(yearMonth: string): { startDate: string; endDate: string; label: string } {
  const [y, m] = yearMonth.split("-").map(Number);
  const start = new Date(y, m - 1, 1);
  const end = new Date(y, m, 0);
  return {
    startDate: formatLocalDate(start),
    endDate: formatLocalDate(end),
    label: start.toLocaleDateString("en-IN", { month: "long", year: "numeric" }),
  };
}

export function getCurrentYearMonth(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export function getPreviousYearMonth(yearMonth: string): string {
  const [y, m] = yearMonth.split("-").map(Number);
  const prev = new Date(y, m - 2, 1);
  return `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * Exact Month-over-Month variance engine: answers "Why did I spend ₹X more this month?"
 */
export async function compareMonthlyExpenses(
  db: PrismaClient,
  userId: string,
  currentMonth = getCurrentYearMonth(),
  baselineMonth = getPreviousYearMonth(currentMonth)
) {
  const curBounds = monthBounds(currentMonth);
  const baseBounds = monthBounds(baselineMonth);

  const [cur, base] = await Promise.all([
    computeAnalytics(db, userId, curBounds.startDate, curBounds.endDate),
    computeAnalytics(db, userId, baseBounds.startDate, baseBounds.endDate),
  ]);

  const curTotal = BigInt(cur.kpis.totalExpensePaise);
  const baseTotal = BigInt(base.kpis.totalExpensePaise);
  const totalDelta = curTotal - baseTotal;

  const baseCatMap = new Map(base.categoryBreakdown.map((c) => [c.name, BigInt(c.amountPaise)]));
  const curCatMap = new Map(cur.categoryBreakdown.map((c) => [c.name, BigInt(c.amountPaise)]));
  const allCatNames = Array.from(new Set([...curCatMap.keys(), ...baseCatMap.keys()]));

  const categoryDeltas = allCatNames
    .map((name) => {
      const curAmt = curCatMap.get(name) ?? 0n;
      const baseAmt = baseCatMap.get(name) ?? 0n;
      const delta = curAmt - baseAmt;
      return {
        category: name,
        currentPaise: curAmt.toString(),
        currentFormatted: formatINR(curAmt),
        previousPaise: baseAmt.toString(),
        previousFormatted: formatINR(baseAmt),
        deltaPaise: delta.toString(),
        deltaFormatted: formatINR(delta, { signed: true }),
        absDelta: delta < 0n ? -delta : delta,
      };
    })
    .filter((d) => d.absDelta > 0n)
    .sort((a, b) => (b.absDelta > a.absDelta ? 1 : -1))
    .map(({ absDelta: _omit, ...rest }) => rest);

  return {
    currentMonth: { yearMonth: currentMonth, label: curBounds.label, totalExpenseFormatted: formatINR(curTotal), totalExpensePaise: curTotal.toString() },
    baselineMonth: { yearMonth: baselineMonth, label: baseBounds.label, totalExpenseFormatted: formatINR(baseTotal), totalExpensePaise: baseTotal.toString() },
    totalDeltaPaise: totalDelta.toString(),
    totalDeltaFormatted: formatINR(totalDelta, { signed: true }),
    direction: totalDelta > 0n ? "HIGHER" : totalDelta < 0n ? "LOWER" : "SAME",
    topIncreases: categoryDeltas.filter((c) => BigInt(c.deltaPaise) > 0n).slice(0, 5),
    topDecreases: categoryDeltas.filter((c) => BigInt(c.deltaPaise) < 0n).slice(0, 5),
  };
}

/**
 * Statistical anomaly detector comparing current-month transactions and categories
 * against trailing 90-day history.
 */
export async function detectSpendingAnomalies(
  db: PrismaClient,
  userId: string,
  now: Date = new Date()
) {
  const ninetyDaysAgo = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 90);
  const monthStart = formatLocalDate(new Date(now.getFullYear(), now.getMonth(), 1));

  const txns = await db.transaction.findMany({
    where: {
      userId,
      status: "POSTED",
      type: { in: ["EXPENSE", "CC_PURCHASE"] },
      transactionDate: { gte: formatLocalDate(ninetyDaysAgo) },
    },
    include: { category: true },
    orderBy: { transactionDate: "desc" },
  });

  const byCategory = new Map<string, { name: string; amounts: bigint[]; currentMonthTxns: typeof txns }>();
  for (const t of txns) {
    const key = t.categoryId ?? "uncategorized";
    const name = t.category?.name ?? "Other";
    const bucket = byCategory.get(key) ?? { name, amounts: [], currentMonthTxns: [] };
    bucket.amounts.push(t.amountPaise);
    if (t.transactionDate >= monthStart) {
      bucket.currentMonthTxns.push(t);
    }
    byCategory.set(key, bucket);
  }

  const anomalies: Array<{
    severity: "HIGH" | "MEDIUM";
    kind: "UNUSUAL_TRANSACTION" | "CATEGORY_SPIKE";
    category: string;
    merchant: string;
    date: string;
    amountFormatted: string;
    baselineAverageFormatted: string;
    ratio: number;
    explanation: string;
  }> = [];

  for (const bucket of byCategory.values()) {
    if (bucket.amounts.length < 2) continue;
    const sum = bucket.amounts.reduce((a, b) => a + b, 0n);
    const avg = sum / BigInt(bucket.amounts.length);
    if (avg <= 0n) continue;

    for (const t of bucket.currentMonthTxns) {
      const ratioScaled = Number((t.amountPaise * 100n) / avg) / 100;
      if (ratioScaled >= 1.8 && t.amountPaise >= 100000n) {
        // >= 1.8x category average and at least ₹1,000
        anomalies.push({
          severity: ratioScaled >= 2.5 ? "HIGH" : "MEDIUM",
          kind: "UNUSUAL_TRANSACTION",
          category: bucket.name,
          merchant: t.merchant || t.description,
          date: t.transactionDate,
          amountFormatted: formatINR(t.amountPaise),
          baselineAverageFormatted: formatINR(avg),
          ratio: Number(ratioScaled.toFixed(1)),
          explanation: `${t.merchant || t.description} (${formatINR(t.amountPaise)}) is ${ratioScaled.toFixed(1)}× your usual ${bucket.name} transaction average (${formatINR(avg)}).`,
        });
      }
    }
  }

  anomalies.sort((a, b) => b.ratio - a.ratio);
  return {
    analyzedTransactionCount: txns.length,
    anomalies: anomalies.slice(0, 6),
  };
}

/**
 * Subscription & recurring transaction intelligence: detects repeating merchants,
 * estimates cadence, flags price increases, and predicts next due date.
 */
export async function findRecurringTransactions(
  db: PrismaClient,
  userId: string
) {
  const txns = await db.transaction.findMany({
    where: {
      userId,
      status: "POSTED",
      type: { in: ["EXPENSE", "CC_PURCHASE"] },
    },
    include: { category: true },
    orderBy: { transactionDate: "asc" },
  });

  const groups = new Map<string, typeof txns>();
  for (const t of txns) {
    const label = (t.merchant || t.description).trim().toLowerCase();
    if (!label) continue;
    const list = groups.get(label) ?? [];
    list.push(t);
    groups.set(label, list);
  }

  const recurring: Array<{
    merchant: string;
    category: string;
    cadence: "MONTHLY" | "WEEKLY" | "FREQUENT";
    occurrences: number;
    latestAmountPaise: string;
    latestAmountFormatted: string;
    previousAmountFormatted: string;
    priceChangePercent: number;
    lastPaidDate: string;
    estimatedNextDate: string;
  }> = [];

  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const gaps: number[] = [];
    for (let i = 1; i < list.length; i++) {
      const d1 = parseDateString(list[i - 1].transactionDate).getTime();
      const d2 = parseDateString(list[i].transactionDate).getTime();
      const diffDays = Math.round((d2 - d1) / (1000 * 60 * 60 * 24));
      if (diffDays > 0) gaps.push(diffDays);
    }
    if (gaps.length === 0) continue;
    const avgGap = Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length);

    let cadence: "MONTHLY" | "WEEKLY" | "FREQUENT" | null = null;
    if (avgGap >= 24 && avgGap <= 37) cadence = "MONTHLY";
    else if (avgGap >= 5 && avgGap <= 10) cadence = "WEEKLY";
    else if (list.length >= 3 && avgGap <= 45) cadence = "FREQUENT";

    if (!cadence) continue;

    const latest = list[list.length - 1];
    const prev = list[list.length - 2];
    const priceDiff = latest.amountPaise - prev.amountPaise;
    const priceChangePercent =
      prev.amountPaise > 0n
        ? Number(((priceDiff * 1000n) / prev.amountPaise)) / 10
        : 0;

    const nextD = parseDateString(latest.transactionDate);
    nextD.setDate(nextD.getDate() + (cadence === "MONTHLY" ? 30 : cadence === "WEEKLY" ? 7 : avgGap));

    recurring.push({
      merchant: latest.merchant || latest.description,
      category: latest.category?.name ?? "Other",
      cadence,
      occurrences: list.length,
      latestAmountPaise: latest.amountPaise.toString(),
      latestAmountFormatted: formatINR(latest.amountPaise),
      previousAmountFormatted: formatINR(prev.amountPaise),
      priceChangePercent,
      lastPaidDate: latest.transactionDate,
      estimatedNextDate: formatLocalDate(nextD),
    });
  }

  recurring.sort((a, b) => (BigInt(b.latestAmountPaise) > BigInt(a.latestAmountPaise) ? 1 : -1));
  const monthlyEstimatedTotal = recurring.reduce((sum, r) => {
    const amt = BigInt(r.latestAmountPaise);
    return sum + (r.cadence === "WEEKLY" ? amt * 4n : amt);
  }, 0n);

  return {
    recurringCount: recurring.length,
    estimatedMonthlyCommitmentsPaise: monthlyEstimatedTotal.toString(),
    estimatedMonthlyCommitmentsFormatted: formatINR(monthlyEstimatedTotal),
    items: recurring,
  };
}

/**
 * Predictive month-end spending forecast combining current burn rate + overall monthly budget.
 */
export async function forecastMonthEndSpend(
  db: PrismaClient,
  userId: string,
  now: Date = new Date()
) {
  const ym = getCurrentYearMonth(now);
  const bounds = monthBounds(ym);
  const summary = await computeAnalytics(db, userId, bounds.startDate, bounds.endDate);

  const spentSoFar = BigInt(summary.kpis.totalExpensePaise);
  const daysElapsed = Math.max(1, now.getDate());
  const totalDaysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysRemaining = Math.max(0, totalDaysInMonth - daysElapsed);

  const dailyAverage = spentSoFar / BigInt(daysElapsed);
  const projectedMonthEnd = spentSoFar + dailyAverage * BigInt(daysRemaining);

  const overallBudget = summary.budgets.find(
    (b) => b.scope === "OVERALL" && b.periodType === "MONTHLY"
  );
  const budgetLimit = overallBudget ? BigInt(overallBudget.limitPaise) : null;
  const projectedVariance = budgetLimit !== null ? budgetLimit - projectedMonthEnd : null;

  return {
    month: bounds.label,
    daysElapsed,
    daysRemaining,
    totalDaysInMonth,
    spentSoFarPaise: spentSoFar.toString(),
    spentSoFarFormatted: formatINR(spentSoFar),
    dailyBurnRateFormatted: formatINR(dailyAverage),
    projectedMonthEndPaise: projectedMonthEnd.toString(),
    projectedMonthEndFormatted: formatINR(projectedMonthEnd),
    overallBudgetFormatted: budgetLimit !== null ? formatINR(budgetLimit) : null,
    projectedBudgetStatus:
      projectedVariance === null
        ? "NO_BUDGET_SET"
        : projectedVariance >= 0n
          ? "ON_TRACK"
          : "OVER_BUDGET_RISK",
    projectedVarianceFormatted:
      projectedVariance !== null
        ? formatINR(projectedVariance, { signed: true })
        : null,
    projectedBudgetUtilizationPercent:
      budgetLimit !== null && budgetLimit > 0n
        ? percentOf(projectedMonthEnd, budgetLimit)
        : null,
  };
}

/**
 * Comprehensive structured monthly report combining KPIs, MoM comparison, forecast, anomalies, and recurring spend.
 */
export async function generateMonthlyReport(
  db: PrismaClient,
  userId: string,
  yearMonth = getCurrentYearMonth()
) {
  const bounds = monthBounds(yearMonth);
  const [analytics, comparison, anomalies, forecast, recurring] = await Promise.all([
    computeAnalytics(db, userId, bounds.startDate, bounds.endDate),
    compareMonthlyExpenses(db, userId, yearMonth),
    detectSpendingAnomalies(db, userId),
    forecastMonthEndSpend(db, userId),
    findRecurringTransactions(db, userId),
  ]);

  return {
    month: bounds.label,
    summary: {
      income: formatINR(BigInt(analytics.kpis.totalIncomePaise)),
      expenses: formatINR(BigInt(analytics.kpis.totalExpensePaise)),
      netSavings: formatINR(BigInt(analytics.kpis.netSavingsPaise), { signed: true }),
      savingsRatePercent: analytics.kpis.savingsRatePercent,
      liquidBalance: formatINR(BigInt(analytics.kpis.totalLiquidBalancePaise)),
      creditCardOutstanding: formatINR(BigInt(analytics.kpis.totalCreditCardOutstandingPaise)),
    },
    topCategories: analytics.categoryBreakdown.slice(0, 6).map((c) => ({
      name: c.name,
      amount: formatINR(BigInt(c.amountPaise)),
      percent: c.percent,
      entries: c.transactionCount,
    })),
    monthOverMonth: comparison,
    forecast,
    anomalies: anomalies.anomalies,
    recurringSummary: {
      count: recurring.recurringCount,
      estimatedMonthlyTotal: recurring.estimatedMonthlyCommitmentsFormatted,
    },
    budgets: analytics.budgets.map((b) => ({
      name: b.name,
      spent: formatINR(BigInt(b.spentPaise)),
      limit: formatINR(BigInt(b.limitPaise)),
      utilizationPercent: b.utilizationPercent,
      alertLevel: b.alertLevel,
    })),
  };
}
