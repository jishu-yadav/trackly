import { PrismaClient } from "@prisma/client";
import {
  executeFinancialTool,
  FINANCIAL_TOOLS,
  ProposalPayload,
} from "./tools";
import { formatLocalDate } from "@/lib/dates";
import { getLocaleMeta, isSupportedLocale, localizeCategoryName } from "@/lib/i18n/registry";

const DEVANAGARI_RE = /[\u0900-\u097F]/;

/** Maps common Hindi & Hinglish words to canonical English category names for deterministic extraction */
const HINDI_CATEGORY_HINTS: Array<[RegExp, string]> = [
  [/किराना|सब्जी|सब्ज़ी|दूध|राशन|फल|kirana|sabzi|sabji|doodh|rashan/i, "Groceries"],
  [/खाना|डिनर|लंच|नाश्ता|रेस्टोरेंट|चाय|कॉफी|khana|nashta|chai/i, "Dining & Eating Out"],
  [/पेट्रोल|डीजल|डीज़ल|ईंधन|petrol|diesel/i, "Petrol & Fuel"],
  [/फ्लाइट|हवाई|flight/i, "Flights"],
  [/होटल|यात्रा|घूमना|सफ़र|सफर|yatra|safar/i, "Travel & Stays"],
  [/ऑटो|कैब|टैक्सी|मेट्रो|बस|रिक्शा|auto|riksha|rickshaw/i, "Local Transport"],
  [/किराया|रेंट|kiraya/i, "Rent"],
  [/बिजली|बिल|वाईफाई|मोबाइल रिचार्ज|bijli|recharge/i, "Electricity & e-Bill"],
  [/घरेलू|घर का सामान|सिलेंडर|गैस|gharelu|cylinder/i, "Household"],
  [/उपहार|गिफ्ट|शादी|जन्मदिन|uphar|tohfa/i, "Gifting"],
  [/शॉपिंग|कपड़े|जूते|kapde/i, "Shopping"],
  [/दवाई|दवा|डॉक्टर|अस्पताल|स्वास्थ्य|dawai|dawa|hospital/i, "Healthcare"],
  [/सब्सक्रिप्शन|नेटफ्लिक्स|हॉटस्टार/i, "Subscriptions"],
  [/मूवी|फिल्म|मनोरंजन/i, "Entertainment"],
  [/पढ़ाई|शिक्षा|किताब|फीस|padhai|kitaab/i, "Education"],
  [/सैलरी|वेतन|तनख्वाह|vetan|tankhwah/i, "Salary"],
];

function detectHindiCategoryHint(text: string): string | null {
  for (const [re, canonical] of HINDI_CATEGORY_HINTS) {
    if (re.test(text)) return canonical;
  }
  return null;
}

export interface ExecutedToolTrace {
  name: string;
  durationMs: number;
  ok: boolean;
}

export interface AgentTurnResult {
  threadId: string;
  reply: string;
  provider: "gemini" | "local-fallback";
  model: string;
  latencyMs: number;
  toolTraces: ExecutedToolTrace[];
  proposal: {
    id: string;
    status: string;
    payload: ProposalPayload;
    duplicateWarning: string | null;
  } | null;
}

