"use client";

import { useState } from "react";
import { Upload, X, AlertTriangle, CheckCircle2, FileSpreadsheet } from "lucide-react";
import type { AccountDTO, CategoryDTO } from "@/types/finance";
import { useI18n } from "@/lib/i18n";

interface PreviewRow {
  rowIndex: number;
  transactionDate: string;
  description: string;
  merchant: string;
  type: "EXPENSE" | "INCOME" | "CC_PURCHASE";
  amountPaise: string;
  amountFormatted: string;
  paymentMethod: string;
  paymentReference: string;
  suggestedCategoryId: string | null;
  suggestedCategoryName: string;
  isDuplicate: boolean;
  duplicateReason: string | null;
}

const SAMPLE_HDFC_CSV = `Date,Narration,Chq/Ref No,Withdrawal Amt,Deposit Amt
26/12/2026,UPI/BLINKIT/blinkit@icici/Weekly groceries,UTR4361001122,1245.50,
25/12/2026,UPI/SWIGGY/swiggy@axis/Dinner order,UTR4361001199,680.00,
24/12/2026,UPI/INDIANOIL/indianoil@sbi/Petrol refill,UTR4361001255,1500.00,
23/12/2026,UPI/BESCOM/bescom@hdfcbank/Electricity e-Bill,UTR4361001311,2890.00,
21/12/2026,UPI/INDIGO/indigo@axis/Flight ticket BLR-BOM,UTR4361001422,5450.00,
19/12/2026,NEFT/EMPLOYER PAYROLL/Bonus Credit,NEFT88112233,,15000.00`;

