import { PrismaClient } from "@prisma/client";
import { computeBalanceDelta, LedgerDirection, LedgerKind } from "@/server/ledger/engine";
import { daysRemainingInMonth, formatLocalDate } from "@/lib/dates";
import { percentOf } from "@/lib/money";

export interface AnalyticsSummary {
  range: { startDate: string; endDate: string };
  kpis: {
    totalLiquidBalancePaise: string;
    totalCreditCardOutstandingPaise: string;
    netWorthPaise: string;
    totalIncomePaise: string;
    totalExpensePaise: string;
    netSavingsPaise: string;
    savingsRatePercent: number;
    safeToSpendPerDayPaise: string | null;
    transactionCount: number;
  };
  categoryBreakdown: Array<{
    categoryId: string;
    name: string;
    icon: string;
    color: string;
    amountPaise: string;
    percent: number;
    transactionCount: number;
  }>;
  dailyTrend: Array<{
    date: string;
    expensePaise: string;
    incomePaise: string;
  }>;
  monthlyComparison: Array<{
    month: string; // YYYY-MM
    label: string;
    incomePaise: string;
    expensePaise: string;
    savingsPaise: string;
  }>;
  paymentMethodBreakdown: Array<{
    paymentMethod: string;
    amountPaise: string;
    percent: number;
    count: number;
  }>;
  topMerchants: Array<{
    merchant: string;
    amountPaise: string;
    count: number;
  }>;
  budgets: Array<{
    id: string;
    name: string;
    scope: string;
    categoryId: string | null;
    categoryName: string | null;
    categoryColor: string | null;
    periodType: string;
    limitPaise: string;
    spentPaise: string;
    remainingPaise: string;
    utilizationPercent: number;
    alertLevel: "OK" | "INFO_50" | "WARN_75" | "HIGH_90" | "EXCEEDED_100";
  }>;
}