function buildSystemInstruction(today: string, locale?: string): string {
  const activeLocale = isSupportedLocale(locale) ? locale : "en";
  const localeMeta = getLocaleMeta(activeLocale);
  const languageRule =
    activeLocale === "hi"
      ? `6. LANGUAGE: The user's interface is set to Hindi (हिन्दी). Reply in clear, natural everyday Hindi (Devanagari script, PhonePe/Khatabook style — avoid stiff textbook words). Keep ₹ amounts in standard digits (e.g., ₹450, ₹1,24,500) and pass canonical English category/tool arguments when calling backend tools. Understand Hindi, Hinglish, and English user inputs seamlessly.`
      : `6. LANGUAGE: The user's interface is set to ${localeMeta.englishName}. Reply in ${localeMeta.englishName} by default, or match the user's language (including Hindi/Hinglish) if they write in another language. Always pass canonical English category/tool arguments when calling backend tools.`;

  return `You are Trackly AI, an India-first personal finance assistant powered by a strict double-entry accounting ledger (INR ₹).
Today's date is ${today} (IST).

STRICT RULES:
1. NEVER hallucinate balances, totals, or transaction history. ALWAYS call the provided backend tools to read actual data.
2. For any request to record a new expense, income, transfer, credit card bill payment, or refund:
   - First call get_accounts_and_categories if you don't know the user's exact accounts/categories yet.
   - If the amount is missing, ask a concise clarifying question.
   - If the user didn't specify which account they paid from and they have multiple accounts, either ask a brief clarifying question OR if the user gave enough context (e.g. "credit card", "cash", "UPI", bank name like "HDFC"/"ICICI"/"SBI"), call propose_transaction so they can review and confirm via the interactive card.
   - NEVER call commit_transaction on a newly proposed transaction unless the user explicitly confirmed an existing proposalId in a follow-up message.
3. For spending analysis questions (e.g., "Why did I spend more this month?", "Where did my money go?", "Any unusual spending?", "Forecast month-end spend", "Find recurring bills"):
   - Call the corresponding analytics tools (compare_monthly_expenses, get_monthly_spending, detect_spending_anomalies, forecast_month_end_spend, find_recurring_transactions, get_budget_status).
   - Explain clearly with exact ₹ amounts in Indian numbering format (e.g., ₹8,450, ₹1,24,500) and concise bullet points.
4. Credit card rules: card purchases count as expenses immediately; paying a credit card bill is a CC_REPAYMENT liability settlement (never double-counted as an expense); self-transfers between own accounts are TRANSFER (neither income nor expense).
5. Keep replies concise, practical, and easy to read on an iPhone screen.
${languageRule}`;
}

/**
 * Tools that mutate the double-entry ledger directly are architecturally excluded
 * from the in-app LLM function list so indirect prompt injection cannot bypass
 * Human-in-the-Loop (HITL) approval. Only explicit UI clicks on /api/v1/ai/proposals/[id]
 * may invoke commit_transaction.
 */
export const IN_APP_LLM_BLOCKED_TOOLS = new Set([
  "commit_transaction",
  "update_transaction",
  "void_transaction",
]);

export function toGeminiFunctionDeclarations() {
  return FINANCIAL_TOOLS.filter((t) => !IN_APP_LLM_BLOCKED_TOOLS.has(t.name)).map((t) => ({
    name: t.name,
    description: t.description,
    parameters: {
      type: "OBJECT",
      properties: Object.fromEntries(
        Object.entries(t.parameters.properties).map(([k, v]) => {
          const prop = v as Record<string, unknown>;
          return [
            k,
            {
              type: String(prop.type ?? "string").toUpperCase(),
              ...(prop.description ? { description: prop.description } : {}),
              ...(prop.enum ? { enum: prop.enum } : {}),
            },
          ];
        })
      ),
      ...(t.parameters.required ? { required: t.parameters.required } : {}),
    },
  }));
}

interface GeminiPart {
  text?: string;
  functionCall?: { name: string; args?: Record<string, unknown> };
  functionResponse?: { name: string; response: Record<string, unknown> };
}

interface GeminiContent {
  role: "user" | "model";
  parts: GeminiPart[];
}

