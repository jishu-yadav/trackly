"use client";

import { useEffect, useMemo, useState } from "react";
import { X, AlertTriangle, Plus, Camera, Loader2, Sparkles } from "lucide-react";
import type { AccountDTO, CategoryDTO, TransactionDTO } from "@/types/finance";
import { PAYMENT_METHODS } from "@/lib/categories-preset";
import { formatLocalDate } from "@/lib/dates";
import { paiseToDecimalString } from "@/lib/money";
import { useI18n } from "@/lib/i18n";
import { CategoryIcon } from "./CategoryIcon";

type EntryMode = "EXPENSE" | "INCOME" | "TRANSFER" | "CC_REPAYMENT" | "REFUND";

export function QuickAddModal({
  open,
  onClose,
  accounts,
  categories,
  editing,
  initialMode = "EXPENSE",
  initialDestAccountId,
  onSaved,
  onCategoryCreated,
}: {
  open: boolean;
  onClose: () => void;
  accounts: AccountDTO[];
  categories: CategoryDTO[];
  editing?: TransactionDTO | null;
  initialMode?: EntryMode;
  initialDestAccountId?: string;
  onSaved: () => void;
  onCategoryCreated: () => void;
}) {
  const { locale, dict, fmt, catName, pmLabel, accTypeLabel } = useI18n();
  const [mode, setMode] = useState<EntryMode>(initialMode);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(formatLocalDate());
  const [description, setDescription] = useState("");
  const [merchant, setMerchant] = useState("");
  const [categoryId, setCategoryId] = useState<string>("");
  const [sourceAccountId, setSourceAccountId] = useState<string>("");
  const [destinationAccountId, setDestinationAccountId] = useState<string>("");
  const [paymentMethod, setPaymentMethod] = useState("UPI");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [scanningReceipt, setScanningReceipt] = useState(false);
  const [receiptBanner, setReceiptBanner] = useState<string | null>(null);

  // Inline quick category creation
  const [addingCat, setAddingCat] = useState(false);
  const [newCatName, setNewCatName] = useState("");

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === "EXPENSE"),
    [categories]
  );
  const incomeCategories = useMemo(
    () => categories.filter((c) => c.type === "INCOME"),
    [categories]
  );
  const assetAccounts = useMemo(
    () => accounts.filter((a) => a.accountType !== "CREDIT_CARD"),
    [accounts]
  );
  const creditCards = useMemo(
    () => accounts.filter((a) => a.accountType === "CREDIT_CARD"),
    [accounts]
  );

  useEffect(() => {
    if (!open) return;
    setError(null);
    setDuplicateWarning(null);
    setAddingCat(false);
    setNewCatName("");
    setReceiptBanner(null);
    setScanningReceipt(false);

    if (editing) {
      const m: EntryMode =
        editing.type === "CC_PURCHASE"
          ? "EXPENSE"
          : (editing.type as EntryMode);
      setMode(m);
      setAmount(paiseToDecimalString(BigInt(editing.amountPaise)));
      setDate(editing.transactionDate);
      setDescription(editing.description);
      setMerchant(editing.merchant);
      setCategoryId(editing.categoryId ?? "");
      setSourceAccountId(editing.sourceAccountId ?? accounts[0]?.id ?? "");
      setDestinationAccountId(
        editing.destinationAccountId ?? accounts[1]?.id ?? accounts[0]?.id ?? ""
      );
      setPaymentMethod(editing.paymentMethod || "UPI");
      setNotes(editing.notes || "");
    } else {
      setMode(initialMode);
      setAmount("");
      setDate(formatLocalDate());
      setDescription("");
      setMerchant("");
      setNotes("");
      const defaultExpCat = expenseCategories[0]?.id ?? "";
      const defaultIncCat = incomeCategories[0]?.id ?? "";
      setCategoryId(initialMode === "INCOME" ? defaultIncCat : defaultExpCat);
      setSourceAccountId(assetAccounts[0]?.id ?? accounts[0]?.id ?? "");
      if (initialMode === "CC_REPAYMENT") {
        setDestinationAccountId(
          initialDestAccountId ?? creditCards[0]?.id ?? ""
        );
        setPaymentMethod("NET_BANKING");
      } else {
        setDestinationAccountId(
          initialDestAccountId ?? assetAccounts[1]?.id ?? assetAccounts[0]?.id ?? ""
        );
        setPaymentMethod("UPI");
      }
    }
  }, [
    open,
    editing,
    initialMode,
    initialDestAccountId,
    accounts,
    assetAccounts,
    creditCards,
    expenseCategories,
    incomeCategories,
  ]);

  if (!open) return null;

  function switchMode(next: EntryMode) {
    setMode(next);
    setError(null);
    setDuplicateWarning(null);
    if (next === "INCOME") {
      setCategoryId(incomeCategories[0]?.id ?? "");
      setDestinationAccountId(assetAccounts[0]?.id ?? accounts[0]?.id ?? "");
    } else if (next === "EXPENSE" || next === "REFUND") {
      setCategoryId(expenseCategories[0]?.id ?? "");
      if (next === "REFUND") {
        setDestinationAccountId(accounts[0]?.id ?? "");
      }
    } else if (next === "CC_REPAYMENT") {
      setSourceAccountId(assetAccounts[0]?.id ?? "");
      setDestinationAccountId(creditCards[0]?.id ?? "");
      setPaymentMethod("NET_BANKING");
    } else if (next === "TRANSFER") {
      setSourceAccountId(assetAccounts[0]?.id ?? "");
      setDestinationAccountId(assetAccounts[1]?.id ?? assetAccounts[0]?.id ?? "");
      setPaymentMethod("IMPS");
    }
  }

  function handleSourceChange(accId: string) {
    setSourceAccountId(accId);
    const acc = accounts.find((a) => a.id === accId);
    if (!acc) return;
    if (acc.accountType === "CREDIT_CARD") setPaymentMethod("CREDIT_CARD");
    else if (acc.accountType === "CASH") setPaymentMethod("CASH");
    else if (paymentMethod === "CREDIT_CARD" || paymentMethod === "CASH") {
      setPaymentMethod("UPI");
    }
  }

  async function handleReceiptPrefill(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    setReceiptBanner(null);
    if (file.size > 6 * 1024 * 1024) {
      setError(dict.quickAdd.receiptTooLarge);
      return;
    }
    setScanningReceipt(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("mode", "prefill");
      formData.append("locale", locale);

      const res = await fetch("/api/v1/ai/receipt", {
        method: "POST",
        body: formData,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? dict.quickAdd.receiptScanFailed);
        return;
      }
      const p = data.prefill;
      if (!p) {
        setError(dict.quickAdd.receiptScanFailed);
        return;
      }
      setMode("EXPENSE");
      if (p.amount) setAmount(p.amount);
      if (p.transactionDate) setDate(p.transactionDate);
      if (p.merchant) setMerchant(p.merchant);
      if (p.description) setDescription(p.description);
      if (p.categoryId) setCategoryId(p.categoryId);
      if (p.sourceAccountId) setSourceAccountId(p.sourceAccountId);
      if (p.paymentMethod) setPaymentMethod(p.paymentMethod);
      if (p.notes) setNotes(p.notes);

      if (p.warning) {
        setError(p.warning);
      } else {
        setReceiptBanner(
          fmt(dict.quickAdd.receiptScannedBanner, { confidence: p.confidence })
        );
      }
    } catch {
      setError(dict.quickAdd.receiptScanFailed);
    } finally {
      setScanningReceipt(false);
    }
  }

  async function handleQuickCreateCategory() {
    if (!newCatName.trim()) return;
    const catType = mode === "INCOME" ? "INCOME" : "EXPENSE";
    const res = await fetch("/api/v1/categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newCatName.trim(),
        type: catType,
        icon: "tag",
        color: "#6366f1",
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? dict.quickAdd.failedCategory);
      return;
    }
    setCategoryId(data.category.id);
    setNewCatName("");
    setAddingCat(false);
    onCategoryCreated();
  }

  async function submit(forceDuplicate = false) {
    setError(null);
    setSaving(true);
    try {
      const selectedCat = categories.find((c) => c.id === categoryId);
      const fallbackDesc =
        description.trim() ||
        merchant.trim() ||
        (mode === "TRANSFER"
          ? "Account Transfer"
          : mode === "CC_REPAYMENT"
            ? "Credit Card Bill Payment"
            : selectedCat?.name ?? "Transaction");

      const payload: Record<string, unknown> = {
        type: mode,
        transactionDate: date,
        amount,
        description: fallbackDesc,
        merchant: merchant.trim(),
        paymentMethod,
        notes: notes.trim(),
        forceDuplicate,
      };

      if (mode === "EXPENSE") {
        payload.categoryId = categoryId;
        payload.sourceAccountId = sourceAccountId;
      } else if (mode === "INCOME") {
        payload.categoryId = categoryId;
        payload.destinationAccountId = destinationAccountId;
      } else if (mode === "REFUND") {
        payload.categoryId = categoryId;
        payload.destinationAccountId = destinationAccountId;
      } else if (mode === "TRANSFER" || mode === "CC_REPAYMENT") {
        payload.sourceAccountId = sourceAccountId;
        payload.destinationAccountId = destinationAccountId;
      }

      const url = editing
        ? `/api/v1/transactions/${editing.id}`
        : "/api/v1/transactions";
      const res = await fetch(url, {
        method: editing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (res.status === 409 && data.warning === "POSSIBLE_DUPLICATE") {
        setDuplicateWarning(data.error);
        return;
      }

      if (!res.ok) {
        setError(data.error ?? dict.quickAdd.couldNotSave);
        return;
      }

      onSaved();
      onClose();
    } catch {
      setError(dict.quickAdd.networkSaveError);
    } finally {
      setSaving(false);
    }
  }

  const visibleCategories =
    mode === "INCOME" ? incomeCategories : expenseCategories;

  const yesterday = (() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return formatLocalDate(d);
  })();

  const modeTabs: Array<{ id: EntryMode; label: string }> = [
    { id: "EXPENSE", label: dict.quickAdd.modeExpense },
    { id: "INCOME", label: dict.quickAdd.modeIncome },
    { id: "TRANSFER", label: dict.quickAdd.modeTransfer },
    { id: "CC_REPAYMENT", label: dict.quickAdd.modePayCard },
    { id: "REFUND", label: dict.quickAdd.modeRefund },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full max-w-xl max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between border-b border-slate-100 bg-white/95 px-5 py-3.5 rounded-t-3xl sm:rounded-t-2xl dark:border-slate-800 dark:bg-slate-900/95">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              {editing ? dict.quickAdd.editTitle : dict.quickAdd.addTitle}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {dict.quickAdd.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={dict.common.close}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit(false);
          }}
          className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 sm:space-y-5"
        >
          {/* v2.0 AI Smart Receipt Scanner Shortcut (for new expenses) */}
          {!editing && (
            <div className="space-y-2">
              <label className="flex w-full cursor-pointer items-center gap-3 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/70 px-3.5 py-2.5 transition hover:bg-indigo-100/70 dark:border-indigo-500/40 dark:bg-indigo-950/40 dark:hover:bg-indigo-950/60">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white">
                  {scanningReceipt ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Camera className="h-4 w-4" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-indigo-950 dark:text-indigo-100">
                    {scanningReceipt
                      ? dict.quickAdd.scanningReceipt
                      : dict.quickAdd.scanReceiptCta}
                  </div>
                  <div className="text-[11px] text-indigo-700/80 dark:text-indigo-300/80 truncate">
                    {dict.quickAdd.scanReceiptSub}
                  </div>
                </div>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/*"
                  disabled={scanningReceipt}
                  onChange={handleReceiptPrefill}
                  className="hidden"
                />
              </label>

              {receiptBanner && (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
                  <Sparkles className="h-3.5 w-3.5 shrink-0" />
                  <span>{receiptBanner}</span>
                </div>
              )}
            </div>
          )}

          {/* Mode Switcher */}
          <div className="grid grid-cols-5 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            {modeTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => switchMode(tab.id)}
                className={`rounded-lg py-2 px-1 text-[11px] sm:text-xs font-semibold transition truncate ${
                  mode === tab.id
                    ? tab.id === "EXPENSE"
                      ? "bg-rose-600 text-white shadow-xs"
                      : tab.id === "INCOME"
                        ? "bg-emerald-600 text-white shadow-xs"
                        : "bg-indigo-600 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Amount + Date Row */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-7">
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                {dict.quickAdd.amountInr}
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-lg font-bold text-slate-400">
                  ₹
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  autoFocus
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-9 pr-4 py-3 text-xl font-bold tabular-nums text-slate-900 outline-none focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
            </div>
            <div className="sm:col-span-5">
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {dict.quickAdd.date}
                </label>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setDate(formatLocalDate())}
                    className="text-[11px] font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                  >
                    {dict.common.today}
                  </button>
                  <span className="text-slate-300">·</span>
                  <button
                    type="button"
                    onClick={() => setDate(yesterday)}
                    className="text-[11px] font-medium text-slate-500 hover:underline dark:text-slate-400"
                  >
                    {dict.common.yesterday}
                  </button>
                </div>
              </div>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-base sm:text-sm font-medium text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
          </div>

          {/* Visual Category Grid */}
          {(mode === "EXPENSE" || mode === "INCOME" || mode === "REFUND") && (
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {dict.quickAdd.category}
                </label>
                <button
                  type="button"
                  onClick={() => setAddingCat((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {dict.quickAdd.customCategory}
                </button>
              </div>

              {addingCat && (
                <div className="mb-3 flex gap-2">
                  <input
                    type="text"
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    placeholder={dict.quickAdd.customCategoryPlaceholder}
                    className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-base sm:text-xs outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                  />
                  <button
                    type="button"
                    onClick={handleQuickCreateCategory}
                    className="rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
                  >
                    {dict.common.add}
                  </button>
                </div>
              )}

              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-48 overflow-y-auto pr-1">
                {visibleCategories.map((cat) => {
                  const selected = categoryId === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategoryId(cat.id)}
                      className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border p-2.5 text-center transition ${
                        selected
                          ? "border-indigo-600 bg-indigo-50/80 ring-2 ring-indigo-500/20 dark:border-indigo-400 dark:bg-indigo-950/60"
                          : "border-slate-200 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60"
                      }`}
                    >
                      <span
                        className="flex h-7 w-7 items-center justify-center rounded-lg"
                        style={{
                          backgroundColor: `${cat.color}1F`,
                          color: cat.color,
                        }}
                      >
                        <CategoryIcon name={cat.icon} className="h-4 w-4" />
                      </span>
                      <span className="text-[11px] font-medium leading-tight text-slate-800 dark:text-slate-200 line-clamp-2">
                        {catName(cat.name)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Accounts */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(mode === "EXPENSE" ||
              mode === "TRANSFER" ||
              mode === "CC_REPAYMENT") && (
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  {mode === "EXPENSE"
                    ? dict.quickAdd.paidFromAccount
                    : dict.quickAdd.fromAccount}
                </label>
                <select
                  value={sourceAccountId}
                  onChange={(e) => handleSourceChange(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-base sm:text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                >
                  {(mode === "CC_REPAYMENT" ? assetAccounts : accounts).map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({accTypeLabel(a.accountType)})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {(mode === "INCOME" ||
              mode === "TRANSFER" ||
              mode === "CC_REPAYMENT" ||
              mode === "REFUND") && (
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  {mode === "CC_REPAYMENT"
                    ? dict.quickAdd.creditCardToPay
                    : mode === "REFUND"
                      ? dict.quickAdd.refundCreditedTo
                      : dict.quickAdd.toAccount}
                </label>
                <select
                  value={destinationAccountId}
                  onChange={(e) => setDestinationAccountId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-base sm:text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                >
                  {(mode === "CC_REPAYMENT" ? creditCards : accounts).map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({accTypeLabel(a.accountType)})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                {dict.quickAdd.paymentMethod}
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-base sm:text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
              >
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm.value} value={pm.value}>
                    {pmLabel(pm.value)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Merchant & Description */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                {dict.quickAdd.merchantLabel}
              </label>
              <input
                type="text"
                value={merchant}
                onChange={(e) => setMerchant(e.target.value)}
                placeholder={dict.quickAdd.merchantPlaceholder}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-base sm:text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                {dict.quickAdd.descriptionLabel}
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={dict.quickAdd.descriptionPlaceholder}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-base sm:text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              {dict.quickAdd.notesLabel}
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={dict.quickAdd.notesPlaceholder}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base sm:text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          {mode === "CC_REPAYMENT" && (
            <div className="rounded-xl bg-indigo-50 px-3.5 py-2.5 text-xs text-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-200">
              {dict.quickAdd.ccRepaymentHint}
            </div>
          )}

          {mode === "TRANSFER" && (
            <div className="rounded-xl bg-slate-100 px-3.5 py-2.5 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {dict.quickAdd.transferHint}
            </div>
          )}

          {duplicateWarning && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 space-y-2 dark:border-amber-700 dark:bg-amber-950/40">
              <div className="flex items-start gap-2 text-xs font-medium text-amber-900 dark:text-amber-200">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
                <span>{duplicateWarning}</span>
              </div>
              <button
                type="button"
                onClick={() => submit(true)}
                disabled={saving}
                className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
              >
                {dict.quickAdd.saveAnyway}
              </button>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300">
              {error}
            </div>
          )}

          <div className="sticky bottom-0 -mx-4 sm:-mx-5 px-4 sm:px-5 pt-3 pb-safe bg-white border-t border-slate-100 flex items-center justify-end gap-2 dark:bg-slate-900 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {dict.common.cancel}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 sm:flex-none rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500 disabled:opacity-50"
            >
              {saving
                ? dict.common.saving
                : editing
                  ? dict.quickAdd.updateEntry
                  : dict.quickAdd.saveTransaction}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
