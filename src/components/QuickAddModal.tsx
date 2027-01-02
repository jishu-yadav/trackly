"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  X,
  AlertTriangle,
  Plus,
  Camera,
  Upload,
  Loader2,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Smartphone,
  Banknote,
  CreditCard,
} from "lucide-react";
import type { AccountDTO, CategoryDTO, TransactionDTO } from "@/types/finance";
import { PAYMENT_METHODS } from "@/lib/categories-preset";
import { formatLocalDate } from "@/lib/dates";
import { formatINR, paiseToDecimalString, parseRupeesToPaise } from "@/lib/money";
import {
  getSpendingCategoryMeta,
  localizeSpendingCategory,
  type ItemSpendingNature,
  type SpendingCategoryCode,
  type SpendingNature,
} from "@/lib/spending-categories";
import { useI18n } from "@/lib/i18n";
import { CategoryIcon } from "./CategoryIcon";
import { CameraCaptureModal } from "./CameraCaptureModal";

type EntryMode = "EXPENSE" | "INCOME" | "TRANSFER" | "CC_REPAYMENT" | "REFUND";

export interface SavedTransactionToastInfo {
  amountFormatted: string;
  label: string;
  transactionDate: string;
}

export function QuickAddModal({
  open,
  onClose,
  accounts,
  categories,
  editing,
  initialMode = "EXPENSE",
  initialDestAccountId,
  autoTriggerScan = false,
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
  autoTriggerScan?: boolean;
  onSaved: (info?: SavedTransactionToastInfo) => void;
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
  const [cameraOpen, setCameraOpen] = useState(false);
  const [scannedLineItems, setScannedLineItems] = useState<
    Array<{
      name: string;
      quantity?: number;
      amount?: number;
      spendingNature: ItemSpendingNature;
      discretionaryCategory: SpendingCategoryCode;
      reason?: string;
    }>
  >([]);
  const [scannedClassification, setScannedClassification] = useState<{
    spendingNature: SpendingNature;
    discretionaryCategory: SpendingCategoryCode;
    discretionaryPaise: string;
    classificationReason: string;
    confidence: "HIGH" | "MEDIUM" | "LOW";
  } | null>(null);

  // Progressive disclosure for normal mobile users
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [showAllCategories, setShowAllCategories] = useState(false);

  // Inline quick category creation
  const [addingCat, setAddingCat] = useState(false);
  const [newCatName, setNewCatName] = useState("");

  const receiptInputRef = useRef<HTMLInputElement>(null);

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
  const bankAccounts = useMemo(
    () =>
      accounts.filter(
        (a) => a.accountType !== "CREDIT_CARD" && a.accountType !== "CASH"
      ),
    [accounts]
  );
  const cashAccounts = useMemo(
    () => accounts.filter((a) => a.accountType === "CASH"),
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
    setCameraOpen(false);
    setScannedLineItems([]);
    setScannedClassification(null);
    setShowAllCategories(false);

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
      setShowMoreOptions(true);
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
      setSourceAccountId(
        bankAccounts[0]?.id ?? assetAccounts[0]?.id ?? accounts[0]?.id ?? ""
      );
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
      setShowMoreOptions(initialMode !== "EXPENSE");
    }
  }, [
    open,
    editing,
    initialMode,
    initialDestAccountId,
    accounts,
    assetAccounts,
    bankAccounts,
    creditCards,
    expenseCategories,
    incomeCategories,
  ]);

  // Auto-open camera/gallery is replaced by prominent Take Photo + Upload Bill choices at top of modal
  useEffect(() => {
    if (open && autoTriggerScan && !editing) {
      // No-op: user chooses Take Photo (Camera) or Upload Bill right at the top
    }
  }, [open, autoTriggerScan, editing]);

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

  function handleQuickPayMethod(kind: "UPI" | "CASH" | "CARD") {
    if (kind === "UPI") {
      setPaymentMethod("UPI");
      const target = bankAccounts[0] ?? assetAccounts[0] ?? accounts[0];
      if (target) setSourceAccountId(target.id);
    } else if (kind === "CASH") {
      setPaymentMethod("CASH");
      const target = cashAccounts[0] ?? assetAccounts[0] ?? accounts[0];
      if (target) setSourceAccountId(target.id);
    } else {
      if (creditCards[0]) {
        setPaymentMethod("CREDIT_CARD");
        setSourceAccountId(creditCards[0].id);
      } else {
        setPaymentMethod("DEBIT_CARD");
        const target = bankAccounts[0] ?? assetAccounts[0] ?? accounts[0];
        if (target) setSourceAccountId(target.id);
      }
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

  async function processReceiptFile(file: File) {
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
      else if (p.merchant) setDescription(p.merchant);
      if (p.categoryId) {
        setCategoryId(p.categoryId);
        const idx = expenseCategories.findIndex((c) => c.id === p.categoryId);
        if (idx >= 8) setShowAllCategories(true);
      }
      if (p.sourceAccountId) setSourceAccountId(p.sourceAccountId);
      if (p.paymentMethod) setPaymentMethod(p.paymentMethod);
      if (p.notes) setNotes(p.notes);

      if (Array.isArray(p.lineItems) && p.lineItems.length > 0) {
        setScannedLineItems(
          p.lineItems.map(
            (li: {
              name: string;
              quantity?: number;
              amount?: number;
              spendingNature?: ItemSpendingNature;
              discretionaryCategory?: SpendingCategoryCode;
              reason?: string;
            }) => ({
              name: li.name,
              quantity: li.quantity ?? 1,
              amount: li.amount,
              spendingNature: li.spendingNature ?? "ESSENTIAL",
              discretionaryCategory: li.discretionaryCategory ?? "OTHER_ESSENTIAL",
              reason: li.reason,
            })
          )
        );
      } else {
        setScannedLineItems([]);
      }

      if (p.spendingNature && p.discretionaryCategory) {
        setScannedClassification({
          spendingNature: p.spendingNature,
          discretionaryCategory: p.discretionaryCategory,
          discretionaryPaise: p.discretionaryPaise ?? "0",
          classificationReason: p.classificationReason ?? "",
          confidence: p.confidence ?? "MEDIUM",
        });
      }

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

  async function handleReceiptPrefill(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    await processReceiptFile(file);
  }

  function toggleScannedItemNature(idx: number) {
    setScannedLineItems((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const nextNature: ItemSpendingNature =
          item.spendingNature === "DISCRETIONARY" ? "ESSENTIAL" : "DISCRETIONARY";
        return {
          ...item,
          spendingNature: nextNature,
          discretionaryCategory:
            nextNature === "DISCRETIONARY"
              ? "OTHER_DISCRETIONARY"
              : "GROCERIES_ESSENTIALS",
          reason: "Adjusted by you",
        };
      })
    );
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
    setShowAllCategories(true);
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
        if (scannedLineItems.length > 0) {
          payload.lineItems = scannedLineItems;
          payload.classificationSource = "AI_RECEIPT";
        } else if (scannedClassification) {
          payload.spendingNature = scannedClassification.spendingNature;
          payload.discretionaryCategory = scannedClassification.discretionaryCategory;
          payload.discretionaryPaise = scannedClassification.discretionaryPaise;
          payload.classificationSource = "AI_RECEIPT";
          payload.classificationReason = scannedClassification.classificationReason;
          payload.classificationConfidence = scannedClassification.confidence;
        }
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

      let amountFormatted = `₹${amount}`;
      try {
        amountFormatted = formatINR(parseRupeesToPaise(amount));
      } catch {
        // fall back to raw string
      }

      const label = selectedCat
        ? catName(selectedCat.name)
        : fallbackDesc;

      onSaved({
        amountFormatted,
        label,
        transactionDate: date,
      });
      onClose();
    } catch {
      setError(dict.quickAdd.networkSaveError);
    } finally {
      setSaving(false);
    }
  }

  const allCategoriesForMode =
    mode === "INCOME" ? incomeCategories : expenseCategories;

  const selectedCatIdx = allCategoriesForMode.findIndex(
    (c) => c.id === categoryId
  );
  const expandCats = showAllCategories || selectedCatIdx >= 8;
  const visibleCategories = expandCats
    ? allCategoriesForMode
    : allCategoriesForMode.slice(0, 8);

  const todayStr = formatLocalDate();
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

  const isQuickUpi = paymentMethod === "UPI";
  const isQuickCash = paymentMethod === "CASH";
  const isQuickCard =
    paymentMethod === "CREDIT_CARD" || paymentMethod === "DEBIT_CARD";

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full max-w-lg max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between border-b border-slate-100 bg-white/95 px-5 py-3 rounded-t-3xl sm:rounded-t-2xl dark:border-slate-800 dark:bg-slate-900/95">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            {editing
              ? dict.quickAdd.editTitle
              : mode === "EXPENSE"
                ? dict.nav.addExpense
                : dict.quickAdd.addTitle}
          </h2>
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
          className="flex-1 overflow-y-auto px-4 sm:px-5 pt-4 pb-2 space-y-4"
        >
          {/* 1-Tap AI Receipt Scanner: Camera Capture + File Upload */}
          {!editing && (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={scanningReceipt}
                  onClick={() => setCameraOpen(true)}
                  className="flex items-center gap-2.5 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/70 px-3 py-2.5 text-left transition hover:bg-indigo-100/70 active:scale-[0.99] disabled:opacity-60 dark:border-indigo-500/40 dark:bg-indigo-950/40 dark:hover:bg-indigo-950/60"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white">
                    {scanningReceipt ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Camera className="h-4 w-4" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-indigo-950 dark:text-indigo-100 truncate">
                      {scanningReceipt ? dict.quickAdd.scanningReceipt : "Take Photo"}
                    </div>
                    <div className="text-[10px] text-indigo-700/80 dark:text-indigo-300/80 truncate">
                      Capture with camera
                    </div>
                  </div>
                </button>

                <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-dashed border-slate-300 bg-slate-50/80 px-3 py-2.5 transition hover:bg-slate-100 active:scale-[0.99] dark:border-slate-700 dark:bg-slate-800/40 dark:hover:bg-slate-800">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-700 text-white dark:bg-slate-600">
                    {scanningReceipt ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Upload className="h-4 w-4" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                      Upload Bill
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                      Photo / UPI screenshot
                    </div>
                  </div>
                  <input
                    ref={receiptInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/*"
                    disabled={scanningReceipt}
                    onChange={handleReceiptPrefill}
                    className="hidden"
                  />
                </label>
              </div>

              {receiptBanner && (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
                  <Sparkles className="h-3.5 w-3.5 shrink-0" />
                  <span>{receiptBanner}</span>
                </div>
              )}

              {/* AI Spending Split Preview for Scanned Receipt */}
              {scannedLineItems.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2 dark:border-slate-800 dark:bg-slate-950/60">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    <span>Detected Receipt Items (tap badge to adjust)</span>
                    <span className="text-slate-400">
                      {scannedLineItems.filter((i) => i.spendingNature === "DISCRETIONARY").length} discretionary
                    </span>
                  </div>
                  <div className="max-h-32 overflow-y-auto space-y-1.5 pr-1">
                    {scannedLineItems.map((it, idx) => {
                      const isDisc = it.spendingNature === "DISCRETIONARY";
                      const meta = getSpendingCategoryMeta(it.discretionaryCategory);
                      return (
                        <div
                          key={`${it.name}-${idx}`}
                          className="flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0 flex-1 truncate text-slate-700 dark:text-slate-200">
                            {it.quantity && it.quantity !== 1 ? `${it.quantity}× ` : ""}
                            {it.name}
                            {it.amount !== undefined && (
                              <span className="ml-1 text-slate-400 tabular-nums">
                                ₹{it.amount}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleScannedItemNature(idx)}
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${
                              isDisc
                                ? "bg-amber-100 text-amber-800 hover:bg-amber-200 dark:bg-amber-950/70 dark:text-amber-300"
                                : "bg-emerald-100 text-emerald-800 hover:bg-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300"
                            }`}
                            title={it.reason || meta.label}
                          >
                            {isDisc ? "Discretionary" : "Essential"} ·{" "}
                            {localizeSpendingCategory(it.discretionaryCategory, locale)}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Amount + Compact Date Row */}
          <div className="space-y-2.5">
            <div className="relative">
              <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-2xl font-bold text-slate-400">
                ₹
              </span>
              <input
                type="text"
                inputMode="decimal"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0"
                className="w-full rounded-2xl border border-slate-200 bg-slate-50/70 pl-10 pr-4 py-3.5 text-2xl font-bold tabular-nums text-slate-900 outline-none focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setDate(todayStr)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition touch-manipulation ${
                  date === todayStr
                    ? "bg-slate-900 text-white dark:bg-indigo-600"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
                }`}
              >
                {dict.common.today}
              </button>
              <button
                type="button"
                onClick={() => setDate(yesterday)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition touch-manipulation ${
                  date === yesterday
                    ? "bg-slate-900 text-white dark:bg-indigo-600"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
                }`}
              >
                {dict.common.yesterday}
              </button>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="ml-auto rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
              />
            </div>
          </div>

          {/* Compact 4-Col Category Grid (top 8 by default, expandable) */}
          {(mode === "EXPENSE" || mode === "INCOME" || mode === "REFUND") && (
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {dict.quickAdd.category}
                </label>
                <div className="flex items-center gap-2.5">
                  {allCategoriesForMode.length > 8 && (
                    <button
                      type="button"
                      onClick={() => setShowAllCategories((v) => !v)}
                      className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white"
                    >
                      {expandCats
                        ? dict.quickAdd.showLessCategories
                        : fmt(dict.quickAdd.showAllCategories, {
                            count: allCategoriesForMode.length,
                          })}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setAddingCat((v) => !v)}
                    className="inline-flex items-center gap-0.5 text-xs font-semibold text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {dict.common.add}
                  </button>
                </div>
              </div>

              {addingCat && (
                <div className="mb-2.5 flex gap-2">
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

              <div className="grid grid-cols-4 gap-1.5">
                {visibleCategories.map((cat) => {
                  const selected = categoryId === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategoryId(cat.id)}
                      className={`flex flex-col items-center justify-center gap-1 rounded-xl border px-1.5 py-2 text-center transition touch-manipulation ${
                        selected
                          ? "border-indigo-600 bg-indigo-50/90 ring-2 ring-indigo-500/20 dark:border-indigo-400 dark:bg-indigo-950/60"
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
                      <span className="text-[10px] sm:text-[11px] font-medium leading-tight text-slate-800 dark:text-slate-200 line-clamp-2 w-full">
                        {catName(cat.name)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Simple 3-Pill Paid Via (UPI / Cash / Card) for quick expenses */}
          {mode === "EXPENSE" && (
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                {dict.quickAdd.paidViaLabel}
              </label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => handleQuickPayMethod("UPI")}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-semibold transition touch-manipulation ${
                    isQuickUpi
                      ? "border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-950/60 dark:text-indigo-200"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
                  }`}
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  {dict.quickAdd.quickUpi}
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickPayMethod("CASH")}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-semibold transition touch-manipulation ${
                    isQuickCash
                      ? "border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-950/60 dark:text-indigo-200"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
                  }`}
                >
                  <Banknote className="h-3.5 w-3.5" />
                  {dict.quickAdd.quickCash}
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickPayMethod("CARD")}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-semibold transition touch-manipulation ${
                    isQuickCard
                      ? "border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-950/60 dark:text-indigo-200"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
                  }`}
                >
                  <CreditCard className="h-3.5 w-3.5" />
                  {dict.quickAdd.quickCard}
                </button>
              </div>
            </div>
          )}

          {/* Single Simple Note / What For Input */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {dict.quickAdd.whatForLabel}
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={dict.quickAdd.whatForPlaceholder}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-base sm:text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          {/* Progressive Disclosure: Power-User / Accounting Options */}
          <div className="pt-0.5">
            <button
              type="button"
              onClick={() => setShowMoreOptions((v) => !v)}
              className="flex w-full items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:bg-slate-800/60 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <span>
                {showMoreOptions
                  ? dict.quickAdd.lessOptions
                  : dict.quickAdd.moreOptions}
              </span>
              {showMoreOptions ? (
                <ChevronUp className="h-4 w-4 shrink-0" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0" />
              )}
            </button>

            {showMoreOptions && (
              <div className="mt-3 space-y-3.5 rounded-2xl border border-slate-200 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-slate-950/50">
                {/* 5-Mode Switcher */}
                <div className="grid grid-cols-5 gap-1 rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800">
                  {modeTabs.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => switchMode(tab.id)}
                      className={`rounded-lg py-1.5 px-1 text-[11px] font-semibold transition truncate ${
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

                {/* Specific Accounts & Payment Method */}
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
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base sm:text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                      >
                        {(mode === "CC_REPAYMENT" ? assetAccounts : accounts).map(
                          (a) => (
                            <option key={a.id} value={a.id}>
                              {a.name} ({accTypeLabel(a.accountType)})
                            </option>
                          )
                        )}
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
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base sm:text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                      >
                        {(mode === "CC_REPAYMENT" ? creditCards : accounts).map(
                          (a) => (
                            <option key={a.id} value={a.id}>
                              {a.name} ({accTypeLabel(a.accountType)})
                            </option>
                          )
                        )}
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
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base sm:text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                    >
                      {PAYMENT_METHODS.map((pm) => (
                        <option key={pm.value} value={pm.value}>
                          {pmLabel(pm.value)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Merchant & Notes */}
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
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base sm:text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                    />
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
                </div>

                {mode === "CC_REPAYMENT" && (
                  <div className="rounded-xl bg-indigo-50 px-3 py-2 text-xs text-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-200">
                    {dict.quickAdd.ccRepaymentHint}
                  </div>
                )}

                {mode === "TRANSFER" && (
                  <div className="rounded-xl bg-slate-100 px-3 py-2 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {dict.quickAdd.transferHint}
                  </div>
                )}
              </div>
            )}
          </div>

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

          <div className="sticky bottom-0 -mx-4 sm:-mx-5 px-4 sm:px-5 pt-3 pb-safe bg-white border-t border-slate-100 flex items-center gap-2 dark:bg-slate-900 dark:border-slate-800">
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
              className="flex-1 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500 active:scale-[0.99] transition disabled:opacity-50"
            >
              {saving
                ? dict.common.saving
                : editing
                  ? dict.quickAdd.updateEntry
                  : mode === "EXPENSE"
                    ? dict.quickAdd.saveExpense
                    : dict.quickAdd.saveTransaction}
            </button>
          </div>
        </form>
      </div>

      <CameraCaptureModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCaptured={(file) => {
          void processReceiptFile(file);
        }}
      />
    </div>
  );
}
