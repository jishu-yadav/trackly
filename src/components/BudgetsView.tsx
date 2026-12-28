"use client";

import { useState } from "react";
import { Plus, Trash2, ShieldAlert, CheckCircle2 } from "lucide-react";
import type { AnalyticsDTO, CategoryDTO } from "@/types/finance";
import { formatINR } from "@/lib/money";
import { useI18n } from "@/lib/i18n";

export function BudgetsView({
  budgets,
  categories,
  onRefresh,
}: {
  budgets: AnalyticsDTO["budgets"];
  categories: CategoryDTO[];
  onRefresh: () => void;
}) {
  const { dict, fmt, catName } = useI18n();
  const [showAdd, setShowAdd] = useState(false);
  const [scope, setScope] = useState<"OVERALL" | "CATEGORY">("CATEGORY");
  const [categoryId, setCategoryId] = useState(
    categories.find((c) => c.type === "EXPENSE")?.id ?? ""
  );
  const [name, setName] = useState("");
  const [periodType, setPeriodType] = useState<"MONTHLY" | "WEEKLY">("MONTHLY");
  const [limit, setLimit] = useState("");
  const [saving, setSaving] = useState(false);

  const expenseCategories = categories.filter((c) => c.type === "EXPENSE");

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const cat = expenseCategories.find((c) => c.id === categoryId);
      const budgetName =
        name.trim() ||
        (scope === "OVERALL"
          ? `${dict.budgets.scopeOverall} (${periodType === "MONTHLY" ? dict.budgets.monthly : dict.budgets.weekly})`
          : `${cat ? catName(cat.name) : dict.budgets.category} — ${dict.nav.budgets}`);

      const res = await fetch("/api/v1/budgets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: budgetName,
          scope,
          categoryId: scope === "CATEGORY" ? categoryId : null,
          periodType,
          limit,
        }),
      });
      if (res.ok) {
        setShowAdd(false);
        setName("");
        setLimit("");
        onRefresh();
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    const res = await fetch(`/api/v1/budgets/${id}`, { method: "DELETE" });
    if (res.ok) onRefresh();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            {dict.budgets.title}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {dict.budgets.subtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
        >
          <Plus className="h-4 w-4" /> {dict.budgets.setBudgetBtn}
        </button>
      </div>

      {showAdd && (
        <form
          onSubmit={handleSave}
          className="rounded-2xl border border-indigo-200 bg-white p-5 space-y-4 shadow-xs dark:border-indigo-500/30 dark:bg-slate-900"
        >
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                {dict.budgets.scope}
              </label>
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value as "OVERALL" | "CATEGORY")}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base sm:text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="CATEGORY">{dict.budgets.scopeCategory}</option>
                <option value="OVERALL">{dict.budgets.scopeOverall}</option>
              </select>
            </div>
            {scope === "CATEGORY" && (
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  {dict.budgets.category}
                </label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base sm:text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  {expenseCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {catName(c.name)}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                {dict.budgets.period}
              </label>
              <select
                value={periodType}
                onChange={(e) => setPeriodType(e.target.value as "MONTHLY" | "WEEKLY")}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base sm:text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="MONTHLY">{dict.budgets.monthly}</option>
                <option value="WEEKLY">{dict.budgets.weekly}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                {dict.budgets.limitInr}
              </label>
              <input
                type="text"
                inputMode="decimal"
                required
                value={limit}
                onChange={(e) => setLimit(e.target.value)}
                placeholder={dict.budgets.limitPlaceholder}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base sm:text-sm tabular-nums dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium dark:border-slate-700"
            >
              {dict.common.cancel}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              {dict.budgets.saveBudget}
            </button>
          </div>
        </form>
      )}

      {budgets.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 dark:border-slate-700">
          {dict.budgets.emptyState}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {budgets.map((b) => {
            const spent = BigInt(b.spentPaise);
            const limitAmt = BigInt(b.limitPaise);
            const remaining = BigInt(b.remainingPaise);
            const pct = b.utilizationPercent;

            return (
              <div
                key={b.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-white">
                        {b.name}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-300">
                        {b.periodType === "WEEKLY" ? dict.budgets.weekly : dict.budgets.monthly}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {b.scope === "OVERALL"
                        ? dict.budgets.allExpenseCategories
                        : b.categoryName
                          ? catName(b.categoryName)
                          : ""}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDelete(b.id)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex items-baseline justify-between">
                  <span className="text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                    {formatINR(spent)}{" "}
                    <span className="text-xs font-normal text-slate-400">
                      / {formatINR(limitAmt)}
                    </span>
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-semibold ${
                      pct >= 100
                        ? "text-rose-600"
                        : pct >= 90
                          ? "text-amber-600"
                          : pct >= 75
                            ? "text-amber-500"
                            : "text-emerald-600"
                    }`}
                  >
                    {pct >= 90 ? (
                      <ShieldAlert className="h-3.5 w-3.5" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                    {pct}%
                  </span>
                </div>

                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all ${
                      pct >= 100
                        ? "bg-rose-600"
                        : pct >= 90
                          ? "bg-amber-500"
                          : pct >= 75
                            ? "bg-amber-400"
                            : "bg-emerald-500"
                    }`}
                    style={{ width: `${Math.min(100, pct)}%` }}
                  />
                </div>

                <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {remaining >= 0n
                    ? fmt(dict.budgets.remaining, { amount: formatINR(remaining) })
                    : fmt(dict.budgets.overBudgetBy, { amount: formatINR(-remaining) })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