async function runGeminiAgentLoop(
  db: PrismaClient,
  userId: string,
  threadId: string,
  history: Array<{ role: string; content: string }>,
  userMessage: string,
  apiKey: string,
  model: string,
  locale?: string
) {
  const today = formatLocalDate();
  const contents: GeminiContent[] = history.slice(-10).map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));
  contents.push({ role: "user", parts: [{ text: userMessage }] });

  const toolTraces: ExecutedToolTrace[] = [];
  let createdProposalId: string | null = null;
  let finalReply = "";

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;

  for (let round = 0; round < 5; round++) {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: buildSystemInstruction(today, locale) }] },
        contents,
        tools: [{ functionDeclarations: toGeminiFunctionDeclarations() }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 1024 },
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Gemini API ${res.status}: ${errText.slice(0, 200)}`);
    }

    const data = await res.json();
    const candidate = data.candidates?.[0];
    const parts: GeminiPart[] = candidate?.content?.parts ?? [];
    const functionCalls = parts.filter((p) => p.functionCall);

    if (functionCalls.length === 0) {
      finalReply = parts
        .map((p) => p.text ?? "")
        .join("\n")
        .trim();
      break;
    }

    // Record model's tool call turn
    contents.push({ role: "model", parts });

    // Execute every tool call through the validated backend registry (blocking direct write tools)
    const responseParts: GeminiPart[] = [];
    for (const fcPart of functionCalls) {
      const call = fcPart.functionCall!;
      const t0 = Date.now();
      if (IN_APP_LLM_BLOCKED_TOOLS.has(call.name)) {
        toolTraces.push({ name: call.name, durationMs: 0, ok: false });
        responseParts.push({
          functionResponse: {
            name: call.name,
            response: {
              error:
                "Blocked by Human-in-the-Loop policy: direct ledger mutations require explicit user confirmation in the UI.",
            },
          },
        });
        continue;
      }
      try {
        const toolResult = await executeFinancialTool(
          db,
          userId,
          call.name,
          call.args ?? {},
          { threadId }
        );
        toolTraces.push({ name: call.name, durationMs: Date.now() - t0, ok: true });
        if (call.name === "propose_transaction" && typeof toolResult.proposalId === "string") {
          createdProposalId = toolResult.proposalId;
        }
        responseParts.push({
          functionResponse: { name: call.name, response: toolResult },
        });
      } catch (err) {
        toolTraces.push({ name: call.name, durationMs: Date.now() - t0, ok: false });
        responseParts.push({
          functionResponse: {
            name: call.name,
            response: { error: err instanceof Error ? err.message : "Tool execution failed" },
          },
        });
      }
    }

    contents.push({ role: "user", parts: responseParts });
  }

  if (!finalReply) {
    const useHi = locale === "hi" || DEVANAGARI_RE.test(userMessage);
    finalReply = createdProposalId
      ? useHi
        ? "मैंने यह लेन-देन तैयार कर दिया है—कृपया नीचे दिए गए कार्ड की जाँच करें और सेव करने के लिए **पुष्टि करें और सेव करें** दबाएँ।"
        : "I've prepared this transaction for you—please review the confirmation card below and approve to save it to your ledger."
      : useHi
        ? "हो गया! कोई और खर्च जोड़ना हो या हिसाब देखना हो तो बताएँ।"
        : "Done! Let me know if you'd like to log another expense or inspect your spending.";
  }

  return { reply: finalReply, toolTraces, createdProposalId };
}

/**
 * Deterministic local NLP + tool router used when GEMINI_API_KEY is not configured
 * (enables full offline testing, evals, and immediate localhost interaction).
 */
export async function runLocalDeterministicAgent(
  db: PrismaClient,
  userId: string,
  threadId: string,
  userMessage: string,
  locale?: string
) {
  const text = userMessage.trim();
  const lower = text.toLowerCase();
  const useHi = locale === "hi" || DEVANAGARI_RE.test(text);
  const toolTraces: ExecutedToolTrace[] = [];
  let createdProposalId: string | null = null;

  const callTool = async (name: string, args: Record<string, unknown> = {}) => {
    const t0 = Date.now();
    const res = await executeFinancialTool(db, userId, name, args, { threadId });
    toolTraces.push({ name, durationMs: Date.now() - t0, ok: true });
    return res;
  };

  // 1. Month-over-Month variance ("why did i spend more", "compare", "last month", Hindi)
  if (
    lower.includes("compare") ||
    lower.includes("more this month") ||
    lower.includes("vs last month") ||
    lower.includes("difference") ||
    text.includes("तुलना") ||
    text.includes("पिछले महीने से") ||
    text.includes("ज़्यादा खर्च")
  ) {
    const cmp = (await callTool("compare_monthly_expenses")) as {
      currentMonth: { label: string; totalExpenseFormatted: string };
      baselineMonth: { label: string; totalExpenseFormatted: string };
      totalDeltaFormatted: string;
      direction: string;
      topIncreases: Array<{ category: string; deltaFormatted: string; currentFormatted: string; previousFormatted: string }>;
      topDecreases: Array<{ category: string; deltaFormatted: string }>;
    };
    if (useHi) {
      const incLines = cmp.topIncreases.length
        ? cmp.topIncreases
            .map(
              (c) =>
                `• **${localizeCategoryName(c.category, "hi")}:** ${c.deltaFormatted} (${c.currentFormatted} बनाम ${c.previousFormatted})`
            )
            .join("\n")
        : "• पिछले महीने की तुलना में किसी श्रेणी में खर्च नहीं बढ़ा है।";
      return {
        reply: `**${cmp.currentMonth.label}** में आपने **${cmp.currentMonth.totalExpenseFormatted}** खर्च किए, जबकि ${cmp.baselineMonth.label} में **${cmp.baselineMonth.totalExpenseFormatted}** थे (**${cmp.totalDeltaFormatted}**).\n\n**सबसे ज़्यादा बढ़ोतरी:**\n${incLines}`,
        toolTraces,
        createdProposalId,
      };
    }
    const incLines = cmp.topIncreases.length
      ? cmp.topIncreases
          .map(
            (c) =>
              `• **${c.category}:** ${c.deltaFormatted} (${c.currentFormatted} vs ${c.previousFormatted})`
          )
          .join("\n")
      : "• No category increases compared to last month.";
    const decLines = cmp.topDecreases.length
      ? "\n\n**Biggest reductions:**\n" +
        cmp.topDecreases.map((c) => `• **${c.category}:** ${c.deltaFormatted}`).join("\n")
      : "";
    return {
      reply: `In **${cmp.currentMonth.label}**, you've spent **${cmp.currentMonth.totalExpenseFormatted}** compared to **${cmp.baselineMonth.totalExpenseFormatted}** in ${cmp.baselineMonth.label} (**${cmp.totalDeltaFormatted}**).\n\n**Biggest increases:**\n${incLines}${decLines}`,
      toolTraces,
      createdProposalId,
    };
  }

  // 2. Predictive budget forecast
  if (
    lower.includes("forecast") ||
    lower.includes("month-end") ||
    lower.includes("month end") ||
    lower.includes("predict") ||
    text.includes("अनुमान") ||
    text.includes("महीने के अंत")
  ) {
    const fc = (await callTool("forecast_month_end_spend")) as {
      month: string;
      spentSoFarFormatted: string;
      dailyBurnRateFormatted: string;
      projectedMonthEndFormatted: string;
      overallBudgetFormatted: string | null;
      projectedBudgetStatus: string;
      projectedVarianceFormatted: string | null;
      daysRemaining: number;
    };
    if (useHi) {
      const budgetNote = fc.overallBudgetFormatted
        ? `\n• **मासिक बजट:** ${fc.overallBudgetFormatted} (${fc.projectedBudgetStatus === "ON_TRACK" ? "बजट में" : "बजट से ज़्यादा खतरा"}: ${fc.projectedVarianceFormatted})`
        : "\n• अधिक खर्च अलर्ट पाने के लिए **बजट** टैब में कुल मासिक बजट सेट करें।";
      return {
        reply: `**${fc.month} खर्च अनुमान** (${fc.daysRemaining} दिन बाकी):\n• **अब तक खर्च:** ${fc.spentSoFarFormatted} (औसत ${fc.dailyBurnRateFormatted}/दिन)\n• **महीने के अंत तक अनुमानित खर्च:** **${fc.projectedMonthEndFormatted}**${budgetNote}`,
        toolTraces,
        createdProposalId,
      };
    }
    const budgetNote = fc.overallBudgetFormatted
      ? `\n• **Monthly Budget:** ${fc.overallBudgetFormatted} (${fc.projectedBudgetStatus === "ON_TRACK" ? "On track" : "Over-budget risk"} by ${fc.projectedVarianceFormatted})`
      : "\n• Set an overall monthly budget in **Budgets** to track surplus/overrun.";
    return {
      reply: `**${fc.month} Spending Forecast** (${fc.daysRemaining} days left):\n• **Spent so far:** ${fc.spentSoFarFormatted} (avg ${fc.dailyBurnRateFormatted}/day)\n• **Projected month-end total:** **${fc.projectedMonthEndFormatted}**${budgetNote}`,
      toolTraces,
      createdProposalId,
    };
  }

  // 3. Anomalies
  if (
    lower.includes("anomal") ||
    lower.includes("unusual") ||
    lower.includes("spike") ||
    text.includes("असामान्य") ||
    text.includes("अचानक बढ़े")
  ) {
    const res = (await callTool("detect_spending_anomalies")) as {
      anomalies: Array<{ explanation: string; severity: string }>;
    };
    const body = res.anomalies.length
      ? res.anomalies.map((a) => `• [${a.severity}] ${a.explanation}`).join("\n")
      : useHi
        ? "पिछले 90 दिनों की तुलना में इस महीने कोई असामान्य बड़ा खर्च नहीं मिला।"
        : "No unusual spending spikes detected this month compared to your 90-day baseline.";
    return {
      reply: `${useHi ? "**असामान्य खर्च जाँच:**" : "**Spending Anomaly Check:**"}\n${body}`,
      toolTraces,
      createdProposalId,
    };
  }

  // 4. Recurring / subscriptions
  if (
    lower.includes("recurring") ||
    lower.includes("subscription") ||
    lower.includes("emi") ||
    text.includes("नियमित बिल") ||
    text.includes("सब्सक्रिप्शन")
  ) {
    const rec = (await callTool("find_recurring_transactions")) as {
      recurringCount: number;
      estimatedMonthlyCommitmentsFormatted: string;
      items: Array<{ merchant: string; latestAmountFormatted: string; cadence: string; estimatedNextDate: string; priceChangePercent: number }>;
    };
    const body = rec.items.length
      ? rec.items
          .map(
            (r) =>
              `• **${r.merchant}** — ${r.latestAmountFormatted} (${r.cadence}, ${useHi ? "अगला" : "next"} ~${r.estimatedNextDate}${r.priceChangePercent > 0 ? `, ↑${r.priceChangePercent}%` : ""})`
          )
          .join("\n")
      : useHi
        ? "अभी तक कोई नियमित बिल नहीं मिला—खर्च दर्ज करते रहें, सिस्टम अपने आप पहचान लेगा।"
        : "No repeating recurring merchants detected yet—keep logging expenses and I'll spot subscriptions automatically.";
    return {
      reply: useHi
        ? `**${rec.recurringCount}** नियमित खर्च मिले (~**${rec.estimatedMonthlyCommitmentsFormatted}/महीना**):\n${body}`
        : `Found **${rec.recurringCount}** recurring commitments (~**${rec.estimatedMonthlyCommitmentsFormatted}/month**):\n${body}`,
      toolTraces,
      createdProposalId,
    };
  }

  // 5. Budgets
  if (
    lower.includes("budget") ||
    lower.includes("safely spend") ||
    lower.includes("safe to spend") ||
    text.includes("बजट")
  ) {
    const [bRes, sRes] = await Promise.all([
      callTool("get_budget_status"),
      callTool("get_monthly_spending", { preset: "this_month" }),
    ]);
    const budgets = (bRes.budgets as Array<{ name: string; spent: string; limit: string; utilizationPercent: number; remaining: string }>) ?? [];
    const safe = sRes.safeToSpendPerDay as string | null;
    const lines = budgets.length
      ? budgets
          .map((b) =>
            useHi
              ? `• **${b.name}:** ${b.spent} / ${b.limit} (${b.utilizationPercent}% · ${b.remaining} बाकी)`
              : `• **${b.name}:** ${b.spent} / ${b.limit} (${b.utilizationPercent}% · ${b.remaining} left)`
          )
          .join("\n")
      : useHi
        ? "अभी कोई बजट सेट नहीं है।"
        : "No active budgets configured yet.";
    return {
      reply: useHi
        ? `**मासिक बजट स्थिति:**\n${lines}${safe ? `\n\nबाकी महीने के लिए आप रोज़ाना **${safe}/दिन** सुरक्षित रूप से खर्च कर सकते हैं।` : ""}`
        : `**Monthly Budget Status:**\n${lines}${safe ? `\n\nYou can safely spend **${safe}/day** for the rest of the month.` : ""}`,
      toolTraces,
      createdProposalId,
    };
  }

  // 6. Account balances
  if (
    lower.includes("balance") ||
    lower.includes("how much money") ||
    lower.includes("credit card due") ||
    lower.includes("owe") ||
    text.includes("बैलेंस") ||
    text.includes("कितने पैसे") ||
    text.includes("बकाया")
  ) {
    const bal = (await callTool("get_account_balance")) as {
      totalLiquidBalanceFormatted: string;
      totalCreditCardOutstandingFormatted: string;
      netWorthFormatted: string;
      accounts: Array<{ name: string; type: string; balanceFormatted: string }>;
    };
    const lines = bal.accounts.map((a) => `• **${a.name}** (${a.type.replace("_", " ")}): ${a.balanceFormatted}`).join("\n");
    return {
      reply: useHi
        ? `**खातों का बैलेंस:**\n• बैंक व नकद बैलेंस: **${bal.totalLiquidBalanceFormatted}**\n• क्रेडिट कार्ड बकाया: **${bal.totalCreditCardOutstandingFormatted}**\n• शुद्ध स्थिति: **${bal.netWorthFormatted}**\n\n${lines}`
        : `**Account Balances:**\n• Liquid Balance: **${bal.totalLiquidBalanceFormatted}**\n• Credit Card Outstanding: **${bal.totalCreditCardOutstandingFormatted}**\n• Net Position: **${bal.netWorthFormatted}**\n\n${lines}`,
      toolTraces,
      createdProposalId,
    };
  }

  // 7. Monthly report
  if (
    lower.includes("report") ||
    lower.includes("summary") ||
    lower.includes("where did") ||
    lower.includes("how much did i spend") ||
    text.includes("कहाँ खर्च") ||
    text.includes("कितना खर्च") ||
    text.includes("रिपोर्ट")
  ) {
    const preset =
      lower.includes("today") || text.includes("आज")
        ? "today"
        : lower.includes("week") || text.includes("सप्ताह")
          ? "this_week"
          : lower.includes("last month") || text.includes("पिछले महीने")
            ? "last_month"
            : "this_month";
    const sp = (await callTool("get_monthly_spending", { preset })) as {
      period: string;
      totalSpent: string;
      totalIncome: string;
      netSavings: string;
      savingsRatePercent: number;
      categories: Array<{ name: string; amount: string; percent: number }>;
    };
    const cats = sp.categories
      .slice(0, 5)
      .map(
        (c) =>
          `• **${useHi ? localizeCategoryName(c.name, "hi") : c.name}:** ${c.amount} (${c.percent}%)`
      )
      .join("\n");
    return {
      reply: useHi
        ? `**${sp.period} सारांश:**\n• **कुल खर्च:** ${sp.totalSpent} · **कुल आय:** ${sp.totalIncome}\n• **कुल बचत:** ${sp.netSavings} (${sp.savingsRatePercent}% बचत दर)\n\n**प्रमुख श्रेणियाँ:**\n${cats || "• अभी कोई खर्च दर्ज नहीं है।"}`
        : `**${sp.period} Summary:**\n• **Spent:** ${sp.totalSpent} · **Income:** ${sp.totalIncome}\n• **Net Savings:** ${sp.netSavings} (${sp.savingsRatePercent}% savings rate)\n\n**Top Categories:**\n${cats || "• No expenses recorded yet."}`,
      toolTraces,
      createdProposalId,
    };
  }

  // 8. Natural-language transaction extraction (English, Hindi & Hinglish)
  const amountMatch = text.match(/(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d{1,2})?)/i);
  if (amountMatch) {
    const rawAmount = amountMatch[1].replace(/,/g, "");
    const amountNum = Number(rawAmount);
    if (amountNum > 0) {
      const ctx = (await callTool("get_accounts_and_categories")) as {
        accounts: Array<{ name: string; type: string }>;
      };

      const isIncome =
        /\b(received|credited|salary|earned|freelance|income|cashback)\b/i.test(text) ||
        /सैलरी|वेतन|मिले|आय|कैशबैक/.test(text);
      const isCCRepay =
        /\b(card bill|credit card bill|paid.*card|repay.*card)\b/i.test(text) ||
        /कार्ड.*बिल/.test(text);
      const isTransfer =
        (/\b(transferred|transfer|moved)\b/i.test(text) || /ट्रांसफर/.test(text)) &&
        !isCCRepay;
      const isRefund =
        /\b(refund|refunded|reversed)\b/i.test(text) || /रिफंड|वापस आए/.test(text);

      const type = isCCRepay
        ? "CC_REPAYMENT"
        : isTransfer
          ? "TRANSFER"
          : isRefund
            ? "REFUND"
            : isIncome
              ? "INCOME"
              : "EXPENSE";

      // Resolve relative date (English + Hindi/Hinglish)
      const dt = new Date();
      if (/\b(yesterday|kal)\b/i.test(lower) || text.includes("कल")) {
        dt.setDate(dt.getDate() - 1);
      } else {
        const daysAgoMatch = lower.match(/(\d+)\s+days?\s+ago/);
        if (daysAgoMatch) dt.setDate(dt.getDate() - Number(daysAgoMatch[1]));
      }
      const transactionDate = formatLocalDate(dt);

      // Detect account mention
      const matchedAcc = ctx.accounts.find((a) => {
        const words = a.name.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
        return lower.includes(a.name.toLowerCase()) || words.some((w) => lower.includes(w));
      });
      const ccAcc = ctx.accounts.find((a) => a.type === "CREDIT_CARD");
      const cashAcc = ctx.accounts.find((a) => a.type === "CASH");
      const chosenSource =
        matchedAcc?.name ??
        ((/\bcredit card|cc\b/i.test(lower) || text.includes("क्रेडिट कार्ड")) && ccAcc
          ? ccAcc.name
          : undefined) ??
        ((/\bcash\b/i.test(lower) || text.includes("नकद") || text.includes("कैश")) && cashAcc
          ? cashAcc.name
          : undefined);

      const paymentMethod =
        /\bupi|gpay|phonepe|paytm\b/i.test(lower) || text.includes("यूपीआई")
          ? "UPI"
          : /\bcredit card|cc\b/i.test(lower) || text.includes("क्रेडिट कार्ड")
            ? "CREDIT_CARD"
            : /\bcash\b/i.test(lower) || text.includes("नकद") || text.includes("कैश")
              ? "CASH"
              : /\bimps\b/i.test(lower)
                ? "IMPS"
                : /\bneft\b/i.test(lower)
                  ? "NEFT"
                  : undefined;

      // Extract clean description
      const cleanedDesc = text
        .replace(/^(i\s+)?(spent|paid|bought|got|received|earned)\s+/i, "")
        .replace(/(?:₹|rs\.?|inr)?\s*\d[\d,]*(?:\.\d{1,2})?/i, "")
        .replace(/\b(on|for|at|using|via|from|by|in|my|today|yesterday|kal|aaj|pe|par|se|kharch|kiye)\b/gi, " ")
        .replace(/आज|कल|पर|से|के|का|की|को|में|खर्च|किए|दिए|लगे|रुपये|रुपए/g, " ")
        .replace(/\s+/g, " ")
        .trim();

      const hindiCatHint = detectHindiCategoryHint(text);

      const propRes = (await callTool("propose_transaction", {
        type,
        amount: amountNum,
        transactionDate,
        description: cleanedDesc || text,
        merchant: cleanedDesc.split(" ").slice(0, 3).join(" "),
        categoryName: hindiCatHint ?? (cleanedDesc || text),
        ...(type === "INCOME" || type === "REFUND"
          ? { destinationAccountName: chosenSource }
          : { sourceAccountName: chosenSource }),
        paymentMethod,
      })) as { proposalId: string; proposal: ProposalPayload; duplicateWarning: string | null };

      createdProposalId = propRes.proposalId;
      const p = propRes.proposal;
      const localizedCat = p.categoryName
        ? useHi
          ? localizeCategoryName(p.categoryName, "hi")
          : p.categoryName
        : useHi
          ? "अन्य"
          : "Uncategorized";
      return {
        reply: useHi
          ? `मैंने **${p.amountFormatted}** (${localizedCat}) का लेन-देन **${p.transactionDate}** के लिए तैयार किया है${p.sourceAccountName ? ` (**${p.sourceAccountName}** से)` : p.destinationAccountName ? ` (**${p.destinationAccountName}** में)` : ""}। नीचे दिए गए कार्ड को जाँचें और सेव करने के लिए **पुष्टि करें और सेव करें** दबाएँ।`
          : `I've prepared a **${p.type.replace("_", " ")}** for **${p.amountFormatted}** (${localizedCat}) on **${p.transactionDate}**${p.sourceAccountName ? ` from **${p.sourceAccountName}**` : p.destinationAccountName ? ` to **${p.destinationAccountName}**` : ""}. Review the card below and click **Approve & Save** to record it.`,
        toolTraces,
        createdProposalId,
      };
    }
  }

  return {
    reply: useHi
      ? "मैं आपके खर्च लिखने और हिसाब समझने में मदद कर सकता हूँ! ऐसे पूछें:\n• *\"कल रात के खाने पर ₹450 खर्च किए UPI से\"*\n• *\"इस महीने पिछले महीने से ज़्यादा खर्च क्यों हुआ?\"*\n• *\"महीने के अंत तक कुल खर्च का अनुमान बताओ\"*\n• *\"मेरा बैलेंस कितना है?\"*"
      : "I can help you log expenses or analyze your finances! Try saying:\n• *\"I spent ₹450 on dinner yesterday via UPI\"*\n• *\"Why did I spend more this month compared to last month?\"*\n• *\"Forecast my month-end spending\"*\n• *\"Find recurring bills or unusual spikes\"*",
    toolTraces,
    createdProposalId,
  };
}

