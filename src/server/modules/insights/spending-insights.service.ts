import { PrismaClient } from "@prisma/client";
import {
  formatLocalDate,
  parseDateString,
} from "@/lib/dates";
import { formatINR, percentOf } from "@/lib/money";
import {
  getSpendingCategoryMeta,
  isDiscretionaryCode,
  type ItemSpendingNature,
  type SpendingCategoryCode,
  type SpendingNature,
} from "@/lib/spending-categories";
import {
  backfillHistoricalClassifications,
  classifyTransactionDeterministic,
} from "@/server/ai/spending-classifier.service";

export type InsightsPeriod = "weekly" | "monthly" | "yearly" | "custom";

export interface DiscretionaryCategorySummary {
  code: SpendingCategoryCode;
  label: string;
  labelHi: string;
  color: string;
  amountPaise: string;
  percentOfDiscretionary: number;
  percentOfTotalExpense: number;
  transactionCount: number;
  previousAmountPaise: string;
  deltaPercent: number | null;
}

export interface MonthlyDiscretionaryPoint {
  month: string; // YYYY-MM
  label: string;
  essentialPaise: string;
  discretionaryPaise: string;
  totalPaise: string;
  discretionaryPercent: number;
}

export interface SpendingInsightStatement {
  id: string;
  tone: "info" | "warn" | "positive";
  text: string;
  metric?: string;
}

export interface SavingsRecommendation {
  id: string;
  categoryCode: SpendingCategoryCode | "OVERALL";
  title: string;
  detail: string;
  estimatedMonthlySavingsPaise: string;
  estimatedAnnualSavingsPaise: string;
  currentCount?: number;
  suggestedCount?: number;
}

export interface ClassifiedTransactionSummary {
  id: string;
  type: string;
  transactionDate: string;
  amountPaise: string;
  discretionaryPaise: string;
  essentialPaise: string;
  merchant: string;
  description: string;
  categoryName: string | null;
  categoryColor: string | null;
  spendingNature: SpendingNature;
  discretionaryCategory: SpendingCategoryCode;
  classificationSource: string;
  classificationReason: string;
  classificationConfidence: string;
  userOverridden: boolean;
  lineItems: Array<{
    id: string;
    name: string;
    quantity: number;
    amountPaise: string | null;
    spendingNature: ItemSpendingNature;
    discretionaryCategory: SpendingCategoryCode;
    reason: string;
    userOverridden: boolean;
  }>;
}

export interface SpendingInsightsResponse {
  period: InsightsPeriod;
  range: { startDate: string; endDate: string; label: string };
  previousRange: { startDate: string; endDate: string; label: string };
  summary: {
    totalExpensePaise: string;
    discretionaryPaise: string;
    essentialPaise: string;
    discretionaryPercent: number;
    essentialPercent: number;
    previousDiscretionaryPaise: string;
    discretionaryDeltaPaise: string;
    discretionaryDeltaPercent: number | null;
    junkAndSnacksPaise: string;
    diningAndDeliveryPaise: string;
    impulseShoppingPaise: string;
    entertainmentAndOtherPaise: string;
    ytdDiscretionaryPaise: string;
    trailing12MonthDiscretionaryPaise: string;
    trailing12MonthFoodDeliveryPaise: string;
    analyzedTransactionCount: number;
    userOverriddenCount: number;
  };
  discretionaryBreakdown: DiscretionaryCategorySummary[];
  essentialBreakdown: DiscretionaryCategorySummary[];
  monthlyTrend: MonthlyDiscretionaryPoint[];
  topDiscretionaryMerchants: Array<{
    merchant: string;
    amountPaise: string;
    count: number;
    avgOrderPaise: string;
    categoryCode: SpendingCategoryCode;
  }>;
  insights: SpendingInsightStatement[];
  recommendations: SavingsRecommendation[];
  transactions: ClassifiedTransactionSummary[];
}

