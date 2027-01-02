"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Home,
  ReceiptText,
  Landmark,
  Target,
  Tags,
  Plus,
  Moon,
  Sun,
  LogOut,
  Wallet,
  Calendar,
  Sparkles,
  Menu,
  ChevronLeft,
  CheckCircle2,
  X,
  PieChart,
} from "lucide-react";
import type {
  AccountDTO,
  AnalyticsDTO,
  CategoryDTO,
  TransactionDTO,
  UserDTO,
} from "@/types/finance";
import type { TimeRangePreset } from "@/lib/dates";
import { useI18n } from "@/lib/i18n";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { AuthScreen } from "./AuthScreen";
import { DashboardView } from "./DashboardView";
import { TransactionsView } from "./TransactionsView";
import { AccountsView } from "./AccountsView";
import { BudgetsView } from "./BudgetsView";
import { CategoriesView } from "./CategoriesView";
import { AiAssistantView } from "./AiAssistantView";
import { SpendingInsightsView } from "./SpendingInsightsView";
import { MoreView } from "./MoreView";
import {
  QuickAddModal,
  type SavedTransactionToastInfo,
} from "./QuickAddModal";

type NavTab =
  | "dashboard"
  | "insights"
  | "ai"
  | "transactions"
  | "accounts"
  | "budgets"
  | "categories"
  | "more";

interface ToastState {
  message: string;
  outsideNote: string | null;
}

