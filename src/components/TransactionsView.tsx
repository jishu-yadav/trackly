"use client";

import { useState } from "react";
import {
  Search,
  Download,
  Upload,
  Pencil,
  Trash2,
  Filter,
  X,
  SlidersHorizontal,
} from "lucide-react";
import type { AccountDTO, CategoryDTO, TransactionDTO } from "@/types/finance";
import { PAYMENT_METHODS } from "@/lib/categories-preset";
import { formatINR } from "@/lib/money";
import { formatReadableDate } from "@/lib/dates";
import { useI18n } from "@/lib/i18n";
import { CategoryIcon } from "./CategoryIcon";
import { ImportModal } from "./ImportModal";

export function TransactionsView({
  transactions,
  categories,
  accounts,
  selectedCategoryId,
  onClearCategoryFilter,
  range,
  onEdit,
  onDeleted,
}: {
  transactions: TransactionDTO[];
  categories: CategoryDTO[];
  accounts: AccountDTO[];
  selectedCategoryId: string;
  onClearCategoryFilter: () => void;
  range: { startDate: string; endDate: string };
  onEdit: (t: TransactionDTO) => void;
  onDeleted: () => void;
}) {
  const { dict, meta, fmt, catName, pmLabel, txnTypeLabel } = useI18n();
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState(selectedCategoryId);
  const [accFilter, setAccFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [pmFilter, setPmFilter] = useState("ALL");
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const activeCategoryFilter = selectedCategoryId || catFilter;
  const activeFilterCount = [
    activeCategoryFilter,
    accFilter,
    typeFilter !== "ALL" ? typeFilter : "",
    pmFilter !== "ALL" ? pmFilter : "",
  ].filter(Boolean).length;

  const filtered = transactions.filter((t) => {
    if (activeCategoryFilter && t.categoryId !== activeCategoryFilter) return false;
    if (
      accFilter &&
      t.sourceAccountId !== accFilter &&
      t.destinationAccountId !== accFilter
    ) {
      return false;
    }
    if (typeFilter !== "ALL") {
      if (typeFilter === "ALL_SPEND") {
        if (t.type !== "EXPENSE" && t.type !== "CC_PURCHASE") return false;
      } else if (t.type !== typeFilter) {
        return false;
      }
    }
    if (pmFilter !== "ALL" && t.paymentMethod !== pmFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const localizedCat = t.category ? catName(t.category.name) : "";
      const hay =
        `${t.description} ${t.merchant} ${t.notes} ${t.category?.name ?? ""} ${localizedCat}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const filteredTotalSpend = filtered.reduce((acc, t) => {
    if (t.type === "EXPENSE" || t.type === "CC_PURCHASE") {
      return acc + BigInt(t.amountPaise);
    }
    if (t.type === "REFUND") {
      return acc - BigInt(t.amountPaise);
    }
    return acc;
  }, 0n);

  async function handleVoid(id: string) {
    if (!confirm(dict.transactions.voidConfirm)) {
      return;
    }
    setDeletingId(id);
    try {
      const res = await fetch(`/api/v1/transactions/${id}`, { method: "DELETE" });
      if (res.ok) onDeleted();
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-4">
      {/* Search + Collapsible Mobile Filter Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4 shadow-xs space-y-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={dict.transactions.searchPlaceholder}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-base sm:text-sm outline-none focus:border-indigo-500 focus:bg-white dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowMobileFilters((v) => !v)}
            className="md:hidden inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            {dict.transactions.filter}
            {activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
          </button>

          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-2.5 sm:py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300"
          >
            <Upload className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{dict.transactions.importCsv}</span>
            <span className="sm:hidden">{dict.transactions.importShort}</span>
          </button>

          <a
            href={`/api/v1/export/csv?startDate=${range.startDate}&endDate=${range.endDate}`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 sm:py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{dict.transactions.exportCsv}</span>
            <span className="sm:hidden">{dict.transactions.exportShort}</span>
          </a>
        </div>

        {/* Filter Selects */}
        <div
          className={`${
            showMobileFilters ? "grid" : "hidden"
          } md:flex md:flex-wrap grid-cols-2 gap-2`}
        >
          <select
            value={activeCategoryFilter}
            onChange={(e) => {
              onClearCategoryFilter();
              setCatFilter(e.target.value);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-base sm:text-xs font-medium dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="">{dict.transactions.allCategories}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {catName(c.name)} ({c.type === "INCOME" ? dict.categories.income : dict.categories.expense})
              </option>
            ))}
          </select>

          <select
            value={accFilter}
            onChange={(e) => setAccFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-base sm:text-xs font-medium dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="">{dict.transactions.allAccounts}</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-base sm:text-xs font-medium dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="ALL">{dict.transactions.allTypes}</option>
            <option value="ALL_SPEND">{dict.transactions.expensesOnly}</option>
            <option value="INCOME">{dict.transactions.income}</option>
            <option value="TRANSFER">{dict.transactions.transfers}</option>
            <option value="CC_REPAYMENT">{dict.transactions.cardRepayments}</option>
            <option value="REFUND">{dict.transactions.refunds}</option>
          </select>

          <select
            value={pmFilter}
            onChange={(e) => setPmFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-base sm:text-xs font-medium dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="ALL">{dict.transactions.allMethods}</option>
            {PAYMENT_METHODS.map((pm) => (
              <option key={pm.value} value={pm.value}>
                {pmLabel(pm.value)}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-1.5">
            <Filter className="h-3.5 w-3.5 shrink-0" />
            <span>
              <strong className="text-slate-800 dark:text-slate-200">
                {fmt(dict.transactions.entriesCount, { count: filtered.length })}
              </strong>{" "}
              · {dict.transactions.spendLabel}{" "}
              <strong className="tabular-nums text-rose-600 dark:text-rose-400">
                {formatINR(filteredTotalSpend > 0n ? filteredTotalSpend : 0n)}
              </strong>
            </span>
          </div>
          {(activeCategoryFilter || accFilter || typeFilter !== "ALL" || pmFilter !== "ALL" || search) && (
            <button
              type="button"
              onClick={() => {
                onClearCategoryFilter();
                setCatFilter("");
                setAccFilter("");
                setTypeFilter("ALL");
                setPmFilter("ALL");
                setSearch("");
              }}
              className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:underline dark:text-indigo-400"
            >
              <X className="h-3 w-3" /> {dict.common.reset}
            </button>
          )}
        </div>
      </div>

      {/* Empty State */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          {dict.transactions.noMatches}
        </div>
      ) : (
        <>
          {/* Mobile Card List */}
          <div className="md:hidden space-y-2.5">
            {filtered.map((t) => {
              const isExpense = t.type === "EXPENSE" || t.type === "CC_PURCHASE";
              const isIncome = t.type === "INCOME" || t.type === "REFUND";
              const isEditable =
                t.type !== "OPENING_BALANCE" && t.type !== "ADJUSTMENT";

              return (
                <div
                  key={t.id}
                  className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <span
                        className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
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
                        <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {t.merchant || t.description}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {t.category ? catName(t.category.name) : txnTypeLabel(t.type)} ·{" "}
                          {formatReadableDate(t.transactionDate, meta.intlLocale)}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            {pmLabel(t.paymentMethod)}
                          </span>
                          {isExpense && t.spendingNature && (
                            <span
                              title={t.classificationReason ?? undefined}
                              className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                                t.spendingNature === "DISCRETIONARY"
                                  ? "bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300"
                                  : t.spendingNature === "MIXED"
                                    ? "bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300"
                                    : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300"
                              }`}
                            >
                              {t.spendingNature === "DISCRETIONARY"
                                ? "Discretionary"
                                : t.spendingNature === "MIXED"
                                  ? "Mixed"
                                  : "Essential"}
                            </span>
                          )}
                          <span className="truncate">
                            {t.sourceAccount && t.destinationAccount
                              ? `${t.sourceAccount.name} → ${t.destinationAccount.name}`
                              : t.sourceAccount?.name ?? t.destinationAccount?.name}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-2 shrink-0">
                      <div
                        className={`text-sm font-bold tabular-nums ${
                          isExpense
                            ? "text-rose-600 dark:text-rose-400"
                            : isIncome
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-indigo-600 dark:text-indigo-400"
                        }`}
                      >
                        {isExpense ? "-" : isIncome ? "+" : ""}
                        {formatINR(BigInt(t.amountPaise))}
                      </div>
                      {isEditable && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onEdit(t)}
                            aria-label={dict.transactions.editAria}
                            className="rounded-lg bg-slate-100 p-1.5 text-slate-600 active:scale-95 dark:bg-slate-800 dark:text-slate-300"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={deletingId === t.id}
                            onClick={() => handleVoid(t.id)}
                            aria-label={dict.transactions.deleteAria}
                            className="rounded-lg bg-rose-50 p-1.5 text-rose-600 active:scale-95 dark:bg-rose-950/60 dark:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Ledger Table */}
          <div className="hidden md:block overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3">{dict.transactions.colDate}</th>
                    <th className="px-4 py-3">{dict.transactions.colCategoryDetails}</th>
                    <th className="px-4 py-3">{dict.transactions.colAccountFlow}</th>
                    <th className="px-4 py-3">{dict.transactions.colMethod}</th>
                    <th className="px-4 py-3 text-right">{dict.transactions.colAmount}</th>
                    <th className="px-4 py-3 text-right">{dict.transactions.colActions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filtered.map((t) => {
                    const isExpense = t.type === "EXPENSE" || t.type === "CC_PURCHASE";
                    const isIncome = t.type === "INCOME" || t.type === "REFUND";
                    const isEditable =
                      t.type !== "OPENING_BALANCE" && t.type !== "ADJUSTMENT";

                    return (
                      <tr
                        key={t.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                      >
                        <td className="whitespace-nowrap px-4 py-3 text-xs font-medium text-slate-600 dark:text-slate-400">
                          {formatReadableDate(t.transactionDate, meta.intlLocale)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            <span
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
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
                              <div className="font-semibold text-slate-900 dark:text-white truncate max-w-[240px]">
                                {t.merchant ? `${t.merchant} — ${t.description}` : t.description}
                              </div>
                              <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                                <span>
                                  {t.category ? catName(t.category.name) : txnTypeLabel(t.type)}
                                </span>
                                {t.type === "CC_REPAYMENT" && (
                                  <span className="rounded bg-indigo-100 px-1.5 py-0.2 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                                    {dict.transactions.badgeLiabilitySettlement}
                                  </span>
                                )}
                                {t.type === "TRANSFER" && (
                                  <span className="rounded bg-slate-100 px-1.5 py-0.2 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                    {dict.transactions.badgeSelfTransfer}
                                  </span>
                                )}
                                {t.type === "REFUND" && (
                                  <span className="rounded bg-emerald-100 px-1.5 py-0.2 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                                    {dict.transactions.badgeRefund}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {t.sourceAccount && t.destinationAccount
                            ? `${t.sourceAccount.name} → ${t.destinationAccount.name}`
                            : t.sourceAccount?.name ?? t.destinationAccount?.name ?? "—"}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            {pmLabel(t.paymentMethod)}
                          </span>
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-bold tabular-nums whitespace-nowrap ${
                            isExpense
                              ? "text-rose-600 dark:text-rose-400"
                              : isIncome
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-indigo-600 dark:text-indigo-400"
                          }`}
                        >
                          {isExpense ? "-" : isIncome ? "+" : ""}
                          {formatINR(BigInt(t.amountPaise))}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {isEditable && (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onEdit(t)}
                                title={dict.common.edit}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={deletingId === t.id}
                                onClick={() => handleVoid(t.id)}
                                title={dict.transactions.voidTooltip}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
      <ImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        accounts={accounts}
        categories={categories}
        onImported={onDeleted}
      />
    </div>
  );
}
