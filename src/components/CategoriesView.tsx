"use client";

import { useState } from "react";
import { Plus, Archive } from "lucide-react";
import type { CategoryDTO } from "@/types/finance";
import { useI18n } from "@/lib/i18n";
import { CategoryIcon, ICON_OPTIONS } from "./CategoryIcon";

const COLOR_PALETTE = [
  "#10b981",
  "#f97316",
  "#ef4444",
  "#0ea5e9",
  "#8b5cf6",
  "#eab308",
  "#ec4899",
  "#14b8a6",
  "#6366f1",
  "#3b82f6",
  "#a855f7",
  "#64748b",
];

export function CategoriesView({
  categories,
  onRefresh,
}: {
  categories: CategoryDTO[];
  onRefresh: () => void;
}) {
  const { dict, fmt, catName } = useI18n();
  const [name, setName] = useState("");
  const [type, setType] = useState<"EXPENSE" | "INCOME">("EXPENSE");
  const [color, setColor] = useState("#6366f1");
  const [icon, setIcon] = useState("tag");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const expenseCats = categories.filter((c) => c.type === "EXPENSE");
  const incomeCats = categories.filter((c) => c.type === "INCOME");

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/v1/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, type, color, icon }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? dict.categories.failedCreate);
        return;
      }
      setName("");
      onRefresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleArchive(cat: CategoryDTO) {
    if (!confirm(fmt(dict.categories.archiveConfirm, { name: catName(cat.name) }))) {
      return;
    }
    await fetch(`/api/v1/categories/${cat.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ archive: true }),
    });
    onRefresh();
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
          {dict.categories.title}
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {dict.categories.subtitle}
        </p>
      </div>

      {/* Add Custom Category Card */}
      <form
        onSubmit={handleCreate}
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4 dark:border-slate-800 dark:bg-slate-900"
      >
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
          {dict.categories.addCustomTitle}
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">
              {dict.categories.categoryName}
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={dict.categories.categoryNamePlaceholder}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base sm:text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">
              {dict.categories.type}
            </label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as "EXPENSE" | "INCOME")}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base sm:text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="EXPENSE">{dict.categories.expense}</option>
              <option value="INCOME">{dict.categories.income}</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">
              {dict.categories.color}
            </label>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {COLOR_PALETTE.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={`h-6 w-6 rounded-full transition ${
                    color === c ? "ring-2 ring-offset-2 ring-slate-900 dark:ring-white" : ""
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1.5">
            {dict.categories.icon}
          </label>
          <div className="flex flex-wrap gap-1.5">
            {ICON_OPTIONS.map((ic) => (
              <button
                key={ic}
                type="button"
                onClick={() => setIcon(ic)}
                className={`flex h-8 w-8 items-center justify-center rounded-lg border transition ${
                  icon === ic
                    ? "border-indigo-600 bg-indigo-50 text-indigo-600 dark:bg-indigo-950"
                    : "border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400"
                }`}
              >
                <CategoryIcon name={ic} className="h-4 w-4" />
              </button>
            ))}
          </div>
        </div>

        {error && <p className="text-xs font-medium text-rose-600">{error}</p>}

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
        >
          <Plus className="h-4 w-4" /> {dict.categories.createBtn}
        </button>
      </form>

      {/* Expense Categories Grid */}
      <div className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          {fmt(dict.categories.expenseHeading, { count: expenseCats.length })}
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {expenseCats.map((cat) => (
            <div
              key={cat.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                  style={{ backgroundColor: `${cat.color}1F`, color: cat.color }}
                >
                  <CategoryIcon name={cat.icon} className="h-4 w-4" />
                </span>
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                  {catName(cat.name)}
                </span>
              </div>
              {!cat.isDefault && (
                <button
                  type="button"
                  onClick={() => handleArchive(cat)}
                  title={dict.categories.archiveTooltip}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-600 dark:hover:bg-slate-800"
                >
                  <Archive className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Income Categories Grid */}
      <div className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          {fmt(dict.categories.incomeHeading, { count: incomeCats.length })}
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {incomeCats.map((cat) => (
            <div
              key={cat.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                  style={{ backgroundColor: `${cat.color}1F`, color: cat.color }}
                >
                  <CategoryIcon name={cat.icon} className="h-4 w-4" />
                </span>
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                  {catName(cat.name)}
                </span>
              </div>
              {!cat.isDefault && (
                <button
                  type="button"
                  onClick={() => handleArchive(cat)}
                  title={dict.categories.archiveTooltip}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-600 dark:hover:bg-slate-800"
                >
                  <Archive className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
