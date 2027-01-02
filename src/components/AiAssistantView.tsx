"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Sparkles,
  Send,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Wrench,
  RefreshCw,
  KeyRound,
  Copy,
  Check,
  Trash2,
  TrendingUp,
  Activity,
  Repeat,
  ShieldCheck,
  Camera,
  Upload,
  Loader2,
  X,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { SavedTransactionToastInfo } from "./QuickAddModal";
import { CameraCaptureModal } from "./CameraCaptureModal";

interface ProposalData {
  id: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  duplicateWarning: string | null;
  committedTransactionId?: string | null;
  payload: {
    type: string;
    amountFormatted: string;
    transactionDate: string;
    description: string;
    merchant: string;
    categoryName: string | null;
    categoryColor: string | null;
    sourceAccountName: string | null;
    destinationAccountName: string | null;
    paymentMethod: string;
  };
}

interface ChatMessageItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolTraces: Array<{ name: string; durationMs: number; ok: boolean }>;
  proposal: ProposalData | null;
  createdAt: string;
}

interface AgentRunItem {
  id: string;
  source: string;
  provider: string;
  model: string;
  toolNames: string[];
  latencyMs: number;
  status: string;
  createdAt: string;
}

interface ApiTokenItem {
  id: string;
  name: string;
  tokenPrefix: string;
  lastUsedAt: string | null;
  createdAt: string;
}

interface InsightsBundle {
  comparison: {
    currentMonth: { label: string; totalExpenseFormatted: string };
    baselineMonth: { label: string; totalExpenseFormatted: string };
    totalDeltaFormatted: string;
    direction: string;
    topIncreases: Array<{
      category: string;
      deltaFormatted: string;
      currentFormatted: string;
      previousFormatted: string;
    }>;
  };
  forecast: {
    month: string;
    daysRemaining: number;
    spentSoFarFormatted: string;
    dailyBurnRateFormatted: string;
    projectedMonthEndFormatted: string;
    overallBudgetFormatted: string | null;
    projectedBudgetStatus: string;
    projectedVarianceFormatted: string | null;
  };
  anomalies: {
    analyzedTransactionCount: number;
    anomalies: Array<{
      severity: string;
      category: string;
      merchant: string;
      date: string;
      amountFormatted: string;
      explanation: string;
    }>;
  };
  recurring: {
    recurringCount: number;
    estimatedMonthlyCommitmentsFormatted: string;
    items: Array<{
      merchant: string;
      category: string;
      cadence: string;
      latestAmountFormatted: string;
      priceChangePercent: number;
      estimatedNextDate: string;
    }>;
  };
}

function renderMarkdownLite(text: string) {
  return text.split("\n").map((line, i) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return (
      <p key={i} className={i > 0 ? "mt-1" : ""}>
        {parts.map((part, j) =>
          part.startsWith("**") && part.endsWith("**") ? (
            <strong key={j} className="font-semibold">
              {part.slice(2, -2)}
            </strong>
          ) : (
            <span key={j}>{part}</span>
          )
        )}
      </p>
    );
  });
}