export function resolveInsightsDateRanges(
  period: InsightsPeriod,
  customStart?: string,
  customEnd?: string,
  now: Date = new Date()
): {
  current: { startDate: string; endDate: string; label: string };
  previous: { startDate: string; endDate: string; label: string };
} {
  const y = now.getFullYear();
  const m = now.getMonth();
  const todayStr = formatLocalDate(now);

  if (period === "weekly") {
    const dayOfWeek = (now.getDay() + 6) % 7; // Monday = 0
    const curStart = new Date(y, m, now.getDate() - dayOfWeek);
    const prevEnd = new Date(curStart.getFullYear(), curStart.getMonth(), curStart.getDate() - 1);
    const prevStart = new Date(prevEnd.getFullYear(), prevEnd.getMonth(), prevEnd.getDate() - 6);
    return {
      current: {
        startDate: formatLocalDate(curStart),
        endDate: todayStr,
        label: "This Week",
      },
      previous: {
        startDate: formatLocalDate(prevStart),
        endDate: formatLocalDate(prevEnd),
        label: "Last Week",
      },
    };
  }

  if (period === "yearly") {
    const curStart = new Date(y, 0, 1);
    const curEnd = new Date(y, 11, 31);
    const prevStart = new Date(y - 1, 0, 1);
    const prevEnd = new Date(y - 1, 11, 31);
    return {
      current: {
        startDate: formatLocalDate(curStart),
        endDate: formatLocalDate(curEnd),
        label: `${y}`,
      },
      previous: {
        startDate: formatLocalDate(prevStart),
        endDate: formatLocalDate(prevEnd),
        label: `${y - 1}`,
      },
    };
  }

  if (period === "custom" && customStart && customEnd) {
    const s = parseDateString(customStart);
    const e = parseDateString(customEnd);
    const spanDays = Math.max(
      1,
      Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1
    );
    const prevEnd = new Date(s.getFullYear(), s.getMonth(), s.getDate() - 1);
    const prevStart = new Date(
      prevEnd.getFullYear(),
      prevEnd.getMonth(),
      prevEnd.getDate() - (spanDays - 1)
    );
    return {
      current: {
        startDate: customStart,
        endDate: customEnd,
        label: `${customStart} to ${customEnd}`,
      },
      previous: {
        startDate: formatLocalDate(prevStart),
        endDate: formatLocalDate(prevEnd),
        label: "Previous Period",
      },
    };
  }

  // Default: monthly
  const curStart = new Date(y, m, 1);
  const curEnd = new Date(y, m + 1, 0);
  const prevStart = new Date(y, m - 1, 1);
  const prevEnd = new Date(y, m, 0);
  return {
    current: {
      startDate: formatLocalDate(curStart),
      endDate: formatLocalDate(curEnd),
      label: curStart.toLocaleDateString("en-IN", { month: "long", year: "numeric" }),
    },
    previous: {
      startDate: formatLocalDate(prevStart),
      endDate: formatLocalDate(prevEnd),
      label: prevStart.toLocaleDateString("en-IN", { month: "long", year: "numeric" }),
    },
  };
}

interface RawTxnForInsights {
  id: string;
  type: string;
  transactionDate: string;
  amountPaise: bigint;
  merchant: string;
  description: string;
  notes: string;
  spendingNature: string | null;
  discretionaryCategory: string | null;
  discretionaryPaise: bigint | null;
  classificationSource: string | null;
  classificationReason: string | null;
  classificationConfidence: string | null;
  userOverridden: boolean;
  category: { name: string; color: string } | null;
  lineItems: Array<{
    id: string;
    name: string;
    quantity: number;
    amountPaise: bigint | null;
    spendingNature: string;
    discretionaryCategory: string;
    reason: string;
    userOverridden: boolean;
  }>;
}

interface BucketAccumulator {
  totalExpense: bigint;
  discretionary: bigint;
  essential: bigint;
  discByCode: Map<SpendingCategoryCode, { amount: bigint; txnIds: Set<string> }>;
  essByCode: Map<SpendingCategoryCode, { amount: bigint; txnIds: Set<string> }>;
  merchantDisc: Map<
    string,
    { amount: bigint; count: number; categoryCode: SpendingCategoryCode }
  >;
  groupTotals: {
    JUNK_AND_SNACKS: bigint;
    DINING_AND_DELIVERY: bigint;
    IMPULSE_SHOPPING: bigint;
    ENTERTAINMENT_AND_OTHER: bigint;
  };
}

