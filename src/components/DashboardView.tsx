"use client";

import { useState } from "react";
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
} from "recharts";
import {
  TrendingDown,
  TrendingUp,
  Wallet,
  CreditCard,
  PiggyBank,
  ShieldAlert,
  ArrowUpRight,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Plus,
  Camera,
  Sparkles,
  BarChart3,
  PieChart as PieChartIcon,
} from "lucide-react";
import type { AnalyticsDTO, TransactionDTO } from "@/types/finance";
import { formatINR, paiseToNumber } from "@/lib/money";
import {
  formatLocalDate,
  formatReadableDate,
  type TimeRangePreset,
} from "@/lib/dates";
import { useI18n } from "@/lib/i18n";
import { CategoryIcon } from "./CategoryIcon";

export function DashboardView({
  analytics,
  preset = "this_month",
  recentTransactions,
  onSelectCategory,
  onOpenQuickAdd,
  onOpenScanBill,
  onNavigate,
  onEditTransaction,
}: {
  analytics: AnalyticsDTO;
  preset?: TimeRangePreset;
  recentTransactions: TransactionDTO[];
  onSelectCategory: (categoryId: string) => void;
  onOpenQuickAdd: () => void;
  onOpenScanBill: () => void;
  onNavigate: (tab: string) => void;
  onEditTransaction: (t: TransactionDTO) => void;
}) {
  const { dict, meta, fmt, catName, pmLabel, txnTypeLabel, rangeLabel } =
    useI18n();
  const [showBalancesMobile, setShowBalancesMobile] = useState(false);
  const [showChartsMobile, setShowChartsMobile] = useState(false);

  const {
    kpis,
    categoryBreakdown,
    dailyTrend,
    monthlyComparison,
    paymentMethodBreakdown,
    topMerchants,
    budgets,
  } = analytics;

  const localizedRange = rangeLabel(
    preset,
    analytics.rangeLabel,
    analytics.range.startDate
  );

  const liquid = BigInt(kpis.totalLiquidBalancePaise);
  const ccOutstanding = BigInt(kpis.totalCreditCardOutstandingPaise);
  const income = BigInt(kpis.totalIncomePaise);
  const expense = BigInt(kpis.totalExpensePaise);
  const savings = BigInt(kpis.netSavingsPaise);
  const safePerDay =
    kpis.safeToSpendPerDayPaise !== null
      ? BigInt(kpis.safeToSpendPerDayPaise)
      : null;

  const todayStr = formatLocalDate();
  const todayEntry = dailyTrend.find((d) => d.date === todayStr);
  const todaySpent = todayEntry ? BigInt(todayEntry.expensePaise) : 0n;

  // For pure expense-only users (no income or positive bank balances recorded),
  // keep accounting cards tucked behind an optional toggle on mobile so they don't see alarming negative balances.
  const hasRichAccountingData =
    income > 0n || ccOutstanding > 0n || liquid > 0n;

  const pieData = categoryBreakdown.slice(0, 8).map((c) => ({
    name: catName(c.name),
    value: paiseToNumber(BigInt(c.amountPaise)),
    color: c.color,
    percent: c.percent,
  }));

  const dailyChartData = dailyTrend.map((d) => ({
    date: d.date.slice(5),
    expense: paiseToNumber(BigInt(d.expensePaise)),
    income: paiseToNumber(BigInt(d.incomePaise)),
  }));

  const monthlyChartData = monthlyComparison.map((m) => ({
    label: m.label,
    income: paiseToNumber(BigInt(m.incomePaise)),
    expense: paiseToNumber(BigInt(m.expensePaise)),
  }));

  const overallBudget = budgets.find((b) => b.scope === "OVERALL");

  return (
    <div className="space-y-5">
      {/* Hero Spend Card + 1-Tap Quick Actions (Built for 3-second mobile usage) */}
      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs space-y-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {dict.dashboard.totalSpent} · {localizedRange}
            </div>
            <div className="mt-1 text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums text-slate-900 dark:text-white">
              {formatINR(expense)}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold tabular-nums text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
              <TrendingDown className="h-3.5 w-3.5" />
              {fmt(dict.dashboard.todaySpent, { amount: formatINR(todaySpent) })}
            </span>
            {safePerDay !== null && (
              <span className="inline-flex items-center rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold tabular-nums text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                {fmt(dict.dashboard.safeSpendPerDay, {
                  amount: formatINR(safePerDay),
                })}
              </span>
            )}
          </div>
        </div>

        {/* Inline Overall Monthly Budget Bar (if configured) */}
        {overallBudget && (
          <div className="space-y-1.5 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  {overallBudget.name}
                </span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {fmt(dict.dashboard.usedPercent, {
                    percent: overallBudget.utilizationPercent,
                  })}
                </span>
                {overallBudget.alertLevel === "EXCEEDED_100" && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700 dark:bg-rose-950 dark:text-rose-300">
                    <ShieldAlert className="h-3 w-3" />{" "}
                    {dict.dashboard.overBudget}
                  </span>
                )}
              </div>
              <div className="tabular-nums text-slate-500 dark:text-slate-400">
                {fmt(dict.dashboard.ofBudget, {
                  spent: formatINR(BigInt(overallBudget.spentPaise)),
                  limit: formatINR(BigInt(overallBudget.limitPaise)),
                })}{" "}
                ·{" "}
                <span className="font-semibold text-slate-900 dark:text-white">
                  {fmt(dict.dashboard.left, {
                    amount: formatINR(BigInt(overallBudget.remainingPaise)),
                  })}
                </span>
              </div>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className={`h-full rounded-full transition-all ${
                  overallBudget.utilizationPercent >= 100
                    ? "bg-rose-600"
                    : overallBudget.utilizationPercent >= 90
                      ? "bg-amber-500"
                      : overallBudget.utilizationPercent >= 75
                        ? "bg-amber-400"
                        : "bg-indigo-600"
                }`}
                style={{
                  width: `${Math.min(100, overallBudget.utilizationPercent)}%`,
                }}
              />
            </div>
          </div>
        )}

        {/* 3 Big 1-Tap Action Buttons */}
        <div className="grid grid-cols-3 gap-2 pt-1">
          <button
            type="button"
            onClick={onOpenQuickAdd}
            className="flex flex-col sm:flex-row items-center justify-center gap-1.5 rounded-2xl bg-indigo-600 px-3 py-3 text-xs sm:text-sm font-semibold text-white shadow-sm hover:bg-indigo-500 active:scale-[0.98] transition touch-manipulation"
          >
            <Plus className="h-4 w-4 shrink-0" />
            <span className="truncate">{dict.nav.addExpense}</span>
          </button>
          <button
            type="button"
            onClick={onOpenScanBill}
            className="flex flex-col sm:flex-row items-center justify-center gap-1.5 rounded-2xl border border-indigo-200 bg-indigo-50/80 px-3 py-3 text-xs sm:text-sm font-semibold text-indigo-700 hover:bg-indigo-100 active:scale-[0.98] transition touch-manipulation dark:border-indigo-500/30 dark:bg-indigo-950/50 dark:text-indigo-200"
          >
            <Camera className="h-4 w-4 shrink-0" />
            <span className="truncate">{dict.dashboard.scanBill}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate("ai")}
            className="flex flex-col sm:flex-row items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-3 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-100 active:scale-[0.98] transition touch-manipulation dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Sparkles className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
            <span className="truncate">{dict.dashboard.askAiQuick}</span>
          </button>
        </div>
      </div>

      {/* Compact Entry Card to Dedicated Spending Insights Dashboard */}
      <button
        type="button"
        onClick={() => onNavigate("insights")}
        className="w-full flex items-center justify-between gap-3 rounded-2xl border border-amber-200/80 bg-gradient-to-r from-amber-50/80 via-white to-indigo-50/60 px-4 py-3.5 text-left shadow-xs transition hover:border-amber-300 active:scale-[0.99] dark:border-amber-900/50 dark:from-amber-950/30 dark:via-slate-900 dark:to-indigo-950/30"
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950/80 dark:text-amber-300">
            <PieChartIcon className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
              Where Is My Money Going?
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              See discretionary spending, junk food &amp; delivery trends, and savings tips
            </div>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 shrink-0 rounded-xl bg-white/90 px-2.5 py-1.5 text-xs font-semibold text-indigo-600 shadow-2xs dark:bg-slate-800 dark:text-indigo-300">
          Insights <ChevronRight className="h-3.5 w-3.5" />
        </span>
      </button>

      {/* Balances Row: Always visible on desktop or when user tracks income/cards; collapsible on mobile for expense-only users */}
      <div className="space-y-2">
        {!hasRichAccountingData && (
          <button
            type="button"
            onClick={() => setShowBalancesMobile((v) => !v)}
            className="lg:hidden flex w-full items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-600 shadow-xs dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
          >
            <span className="inline-flex items-center gap-2">
              <Wallet className="h-3.5 w-3.5 text-slate-400" />
              {showBalancesMobile
                ? dict.dashboard.hideBalances
                : dict.dashboard.showBalances}
            </span>
            {showBalancesMobile ? (
              <ChevronUp className="h-4 w-4 text-slate-400" />
            ) : (
              <ChevronDown className="h-4 w-4 text-slate-400" />
            )}
          </button>
        )}

        <div
          className={`${
            hasRichAccountingData || showBalancesMobile ? "grid" : "hidden"
          } lg:grid grid-cols-2 lg:grid-cols-4 gap-3`}
        >
          <KpiCard
            title={dict.dashboard.totalIncome}
            subtitle={localizedRange}
            value={formatINR(income)}
            tone="emerald"
            icon={<TrendingUp className="h-4 w-4" />}
          />
          <KpiCard
            title={dict.dashboard.netSavings}
            subtitle={
              income > 0n
                ? fmt(dict.dashboard.savingsRate, {
                    rate: kpis.savingsRatePercent,
                  })
                : dict.dashboard.noIncomeInRange
            }
            value={formatINR(savings, { signed: true })}
            tone={savings >= 0n ? "indigo" : "rose"}
            icon={<PiggyBank className="h-4 w-4" />}
          />
          <KpiCard
            title={dict.dashboard.liquidBalance}
            subtitle={dict.dashboard.banksCashWallets}
            value={formatINR(liquid)}
            tone="slate"
            icon={<Wallet className="h-4 w-4" />}
          />
          <KpiCard
            title={dict.dashboard.creditCardDue}
            subtitle={dict.dashboard.totalCardOutstanding}
            value={formatINR(ccOutstanding)}
            tone={ccOutstanding > 0n ? "amber" : "slate"}
            icon={<CreditCard className="h-4 w-4" />}
          />
        </div>
      </div>

      {/* Primary Daily Content: Recent Expenses + Where Your Money Went side-by-side on desktop, Recent FIRST on mobile */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Recent Expenses (First on mobile!) */}
        <div className="lg:col-span-6 lg:order-2 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              {dict.dashboard.recentTransactions}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate("transactions")}
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
            >
              {dict.dashboard.viewAll} <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
          {recentTransactions.length === 0 ? (
            <div className="py-8 text-center space-y-2.5">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {dict.dashboard.noTransactionsYet}
              </p>
              <button
                type="button"
                onClick={onOpenQuickAdd}
                className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                {dict.dashboard.addFirstExpense}
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {recentTransactions.slice(0, 7).map((t) => {
                const isExpense =
                  t.type === "EXPENSE" || t.type === "CC_PURCHASE";
                const isIncome = t.type === "INCOME" || t.type === "REFUND";
                const isTransfer =
                  t.type === "TRANSFER" || t.type === "CC_REPAYMENT";
                const isEditable =
                  t.type !== "OPENING_BALANCE" && t.type !== "ADJUSTMENT";
                return (
                  <button
                    key={t.id}
                    type="button"
                    disabled={!isEditable}
                    onClick={() => isEditable && onEditTransaction(t)}
                    className="w-full text-left flex items-center justify-between gap-3 py-2.5 px-2 -mx-2 rounded-xl transition hover:bg-slate-50 dark:hover:bg-slate-800/60 disabled:cursor-default disabled:hover:bg-transparent touch-manipulation"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                        style={{
                          backgroundColor: t.category
                            ? `${t.category.color}1F`
                            : "#e2e8f0",
                          color: t.category?.color ?? "#64748b",
                        }}
                      >
                        <CategoryIcon
                          name={t.category?.icon ?? "repeat"}
                          className="h-4 w-4"
                        />
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                          {t.merchant || t.description}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {t.category
                            ? catName(t.category.name)
                            : txnTypeLabel(t.type)}{" "}
                          ·{" "}
                          {formatReadableDate(
                            t.transactionDate,
                            meta.intlLocale
                          )}{" "}
                          · {pmLabel(t.paymentMethod)}
                        </div>
                      </div>
                    </div>
                    <div
                      className={`text-sm font-bold tabular-nums shrink-0 ${
                        isExpense
                          ? "text-rose-600 dark:text-rose-400"
                          : isIncome
                            ? "text-emerald-600 dark:text-emerald-400"
                            : isTransfer
                              ? "text-indigo-600 dark:text-indigo-400"
                              : "text-slate-700 dark:text-slate-300"
                      }`}
                    >
                      {isExpense ? "-" : isIncome ? "+" : ""}
                      {formatINR(BigInt(t.amountPaise))}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Where Your Money Went (Category Bars) */}
        <div className="lg:col-span-6 lg:order-1 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                {dict.dashboard.whereMoneyWent}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {fmt(dict.dashboard.whereMoneyWentSub, {
                  range: localizedRange,
                })}
              </p>
            </div>
          </div>

          {categoryBreakdown.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {fmt(dict.dashboard.noExpensesForRange, {
                  range: localizedRange,
                })}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {categoryBreakdown.map((cat) => (
                <button
                  key={cat.categoryId}
                  type="button"
                  onClick={() => onSelectCategory(cat.categoryId)}
                  className="w-full group rounded-xl p-2 -mx-2 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/60 touch-manipulation"
                >
                  <div className="flex items-center justify-between gap-3 mb-1.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                        style={{
                          backgroundColor: `${cat.color}1F`,
                          color: cat.color,
                        }}
                      >
                        <CategoryIcon name={cat.icon} className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {catName(cat.name)}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {cat.transactionCount}{" "}
                          {cat.transactionCount === 1
                            ? dict.dashboard.entrySingular
                            : dict.dashboard.entryPlural}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <div className="text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                          {formatINR(BigInt(cat.amountPaise))}
                        </div>
                        <div className="text-[11px] font-medium tabular-nums text-slate-500 dark:text-slate-400">
                          {cat.percent}%
                        </div>
                      </div>
                      <ChevronRight className="h-4 w-4 text-slate-300 group-hover:text-slate-500 transition" />
                    </div>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.min(100, cat.percent)}%`,
                        backgroundColor: cat.color,
                      }}
                    />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Collapsible Charts & Trends on Mobile (Always visible on desktop) */}
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => setShowChartsMobile((v) => !v)}
          className="lg:hidden flex w-full items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 shadow-xs dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
        >
          <span className="inline-flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            {showChartsMobile
              ? dict.dashboard.hideCharts
              : dict.dashboard.showCharts}
          </span>
          {showChartsMobile ? (
            <ChevronUp className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          )}
        </button>

        <div className={`${showChartsMobile ? "space-y-5" : "hidden"} lg:block lg:space-y-5`}>
          {/* Donut + Payment Methods + Top Merchants */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-1">
                {dict.dashboard.spendingDistribution}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
                {dict.dashboard.spendingDistributionSub}
              </p>
              {pieData.length === 0 ? (
                <div className="h-48 flex items-center justify-center text-xs text-slate-400">
                  {dict.dashboard.addExpensesForChart}
                </div>
              ) : (
                <div className="h-52">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={pieData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={52}
                        outerRadius={82}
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
              )}
              <div className="mt-2 flex flex-wrap gap-2">
                {pieData.slice(0, 6).map((p) => (
                  <span
                    key={p.name}
                    className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: p.color }}
                    />
                    {p.name} ({p.percent}%)
                  </span>
                ))}
              </div>
            </div>

            <div className="lg:col-span-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
                {dict.dashboard.paymentMethodBreakdown}
              </h2>
              {paymentMethodBreakdown.length === 0 ? (
                <p className="text-xs text-slate-400">
                  {dict.dashboard.noSpendingMethods}
                </p>
              ) : (
                <div className="space-y-2.5">
                  {paymentMethodBreakdown.map((pm) => (
                    <div
                      key={pm.paymentMethod}
                      className="flex items-center justify-between text-xs"
                    >
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {pmLabel(pm.paymentMethod)} ({pm.count})
                      </span>
                      <span className="font-semibold tabular-nums text-slate-900 dark:text-white">
                        {formatINR(BigInt(pm.amountPaise))}{" "}
                        <span className="text-slate-400 font-normal">
                          ({pm.percent}%)
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
                {dict.dashboard.topMerchants}
              </h2>
              {topMerchants.length === 0 ? (
                <p className="text-xs text-slate-400">
                  {dict.dashboard.noMerchants}
                </p>
              ) : (
                <div className="space-y-3">
                  {topMerchants.map((m, idx) => (
                    <div
                      key={m.merchant}
                      className="flex items-center justify-between text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-100 text-[11px] font-bold text-slate-500 dark:bg-slate-800">
                          {idx + 1}
                        </span>
                        <div className="truncate">
                          <span className="font-medium text-slate-800 dark:text-slate-200">
                            {m.merchant}
                          </span>
                          <span className="ml-1.5 text-slate-400">
                            ({m.count}x)
                          </span>
                        </div>
                      </div>
                      <span className="font-semibold tabular-nums text-slate-900 dark:text-white">
                        {formatINR(BigInt(m.amountPaise))}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Trends Row: Daily Spending + 6-Month Income vs Expense */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-1">
                {dict.dashboard.dailySpendingTrend}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                {fmt(dict.dashboard.dailySpendingTrendSub, {
                  range: localizedRange,
                })}
              </p>
              {dailyChartData.length === 0 ? (
                <div className="h-48 flex items-center justify-center text-xs text-slate-400">
                  {dict.dashboard.noDailyTrend}
                </div>
              ) : (
                <div className="h-52">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={dailyChartData}>
                      <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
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
                      <Bar
                        dataKey="expense"
                        name={dict.dashboard.spentLegend}
                        fill="#f43f5e"
                        radius={[6, 6, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-1">
                {dict.dashboard.sixMonthTitle}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                {dict.dashboard.sixMonthSub}
              </p>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthlyChartData}>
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
                    <Bar
                      dataKey="income"
                      name={dict.dashboard.incomeLegend}
                      fill="#10b981"
                      radius={[6, 6, 0, 0]}
                    />
                    <Bar
                      dataKey="expense"
                      name={dict.dashboard.expenseLegend}
                      fill="#6366f1"
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function KpiCard({
  title,
  subtitle,
  value,
  tone,
  icon,
}: {
  title: string;
  subtitle: string;
  value: string;
  tone: "rose" | "emerald" | "indigo" | "amber" | "slate";
  icon: React.ReactNode;
}) {
  const toneClasses = {
    rose: "bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400",
    emerald:
      "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400",
    indigo:
      "bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400",
    amber: "bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400",
    slate: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
  }[tone];

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
          {title}
        </span>
        <span className={`rounded-lg p-1.5 ${toneClasses}`}>{icon}</span>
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