export function AiAssistantView({
  initialSubTab = "chat",
  onLedgerMutated,
}: {
  initialSubTab?: "chat" | "insights" | "mcp";
  onLedgerMutated: (info?: SavedTransactionToastInfo) => void;
}) {
  const { locale, dict, fmt, catName, pmLabel, txnTypeLabel } = useI18n();
  const [subTab, setSubTab] = useState<"chat" | "insights" | "mcp">(initialSubTab);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [recentRuns, setRecentRuns] = useState<AgentRunItem[]>([]);
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [activeModel, setActiveModel] = useState("trackly-deterministic-v1");
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string | null>(null);
  const [scanningReceipt, setScanningReceipt] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const receiptInputRef = useRef<HTMLInputElement>(null);

  const [insights, setInsights] = useState<InsightsBundle | null>(null);
  const [tokens, setTokens] = useState<ApiTokenItem[]>([]);
  const [newTokenName, setNewTokenName] = useState("Antigravity / Claude MCP");
  const [justCreatedToken, setJustCreatedToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const messagesListRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const loadChat = useCallback(async () => {
    const res = await fetch("/api/v1/ai/chat");
    if (!res.ok) return;
    const data = await res.json();
    setThreadId(data.threadId);
    setMessages(data.messages ?? []);
    setRecentRuns(data.recentRuns ?? []);
    setGeminiConfigured(Boolean(data.geminiConfigured));
    setActiveModel(data.model || "trackly-deterministic-v1");
  }, []);

  const loadInsights = useCallback(async () => {
    const res = await fetch("/api/v1/ai/insights");
    if (res.ok) setInsights(await res.json());
  }, []);

  const loadTokens = useCallback(async () => {
    const res = await fetch("/api/v1/tokens");
    if (res.ok) {
      const data = await res.json();
      setTokens(data.tokens ?? []);
    }
  }, []);

  useEffect(() => {
    loadChat();
    loadInsights();
    loadTokens();
  }, [loadChat, loadInsights, loadTokens]);

  useEffect(() => {
    if (subTab === "chat" && messages.length > 0 && messagesListRef.current) {
      messagesListRef.current.scrollTop = messagesListRef.current.scrollHeight;
    }
  }, [messages, subTab]);

  useEffect(() => {
    return () => {
      if (receiptPreviewUrl) URL.revokeObjectURL(receiptPreviewUrl);
    };
  }, [receiptPreviewUrl]);

  function clearReceiptSelection() {
    if (receiptPreviewUrl) URL.revokeObjectURL(receiptPreviewUrl);
    setReceiptPreviewUrl(null);
    setReceiptFile(null);
    if (receiptInputRef.current) receiptInputRef.current.value = "";
  }

  function handleSelectReceiptFile(file: File | null) {
    if (!file) return;
    setChatError(null);
    if (file.size > 6 * 1024 * 1024) {
      setChatError(dict.ai.receiptTooLarge);
      return;
    }
    if (receiptPreviewUrl) URL.revokeObjectURL(receiptPreviewUrl);
    setReceiptFile(file);
    setReceiptPreviewUrl(URL.createObjectURL(file));
  }

  async function submitReceiptScan() {
    if (!receiptFile || sending || scanningReceipt) return;
    const fileToSend = receiptFile;
    const noteText = input.trim();
    setChatError(null);
    setInput("");
    setScanningReceipt(true);
    setSending(true);

    const optimisticUser: ChatMessageItem = {
      id: `temp-receipt-${Date.now()}`,
      role: "user",
      content: noteText
        ? `🧾 ${fileToSend.name}: ${noteText}`
        : `🧾 ${fileToSend.name}`,
      toolTraces: [],
      proposal: null,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUser]);
    clearReceiptSelection();

    try {
      const formData = new FormData();
      formData.append("file", fileToSend);
      formData.append("mode", "chat");
      formData.append("locale", locale);
      if (threadId) formData.append("threadId", threadId);
      if (noteText) formData.append("note", noteText);

      const res = await fetch("/api/v1/ai/receipt", {
        method: "POST",
        body: formData,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setChatError(data.error ?? dict.ai.receiptErrorGeneric);
        await loadChat();
        return;
      }
      await loadChat();
    } catch {
      setChatError(dict.ai.receiptErrorGeneric);
      await loadChat();
    } finally {
      setScanningReceipt(false);
      setSending(false);
    }
  }

  async function sendMessage(textToSend?: string) {
    if (!textToSend && receiptFile) {
      await submitReceiptScan();
      return;
    }
    const content = (textToSend ?? input).trim();
    if (!content || sending) return;
    setChatError(null);
    setInput("");
    setSending(true);

    const optimisticUser: ChatMessageItem = {
      id: `temp-${Date.now()}`,
      role: "user",
      content,
      toolTraces: [],
      proposal: null,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUser]);

    try {
      const res = await fetch("/api/v1/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: content,
          threadId: threadId ?? undefined,
          locale,
        }),
      });
      if (res.ok) {
        await loadChat();
      }
    } finally {
      setSending(false);
    }
  }

  async function resolveProposal(proposalId: string, action: "APPROVE" | "REJECT") {
    setResolvingId(proposalId);
    const matchingProposal = messages.find((m) => m.proposal?.id === proposalId)?.proposal;
    try {
      const res = await fetch(`/api/v1/ai/proposals/${proposalId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, forceDuplicate: true }),
      });
      if (res.ok) {
        await Promise.all([loadChat(), loadInsights()]);
        if (action === "APPROVE") {
          const p = matchingProposal?.payload;
          onLedgerMutated(
            p
              ? {
                  amountFormatted: p.amountFormatted,
                  label: p.categoryName
                    ? catName(p.categoryName)
                    : p.description,
                  transactionDate: p.transactionDate,
                }
              : undefined
          );
        }
      }
    } finally {
      setResolvingId(null);
    }
  }

  async function startNewThread() {
    const res = await fetch("/api/v1/ai/chat", { method: "DELETE" });
    if (res.ok) {
      const data = await res.json();
      setThreadId(data.threadId);
      setMessages([]);
    }
  }

  async function createToken(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/v1/tokens", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newTokenName }),
    });
    if (res.ok) {
      const data = await res.json();
      setJustCreatedToken(data.token.token);
      setNewTokenName("MCP Client");
      await loadTokens();
    }
  }

  async function revokeToken(id: string) {
    await fetch(`/api/v1/tokens/${id}`, { method: "DELETE" });
    await loadTokens();
  }

  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://trackly.jishuyadav.com";

  const mcpSnippet = JSON.stringify(
    {
      mcpServers: {
        trackly: {
          url: `${origin}/api/mcp`,
          headers: {
            Authorization: `Bearer ${justCreatedToken ?? "trk_YOUR_TOKEN_HERE"}`,
          },
        },
      },
    },
    null,
    2
  );

  function forecastStatusLabel(status: string) {
    if (status === "OVER_BUDGET_RISK") return dict.ai.statusOverBudgetRisk;
    if (status === "ON_TRACK") return dict.ai.statusOnTrack;
    return dict.ai.statusNoBudget;
  }

  return (
    <div className="space-y-4">
      {/* Header + Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
          {(
            [
              { id: "chat", label: dict.ai.tabChat, icon: <Sparkles className="h-3.5 w-3.5" />, desktopOnly: false },
              { id: "insights", label: dict.ai.tabInsights, icon: <Activity className="h-3.5 w-3.5" />, desktopOnly: false },
              { id: "mcp", label: dict.ai.tabMcp, icon: <KeyRound className="h-3.5 w-3.5" />, desktopOnly: subTab !== "mcp" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`${t.desktopOnly ? "hidden md:inline-flex" : "inline-flex"} items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                subTab === t.id
                  ? "bg-white text-indigo-700 shadow-xs dark:bg-slate-900 dark:text-indigo-300"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400"
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span
            title={geminiConfigured ? activeModel : dict.ai.localEngineBadge}
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium ${
              geminiConfigured
                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                : "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                geminiConfigured ? "bg-emerald-500" : "bg-indigo-500"
              }`}
            />
            {geminiConfigured ? dict.ai.aiReadyBadge : dict.ai.localEngineBadge}
          </span>
          {subTab === "chat" && messages.length > 0 && (
            <button
              type="button"
              onClick={startNewThread}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
            >
              <RefreshCw className="h-3 w-3" /> {dict.ai.newChat}
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: CONVERSATIONAL AI ASSISTANT + HITL CARDS */}
      {subTab === "chat" && (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const file = e.dataTransfer.files?.[0];
            if (file && file.type.startsWith("image/")) {
              handleSelectReceiptFile(file);
            }
          }}
          className="rounded-2xl border border-slate-200 bg-white shadow-xs flex flex-col h-[calc(100dvh-13.5rem)] md:h-[calc(100dvh-11.5rem)] min-h-[420px] dark:border-slate-800 dark:bg-slate-900"
        >
          {/* Messages Scroll Area */}
          <div
            ref={messagesListRef}
            className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4"
          >
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center max-w-lg mx-auto space-y-4 py-6">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
                  <Sparkles className="h-6 w-6" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    {dict.ai.welcomeTitle}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {dict.ai.welcomeSubtitle}
                  </p>
                </div>

                {/* v2.0 Receipt Scanner Hero CTA */}
                <button
                  type="button"
                  onClick={() => receiptInputRef.current?.click()}
                  className="w-full flex items-center gap-3 rounded-2xl border border-dashed border-indigo-300 bg-indigo-50/70 px-4 py-3 text-left transition hover:bg-indigo-100/70 dark:border-indigo-500/40 dark:bg-indigo-950/40 dark:hover:bg-indigo-950/60"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
                    <Camera className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-indigo-950 dark:text-indigo-100">
                      {dict.ai.scanReceiptWelcomeCta}
                    </div>
                    <div className="text-[11px] text-indigo-700/80 dark:text-indigo-300/80">
                      {dict.ai.scanReceiptWelcomeSub}
                    </div>
                  </div>
                </button>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full">
                  {dict.ai.starterPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => sendMessage(prompt)}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-left text-xs font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50/50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300"
                    >
                      &ldquo;{prompt}&rdquo;
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col ${
                    m.role === "user" ? "items-end" : "items-start"
                  } space-y-2`}
                >
                  <div
                    className={`max-w-[90%] sm:max-w-[78%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                      m.role === "user"
                        ? "bg-indigo-600 text-white"
                        : "bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100"
                    }`}
                  >
                    {renderMarkdownLite(m.content)}
                  </div>

                  {/* Interactive Human-in-the-Loop Confirmation Card */}
                  {m.proposal && (
                    <div className="w-full max-w-md rounded-2xl border border-indigo-200 bg-white p-4 shadow-sm space-y-3 dark:border-indigo-500/30 dark:bg-slate-950">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-700 dark:text-indigo-300">
                          <ShieldCheck className="h-4 w-4" />
                          {dict.ai.proposalTitle}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            m.proposal.status === "APPROVED"
                              ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                              : m.proposal.status === "REJECTED"
                                ? "bg-slate-100 text-slate-500 dark:bg-slate-800"
                                : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                          }`}
                        >
                          {m.proposal.status === "APPROVED"
                            ? dict.ai.statusApproved
                            : m.proposal.status === "REJECTED"
                              ? dict.ai.statusRejected
                              : dict.ai.statusPending}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div>
                          <div className="text-slate-400 text-[11px]">{dict.ai.fieldAmount}</div>
                          <div className="text-base font-bold tabular-nums text-slate-900 dark:text-white">
                            {m.proposal.payload.amountFormatted}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400 text-[11px]">{dict.ai.fieldDate}</div>
                          <div className="font-semibold text-slate-800 dark:text-slate-200">
                            {m.proposal.payload.transactionDate}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400 text-[11px]">{dict.ai.fieldCategory}</div>
                          <div className="font-semibold text-slate-800 dark:text-slate-200">
                            {m.proposal.payload.categoryName
                              ? catName(m.proposal.payload.categoryName)
                              : txnTypeLabel(m.proposal.payload.type)}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400 text-[11px]">
                            {dict.ai.fieldAccountMethod}
                          </div>
                          <div className="font-semibold text-slate-800 dark:text-slate-200">
                            {m.proposal.payload.sourceAccountName ??
                              m.proposal.payload.destinationAccountName ??
                              "—"}{" "}
                            · {pmLabel(m.proposal.payload.paymentMethod)}
                          </div>
                        </div>
                        <div className="col-span-2">
                          <div className="text-slate-400 text-[11px]">
                            {dict.ai.fieldDescription}
                          </div>
                          <div className="font-medium text-slate-700 dark:text-slate-300">
                            {m.proposal.payload.description}
                          </div>
                        </div>
                      </div>

                      {m.proposal.duplicateWarning && m.proposal.status === "PENDING" && (
                        <div className="flex items-start gap-2 rounded-xl bg-amber-50 p-2.5 text-[11px] text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                          <span>{m.proposal.duplicateWarning}</span>
                        </div>
                      )}

                      {m.proposal.status === "PENDING" && (
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            disabled={resolvingId === m.proposal.id}
                            onClick={() => resolveProposal(m.proposal!.id, "APPROVE")}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            {dict.ai.approveAndSave}
                          </button>
                          <button
                            type="button"
                            disabled={resolvingId === m.proposal.id}
                            onClick={() => resolveProposal(m.proposal!.id, "REJECT")}
                            className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                          >
                            <XCircle className="h-4 w-4" />
                            {dict.ai.discard}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
            {scanningReceipt && (
              <div className="flex items-center gap-2 rounded-2xl bg-indigo-50 px-4 py-3 text-xs font-semibold text-indigo-700 w-fit dark:bg-indigo-950/60 dark:text-indigo-300">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{dict.ai.scanningReceiptStatus}</span>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Receipt Error Banner */}
          {chatError && (
            <div className="mx-3 mb-2 flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300">
              <span>{chatError}</span>
              <button
                type="button"
                onClick={() => setChatError(null)}
                className="rounded p-0.5 hover:bg-rose-100 dark:hover:bg-rose-900/60"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Attached Receipt Thumbnail Preview */}
          {receiptFile && receiptPreviewUrl && (
            <div className="mx-3 mb-2 flex items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50/70 p-2 dark:border-indigo-500/30 dark:bg-indigo-950/40">
              <div className="flex items-center gap-2.5 min-w-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={receiptPreviewUrl}
                  alt="Receipt preview"
                  className="h-11 w-11 shrink-0 rounded-lg object-cover border border-indigo-200 dark:border-indigo-700"
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-indigo-950 dark:text-indigo-100 truncate">
                    {receiptFile.name} ({Math.max(1, Math.round(receiptFile.size / 1024))} KB)
                  </div>
                  <div className="text-[11px] text-indigo-700/80 dark:text-indigo-300/80 truncate">
                    {dict.ai.receiptAttachedHint}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={clearReceiptSelection}
                aria-label={dict.common.close}
                className="rounded-lg p-1.5 text-indigo-600 hover:bg-indigo-100 dark:text-indigo-300 dark:hover:bg-indigo-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Hidden File Input for Receipt Photo / UPI Screenshot */}
          <input
            ref={receiptInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/*"
            onChange={(e) => handleSelectReceiptFile(e.target.files?.[0] ?? null)}
            className="hidden"
          />

          {/* Chat Input + Receipt Camera & Upload Triggers */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="border-t border-slate-100 p-3 flex items-center gap-1.5 sm:gap-2 dark:border-slate-800"
          >
            <button
              type="button"
              disabled={sending}
              onClick={() => setCameraOpen(true)}
              title="Take Receipt Photo"
              aria-label="Take Receipt Photo"
              className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/70 px-2.5 sm:px-3 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300"
            >
              <Camera className="h-4 w-4" />
              <span className="hidden sm:inline">Camera</span>
            </button>
            <button
              type="button"
              disabled={sending}
              onClick={() => receiptInputRef.current?.click()}
              title={dict.ai.scanReceiptBtn}
              aria-label={dict.ai.scanReceiptBtn}
              className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 sm:px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Upload className="h-4 w-4" />
              <span className="hidden sm:inline">Upload</span>
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                receiptFile ? dict.ai.receiptAttachedHint : dict.ai.inputPlaceholder
              }
              className="flex-1 min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-base sm:text-sm outline-none focus:border-indigo-500 focus:bg-white dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="submit"
              disabled={sending || (!input.trim() && !receiptFile)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {sending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              <span className="hidden sm:inline">
                {sending ? dict.ai.thinking : dict.ai.send}
              </span>
            </button>
          </form>
        </div>
      )}

      {/* TAB 2: AUTONOMOUS SPENDING ANALYST & FORECAST */}
      {subTab === "insights" && insights && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Month-over-Month Variance */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-indigo-600" />
                {dict.ai.momTitle}
              </h3>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold tabular-nums dark:bg-slate-800">
                {insights.comparison.totalDeltaFormatted}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {insights.comparison.currentMonth.label} ({insights.comparison.currentMonth.totalExpenseFormatted}) vs{" "}
              {insights.comparison.baselineMonth.label} ({insights.comparison.baselineMonth.totalExpenseFormatted})
            </p>
            {insights.comparison.topIncreases.length === 0 ? (
              <p className="text-xs text-emerald-600 font-medium">
                {dict.ai.momLowerOrEqual}
              </p>
            ) : (
              <div className="space-y-2">
                {insights.comparison.topIncreases.map((item) => (
                  <div
                    key={item.category}
                    className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs dark:bg-slate-950"
                  >
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {catName(item.category)}
                    </span>
                    <span className="font-bold tabular-nums text-rose-600 dark:text-rose-400">
                      {item.deltaFormatted}{" "}
                      <span className="font-normal text-slate-400">
                        ({item.currentFormatted} vs {item.previousFormatted})
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Predictive Month-End Budget Forecast */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Activity className="h-4 w-4 text-emerald-600" />
                {dict.ai.forecastTitle}
              </h3>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  insights.forecast.projectedBudgetStatus === "OVER_BUDGET_RISK"
                    ? "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300"
                    : "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                }`}
              >
                {forecastStatusLabel(insights.forecast.projectedBudgetStatus)}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950">
                <div className="text-[11px] text-slate-400">
                  {dict.ai.projectedMonthEnd}
                </div>
                <div className="text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                  {insights.forecast.projectedMonthEndFormatted}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950">
                <div className="text-[11px] text-slate-400">
                  {dict.ai.dailyBurnRate}
                </div>
                <div className="text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                  {insights.forecast.dailyBurnRateFormatted}
                  {dict.ai.perDay}
                </div>
              </div>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {fmt(dict.ai.daysLeftIn, {
                days: insights.forecast.daysRemaining,
                month: insights.forecast.month,
              })}{" "}
              {insights.forecast.overallBudgetFormatted
                ? fmt(dict.ai.budgetForecastLine, {
                    budget: insights.forecast.overallBudgetFormatted,
                    variance: insights.forecast.projectedVarianceFormatted ?? "",
                  })
                : dict.ai.setBudgetHint}
            </p>
          </div>

          {/* Anomalies */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              {dict.ai.anomalyTitle}
            </h3>
            {insights.anomalies.anomalies.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {fmt(dict.ai.noAnomalies, {
                  count: insights.anomalies.analyzedTransactionCount,
                })}
              </p>
            ) : (
              <div className="space-y-2">
                {insights.anomalies.anomalies.map((a, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200"
                  >
                    <div className="font-semibold">
                      [{a.severity}] {catName(a.category)} · {a.amountFormatted} ({a.date})
                    </div>
                    <div className="mt-0.5 opacity-90">{a.explanation}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Subscription & Recurring Intelligence */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Repeat className="h-4 w-4 text-indigo-600" />
                {dict.ai.recurringTitle}
              </h3>
              <span className="text-xs font-bold tabular-nums text-indigo-600 dark:text-indigo-400">
                ~{insights.recurring.estimatedMonthlyCommitmentsFormatted}
                {dict.ai.perMonth}
              </span>
            </div>
            {insights.recurring.items.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {dict.ai.noRecurring}
              </p>
            ) : (
              <div className="space-y-2">
                {insights.recurring.items.map((r) => (
                  <div
                    key={r.merchant}
                    className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs dark:bg-slate-950"
                  >
                    <div>
                      <div className="font-semibold text-slate-800 dark:text-slate-200">
                        {r.merchant}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {r.cadence} ·{" "}
                        {fmt(dict.ai.nextEstimate, { date: r.estimatedNextDate })}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold tabular-nums text-slate-900 dark:text-white">
                        {r.latestAmountFormatted}
                      </div>
                      {r.priceChangePercent !== 0 && (
                        <div
                          className={`text-[10px] font-semibold ${
                            r.priceChangePercent > 0 ? "text-rose-600" : "text-emerald-600"
                          }`}
                        >
                          {r.priceChangePercent > 0 ? "↑" : "↓"}
                          {Math.abs(r.priceChangePercent)}% {dict.ai.vsPrev}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: REMOTE MCP SERVER & AGENT OBSERVABILITY */}
      {subTab === "mcp" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {dict.ai.mcpTitle}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {dict.ai.mcpSubtitle}
                </p>
              </div>

              <form onSubmit={createToken} className="flex gap-2">
                <input
                  type="text"
                  required
                  value={newTokenName}
                  onChange={(e) => setNewTokenName(e.target.value)}
                  placeholder={dict.ai.tokenPlaceholder}
                  className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-base sm:text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
                >
                  {dict.ai.generateToken}
                </button>
              </form>

              {justCreatedToken && (
                <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 space-y-1.5 dark:border-emerald-700 dark:bg-emerald-950/40">
                  <div className="text-xs font-bold text-emerald-800 dark:text-emerald-200">
                    {dict.ai.copyTokenWarning}
                  </div>
                  <code className="block break-all rounded bg-white/80 p-2 font-mono text-xs text-slate-900 dark:bg-slate-900 dark:text-emerald-300">
                    {justCreatedToken}
                  </code>
                </div>
              )}

              {/* Active Tokens */}
              <div className="space-y-2">
                {tokens.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs dark:bg-slate-950"
                  >
                    <div>
                      <div className="font-semibold text-slate-800 dark:text-slate-200">
                        {t.name}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400">
                        {t.tokenPrefix}••••••
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => revokeToken(t.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      title={dict.ai.revokeToken}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Copyable MCP Config */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    {dict.ai.mcpConfigTitle}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(mcpSnippet);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1800);
                    }}
                    className="inline-flex items-center gap-1 text-indigo-600 hover:underline dark:text-indigo-400"
                  >
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? dict.ai.copied : dict.ai.copy}
                  </button>
                </div>
                <pre className="overflow-x-auto rounded-xl bg-slate-950 p-3 text-[11px] text-slate-200">
                  {mcpSnippet}
                </pre>
              </div>
            </div>
          </div>

          {/* Agent Observability & Tool-Call Trace Log */}
          <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {dict.ai.tracesTitle}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {dict.ai.tracesSubtitle}
            </p>
            {recentRuns.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">
                {dict.ai.noTraces}
              </p>
            ) : (
              <div className="space-y-2">
                {recentRuns.map((run) => (
                  <div
                    key={run.id}
                    className="rounded-xl bg-slate-50 p-3 text-xs space-y-1 dark:bg-slate-950"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                        {run.source} · {run.provider}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">
                        {run.latencyMs}ms · {run.status}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {dict.ai.toolsLabel}{" "}
                      {run.toolNames.length ? run.toolNames.join(", ") : dict.ai.directResponse}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <CameraCaptureModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCaptured={(file) => handleSelectReceiptFile(file)}
      />
    </div>
  );
}