function createEmptyAccumulator(): BucketAccumulator {
  return {
    totalExpense: 0n,
    discretionary: 0n,
    essential: 0n,
    discByCode: new Map(),
    essByCode: new Map(),
    merchantDisc: new Map(),
    groupTotals: {
      JUNK_AND_SNACKS: 0n,
      DINING_AND_DELIVERY: 0n,
      IMPULSE_SHOPPING: 0n,
      ENTERTAINMENT_AND_OTHER: 0n,
    },
  };
}

function resolveTxnSplit(t: RawTxnForInsights): {
  nature: SpendingNature;
  categoryCode: SpendingCategoryCode;
  discretionaryPaise: bigint;
  essentialPaise: bigint;
  reason: string;
  source: string;
  confidence: string;
} {
  if (t.spendingNature && t.discretionaryCategory) {
    const nature = t.spendingNature as SpendingNature;
    const code = t.discretionaryCategory as SpendingCategoryCode;
    const disc =
      t.discretionaryPaise !== null
        ? t.discretionaryPaise > t.amountPaise
          ? t.amountPaise
          : t.discretionaryPaise < 0n
            ? 0n
            : t.discretionaryPaise
        : nature === "DISCRETIONARY"
          ? t.amountPaise
          : 0n;
    return {
      nature,
      categoryCode: code,
      discretionaryPaise: disc,
      essentialPaise: t.amountPaise - disc,
      reason: t.classificationReason || "Classified automatically",
      source: t.classificationSource || "RULE",
      confidence: t.classificationConfidence || "MEDIUM",
    };
  }

  // Fallback if somehow still unclassified
  const res = classifyTransactionDeterministic({
    amountPaise: t.amountPaise,
    merchant: t.merchant,
    description: t.description,
    notes: t.notes,
    categoryName: t.category?.name,
  });
  return {
    nature: res.spendingNature,
    categoryCode: res.discretionaryCategory,
    discretionaryPaise: res.discretionaryPaise,
    essentialPaise: t.amountPaise - res.discretionaryPaise,
    reason: res.classificationReason,
    source: res.classificationSource,
    confidence: res.classificationConfidence,
  };
}