export function ImportModal({
  open,
  onClose,
  accounts,
  categories,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  accounts: AccountDTO[];
  categories: CategoryDTO[];
  onImported: () => void;
}) {
  const { dict, fmt, catName, accTypeLabel } = useI18n();
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [categoryOverrides, setCategoryOverrides] = useState<Record<number, string>>({});
  const [detectedInfo, setDetectedInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [resultMsg, setResultMsg] = useState<string | null>(null);

  if (!open) return null;

  const activeAccountId = accountId || accounts[0]?.id || "";

  async function runPreview(csvText: string) {
    setError(null);
    setResultMsg(null);
    setLoading(true);
    try {
      const res = await fetch("/api/v1/import/csv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "preview", accountId: activeAccountId, csvText }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? dict.importModal.failedParse);
        return;
      }
      const parsed: PreviewRow[] = data.rows ?? [];
      setRows(parsed);
      setSelected(new Set(parsed.filter((r) => !r.isDuplicate).map((r) => r.rowIndex)));
      const initCats: Record<number, string> = {};
      for (const r of parsed) {
        if (r.suggestedCategoryId) initCats[r.rowIndex] = r.suggestedCategoryId;
      }
      setCategoryOverrides(initCats);
      setDetectedInfo(
        fmt(dict.importModal.parsedSummary, {
          total: data.totalParsed,
          duplicates: data.duplicateCount,
        })
      );
    } finally {
      setLoading(false);
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") runPreview(reader.result);
    };
    reader.readAsText(file);
  }

  async function handleCommit() {
    const chosen = rows.filter((r) => selected.has(r.rowIndex));
    if (chosen.length === 0) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/import/csv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "commit",
          accountId: activeAccountId,
          rows: chosen.map((r) => ({
            transactionDate: r.transactionDate,
            description: r.description,
            merchant: r.merchant,
            type: r.type,
            amountPaise: r.amountPaise,
            categoryId: categoryOverrides[r.rowIndex] ?? r.suggestedCategoryId,
            paymentMethod: r.paymentMethod,
            paymentReference: r.paymentReference,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? dict.importModal.failedImport);
        return;
      }
      setResultMsg(
        fmt(dict.importModal.importedSuccess, { count: data.importedCount })
      );
      setRows([]);
      setSelected(new Set());
      onImported();
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full max-w-3xl max-h-[90dvh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400">
              <FileSpreadsheet className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {dict.importModal.title}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {dict.importModal.subtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={dict.common.close}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Account selector + Upload */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-5">
              <label className="block text-xs font-medium text-slate-500 mb-1">
                {dict.importModal.targetAccount}
              </label>
              <select
                value={activeAccountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base sm:text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({accTypeLabel(a.accountType)})
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-4">
              <label className="w-full cursor-pointer inline-flex items-center justify-center gap-2 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/50 px-3 py-2.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 dark:border-indigo-700 dark:bg-indigo-950/30 dark:text-indigo-300">
                <Upload className="h-4 w-4" />
                {dict.importModal.chooseCsv}
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
            </div>

            <div className="sm:col-span-3">
              <button
                type="button"
                disabled={loading}
                onClick={() => runPreview(SAMPLE_HDFC_CSV)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {dict.importModal.trySampleHdfc}
              </button>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300">
              {error}
            </div>
          )}

          {resultMsg && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
              <CheckCircle2 className="h-4 w-4" />
              {resultMsg}
            </div>
          )}

          {detectedInfo && rows.length > 0 && (
            <div className="space-y-3">
              <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
                {detectedInfo}
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 dark:bg-slate-950 dark:border-slate-800">
                    <tr>
                      <th className="p-2.5 w-8">{dict.importModal.colUse}</th>
                      <th className="p-2.5">{dict.importModal.colDate}</th>
                      <th className="p-2.5">{dict.importModal.colNarration}</th>
                      <th className="p-2.5">{dict.importModal.colSuggestedCategory}</th>
                      <th className="p-2.5 text-right">{dict.importModal.colAmount}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {rows.map((r) => {
                      const isChecked = selected.has(r.rowIndex);
                      const validCats = categories.filter(
                        (c) => c.type === (r.type === "INCOME" ? "INCOME" : "EXPENSE")
                      );
                      return (
                        <tr
                          key={r.rowIndex}
                          className={
                            r.isDuplicate
                              ? "bg-amber-50/50 dark:bg-amber-950/20"
                              : ""
                          }
                        >
                          <td className="p-2.5">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) => {
                                const next = new Set(selected);
                                if (e.target.checked) next.add(r.rowIndex);
                                else next.delete(r.rowIndex);
                                setSelected(next);
                              }}
                              className="h-4 w-4 accent-indigo-600"
                            />
                          </td>
                          <td className="p-2.5 whitespace-nowrap font-mono">
                            {r.transactionDate}
                          </td>
                          <td className="p-2.5">
                            <div className="font-medium text-slate-900 dark:text-white truncate max-w-[210px]">
                              {r.merchant}
                            </div>
                            <div className="text-[11px] text-slate-400 truncate max-w-[210px]">
                              {r.description}
                            </div>
                            {r.isDuplicate && (
                              <span className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                                <AlertTriangle className="h-3 w-3" /> {r.duplicateReason}
                              </span>
                            )}
                          </td>
                          <td className="p-2.5">
                            <select
                              value={categoryOverrides[r.rowIndex] ?? ""}
                              onChange={(e) =>
                                setCategoryOverrides((prev) => ({
                                  ...prev,
                                  [r.rowIndex]: e.target.value,
                                }))
                              }
                              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                            >
                              {validCats.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {catName(c.name)}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td
                            className={`p-2.5 text-right font-bold tabular-nums whitespace-nowrap ${
                              r.type === "INCOME"
                                ? "text-emerald-600"
                                : "text-rose-600"
                            }`}
                          >
                            {r.type === "INCOME" ? "+" : "-"}
                            {r.amountFormatted}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="border-t border-slate-100 px-5 py-3.5 pb-safe flex items-center justify-end gap-2 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300"
          >
            {dict.common.close}
          </button>
          <button
            type="button"
            disabled={loading || selected.size === 0}
            onClick={handleCommit}
            className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {loading
              ? dict.importModal.importing
              : fmt(dict.importModal.importRowsBtn, { count: selected.size })}
          </button>
        </div>
      </div>
    </div>
  );
}