/**
 * Main AI Finance Assistant entry point: persists thread memory, executes Gemini
 * (with automatic deterministic fallback if GEMINI_API_KEY is unset), and logs AgentRunLog traces.
 */
export async function runFinanceAgent(
  db: PrismaClient,
  userId: string,
  userMessage: string,
  threadId?: string,
  locale?: string
): Promise<AgentTurnResult> {
  const startedAt = Date.now();

  let thread = threadId
    ? await db.chatThread.findFirst({ where: { id: threadId, userId } })
    : null;
  if (!thread) {
    thread = await db.chatThread.create({
      data: { userId, title: userMessage.slice(0, 50) || "Finance Assistant" },
    });
  }

  const history = await db.chatMessage.findMany({
    where: { threadId: thread.id },
    orderBy: { createdAt: "asc" },
    take: 16,
  });

  await db.chatMessage.create({
    data: { threadId: thread.id, role: "user", content: userMessage },
  });

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";

  let provider: "gemini" | "local-fallback" = "local-fallback";
  let usedModel = "trackly-deterministic-v1";
  let reply = "";
  let toolTraces: ExecutedToolTrace[] = [];
  let createdProposalId: string | null = null;
  let status: "OK" | "ERROR" = "OK";

  try {
    if (apiKey) {
      try {
        const res = await runGeminiAgentLoop(
          db,
          userId,
          thread.id,
          history,
          userMessage,
          apiKey,
          model,
          locale
        );
        provider = "gemini";
        usedModel = model;
        reply = res.reply;
        toolTraces = res.toolTraces;
        createdProposalId = res.createdProposalId;
      } catch (geminiErr) {
        console.warn("[trackly-ai] Gemini call failed, falling back locally:", geminiErr instanceof Error ? geminiErr.message : "unknown");
        const fallback = await runLocalDeterministicAgent(
          db,
          userId,
          thread.id,
          userMessage,
          locale
        );
        reply = fallback.reply;
        toolTraces = fallback.toolTraces;
        createdProposalId = fallback.createdProposalId;
      }
    } else {
      const fallback = await runLocalDeterministicAgent(
        db,
        userId,
        thread.id,
        userMessage,
        locale
      );
      reply = fallback.reply;
      toolTraces = fallback.toolTraces;
      createdProposalId = fallback.createdProposalId;
    }
  } catch (err) {
    status = "ERROR";
    reply = err instanceof Error ? `Sorry, I ran into an error: ${err.message}` : "Unexpected AI error.";
  }

  const latencyMs = Date.now() - startedAt;

  await db.chatMessage.create({
    data: {
      threadId: thread.id,
      role: "assistant",
      content: reply,
      toolCallsJson: JSON.stringify(toolTraces),
      proposalId: createdProposalId,
    },
  });

  await db.chatThread.update({
    where: { id: thread.id },
    data: { updatedAt: new Date() },
  });

  await db.agentRunLog.create({
    data: {
      userId,
      source: "IN_APP_CHAT",
      provider,
      model: usedModel,
      toolNames: JSON.stringify(toolTraces.map((t) => t.name)),
      latencyMs,
      status,
    },
  });

  let proposalResult: AgentTurnResult["proposal"] = null;
  if (createdProposalId) {
    const p = await db.pendingProposal.findUnique({ where: { id: createdProposalId } });
    if (p) {
      proposalResult = {
        id: p.id,
        status: p.status,
        payload: JSON.parse(p.payloadJson) as ProposalPayload,
        duplicateWarning: p.duplicateWarning,
      };
    }
  }

  return {
    threadId: thread.id,
    reply,
    provider,
    model: usedModel,
    latencyMs,
    toolTraces,
    proposal: proposalResult,
  };
}
