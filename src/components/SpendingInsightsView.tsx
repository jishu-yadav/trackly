"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Legend,
} from "recharts";
import {
  Sparkles,
  TrendingUp,
  TrendingDown,
  Utensils,
  Cookie,
  ShoppingBag,
  Film,
  PiggyBank,
  SlidersHorizontal,
  RefreshCw,
  Check,
  X,
  Info,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
} from "lucide-react";
import { formatINR, paiseToDecimalString, paiseToNumber } from "@/lib/money";
import { formatReadableDate } from "@/lib/dates";
import { useI18n } from "@/lib/i18n";
import {
  DISCRETIONARY_CATEGORIES,
  ESSENTIAL_CATEGORIES,
  SPENDING_CATEGORIES,
  getSpendingCategoryMeta,
  localizeSpendingCategory,
  type ItemSpendingNature,
  type SpendingCategoryCode,
  type SpendingNature,
} from "@/lib/spending-categories";
import type {
  ClassifiedTransactionSummary,
  InsightsPeriod,
  SpendingInsightsResponse,
} from "@/server/modules/insights/spending-insights.service";

export function SpendingInsightsView({
  onClassificationUpdated,
}: {
  onClassificationUpdated?: () => void;
}) {
  const { locale, meta } = useI18n();
  const [period, setPeriod] = useState<InsightsPeriod>("monthly");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [data, setData] = useState<SpendingInsightsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [backfilling, setBackfilling] = useState(false);

  // Filter for review list
  const [natureFilter, setNatureFilter] = useState<
    "ALL" | "DISCRETIONARY" | "MIXED" | "ESSENTIAL"
  >("ALL");
  const [expandedTxnId, setExpandedTxnId] = useState<string | null>(null);

  // Override editor modal state
  const [editingTxn, setEditingTxn] =
    useState<ClassifiedTransactionSummary | null>(null);
  const [editNature, setEditNature] = useState<SpendingNature>("DISCRETIONARY");
  const [editCategory, setEditCategory] =
    useState<SpendingCategoryCode>("OTHER_DISCRETIONARY");
  const [editRemember, setEditRemember] = useState(true);
  const [editLineItems, setEditLineItems] = useState<
    Array<{
      id?: string;
      name: string;
      quantity: number;
      amount: string;
      spendingNature: ItemSpendingNature;
      discretionaryCategory: SpendingCategoryCode;
      reason: string;
    }>
  >([]);
  const [savingEdit, setSavingEdit] = useState(false);

  const loadInsights = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ period });
      if (period === "custom" && customStart) params.set("startDate", customStart);
      if (period === "custom" && customEnd) params.set("endDate", customEnd);

      const res = await fetch(`/api/v1/insights/spending?${params.toString()}`);
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }, [period, customStart, customEnd]);

  useEffect(() => {
    loadInsights();
  }, [loadInsights]);

  async function handleBackfill() {
    setBackfilling(true);
    try {
      await fetch("/api/v1/insights/spending/backfill", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force: true }),
      });
      await loadInsights();
      onClassificationUpdated?.();
    } finally {
      setBackfilling(false);
    }
  }

  function openOverrideModal(txn: ClassifiedTransactionSummary) {
    setEditingTxn(txn);
    setEditNature(txn.spendingNature);
    setEditCategory(txn.discretionaryCategory);
    setEditRemember(Boolean(txn.merchant));
    setEditLineItems(
      txn.lineItems.map((li) => ({
        id: li.id,
        name: li.name,
        quantity: li.quantity,
        amount:
          li.amountPaise !== null
            ? paiseToDecimalString(BigInt(li.amountPaise))
            : "",
        spendingNature: li.spendingNature,
        discretionaryCategory: li.discretionaryCategory,
        reason: li.reason,
      }))
    );
  }

  async function saveOverride() {
    if (!editingTxn) return;
    setSavingEdit(true);
    try {
      const payload: Record<string, unknown> = {
        spendingNature: editNature,
        discretionaryCategory: editCategory,
        rememberForMerchant: editRemember,
      };
      if (editLineItems.length > 0) {
        payload.lineItems = editLineItems.map((li) => ({
          id: li.id,
          name: li.name,
          quantity: li.quantity,
          amount: li.amount.trim() === "" ? null : li.amount,
          spendingNature: li.spendingNature,
          discretionaryCategory: li.discretionaryCategory,
          reason: li.reason,
        }));
      }
      const res = await fetch(
        `/api/v1/transactions/${editingTxn.id}/classification`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      if (res.ok) {
        setEditingTxn(null);
        await loadInsights();
        onClassificationUpdated?.();
      }
    } finally {
      setSavingEdit(false);
    }
  }

  async function quickToggleNature(txn: ClassifiedTransactionSummary) {
    const nextNature: SpendingNature =
      txn.spendingNature === "ESSENTIAL" ? "DISCRETIONARY" : "ESSENTIAL";
    const nextCat: SpendingCategoryCode =
      nextNature === "DISCRETIONARY"
        ? "OTHER_DISCRETIONARY"
        : "OTHER_ESSENTIAL";
    const res = await fetch(`/api/v1/transactions/${txn.id}/classification`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        spendingNature: nextNature,
        discretionaryCategory: nextCat,
        rememberForMerchant: false,
      }),
    });
    if (res.ok) {
      await loadInsights();
      onClassificationUpdated?.();
    }
  }

  const periods: Array<{ id: InsightsPeriod; label: string }> = [
    { id: "weekly", label: locale === "hi" ? "साप्ताहिक" : "Weekly" },
    { id: "monthly", label: locale === "hi" ? "मासिक" : "Monthly" },
    { id: "yearly", label: locale === "hi" ? "वार्षिक" : "Yearly" },
    { id: "custom", label: locale === "hi" ? "कस्टम" : "Custom" },
  ];

  const summary = data?.summary;
  const totalExpense = summary ? BigInt(summary.totalExpensePaise) : 0n;
  const discTotal = summary ? BigInt(summary.discretionaryPaise) : 0n;
  const essTotal = summary ? BigInt(summary.essentialPaise) : 0n;
  const deltaPct = summary?.discretionaryDeltaPercent ?? null;

  const pieData = (data?.discretionaryBreakdown ?? []).slice(0, 7).map((c) => ({
    name: locale === "hi" ? c.labelHi : c.label,
    value: paiseToNumber(BigInt(c.amountPaise)),
    color: c.color,
    percent: c.percentOfDiscretionary,
  }));

  const trendData = (data?.monthlyTrend ?? []).map((m) => ({
    label: m.label,
    Essential: paiseToNumber(BigInt(m.essentialPaise)),
    Discretionary: paiseToNumber(BigInt(m.discretionaryPaise)),
  }));

  const filteredTxns = (data?.transactions ?? []).filter((t) => {
    if (natureFilter === "ALL") return true;
    return t.spendingNature === natureFilter;
  });

  return (
    <div className="space-y-5">
      {/* Header + Period Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            {locale === "hi"
              ? "मेरा पैसा कहाँ जा रहा है?"
              : "Where Is My Money Going?"}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {locale === "hi"
              ? "वैकल्पिक और ज़रूरी ख़र्चों का स्मार्ट विश्लेषण — बिना किसी जजमेंट के।"
              : "Understand discretionary vs essential spending and spot realistic ways to save."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            {periods.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  period === p.id
                    ? "bg-white text-slate-900 shadow-xs dark:bg-indigo-600 dark:text-white"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={backfilling}
            onClick={handleBackfill}
            title="Re-analyze unclassified or rule-based history"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${backfilling ? "animate-spin" : ""}`}
            />
            <span className="hidden sm:inline">Re-analyze</span>
          </button>
        </div>
      </div>

      {/* Custom Date Range Picker */}
      {period === "custom" && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          <input
            type="date"
            value={customStart}
            onChange={(e) => setCustomStart(e.target.value)}
            className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <span className="text-xs text-slate-400">to</span>
          <input
            type="date"
            value={customEnd}
            onChange={(e) => setCustomEnd(e.target.value)}
            className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
      )}

      {loading && !data ? (
        <div className="py-16 text-center text-sm text-slate-400">
          Analyzing your spending patterns…
        </div>
      ) : !data || !summary ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
          Unable to load spending insights right now.
        </div>
      ) : (
        <>
          {/* Hero Discretionary Summary Card */}
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs space-y-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Discretionary Spending · {data.range.label}
                </div>
                <div className="mt-1 flex items-baseline gap-3">
                  <span className="text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums text-slate-900 dark:text-white">
                    {formatINR(discTotal)}
                  </span>
                  <span className="text-sm font-semibold text-amber-600 dark:text-amber-400">
                    {summary.discretionaryPercent}% of total expenses
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {deltaPct !== null && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold tabular-nums ${
                      deltaPct > 0
                        ? "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                        : "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                    }`}
                  >
                    {deltaPct > 0 ? (
                      <TrendingUp className="h-3.5 w-3.5" />
                    ) : (
                      <TrendingDown className="h-3.5 w-3.5" />
                    )}
                    {deltaPct > 0 ? "+" : ""}
                    {deltaPct}% vs {data.previousRange.label}
                  </span>
                )}
                <span className="inline-flex items-center rounded-full bg-slate-100 px-3 py-1 text-xs font-medium tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  YTD: {formatINR(BigInt(summary.ytdDiscretionaryPaise))}
                </span>
                <span className="inline-flex items-center rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium tabular-nums text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                  12M: {formatINR(BigInt(summary.trailing12MonthDiscretionaryPaise))}
                </span>
              </div>
            </div>

            {/* Essential vs Discretionary Split Bar */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                  Essential: {formatINR(essTotal)} ({summary.essentialPercent}%)
                </span>
                <span className="font-semibold text-amber-700 dark:text-amber-400">
                  Discretionary: {formatINR(discTotal)} ({summary.discretionaryPercent}%)
                </span>
              </div>
              <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className="bg-emerald-500 transition-all"
                  style={{ width: `${summary.essentialPercent}%` }}
                />
                <div
                  className="bg-amber-500 transition-all"
                  style={{ width: `${summary.discretionaryPercent}%` }}
                />
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Total expenses analyzed in period: {formatINR(totalExpense)} across{" "}
                {summary.analyzedTransactionCount} transaction
                {summary.analyzedTransactionCount === 1 ? "" : "s"}
                {summary.userOverriddenCount > 0 &&
                  ` · ${summary.userOverriddenCount} customized by you`}
              </div>
            </div>
          </div>

          {/* 4 Key Discretionary Bucket Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <BucketCard
              title="Junk Food & Snacks"
              subtitle="Fast food, chips, sweets, drinks"
              value={formatINR(BigInt(summary.junkAndSnacksPaise))}
              icon={<Cookie className="h-4 w-4" />}
              tone="amber"
            />
            <BucketCard
              title="Dining & Delivery"
              subtitle="Restaurants, cafés, Swiggy/Zomato"
              value={formatINR(BigInt(summary.diningAndDeliveryPaise))}
              icon={<Utensils className="h-4 w-4" />}
              tone="rose"
            />
            <BucketCard
              title="Impulse Shopping"
              subtitle="Fashion, lifestyle, non-essentials"
              value={formatINR(BigInt(summary.impulseShoppingPaise))}
              icon={<ShoppingBag className="h-4 w-4" />}
              tone="purple"
            />
            <BucketCard
              title="Entertainment & Other"
              subtitle="Movies, streaming, leisure, gifts"
              value={formatINR(BigInt(summary.entertainmentAndOtherPaise))}
              icon={<Film className="h-4 w-4" />}
              tone="indigo"
            />
          </div>

          {/* Data-Driven Insights & Personalized Savings Recommendations */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Key Spending Highlights */}
            <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Info className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                Key Spending Observations
              </h3>
              {data.insights.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                  Add a few expenses or scan receipts to see personalized spending observations.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {data.insights.map((ins) => (
                    <li
                      key={ins.id}
                      className={`rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${
                        ins.tone === "warn"
                          ? "border-amber-200 bg-amber-50/70 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200"
                          : ins.tone === "positive"
                            ? "border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200"
                            : "border-slate-100 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300"
                      }`}
                    >
                      {ins.text}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Personalized Savings Opportunities */}
            <div className="lg:col-span-7 rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/60 via-white to-indigo-50/40 p-5 shadow-xs space-y-3 dark:border-emerald-900/50 dark:from-emerald-950/20 dark:via-slate-900 dark:to-indigo-950/20">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <PiggyBank className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  Personalized Savings Opportunities
                </h3>
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Based on your actual history
                </span>
              </div>

              {data.recommendations.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                  Your discretionary spending looks well-controlled for this period! Keep logging expenses to unlock tailored savings projections.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {data.recommendations.map((rec) => (
                    <div
                      key={rec.id}
                      className="rounded-xl border border-slate-200/80 bg-white/90 p-3.5 space-y-2 dark:border-slate-800 dark:bg-slate-900/90"
                    >
                      <div className="text-xs font-bold text-slate-900 dark:text-white">
                        {rec.title}
                      </div>
                      <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                        {rec.detail}
                      </p>
                      <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800 text-[11px]">
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                          ~{formatINR(BigInt(rec.estimatedMonthlySavingsPaise))}/mo
                        </span>
                        <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                          ~{formatINR(BigInt(rec.estimatedAnnualSavingsPaise))}/yr
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Visual Charts Row: Discretionary Breakdown + Monthly Essential vs Discretionary */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Discretionary Breakdown Donut & List */}
            <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-1">
                Discretionary Breakdown
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
                Where your avoidable spending is concentrated
              </p>

              {pieData.length === 0 ? (
                <div className="h-48 flex items-center justify-center text-xs text-slate-400">
                  No discretionary expenses in {data.range.label}.
                </div>
              ) : (
                <>
                  <div className="h-48">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={pieData}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={48}
                          outerRadius={76}
                          paddingAngle={2}
                        >
                          {pieData.map((entry) => (
                            <Cell key={entry.name} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(val: number) =>
                            formatINR(BigInt(Math.round(val * 100)))
                          }
                          contentStyle={{
                            borderRadius: "12px",
                            border: "1px solid #e2e8f0",
                            fontSize: "12px",
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="mt-3 space-y-2.5">
                    {data.discretionaryBreakdown.map((cat) => (
                      <div key={cat.code} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: cat.color }}
                            />
                            <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                              {locale === "hi" ? cat.labelHi : cat.label}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              ({cat.transactionCount})
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0 tabular-nums">
                            <span className="font-bold text-slate-900 dark:text-white">
                              {formatINR(BigInt(cat.amountPaise))}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              {cat.percentOfDiscretionary}%
                            </span>
                          </div>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.min(100, cat.percentOfDiscretionary)}%`,
                              backgroundColor: cat.color,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Monthly Essential vs Discretionary Trend + Top Discretionary Merchants */}
            <div className="lg:col-span-7 space-y-5">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-1">
                  Essential vs Discretionary Trend
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                  Monthly comparison over the last {data.monthlyTrend.length} months
                </p>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={trendData}>
                      <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                      <YAxis
                        tick={{ fontSize: 11 }}
                        tickFormatter={(v) =>
                          `₹${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`
                        }
                      />
                      <Tooltip
                        formatter={(val: number) =>
                          formatINR(BigInt(Math.round(val * 100)))
                        }
                        contentStyle={{
                          borderRadius: "12px",
                          border: "1px solid #e2e8f0",
                          fontSize: "12px",
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: "11px" }} />
                      <Bar
                        dataKey="Essential"
                        stackId="a"
                        fill="#10b981"
                        radius={[0, 0, 4, 4]}
                      />
                      <Bar
                        dataKey="Discretionary"
                        stackId="a"
                        fill="#f59e0b"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {data.topDiscretionaryMerchants.length > 0 && (
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">
                    Top Discretionary Merchants
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {data.topDiscretionaryMerchants.slice(0, 6).map((m) => (
                      <div
                        key={m.merchant}
                        className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950/60"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 dark:text-white truncate">
                            {m.merchant}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {m.count}× · avg {formatINR(BigInt(m.avgOrderPaise))}
                          </div>
                        </div>
                        <div className="font-bold tabular-nums text-amber-700 dark:text-amber-400 shrink-0 ml-2">
                          {formatINR(BigInt(m.amountPaise))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Classification Review & User Control Section */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <SlidersHorizontal className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                  Review & Customize Classifications
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  AI isn&apos;t 100% perfect — tap any expense to see why it was classified or override it.
                </p>
              </div>

              <div className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800 self-start">
                {(["ALL", "DISCRETIONARY", "MIXED", "ESSENTIAL"] as const).map(
                  (f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setNatureFilter(f)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                        natureFilter === f
                          ? "bg-white text-slate-900 shadow-xs dark:bg-indigo-600 dark:text-white"
                          : "text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      {f === "ALL"
                        ? "All"
                        : f === "DISCRETIONARY"
                          ? "Discretionary"
                          : f === "MIXED"
                            ? "Mixed"
                            : "Essential"}
                    </button>
                  )
                )}
              </div>
            </div>

            {filteredTxns.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                No transactions match this filter in {data.range.label}.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredTxns.slice(0, 30).map((t) => {
                  const isExpanded = expandedTxnId === t.id;
                  const catMeta = getSpendingCategoryMeta(t.discretionaryCategory);
                  return (
                    <div key={t.id} className="py-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                              {t.merchant || t.description}
                            </span>
                            <NaturePill nature={t.spendingNature} />
                            <span
                              className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                              style={{
                                backgroundColor: `${catMeta.color}1F`,
                                color: catMeta.color,
                              }}
                            >
                              {localizeSpendingCategory(t.discretionaryCategory, locale)}
                            </span>
                            {t.userOverridden && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-indigo-600 dark:text-indigo-400">
                                <ShieldCheck className="h-3 w-3" /> Customized
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            {formatReadableDate(t.transactionDate, meta.intlLocale)} ·{" "}
                            <span className="italic">{t.classificationReason}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <div className="text-right">
                            <div className="text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                              {t.type === "REFUND" ? "-" : ""}
                              {formatINR(BigInt(t.amountPaise))}
                            </div>
                            {t.spendingNature === "MIXED" && (
                              <div className="text-[10px] font-medium text-amber-600 dark:text-amber-400 tabular-nums">
                                {formatINR(BigInt(t.discretionaryPaise))} discretionary
                              </div>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => quickToggleNature(t)}
                            title="Quick toggle Essential / Discretionary"
                            className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                          >
                            {t.spendingNature === "ESSENTIAL"
                              ? "Mark Discretionary"
                              : "Mark Essential"}
                          </button>

                          <button
                            type="button"
                            onClick={() => openOverrideModal(t)}
                            className="rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300"
                          >
                            Edit
                          </button>

                          {t.lineItems.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedTxnId(isExpanded ? null : t.id)
                              }
                              aria-label="Toggle receipt items"
                              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              {isExpanded ? (
                                <ChevronUp className="h-4 w-4" />
                              ) : (
                                <ChevronDown className="h-4 w-4" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>

                      {isExpanded && t.lineItems.length > 0 && (
                        <div className="ml-2 rounded-xl border border-slate-100 bg-slate-50/70 p-3 space-y-1.5 dark:border-slate-800 dark:bg-slate-950/50">
                          <div className="text-[11px] font-semibold text-slate-500">
                            Receipt Line Items ({t.lineItems.length})
                          </div>
                          {t.lineItems.map((li) => (
                            <div
                              key={li.id}
                              className="flex items-center justify-between gap-2 text-xs"
                            >
                              <span className="text-slate-700 dark:text-slate-200 truncate">
                                {li.quantity !== 1 ? `${li.quantity}× ` : ""}
                                {li.name}
                              </span>
                              <div className="flex items-center gap-2 shrink-0">
                                {li.amountPaise !== null && (
                                  <span className="tabular-nums text-slate-500">
                                    {formatINR(BigInt(li.amountPaise))}
                                  </span>
                                )}
                                <NaturePill nature={li.spendingNature} />
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {/* Override & Line-Item Editor Modal */}
      {editingTxn && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4">
          <div className="w-full max-w-lg max-h-[90dvh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  Customize Classification
                </h3>
                <p className="text-[11px] text-slate-500 truncate">
                  {editingTxn.merchant || editingTxn.description} ·{" "}
                  {formatINR(BigInt(editingTxn.amountPaise))}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingTxn(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
              {/* Why AI classified this */}
              <div className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-950 dark:text-slate-300">
                <span className="font-semibold">Current reason:</span>{" "}
                {editingTxn.classificationReason}
              </div>

              {/* Nature selector (when not editing line items) */}
              {editLineItems.length === 0 ? (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                      Spending Type
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditNature("ESSENTIAL");
                          if (
                            !ESSENTIAL_CATEGORIES.some(
                              (c) => c.code === editCategory
                            )
                          ) {
                            setEditCategory("GROCERIES_ESSENTIALS");
                          }
                        }}
                        className={`rounded-xl border py-2.5 text-xs font-semibold transition ${
                          editNature === "ESSENTIAL"
                            ? "border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
                            : "border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300"
                        }`}
                      >
                        Essential / Necessary
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditNature("DISCRETIONARY");
                          if (
                            !DISCRETIONARY_CATEGORIES.some(
                              (c) => c.code === editCategory
                            )
                          ) {
                            setEditCategory("DINING_CAFE");
                          }
                        }}
                        className={`rounded-xl border py-2.5 text-xs font-semibold transition ${
                          editNature === "DISCRETIONARY"
                            ? "border-amber-600 bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
                            : "border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300"
                        }`}
                      >
                        Discretionary / Avoidable
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                      Detailed Category
                    </label>
                    <select
                      value={editCategory}
                      onChange={(e) =>
                        setEditCategory(e.target.value as SpendingCategoryCode)
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium dark:border-slate-700 dark:bg-slate-950"
                    >
                      {(editNature === "DISCRETIONARY"
                        ? DISCRETIONARY_CATEGORIES
                        : ESSENTIAL_CATEGORIES
                      ).map((c) => (
                        <option key={c.code} value={c.code}>
                          {locale === "hi" ? c.labelHi : c.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editRemember}
                      onChange={(e) => setEditRemember(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    Remember this preference for future expenses from{" "}
                    <strong>{editingTxn.merchant || editingTxn.description}</strong>
                  </label>
                </>
              ) : (
                <div className="space-y-2.5">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Receipt Line Items (split essential vs discretionary)
                  </div>
                  {editLineItems.map((li, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-200 p-2.5 space-y-2 dark:border-slate-800"
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={li.name}
                          onChange={(e) =>
                            setEditLineItems((prev) =>
                              prev.map((x, i) =>
                                i === idx ? { ...x, name: e.target.value } : x
                              )
                            )
                          }
                          className="flex-1 rounded-lg border border-slate-200 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                        <input
                          type="text"
                          inputMode="decimal"
                          value={li.amount}
                          placeholder="₹"
                          onChange={(e) =>
                            setEditLineItems((prev) =>
                              prev.map((x, i) =>
                                i === idx ? { ...x, amount: e.target.value } : x
                              )
                            )
                          }
                          className="w-20 rounded-lg border border-slate-200 px-2 py-1 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <select
                          value={li.discretionaryCategory}
                          onChange={(e) => {
                            const code = e.target.value as SpendingCategoryCode;
                            const catMeta = getSpendingCategoryMeta(code);
                            setEditLineItems((prev) =>
                              prev.map((x, i) =>
                                i === idx
                                  ? {
                                      ...x,
                                      discretionaryCategory: code,
                                      spendingNature: catMeta.nature,
                                    }
                                  : x
                              )
                            );
                          }}
                          className="flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-950"
                        >
                          {SPENDING_CATEGORIES.map((c) => (
                            <option key={c.code} value={c.code}>
                              {c.nature === "DISCRETIONARY" ? "Discretionary: " : "Essential: "}
                              {locale === "hi" ? c.labelHi : c.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-5 py-3.5 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setEditingTxn(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingEdit}
                onClick={saveOverride}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" />
                {savingEdit ? "Saving…" : "Save Changes"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function NaturePill({ nature }: { nature: SpendingNature }) {
  if (nature === "DISCRETIONARY") {
    return (
      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
        Discretionary
      </span>
    );
  }
  if (nature === "MIXED") {
    return (
      <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-semibold text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300">
        Mixed
      </span>
    );
  }
  return (
    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
      Essential
    </span>
  );
}

function BucketCard({
  title,
  subtitle,
  value,
  icon,
  tone,
}: {
  title: string;
  subtitle: string;
  value: string;
  icon: React.ReactNode;
  tone: "amber" | "rose" | "purple" | "indigo";
}) {
  const toneCls = {
    amber: "bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400",
    rose: "bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400",
    purple:
      "bg-purple-50 text-purple-600 dark:bg-purple-950/60 dark:text-purple-400",
    indigo:
      "bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400",
  }[tone];

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 truncate">
          {title}
        </span>
        <span className={`rounded-lg p-1.5 shrink-0 ${toneCls}`}>{icon}</span>
      </div>
      <div className="text-lg sm:text-xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white truncate">
        {value}
      </div>
      <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">
        {subtitle}
      </div>
    </div>
  );
}
