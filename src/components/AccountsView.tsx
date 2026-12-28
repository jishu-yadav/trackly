"use client";

import { useState } from "react";
import {
  Landmark,
  CreditCard,
  Wallet,
  Plus,
  RefreshCw,
  ArrowRightLeft,
} from "lucide-react";
import type { AccountDTO } from "@/types/finance";
import { ACCOUNT_TYPES } from "@/lib/categories-preset";
import { formatINR, percentOf, paiseToDecimalString } from "@/lib/money";
import { useI18n } from "@/lib/i18n";

export function AccountsView({
  accounts,
  onRefresh,
  onPayCard,
}: {
  accounts: AccountDTO[];
  onRefresh: () => void;
  onPayCard: (cardId: string) => void;
}) {
  const { dict, fmt, accTypeLabel } = useI18n();
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState("");
  const [institution, setInstitution] = useState("");
  const [accountType, setAccountType] = useState("SAVINGS");
  const [openingBalance, setOpeningBalance] = useState("");
  const [creditLimit, setCreditLimit] = useState("");
  const [billingCycleDay, setBillingCycleDay] = useState("15");
  const [paymentDueDay, setPaymentDueDay] = useState("5");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [adjusting, setAdjusting] = useState<AccountDTO | null>(null);
  const [targetBalance, setTargetBalance] = useState("");

  const bankAndCash = accounts.filter((a) => a.accountType !== "CREDIT_CARD");
  const creditCards = accounts.filter((a) => a.accountType === "CREDIT_CARD");

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/v1/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          institution,
          accountType,
          openingBalance: openingBalance || "0",
          ...(accountType === "CREDIT_CARD"
            ? {
                creditLimit: creditLimit || "100000",
                billingCycleDay: Number(billingCycleDay) || 15,
                paymentDueDay: Number(paymentDueDay) || 5,
              }
            : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? dict.accounts.failedCreate);
        return;
      }
      setShowAdd(false);
      setName("");
      setInstitution("");
      setOpeningBalance("");
      setCreditLimit("");
      onRefresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleAdjust(e: React.FormEvent) {
    e.preventDefault();
    if (!adjusting) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/v1/accounts/${adjusting.id}/adjust`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetBalance }),
      });
      if (res.ok) {
        setAdjusting(null);
        setTargetBalance("");
        onRefresh();
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            {dict.accounts.title}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {dict.accounts.subtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
        >
          <Plus className="h-4 w-4" /> {dict.accounts.addBtn}
        </button>
      </div>

      {/* Add Account Form */}
      {showAdd && (
        <form
          onSubmit={handleCreate}
          className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-xs space-y-4 dark:border-indigo-500/30 dark:bg-slate-900"
        >
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            {dict.accounts.newAccountTitle}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                {dict.accounts.accountName}
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={dict.accounts.accountNamePlaceholder}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base sm:text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                {dict.accounts.institution}
              </label>
              <input
                type="text"
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
                placeholder={dict.accounts.institutionPlaceholder}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base sm:text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                {dict.accounts.accountType}
              </label>
              <select
                value={accountType}
                onChange={(e) => setAccountType(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base sm:text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {ACCOUNT_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {accTypeLabel(t.value)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                {accountType === "CREDIT_CARD"
                  ? dict.accounts.currentOutstandingInr
                  : dict.accounts.openingBalanceInr}
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={openingBalance}
                onChange={(e) => setOpeningBalance(e.target.value)}
                placeholder="0"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base sm:text-sm tabular-nums dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            {accountType === "CREDIT_CARD" && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">
                    {dict.accounts.creditLimitInr}
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={creditLimit}
                    onChange={(e) => setCreditLimit(e.target.value)}
                    placeholder="200000"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base sm:text-sm tabular-nums dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">
                    {dict.accounts.statementDay}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={28}
                    value={billingCycleDay}
                    onChange={(e) => setBillingCycleDay(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base sm:text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">
                    {dict.accounts.dueDay}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={28}
                    value={paymentDueDay}
                    onChange={(e) => setPaymentDueDay(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base sm:text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </>
            )}
          </div>

          {error && <p className="text-xs font-medium text-rose-600">{error}</p>}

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
              {saving ? dict.accounts.creating : dict.accounts.createBtn}
            </button>
          </div>
        </form>
      )}

      {/* Bank Accounts & Cash Wallets */}
      <div className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {dict.accounts.bankCashHeading}
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {bankAndCash.map((acc) => (
            <div
              key={acc.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col justify-between dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-start justify-between gap-2 mb-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
                    {acc.accountType === "CASH" ? (
                      <Wallet className="h-5 w-5" />
                    ) : (
                      <Landmark className="h-5 w-5" />
                    )}
                  </div>
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      {acc.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {acc.institution || accTypeLabel(acc.accountType)}
                    </div>
                  </div>
                </div>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {accTypeLabel(acc.accountType)}
                </span>
              </div>

              <div className="flex items-end justify-between">
                <div>
                  <div className="text-[11px] text-slate-400">
                    {dict.accounts.currentBalance}
                  </div>
                  <div className="text-xl font-bold tabular-nums text-slate-900 dark:text-white">
                    {formatINR(BigInt(acc.balancePaise))}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAdjusting(acc);
                    setTargetBalance(paiseToDecimalString(BigInt(acc.balancePaise)));
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <RefreshCw className="h-3 w-3" /> {dict.accounts.reconcile}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Credit Cards */}
      <div className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {dict.accounts.creditCardsHeading}
        </h3>
        {creditCards.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500 dark:border-slate-700">
            {dict.accounts.noCardsEmpty}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {creditCards.map((card) => {
              const outstanding = BigInt(card.balancePaise);
              const limit = BigInt(card.creditLimitPaise ?? "0");
              const available = BigInt(card.availableCreditPaise ?? "0");
              const util = limit > 0n ? percentOf(outstanding, limit) : 0;

              return (
                <div
                  key={card.id}
                  className="rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-900 to-slate-800 p-5 text-white shadow-sm dark:border-slate-700"
                >
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10">
                        <CreditCard className="h-5 w-5 text-amber-300" />
                      </div>
                      <div>
                        <div className="text-base font-bold">{card.name}</div>
                        <div className="text-xs text-slate-300">
                          {card.institution ? `${card.institution} · ` : ""}
                          {fmt(dict.accounts.statementDueMeta, {
                            statementDay: card.billingCycleDay ?? 15,
                            dueDay: card.paymentDueDay ?? 5,
                          })}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onPayCard(card.id)}
                      className="inline-flex items-center gap-1 rounded-xl bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-400"
                    >
                      <ArrowRightLeft className="h-3.5 w-3.5" /> {dict.accounts.payBill}
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-3 mb-3">
                    <div>
                      <div className="text-[11px] text-slate-400">
                        {dict.accounts.outstanding}
                      </div>
                      <div className="text-lg font-bold tabular-nums text-amber-300">
                        {formatINR(outstanding)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-400">
                        {dict.accounts.available}
                      </div>
                      <div className="text-sm font-semibold tabular-nums text-emerald-300">
                        {formatINR(available)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-400">
                        {dict.accounts.creditLimit}
                      </div>
                      <div className="text-sm font-semibold tabular-nums text-slate-200">
                        {formatINR(limit)}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] text-slate-400">
                      <span>{dict.accounts.creditUtilization}</span>
                      <span>{util}%</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          util > 70
                            ? "bg-rose-400"
                            : util > 30
                              ? "bg-amber-400"
                              : "bg-emerald-400"
                        }`}
                        style={{ width: `${Math.min(100, util)}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Balance Reconciliation Modal */}
      {adjusting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleAdjust}
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {fmt(dict.accounts.reconcileTitle, { name: adjusting.name })}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {dict.accounts.reconcileDesc}
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                {dict.accounts.actualBalanceInr}
              </label>
              <input
                type="text"
                inputMode="decimal"
                required
                value={targetBalance}
                onChange={(e) => setTargetBalance(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-base font-bold tabular-nums dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdjusting(null)}
                className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-medium dark:border-slate-700"
              >
                {dict.common.cancel}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                {dict.accounts.saveAdjustment}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
