"use client";

import {
  Landmark,
  Target,
  Tags,
  ChevronRight,
  Moon,
  Sun,
  LogOut,
  KeyRound,
  Globe,
  User,
  PieChart,
} from "lucide-react";
import type { UserDTO } from "@/types/finance";
import { useI18n } from "@/lib/i18n";
import { LanguageSwitcher } from "./LanguageSwitcher";

export function MoreView({
  user,
  darkMode,
  onToggleDarkMode,
  onNavigate,
  onOpenMcp,
  onLogout,
}: {
  user: UserDTO;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onNavigate: (tab: "insights" | "accounts" | "budgets" | "categories") => void;
  onOpenMcp: () => void;
  onLogout: () => void;
}) {
  const { dict } = useI18n();

  const manageItems = [
    {
      id: "insights" as const,
      title: dict.nav.spendingInsights ?? "Spending Insights",
      subtitle: "Discretionary spending, junk food & savings tips",
      icon: <PieChart className="h-5 w-5 text-rose-600 dark:text-rose-400" />,
      bg: "bg-rose-50 dark:bg-rose-950/60",
    },
    {
      id: "accounts" as const,
      title: dict.nav.accounts,
      subtitle: dict.more.accountsSub,
      icon: <Landmark className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />,
      bg: "bg-indigo-50 dark:bg-indigo-950/60",
    },
    {
      id: "budgets" as const,
      title: dict.nav.budgets,
      subtitle: dict.more.budgetsSub,
      icon: <Target className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />,
      bg: "bg-emerald-50 dark:bg-emerald-950/60",
    },
    {
      id: "categories" as const,
      title: dict.nav.categories,
      subtitle: dict.more.categoriesSub,
      icon: <Tags className="h-5 w-5 text-amber-600 dark:text-amber-400" />,
      bg: "bg-amber-50 dark:bg-amber-950/60",
    },
  ];

  return (
    <div className="max-w-xl mx-auto space-y-5">
      {/* Profile Card */}
      <div className="flex items-center gap-3.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-xs">
          <User className="h-6 w-6" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-base font-bold text-slate-900 dark:text-white truncate">
            {user.name}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
            {user.email}
          </div>
        </div>
      </div>

      {/* Manage Section */}
      <div className="space-y-2">
        <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-slate-400">
          {dict.more.manageSection}
        </h2>
        <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
          {manageItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className="w-full flex items-center gap-3.5 px-4 py-3.5 text-left transition hover:bg-slate-50 active:bg-slate-100 dark:hover:bg-slate-800/60 touch-manipulation"
            >
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${item.bg}`}
              >
                {item.icon}
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  {item.title}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {item.subtitle}
                </div>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
            </button>
          ))}
        </div>
      </div>

      {/* Preferences Section */}
      <div className="space-y-2">
        <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-slate-400">
          {dict.more.preferencesSection}
        </h2>
        <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-3 px-4 py-3.5">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                <Globe className="h-4 w-4" />
              </span>
              <span className="text-sm font-semibold text-slate-900 dark:text-white">
                {dict.common.language}
              </span>
            </div>
            <LanguageSwitcher />
          </div>

          <div className="flex items-center justify-between gap-3 px-4 py-3.5">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {darkMode ? (
                  <Moon className="h-4 w-4" />
                ) : (
                  <Sun className="h-4 w-4" />
                )}
              </span>
              <span className="text-sm font-semibold text-slate-900 dark:text-white">
                {dict.more.appearance}
              </span>
            </div>
            <button
              type="button"
              onClick={onToggleDarkMode}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {darkMode ? dict.more.darkMode : dict.more.lightMode}
            </button>
          </div>
        </div>
      </div>

      {/* Advanced & Developer Section */}
      <div className="space-y-2">
        <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-slate-400">
          {dict.more.advancedSection}
        </h2>
        <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={onOpenMcp}
            className="w-full flex items-center gap-3.5 px-4 py-3.5 text-left transition hover:bg-slate-50 active:bg-slate-100 dark:hover:bg-slate-800/60 touch-manipulation"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              <KeyRound className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                {dict.more.mcpTitle}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {dict.more.mcpSub}
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
          </button>
        </div>
      </div>

      {/* Sign Out */}
      <button
        type="button"
        onClick={onLogout}
        className="w-full flex items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-rose-50/70 py-3 text-sm font-semibold text-rose-700 transition hover:bg-rose-100 active:scale-[0.99] dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300"
      >
        <LogOut className="h-4 w-4" />
        {dict.common.signOut}
      </button>
    </div>
  );
}