export async function computeAnalytics(
  db: PrismaClient,
  userId: string,
  startDate: string,
  endDate: string
): Promise<AnalyticsSummary> {
  // 1. Live account balances (Liquid Assets vs Credit Card Liabilities)
  const financialAccounts = await db.financialAccount.findMany({
    where: { userId, status: "ACTIVE" },
    include: { ledgerAccount: true },
  });

  let totalLiquidBalance = 0n;
  let totalCCOutstanding = 0n;
  for (const acc of financialAccounts) {
    if (acc.ledgerAccount.kind === "ASSET") {
      totalLiquidBalance += acc.ledgerAccount.cachedBalancePaise;
    } else if (acc.ledgerAccount.kind === "LIABILITY") {
      totalCCOutstanding += acc.ledgerAccount.cachedBalancePaise;
    }
  }
  const netWorth = totalLiquidBalance - totalCCOutstanding;

  // 2. Period Income & Expense derived strictly from LedgerEntries on INCOME & EXPENSE accounts.
  // Because transfers, CC repayments, opening balances, and equity adjustments never touch
  // INCOME or EXPENSE ledger accounts, double-counting is mathematically impossible!
  const periodEntries = await db.ledgerEntry.findMany({
    where: {
      entryDate: { gte: startDate, lte: endDate },
      ledgerAccount: {
        userId,
        kind: { in: ["INCOME", "EXPENSE"] },
      },
    },
    include: {
      ledgerAccount: {
        include: { category: true },
      },
      transaction: {
        select: {
          id: true,
          type: true,
          status: true,
          paymentMethod: true,
          merchant: true,
          description: true,
        },
      },
    },
  });

  let totalIncome = 0n;
  let totalExpense = 0n;
  const categoryTotals = new Map<
    string,
    {
      categoryId: string;
      name: string;
      icon: string;
      color: string;
      amount: bigint;
      txnIds: Set<string>;
    }
  >();
  const dailyMap = new Map<string, { expense: bigint; income: bigint }>();

  for (const entry of periodEntries) {
    const kind = entry.ledgerAccount.kind as LedgerKind;
    const delta = computeBalanceDelta(
      kind,
      entry.direction as LedgerDirection,
      entry.amountPaise
    );

    const dayBucket = dailyMap.get(entry.entryDate) ?? { expense: 0n, income: 0n };
    if (kind === "INCOME") {
      totalIncome += delta;
      dayBucket.income += delta;
    } else if (kind === "EXPENSE") {
      totalExpense += delta;
      dayBucket.expense += delta;

      const cat = entry.ledgerAccount.category;
      if (cat) {
        const current = categoryTotals.get(cat.id) ?? {
          categoryId: cat.id,
          name: cat.name,
          icon: cat.icon,
          color: cat.color,
          amount: 0n,
          txnIds: new Set<string>(),
        };
        current.amount += delta;
        if (entry.transaction.status === "POSTED" && entry.transaction.type !== "REVERSAL") {
          current.txnIds.add(entry.transaction.id);
        }
        categoryTotals.set(cat.id, current);
      }
    }
    dailyMap.set(entry.entryDate, dayBucket);
  }

  // Clamp negative category net totals (e.g. refund in a different month) cleanly for percentage display
  const categoryBreakdown = Array.from(categoryTotals.values())
    .filter((c) => c.amount > 0n)
    .sort((a, b) => (b.amount > a.amount ? 1 : b.amount < a.amount ? -1 : 0))
    .map((c) => ({
      categoryId: c.categoryId,
      name: c.name,
      icon: c.icon,
      color: c.color,
      amountPaise: c.amount.toString(),
      percent: percentOf(c.amount, totalExpense > 0n ? totalExpense : 1n),
      transactionCount: c.txnIds.size,
    }));

  const dailyTrend = Array.from(dailyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, val]) => ({
      date,
      expensePaise: (val.expense > 0n ? val.expense : 0n).toString(),
      incomePaise: (val.income > 0n ? val.income : 0n).toString(),
    }));

  // 3. Payment Method & Top Merchants (active POSTED spending transactions in range)
  const activePeriodTxns = await db.transaction.findMany({
    where: {
      userId,
      status: "POSTED",
      type: { not: "REVERSAL" },
      transactionDate: { gte: startDate, lte: endDate },
    },
    select: {
      id: true,
      type: true,
      amountPaise: true,
      paymentMethod: true,
      merchant: true,
      description: true,
    },
  });

  const paymentMap = new Map<string, { amount: bigint; count: number }>();
  const merchantMap = new Map<string, { amount: bigint; count: number }>();
  let grossSpendForPaymentSplit = 0n;

  for (const t of activePeriodTxns) {
    if (t.type === "EXPENSE" || t.type === "CC_PURCHASE") {
      grossSpendForPaymentSplit += t.amountPaise;
      const pm = paymentMap.get(t.paymentMethod) ?? { amount: 0n, count: 0 };
      pm.amount += t.amountPaise;
      pm.count += 1;
      paymentMap.set(t.paymentMethod, pm);

      const merchantName = (t.merchant || t.description).trim();
      if (merchantName) {
        const m = merchantMap.get(merchantName) ?? { amount: 0n, count: 0 };
        m.amount += t.amountPaise;
        m.count += 1;
        merchantMap.set(merchantName, m);
      }
    }
  }

  const paymentMethodBreakdown = Array.from(paymentMap.entries())
    .sort((a, b) => (b[1].amount > a[1].amount ? 1 : -1))
    .map(([paymentMethod, data]) => ({
      paymentMethod,
      amountPaise: data.amount.toString(),
      percent: percentOf(data.amount, grossSpendForPaymentSplit || 1n),
      count: data.count,
    }));

  const topMerchants = Array.from(merchantMap.entries())
    .sort((a, b) => (b[1].amount > a[1].amount ? 1 : -1))
    .slice(0, 8)
    .map(([merchant, data]) => ({
      merchant,
      amountPaise: data.amount.toString(),
      count: data.count,
    }));

  // 4. Last 6 months Income vs Expense comparison
  const now = new Date();
  const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);
  const sixMonthsStart = formatLocalDate(sixMonthsAgo);
  const trailingEntries = await db.ledgerEntry.findMany({
    where: {
      entryDate: { gte: sixMonthsStart },
      ledgerAccount: { userId, kind: { in: ["INCOME", "EXPENSE"] } },
    },
    include: { ledgerAccount: { select: { kind: true } } },
  });

  const monthBuckets = new Map<string, { income: bigint; expense: bigint }>();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    monthBuckets.set(key, { income: 0n, expense: 0n });
  }
  for (const e of trailingEntries) {
    const key = e.entryDate.slice(0, 7);
    const bucket = monthBuckets.get(key);
    if (!bucket) continue;
    const kind = e.ledgerAccount.kind as LedgerKind;
    const delta = computeBalanceDelta(kind, e.direction as LedgerDirection, e.amountPaise);
    if (kind === "INCOME") bucket.income += delta;
    else if (kind === "EXPENSE") bucket.expense += delta;
  }

  const monthlyComparison = Array.from(monthBuckets.entries()).map(([month, data]) => {
    const [y, m] = month.split("-").map(Number);
    const label = new Date(y, m - 1, 1).toLocaleDateString("en-IN", {
      month: "short",
      year: "2-digit",
    });
    return {
      month,
      label,
      incomePaise: data.income.toString(),
      expensePaise: data.expense.toString(),
      savingsPaise: (data.income - data.expense).toString(),
    };
  });

  // 5. Budgets (evaluated against current month or current week EXPENSE ledger entries)
  const monthStart = formatLocalDate(new Date(now.getFullYear(), now.getMonth(), 1));
  const monthEnd = formatLocalDate(new Date(now.getFullYear(), now.getMonth() + 1, 0));
  const dayOfWeek = (now.getDay() + 6) % 7;
  const weekStart = formatLocalDate(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayOfWeek)
  );
  const todayStr = formatLocalDate(now);

  const activeBudgets = await db.budget.findMany({
    where: { userId, isActive: true },
    include: { category: true },
    orderBy: [{ scope: "desc" }, { name: "asc" }],
  });

  const monthExpenseEntries = await db.ledgerEntry.findMany({
    where: {
      entryDate: { gte: monthStart, lte: monthEnd },
      ledgerAccount: { userId, kind: "EXPENSE" },
    },
    include: { ledgerAccount: { include: { category: true } } },
  });

  let currentMonthTotalSpend = 0n;
  const currentMonthByCategory = new Map<string, bigint>();
  let currentWeekTotalSpend = 0n;
  const currentWeekByCategory = new Map<string, bigint>();

  for (const e of monthExpenseEntries) {
    const delta = computeBalanceDelta("EXPENSE", e.direction as LedgerDirection, e.amountPaise);
    currentMonthTotalSpend += delta;
    const catId = e.ledgerAccount.category?.id;
    if (catId) {
      currentMonthByCategory.set(catId, (currentMonthByCategory.get(catId) ?? 0n) + delta);
    }
    if (e.entryDate >= weekStart && e.entryDate <= todayStr) {
      currentWeekTotalSpend += delta;
      if (catId) {
        currentWeekByCategory.set(catId, (currentWeekByCategory.get(catId) ?? 0n) + delta);
      }
    }
  }

  let overallMonthlyBudget: { limit: bigint; spent: bigint } | null = null;

  const budgets = activeBudgets.map((b) => {
    const isWeekly = b.periodType === "WEEKLY";
    const spent =
      b.scope === "OVERALL"
        ? isWeekly
          ? currentWeekTotalSpend
          : currentMonthTotalSpend
        : b.categoryId
          ? (isWeekly
              ? currentWeekByCategory.get(b.categoryId)
              : currentMonthByCategory.get(b.categoryId)) ?? 0n
          : 0n;

    if (b.scope === "OVERALL" && !isWeekly) {
      overallMonthlyBudget = { limit: b.limitPaise, spent };
    }

    const safeSpent = spent > 0n ? spent : 0n;
    const remaining = b.limitPaise - safeSpent;
    const util = percentOf(safeSpent, b.limitPaise);
    const alertLevel =
      util >= 100
        ? "EXCEEDED_100"
        : util >= 90
          ? "HIGH_90"
          : util >= 75
            ? "WARN_75"
            : util >= 50
              ? "INFO_50"
              : "OK";

    return {
      id: b.id,
      name: b.name,
      scope: b.scope,
      categoryId: b.categoryId,
      categoryName: b.category?.name ?? null,
      categoryColor: b.category?.color ?? null,
      periodType: b.periodType,
      limitPaise: b.limitPaise.toString(),
      spentPaise: safeSpent.toString(),
      remainingPaise: remaining.toString(),
      utilizationPercent: util,
      alertLevel: alertLevel as "OK" | "INFO_50" | "WARN_75" | "HIGH_90" | "EXCEEDED_100",
    };
  });

  const netSavings = totalIncome - totalExpense;
  const savingsRatePercent =
    totalIncome > 0n ? percentOf(netSavings > 0n ? netSavings : 0n, totalIncome) : 0;

  let safeToSpendPerDayPaise: string | null = null;
  if (overallMonthlyBudget !== null) {
    const remainingBudget = (overallMonthlyBudget as { limit: bigint; spent: bigint }).limit -
      (overallMonthlyBudget as { limit: bigint; spent: bigint }).spent;
    const daysLeft = BigInt(daysRemainingInMonth(now));
    safeToSpendPerDayPaise = (remainingBudget > 0n ? remainingBudget / daysLeft : 0n).toString();
  }

  return {
    range: { startDate, endDate },
    kpis: {
      totalLiquidBalancePaise: totalLiquidBalance.toString(),
      totalCreditCardOutstandingPaise: totalCCOutstanding.toString(),
      netWorthPaise: netWorth.toString(),
      totalIncomePaise: totalIncome.toString(),
      totalExpensePaise: totalExpense.toString(),
      netSavingsPaise: netSavings.toString(),
      savingsRatePercent,
      safeToSpendPerDayPaise,
      transactionCount: activePeriodTxns.length,
    },
    categoryBreakdown,
    dailyTrend,
    monthlyComparison,
    paymentMethodBreakdown,
    topMerchants,
    budgets,
  };
}