function accumulateTransaction(acc: BucketAccumulator, t: RawTxnForInsights) {
  const split = resolveTxnSplit(t);
  const sign = t.type === "REFUND" ? -1n : 1n;

  acc.totalExpense += sign * t.amountPaise;
  acc.discretionary += sign * split.discretionaryPaise;
  acc.essential += sign * split.essentialPaise;

  // If mixed receipt with line items, attribute each line item's proportional amount to its own bucket!
  if (
    t.type !== "REFUND" &&
    t.lineItems.length > 0 &&
    split.nature === "MIXED"
  ) {
    let discItemSum = 0n;
    let essItemSum = 0n;
    for (const li of t.lineItems) {
      const a = li.amountPaise && li.amountPaise > 0n ? li.amountPaise : 0n;
      if (li.spendingNature === "DISCRETIONARY") discItemSum += a;
      else essItemSum += a;
    }

    const discItems = t.lineItems.filter((li) => li.spendingNature === "DISCRETIONARY");
    const essItems = t.lineItems.filter((li) => li.spendingNature !== "DISCRETIONARY");

    for (const li of discItems) {
      const code = li.discretionaryCategory as SpendingCategoryCode;
      const portion =
        discItemSum > 0n && li.amountPaise && li.amountPaise > 0n
          ? (split.discretionaryPaise * li.amountPaise) / discItemSum
          : split.discretionaryPaise / BigInt(Math.max(1, discItems.length));
      addToBucket(acc.discByCode, code, portion, t.id);
      const grp = getSpendingCategoryMeta(code).group;
      if (grp !== "ESSENTIAL") acc.groupTotals[grp] += portion;
    }

    for (const li of essItems) {
      const code = li.discretionaryCategory as SpendingCategoryCode;
      const portion =
        essItemSum > 0n && li.amountPaise && li.amountPaise > 0n
          ? (split.essentialPaise * li.amountPaise) / essItemSum
          : split.essentialPaise / BigInt(Math.max(1, essItems.length));
      addToBucket(acc.essByCode, code, portion, t.id);
    }
  } else {
    if (split.discretionaryPaise > 0n) {
      const code = isDiscretionaryCode(split.categoryCode)
        ? split.categoryCode
        : ("OTHER_DISCRETIONARY" as SpendingCategoryCode);
      addToBucket(acc.discByCode, code, sign * split.discretionaryPaise, t.id);
      const grp = getSpendingCategoryMeta(code).group;
      if (grp !== "ESSENTIAL") acc.groupTotals[grp] += sign * split.discretionaryPaise;
    }
    if (split.essentialPaise > 0n) {
      const code = !isDiscretionaryCode(split.categoryCode)
        ? split.categoryCode
        : ("OTHER_ESSENTIAL" as SpendingCategoryCode);
      addToBucket(acc.essByCode, code, sign * split.essentialPaise, t.id);
    }
  }

  // Track top discretionary merchants (for spending transactions, not refunds)
  if (t.type !== "REFUND" && split.discretionaryPaise > 0n) {
    const merchantLabel = (t.merchant || t.description).trim();
    if (merchantLabel) {
      const key = merchantLabel.toLowerCase();
      const existing = acc.merchantDisc.get(key) ?? {
        amount: 0n,
        count: 0,
        categoryCode: isDiscretionaryCode(split.categoryCode)
          ? split.categoryCode
          : ("OTHER_DISCRETIONARY" as SpendingCategoryCode),
      };
      existing.amount += split.discretionaryPaise;
      existing.count += 1;
      acc.merchantDisc.set(key, existing);
    }
  }
}

function addToBucket(
  map: Map<SpendingCategoryCode, { amount: bigint; txnIds: Set<string> }>,
  code: SpendingCategoryCode,
  delta: bigint,
  txnId: string
) {
  const entry = map.get(code) ?? { amount: 0n, txnIds: new Set<string>() };
  entry.amount += delta;
  if (delta > 0n) entry.txnIds.add(txnId);
  map.set(code, entry);
}

function clampNonNegative(v: bigint): bigint {
  return v > 0n ? v : 0n;
}

function calcDeltaPercent(current: bigint, previous: bigint): number | null {
  if (previous <= 0n) return null;
  const diff = current - previous;
  return Math.round(Number((diff * 1000n) / previous) / 10);
}

/**
 * Computes complete discretionary vs essential spending intelligence,
 * period comparisons, YTD/12M totals, and data-driven personalized savings recommendations.
 */