export function FinanceApp({
  initialUser,
  appName,
  enableDemo = true,
}: {
  initialUser: UserDTO | null;
  appName: string;
  enableDemo?: boolean;
}) {
  const { dict, fmt, rangeLabel } = useI18n();
  const [user, setUser] = useState<UserDTO | null>(initialUser);
  const [activeTab, setActiveTab] = useState<NavTab>("dashboard");
  const [aiInitialSubTab, setAiInitialSubTab] = useState<
    "chat" | "insights" | "mcp"
  >("chat");
  const [preset, setPreset] = useState<TimeRangePreset>("this_month");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [darkMode, setDarkMode] = useState(false);

  const [analytics, setAnalytics] = useState<AnalyticsDTO | null>(null);
  const [transactions, setTransactions] = useState<TransactionDTO[]>([]);
  const [accounts, setAccounts] = useState<AccountDTO[]>([]);
  const [categories, setCategories] = useState<CategoryDTO[]>([]);
  const [loading, setLoading] = useState(false);

  // Drill-down category filter from dashboard
  const [selectedCategoryId, setSelectedCategoryId] = useState("");

  // Quick-Add Modal state
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddAutoScan, setQuickAddAutoScan] = useState(false);
  const [quickAddMode, setQuickAddMode] = useState<
    "EXPENSE" | "INCOME" | "TRANSFER" | "CC_REPAYMENT" | "REFUND"
  >("EXPENSE");
  const [quickAddDestId, setQuickAddDestId] = useState<string | undefined>(
    undefined
  );
  const [editingTxn, setEditingTxn] = useState<TransactionDTO | null>(null);

  // Save Toast state
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const savedTheme = localStorage.getItem("paisatrack_theme");
    if (savedTheme === "dark") {
      setDarkMode(true);
      document.documentElement.classList.add("dark");
    }
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  function toggleDarkMode() {
    setDarkMode((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle("dark", next);
      localStorage.setItem("paisatrack_theme", next ? "dark" : "light");
      return next;
    });
  }

  const loadAll = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({ preset });
      if (preset === "custom" && customStart)
        params.set("startDate", customStart);
      if (preset === "custom" && customEnd) params.set("endDate", customEnd);

      const [anaRes, accRes, catRes] = await Promise.all([
        fetch(`/api/v1/analytics?${params.toString()}`),
        fetch("/api/v1/accounts"),
        fetch("/api/v1/categories"),
      ]);

      if (anaRes.status === 401) {
        setUser(null);
        return;
      }

      const anaData: AnalyticsDTO = await anaRes.json();
      const accData = await accRes.json();
      const catData = await catRes.json();

      const txnRes = await fetch(
        `/api/v1/transactions?startDate=${anaData.range.startDate}&endDate=${anaData.range.endDate}`
      );
      const txnData = await txnRes.json();

      setAnalytics(anaData);
      setAccounts(accData.accounts ?? []);
      setCategories(catData.categories ?? []);
      setTransactions(txnData.transactions ?? []);
    } finally {
      setLoading(false);
    }
  }, [user, preset, customStart, customEnd]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [activeTab]);

  function showSavedToast(info?: SavedTransactionToastInfo) {
    if (!info) return;
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);

    let outsideNote: string | null = null;
    if (analytics && info.transactionDate) {
      const { startDate, endDate } = analytics.range;
      if (info.transactionDate < startDate || info.transactionDate > endDate) {
        const currentLabel = rangeLabel(
          preset,
          analytics.rangeLabel,
          analytics.range.startDate
        );
        outsideNote = fmt(dict.toast.outsideRange, {
          date: info.transactionDate,
          range: currentLabel,
        });
      }
    }

    setToast({
      message: fmt(dict.toast.saved, {
        amount: info.amountFormatted,
        label: info.label,
      }),
      outsideNote,
    });

    toastTimerRef.current = setTimeout(
      () => setToast(null),
      outsideNote ? 7500 : 4000
    );
  }

  function handleTransactionSaved(info?: SavedTransactionToastInfo) {
    loadAll();
    showSavedToast(info);
  }

  function openQuickAdd(opts?: {
    mode?: "EXPENSE" | "INCOME" | "TRANSFER" | "CC_REPAYMENT" | "REFUND";
    destId?: string;
    autoScan?: boolean;
    editing?: TransactionDTO | null;
  }) {
    setEditingTxn(opts?.editing ?? null);
    setQuickAddMode(opts?.mode ?? "EXPENSE");
    setQuickAddDestId(opts?.destId);
    setQuickAddAutoScan(Boolean(opts?.autoScan));
    setQuickAddOpen(true);
  }

  // Press 'N' anywhere (outside inputs) to open Quick Add
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!user) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        openQuickAdd();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [user]);

  async function handleLogout() {
    if (!confirm(dict.nav.signOutConfirm)) return;
    await fetch("/api/v1/auth/logout", { method: "POST" });
    setUser(null);
    setAnalytics(null);
  }

  if (!user) {
    return (
      <AuthScreen
        appName={appName}
        enableDemo={enableDemo}
        onAuthenticated={(u) => setUser(u)}
      />
    );
  }

  const timePresets: Array<{ id: TimeRangePreset; label: string }> = [
    { id: "today", label: dict.timePresets.today },
    { id: "this_week", label: dict.timePresets.this_week },
    { id: "this_month", label: dict.timePresets.this_month },
    { id: "last_month", label: dict.timePresets.last_month },
    { id: "this_year", label: dict.timePresets.this_year },
    { id: "all_time", label: dict.timePresets.all_time },
  ];

  const desktopNavItems: Array<{
    id: NavTab;
    label: string;
    icon: React.ReactNode;
  }> = [
    {
      id: "dashboard",
      label: dict.nav.dashboard,
      icon: <Home className="h-4 w-4" />,
    },
    {
      id: "insights",
      label: dict.nav.spendingInsights ?? "Spending Insights",
      icon: <PieChart className="h-4 w-4" />,
    },
    {
      id: "ai",
      label: dict.nav.ai,
      icon: <Sparkles className="h-4 w-4" />,
    },
    {
      id: "transactions",
      label: dict.nav.transactions,
      icon: <ReceiptText className="h-4 w-4" />,
    },
    {
      id: "accounts",
      label: dict.nav.accounts,
      icon: <Landmark className="h-4 w-4" />,
    },
    {
      id: "budgets",
      label: dict.nav.budgets,
      icon: <Target className="h-4 w-4" />,
    },
    {
      id: "categories",
      label: dict.nav.categories,
      icon: <Tags className="h-4 w-4" />,
    },
  ];

  const pageTitle =
    activeTab === "more"
      ? dict.more.title
      : desktopNavItems.find((n) => n.id === activeTab)?.label ?? appName;

  // Only show time-range filter bar on tabs where it actually filters the view
  const showTimeFilter =
    activeTab === "dashboard" || activeTab === "transactions";

  // Sub-pages accessed from mobile "More" tab show a Back arrow on mobile
  const isMoreSubPage =
    activeTab === "insights" ||
    activeTab === "accounts" ||
    activeTab === "budgets" ||
    activeTab === "categories";

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-slate-50 dark:bg-slate-950">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2.5 px-5 py-5 border-b border-slate-100 dark:border-slate-800">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
            <Wallet className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-slate-900 dark:text-white">
              {appName}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {dict.nav.appSubtitle}
            </div>
          </div>
        </div>

        <div className="p-4">
          <button
            type="button"
            onClick={() => openQuickAdd()}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" />
            {dict.nav.addExpense}
            <kbd className="ml-auto rounded bg-indigo-500 px-1.5 py-0.5 text-[10px] font-mono">
              N
            </kbd>
          </button>
        </div>

        <nav className="flex-1 px-3 space-y-1">
          {desktopNavItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === "ai") setAiInitialSubTab("chat");
                  setActiveTab(item.id);
                }}
                className={`w-full flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                  active
                    ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                }`}
              >
                {item.icon}
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-100 px-4 pt-3 pb-10 space-y-3 dark:border-slate-800">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {dict.common.language}
            </span>
            <LanguageSwitcher />
          </div>

          <div className="flex items-center justify-between">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                {user.name}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {user.email}
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={toggleDarkMode}
                title={dict.common.toggleTheme}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {darkMode ? (
                  <Sun className="h-4 w-4" />
                ) : (
                  <Moon className="h-4 w-4" />
                )}
              </button>
              <button
                type="button"
                onClick={handleLogout}
                title={dict.common.signOut}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 md:pl-64 pb-28 md:pb-8">
        {/* Clean Top Bar */}
        <header className="sticky top-0 z-20 pt-safe border-b border-slate-200 bg-white/95 backdrop-blur-md px-4 sm:px-6 py-3 dark:border-slate-800 dark:bg-slate-900/95">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 max-w-7xl mx-auto">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {isMoreSubPage ? (
                  <button
                    type="button"
                    onClick={() => setActiveTab("more")}
                    aria-label={dict.nav.back}
                    className="flex md:hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                ) : (
                  <div className="flex md:hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white">
                    <Wallet className="h-4 w-4" />
                  </div>
                )}
                <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
                  {pageTitle}
                </h1>
                {loading && (
                  <span className="h-2 w-2 shrink-0 rounded-full bg-indigo-500 animate-pulse" />
                )}
              </div>

              {/* Mobile Header Right: Clean single language toggle (other items live in More tab) */}
              <div className="flex md:hidden items-center shrink-0">
                <LanguageSwitcher compact />
              </div>
            </div>

            {/* Time Filter Pills — only shown on Home & History */}
            {showTimeFilter && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0">
                <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-400 hidden sm:block mr-1" />
                {timePresets.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPreset(p.id)}
                    className={`shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-medium transition touch-manipulation ${
                      preset === p.id
                        ? "bg-slate-900 text-white dark:bg-indigo-600"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setPreset("custom")}
                  className={`shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-medium transition touch-manipulation ${
                    preset === "custom"
                      ? "bg-slate-900 text-white dark:bg-indigo-600"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                  }`}
                >
                  {dict.timePresets.custom}
                </button>
              </div>
            )}
          </div>

          {showTimeFilter && preset === "custom" && (
            <div className="mt-2.5 flex items-center gap-2 max-w-7xl mx-auto">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="flex-1 sm:flex-none rounded-lg border border-slate-200 px-2.5 py-1.5 text-base sm:text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <span className="text-xs text-slate-400">{dict.common.to}</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="flex-1 sm:flex-none rounded-lg border border-slate-200 px-2.5 py-1.5 text-base sm:text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          )}
        </header>

        <main className="p-4 sm:p-6 max-w-7xl mx-auto">
          {!analytics ? (
            <div className="py-20 text-center text-sm text-slate-400">
              {dict.nav.loadingLedger}
            </div>
          ) : (
            <>
              {activeTab === "dashboard" && (
                <DashboardView
                  analytics={analytics}
                  preset={preset}
                  recentTransactions={transactions}
                  onSelectCategory={(catId) => {
                    setSelectedCategoryId(catId);
                    setActiveTab("transactions");
                  }}
                  onOpenQuickAdd={() => openQuickAdd()}
                  onOpenScanBill={() => openQuickAdd({ autoScan: true })}
                  onNavigate={(tab) => {
                    if (tab === "ai") setAiInitialSubTab("chat");
                    setActiveTab(tab as NavTab);
                  }}
                  onEditTransaction={(t) => openQuickAdd({ editing: t })}
                />
              )}

              {activeTab === "insights" && (
                <SpendingInsightsView onClassificationUpdated={loadAll} />
              )}

              {activeTab === "ai" && (
                <AiAssistantView
                  initialSubTab={aiInitialSubTab}
                  onLedgerMutated={handleTransactionSaved}
                />
              )}

              {activeTab === "transactions" && (
                <TransactionsView
                  transactions={transactions}
                  categories={categories}
                  accounts={accounts}
                  selectedCategoryId={selectedCategoryId}
                  onClearCategoryFilter={() => setSelectedCategoryId("")}
                  range={analytics.range}
                  onEdit={(t) => openQuickAdd({ editing: t })}
                  onDeleted={loadAll}
                />
              )}

              {activeTab === "accounts" && (
                <AccountsView
                  accounts={accounts}
                  onRefresh={loadAll}
                  onPayCard={(cardId) =>
                    openQuickAdd({ mode: "CC_REPAYMENT", destId: cardId })
                  }
                />
              )}

              {activeTab === "budgets" && (
                <BudgetsView
                  budgets={analytics.budgets}
                  categories={categories}
                  onRefresh={loadAll}
                />
              )}

              {activeTab === "categories" && (
                <CategoriesView categories={categories} onRefresh={loadAll} />
              )}

              {activeTab === "more" && (
                <MoreView
                  user={user}
                  darkMode={darkMode}
                  onToggleDarkMode={toggleDarkMode}
                  onNavigate={(tab) => setActiveTab(tab)}
                  onOpenMcp={() => {
                    setAiInitialSubTab("mcp");
                    setActiveTab("ai");
                  }}
                  onLogout={handleLogout}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Save Confirmation Toast (with smart out-of-range quick link) */}
      {toast && (
        <div className="fixed bottom-20 md:bottom-6 inset-x-4 md:left-auto md:right-6 md:max-w-md z-40">
          <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-slate-900 px-4 py-3 text-white shadow-xl dark:border-emerald-700/60">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-400" />
            <div className="min-w-0 flex-1 text-xs space-y-1">
              <div className="font-semibold">{toast.message}</div>
              {toast.outsideNote && (
                <div className="flex flex-wrap items-center gap-2 text-slate-300">
                  <span>{toast.outsideNote}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setPreset("all_time");
                      setActiveTab("dashboard");
                      setToast(null);
                    }}
                    className="rounded-md bg-indigo-500 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-indigo-400"
                  >
                    {dict.toast.viewAllTime}
                  </button>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label={dict.common.close}
              className="text-slate-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Mobile Bottom Nav: Home · History · [+] · Ask AI · More */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md px-2 pt-1.5 pb-safe grid grid-cols-5 items-center dark:border-slate-800 dark:bg-slate-900/95">
        <button
          type="button"
          onClick={() => setActiveTab("dashboard")}
          className={`flex flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-medium touch-manipulation ${
            activeTab === "dashboard"
              ? "text-indigo-600 dark:text-indigo-400"
              : "text-slate-500"
          }`}
        >
          <Home className="h-5 w-5" />
          {dict.nav.dashboardShort}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("transactions")}
          className={`flex flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-medium touch-manipulation ${
            activeTab === "transactions"
              ? "text-indigo-600 dark:text-indigo-400"
              : "text-slate-500"
          }`}
        >
          <ReceiptText className="h-5 w-5" />
          {dict.nav.transactionsShort}
        </button>
        <div className="flex justify-center">
          <button
            type="button"
            aria-label={dict.nav.addExpense}
            onClick={() => openQuickAdd()}
            className="-mt-6 flex h-13 w-13 items-center justify-center rounded-full bg-indigo-600 text-white shadow-lg shadow-indigo-600/35 active:scale-95 transition touch-manipulation"
          >
            <Plus className="h-6 w-6" />
          </button>
        </div>
        <button
          type="button"
          onClick={() => {
            setAiInitialSubTab("chat");
            setActiveTab("ai");
          }}
          className={`flex flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-medium touch-manipulation ${
            activeTab === "ai"
              ? "text-indigo-600 dark:text-indigo-400"
              : "text-slate-500"
          }`}
        >
          <Sparkles className="h-5 w-5" />
          {dict.nav.aiShort}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("more")}
          className={`flex flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-medium touch-manipulation ${
            activeTab === "more" || isMoreSubPage
              ? "text-indigo-600 dark:text-indigo-400"
              : "text-slate-500"
          }`}
        >
          <Menu className="h-5 w-5" />
          {dict.nav.more}
        </button>
      </nav>

      {/* Quick-Add / Edit Modal */}
      <QuickAddModal
        open={quickAddOpen}
        onClose={() => {
          setQuickAddOpen(false);
          setQuickAddAutoScan(false);
          setEditingTxn(null);
        }}
        accounts={accounts}
        categories={categories}
        editing={editingTxn}
        initialMode={quickAddMode}
        initialDestAccountId={quickAddDestId}
        autoTriggerScan={quickAddAutoScan}
        onSaved={handleTransactionSaved}
        onCategoryCreated={loadAll}
      />
    </div>
  );
}