export async function computeSpendingInsights(
  db: PrismaClient,
  userId: string,
  options: {
    period?: InsightsPeriod;
    startDate?: string;
    endDate?: string;
    now?: Date;
  } = {}
): Promise<SpendingInsightsResponse> {
  const period = options.period ?? "monthly";
  const now = options.now ?? new Date();

  // Ensure any unclassified historical expenses are classified once (fast, deterministic, zero LLM calls)
  await backfillHistoricalClassifications(db, userId);

  const { current, previous } = resolveInsightsDateRanges(
    period,
    options.startDate,
    options.endDate,
    now
  );

  // Determine earliest date needed across current, previous, YTD, and trailing 12 months
  const ytdStart = formatLocalDate(new Date(now.getFullYear(), 0, 1));
  const twelveMonthsAgo = formatLocalDate(
    new Date(now.getFullYear(), now.getMonth() - 11, 1)
  );
  const earliestDate = [
    current.startDate,
    previous.startDate,
    ytdStart,
    twelveMonthsAgo,
  ].sort()[0];

  const allTxns = await db.transaction.findMany({
    where: {
      userId,
      status: "POSTED",
      type: { in: ["EXPENSE", "CC_PURCHASE", "REFUND"] },
      transactionDate: { gte: earliestDate },
    },
    include: {
      category: { select: { name: true, color: true } },
      lineItems: true,
    },
    orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }],
  });

  const curAcc = createEmptyAccumulator();
  const prevAcc = createEmptyAccumulator();

  let ytdDiscretionary = 0n;
  let trailing12MonthDiscretionary = 0n;
  let trailing12MonthFoodDelivery = 0n;
  const currentTxns: ClassifiedTransactionSummary[] = [];

  // Monthly trend buckets (last 6 months for weekly/monthly, or 12 months for yearly)
  const trendMonthCount = period === "yearly" ? 12 : 6;
  const monthBuckets = new Map<string, { essential: bigint; discretionary: bigint }>();
  for (let i = trendMonthCount - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    monthBuckets.set(key, { essential: 0n, discretionary: 0n });
  }

  const merchantDisplayName = new Map<string, string>();
  let userOverriddenCount = 0;

  for (const t of allTxns) {
    const split = resolveTxnSplit(t);
    const sign = t.type === "REFUND" ? -1n : 1n;

    if (t.merchant || t.description) {
      const lbl = (t.merchant || t.description).trim();
      merchantDisplayName.set(lbl.toLowerCase(), lbl);
    }

    if (
      t.transactionDate >= current.startDate &&
      t.transactionDate <= current.endDate
    ) {
      accumulateTransaction(curAcc, t);
      if (t.userOverridden) userOverriddenCount += 1;

      currentTxns.push({
        id: t.id,
        type: t.type,
        transactionDate: t.transactionDate,
        amountPaise: t.amountPaise.toString(),
        discretionaryPaise: split.discretionaryPaise.toString(),
        essentialPaise: split.essentialPaise.toString(),
        merchant: t.merchant,
        description: t.description,
        categoryName: t.category?.name ?? null,
        categoryColor: t.category?.color ?? null,
        spendingNature: split.nature,
        discretionaryCategory: split.categoryCode,
        classificationSource: split.source,
        classificationReason: split.reason,
        classificationConfidence: split.confidence,
        userOverridden: t.userOverridden,
        lineItems: t.lineItems.map((li) => ({
          id: li.id,
          name: li.name,
          quantity: li.quantity,
          amountPaise: li.amountPaise !== null ? li.amountPaise.toString() : null,
          spendingNature: li.spendingNature as ItemSpendingNature,
          discretionaryCategory: li.discretionaryCategory as SpendingCategoryCode,
          reason: li.reason,
          userOverridden: li.userOverridden,
        })),
      });
    }

    if (
      t.transactionDate >= previous.startDate &&
      t.transactionDate <= previous.endDate
    ) {
      accumulateTransaction(prevAcc, t);
    }

    if (t.transactionDate >= ytdStart) {
      ytdDiscretionary += sign * split.discretionaryPaise;
    }

    if (t.transactionDate >= twelveMonthsAgo) {
      trailing12MonthDiscretionary += sign * split.discretionaryPaise;
      if (split.categoryCode === "FOOD_DELIVERY") {
        trailing12MonthFoodDelivery += sign * split.discretionaryPaise;
      }
    }

    const ymKey = t.transactionDate.slice(0, 7);
    const mb = monthBuckets.get(ymKey);
    if (mb) {
      mb.discretionary += sign * split.discretionaryPaise;
      mb.essential += sign * split.essentialPaise;
    }
  }

  const totalExpense = clampNonNegative(curAcc.totalExpense);
  const totalDisc = clampNonNegative(curAcc.discretionary);
  const totalEss = clampNonNegative(curAcc.essential);
  const prevDisc = clampNonNegative(prevAcc.discretionary);

  const discretionaryPercent =
    totalExpense > 0n ? percentOf(totalDisc, totalExpense) : 0;
  const essentialPercent = totalExpense > 0n ? Math.max(0, 100 - discretionaryPercent) : 0;
  const discretionaryDelta = totalDisc - prevDisc;
  const discretionaryDeltaPercent = calcDeltaPercent(totalDisc, prevDisc);

  const formatBreakdown = (
    curMap: Map<SpendingCategoryCode, { amount: bigint; txnIds: Set<string> }>,
    prevMap: Map<SpendingCategoryCode, { amount: bigint; txnIds: Set<string> }>,
    denomForSelf: bigint
  ): DiscretionaryCategorySummary[] =>
    Array.from(curMap.entries())
      .map(([code, data]) => {
        const amt = clampNonNegative(data.amount);
        const prevAmt = clampNonNegative(prevMap.get(code)?.amount ?? 0n);
        const meta = getSpendingCategoryMeta(code);
        return {
          code,
          label: meta.label,
          labelHi: meta.labelHi,
          color: meta.color,
          amountPaise: amt.toString(),
          percentOfDiscretionary: denomForSelf > 0n ? percentOf(amt, denomForSelf) : 0,
          percentOfTotalExpense: totalExpense > 0n ? percentOf(amt, totalExpense) : 0,
          transactionCount: data.txnIds.size,
          previousAmountPaise: prevAmt.toString(),
          deltaPercent: calcDeltaPercent(amt, prevAmt),
        };
      })
      .filter((c) => BigInt(c.amountPaise) > 0n)
      .sort((a, b) =>
        BigInt(b.amountPaise) > BigInt(a.amountPaise)
          ? 1
          : BigInt(b.amountPaise) < BigInt(a.amountPaise)
            ? -1
            : 0
      );

  const discretionaryBreakdown = formatBreakdown(
    curAcc.discByCode,
    prevAcc.discByCode,
    totalDisc
  );
  const essentialBreakdown = formatBreakdown(
    curAcc.essByCode,
    prevAcc.essByCode,
    totalEss
  );

  const monthlyTrend: MonthlyDiscretionaryPoint[] = Array.from(
    monthBuckets.entries()
  ).map(([month, data]) => {
    const [yy, mm] = month.split("-").map(Number);
    const label = new Date(yy, mm - 1, 1).toLocaleDateString("en-IN", {
      month: "short",
      year: "2-digit",
    });
    const ess = clampNonNegative(data.essential);
    const disc = clampNonNegative(data.discretionary);
    const tot = ess + disc;
    return {
      month,
      label,
      essentialPaise: ess.toString(),
      discretionaryPaise: disc.toString(),
      totalPaise: tot.toString(),
      discretionaryPercent: tot > 0n ? percentOf(disc, tot) : 0,
    };
  });

  const topDiscretionaryMerchants = Array.from(curAcc.merchantDisc.entries())
    .sort((a, b) => (b[1].amount > a[1].amount ? 1 : -1))
    .slice(0, 8)
    .map(([key, data]) => ({
      merchant: merchantDisplayName.get(key) ?? key,
      amountPaise: data.amount.toString(),
      count: data.count,
      avgOrderPaise: (data.amount / BigInt(Math.max(1, data.count))).toString(),
      categoryCode: data.categoryCode,
    }));

  // Build data-driven narrative insights (never generic!)
  const insights: SpendingInsightStatement[] = [];
  const periodPhrase =
    period === "weekly"
      ? "this week"
      : period === "yearly"
        ? `in ${current.label}`
        : period === "custom"
          ? "in this period"
          : "this month";

  const junkTotal = clampNonNegative(curAcc.groupTotals.JUNK_AND_SNACKS);
  const diningDeliveryTotal = clampNonNegative(curAcc.groupTotals.DINING_AND_DELIVERY);

  if (junkTotal > 0n) {
    insights.push({
      id: "junk-snacks",
      tone: "info",
      text: `You spent ${formatINR(junkTotal)} on junk food, snacks, and sugary drinks ${periodPhrase}.`,
      metric: formatINR(junkTotal),
    });
  }

  if (diningDeliveryTotal > 0n) {
    insights.push({
      id: "dining-delivery",
      tone: "info",
      text: `You spent ${formatINR(diningDeliveryTotal)} on restaurants, cafés, and food delivery ${periodPhrase}.`,
      metric: formatINR(diningDeliveryTotal),
    });
  }

  if (discretionaryDeltaPercent !== null && Math.abs(discretionaryDeltaPercent) >= 5) {
    insights.push({
      id: "period-delta",
      tone: discretionaryDeltaPercent > 0 ? "warn" : "positive",
      text:
        discretionaryDeltaPercent > 0
          ? `Your discretionary spending increased by ${discretionaryDeltaPercent}% compared to ${previous.label}.`
          : `Nice progress — your discretionary spending decreased by ${Math.abs(discretionaryDeltaPercent)}% compared to ${previous.label}.`,
      metric: `${discretionaryDeltaPercent > 0 ? "+" : ""}${discretionaryDeltaPercent}%`,
    });
  }

  if (discretionaryBreakdown.length > 0) {
    const top = discretionaryBreakdown[0];
    insights.push({
      id: "top-category",
      tone: "info",
      text: `Your top discretionary category is ${top.label} at ${formatINR(BigInt(top.amountPaise))} (${top.percentOfDiscretionary}% of discretionary spend).`,
      metric: top.label,
    });
  }

  if (trailing12MonthFoodDelivery > 0n) {
    insights.push({
      id: "12m-delivery",
      tone: "info",
      text: `You spent ${formatINR(clampNonNegative(trailing12MonthFoodDelivery))} on food delivery over the last 12 months.`,
      metric: formatINR(clampNonNegative(trailing12MonthFoodDelivery)),
    });
  }

  // Build personalized, non-judgmental savings recommendations from actual history
  const recommendations: SavingsRecommendation[] = [];

  // 1. Food delivery order reduction simulation
  const deliveryBucket = discretionaryBreakdown.find((c) => c.code === "FOOD_DELIVERY");
  if (deliveryBucket && deliveryBucket.transactionCount >= 3) {
    const amt = BigInt(deliveryBucket.amountPaise);
    const count = deliveryBucket.transactionCount;
    const targetCount = Math.max(1, Math.round(count * 0.6));
    const reducedOrders = count - targetCount;
    if (reducedOrders > 0) {
      const avgOrder = amt / BigInt(count);
      const periodSavings = avgOrder * BigInt(reducedOrders);
      const monthlySavings =
        period === "weekly"
          ? periodSavings * 4n
          : period === "yearly"
            ? periodSavings / 12n
            : periodSavings;
      recommendations.push({
        id: "rec-delivery",
        categoryCode: "FOOD_DELIVERY",
        title: `Trim ${reducedOrders} food delivery order${reducedOrders === 1 ? "" : "s"}`,
        detail: `You ordered food delivery ${count} times (${formatINR(amt)}) ${periodPhrase}. Reducing to ${targetCount} orders could save approximately ${formatINR(periodSavings)} ${periodPhrase}.`,
        estimatedMonthlySavingsPaise: monthlySavings.toString(),
        estimatedAnnualSavingsPaise: (monthlySavings * 12n).toString(),
        currentCount: count,
        suggestedCount: targetCount,
      });
    }
  }

  // 2. Junk food / snacks spike or high volume
  const snacksBucket =
    discretionaryBreakdown.find((c) => c.code === "SNACKS_SWEETS") ??
    discretionaryBreakdown.find((c) => c.code === "JUNK_FAST_FOOD");
  if (snacksBucket && BigInt(snacksBucket.amountPaise) >= 30000n) {
    const amt = BigInt(snacksBucket.amountPaise);
    const save25 = (amt * 25n) / 100n;
    const monthlySavings =
      period === "weekly" ? save25 * 4n : period === "yearly" ? save25 / 12n : save25;
    const spikeNote =
      snacksBucket.deltaPercent !== null && snacksBucket.deltaPercent >= 15
        ? ` (up ${snacksBucket.deltaPercent}% vs ${previous.label})`
        : "";
    recommendations.push({
      id: "rec-snacks",
      categoryCode: snacksBucket.code,
      title: `Cut back 25% on ${snacksBucket.label}`,
      detail: `You spent ${formatINR(amt)} across ${snacksBucket.transactionCount} purchase${snacksBucket.transactionCount === 1 ? "" : "s"}${spikeNote}. Trimming by 25% frees up ${formatINR(save25)} ${periodPhrase}.`,
      estimatedMonthlySavingsPaise: monthlySavings.toString(),
      estimatedAnnualSavingsPaise: (monthlySavings * 12n).toString(),
    });
  }

  // 3. Dining & café run-rate
  const diningBucket = discretionaryBreakdown.find((c) => c.code === "DINING_CAFE");
  if (diningBucket && diningBucket.transactionCount >= 2 && BigInt(diningBucket.amountPaise) >= 50000n) {
    const amt = BigInt(diningBucket.amountPaise);
    const save20 = (amt * 20n) / 100n;
    const monthlySavings =
      period === "weekly" ? save20 * 4n : period === "yearly" ? save20 / 12n : save20;
    recommendations.push({
      id: "rec-dining",
      categoryCode: "DINING_CAFE",
      title: "Optimize restaurant & café outings",
      detail: `You spent ${formatINR(amt)} across ${diningBucket.transactionCount} restaurant/café visits ${periodPhrase}. Setting a gentle 20% cap could save ${formatINR(save20)} ${periodPhrase}.`,
      estimatedMonthlySavingsPaise: monthlySavings.toString(),
      estimatedAnnualSavingsPaise: (monthlySavings * 12n).toString(),
    });
  }

  // 4. Overall 15% realistic discretionary trim projection
  if (totalDisc >= 100000n) {
    const save15 = (totalDisc * 15n) / 100n;
    const monthlySavings =
      period === "weekly" ? save15 * 4n : period === "yearly" ? save15 / 12n : save15;
    recommendations.push({
      id: "rec-overall-15",
      categoryCode: "OVERALL",
      title: "Realistic 15% discretionary savings target",
      detail: `Reducing overall discretionary spending (${formatINR(totalDisc)}) by a comfortable 15% could save you roughly ${formatINR(monthlySavings * 12n)} annually without drastic lifestyle changes.`,
      estimatedMonthlySavingsPaise: monthlySavings.toString(),
      estimatedAnnualSavingsPaise: (monthlySavings * 12n).toString(),
    });
  }

  return {
    period,
    range: current,
    previousRange: previous,
    summary: {
      totalExpensePaise: totalExpense.toString(),
      discretionaryPaise: totalDisc.toString(),
      essentialPaise: totalEss.toString(),
      discretionaryPercent,
      essentialPercent,
      previousDiscretionaryPaise: prevDisc.toString(),
      discretionaryDeltaPaise: discretionaryDelta.toString(),
      discretionaryDeltaPercent,
      junkAndSnacksPaise: junkTotal.toString(),
      diningAndDeliveryPaise: diningDeliveryTotal.toString(),
      impulseShoppingPaise: clampNonNegative(
        curAcc.groupTotals.IMPULSE_SHOPPING
      ).toString(),
      entertainmentAndOtherPaise: clampNonNegative(
        curAcc.groupTotals.ENTERTAINMENT_AND_OTHER
      ).toString(),
      ytdDiscretionaryPaise: clampNonNegative(ytdDiscretionary).toString(),
      trailing12MonthDiscretionaryPaise: clampNonNegative(
        trailing12MonthDiscretionary
      ).toString(),
      trailing12MonthFoodDeliveryPaise: clampNonNegative(
        trailing12MonthFoodDelivery
      ).toString(),
      analyzedTransactionCount: currentTxns.length,
      userOverriddenCount,
    },
    discretionaryBreakdown,
    essentialBreakdown,
    monthlyTrend,
    topDiscretionaryMerchants,
    insights,
    recommendations,
    transactions: currentTxns.slice(0, 120),
  };
}
