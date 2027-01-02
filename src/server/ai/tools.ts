import { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { LedgerEngine, TransactionType } from "@/server/ledger/engine";
import { computeAnalytics } from "@/server/modules/analytics/analytics.service";
import {
  compareMonthlyExpenses,
  detectSpendingAnomalies,
  findRecurringTransactions,
  forecastMonthEndSpend,
  generateMonthlyReport,
} from "./intelligence.service";
import { formatLocalDate, resolveDateRange, TimeRangePreset } from "@/lib/dates";
import { formatINR, parseRupeesToPaise, percentOf } from "@/lib/money";
import {
  computeSpendingInsights,
  type InsightsPeriod,
} from "@/server/modules/insights/spending-insights.service";
import type {
  ItemSpendingNature,
  SpendingCategoryCode,
  SpendingNature,
} from "@/lib/spending-categories";

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: "object";
    properties: Record<string, unknown>;
    required?: string[];
  };
}

export interface ProposalPayload {
  type: "EXPENSE" | "INCOME" | "TRANSFER" | "CC_PURCHASE" | "CC_REPAYMENT" | "REFUND";
  amount: string;
  amountPaise: string;
  amountFormatted: string;
  transactionDate: string;
  description: string;
  merchant: string;
  categoryId: string | null;
  categoryName: string | null;
  categoryColor: string | null;
  sourceAccountId: string | null;
  sourceAccountName: string | null;
  destinationAccountId: string | null;
  destinationAccountName: string | null;
  paymentMethod: string;
  notes: string;
  spendingNature?: SpendingNature;
  discretionaryCategory?: SpendingCategoryCode;
  discretionaryPaise?: string;
  classificationSource?: "AI_RECEIPT" | "RULE" | "USER_OVERRIDE";
  classificationReason?: string;
  classificationConfidence?: "HIGH" | "MEDIUM" | "LOW";
  lineItems?: Array<{
    name: string;
    quantity?: number;
    amount?: number;
    spendingNature?: ItemSpendingNature;
    discretionaryCategory?: SpendingCategoryCode;
    reason?: string;
  }>;
}

/**
 * Canonical financial tool definitions shared by:
 *  1. Gemini 2.5 Flash In-App AI Assistant (functionDeclarations)
 *  2. Remote Streamable HTTP MCP Server (/api/mcp)
 */
export const FINANCIAL_TOOLS: ToolDefinition[] = [
  {
    name: "get_accounts_and_categories",
    description:
      "Fetch the user's active bank accounts, cash wallets, credit cards (with balances), and expense/income categories. Always call this before proposing a transaction if you need exact account or category names.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "get_account_balance",
    description:
      "Get current balances for all active accounts, liquid total, credit card outstanding, credit utilization, and net worth.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "get_monthly_spending",
    description:
      "Get spending summary, income, savings rate, category breakdown, payment methods, and top merchants for a period.",
    parameters: {
      type: "object",
      properties: {
        preset: {
          type: "string",
          enum: ["today", "this_week", "this_month", "last_month", "this_year", "all_time", "custom"],
          description: "Time preset. Defaults to this_month.",
        },
        startDate: { type: "string", description: "YYYY-MM-DD when preset is custom" },
        endDate: { type: "string", description: "YYYY-MM-DD when preset is custom" },
      },
    },
  },
  {
    name: "compare_monthly_expenses",
    description:
      "Compare expenses between two months (defaults to current month vs previous month) with exact rupee category-by-category variance to explain why spending increased or decreased.",
    parameters: {
      type: "object",
      properties: {
        currentMonth: { type: "string", description: "YYYY-MM (defaults to current month)" },
        baselineMonth: { type: "string", description: "YYYY-MM (defaults to previous month)" },
      },
    },
  },
  {
    name: "get_budget_status",
    description:
      "Get all active monthly/weekly overall and category budgets, utilization percentages, remaining amounts, and alert levels.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "detect_spending_anomalies",
    description:
      "Detect unusually large expenses or category spikes in the current month compared to the user's trailing 90-day baseline.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "forecast_month_end_spend",
    description:
      "Forecast projected month-end spending based on current daily burn rate and compare it against the monthly budget.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "find_recurring_transactions",
    description:
      "Identify recurring expenses, subscriptions, rent, bills, and EMIs, including cadence, estimated next due date, and any price changes.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "get_discretionary_insights",
    description:
      "Analyze avoidable/discretionary vs essential spending (junk food, snacks, food delivery, restaurants, impulse shopping), compare with previous periods, and return personalized data-driven savings recommendations.",
    parameters: {
      type: "object",
      properties: {
        period: {
          type: "string",
          enum: ["weekly", "monthly", "yearly", "custom"],
          description: "Time period to analyze. Defaults to monthly.",
        },
        startDate: { type: "string", description: "YYYY-MM-DD when period is custom" },
        endDate: { type: "string", description: "YYYY-MM-DD when period is custom" },
      },
    },
  },
  {
    name: "generate_monthly_report",
    description:
      "Generate a comprehensive monthly financial report including income, expenses, savings rate, top categories, MoM comparison, forecast, anomalies, and budgets.",
    parameters: {
      type: "object",
      properties: {
        yearMonth: { type: "string", description: "YYYY-MM (defaults to current month)" },
      },
    },
  },
  {
    name: "list_transactions",
    description: "Search and list recent transactions filtered by query, category name, or date range.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search keyword for merchant, description, or notes" },
        categoryName: { type: "string", description: "Optional category name filter" },
        startDate: { type: "string", description: "Optional start YYYY-MM-DD" },
        endDate: { type: "string", description: "Optional end YYYY-MM-DD" },
        limit: { type: "number", description: "Max rows to return (default 15, max 50)" },
      },
    },
  },
  {
    name: "propose_transaction",
    description:
      "Prepare a validated transaction proposal for Human-in-the-Loop user confirmation BEFORE writing to the ledger. Always use this for new expenses, income, transfers, credit card repayments, or refunds instead of writing directly.",
    parameters: {
      type: "object",
      properties: {
        type: {
          type: "string",
          enum: ["EXPENSE", "INCOME", "TRANSFER", "CC_REPAYMENT", "REFUND"],
          description: "Transaction type.",
        },
        amount: { type: "number", description: "Positive amount in INR (e.g. 450 or 1245.50)" },
        transactionDate: {
          type: "string",
          description: "Calendar date YYYY-MM-DD (defaults to today)",
        },
        description: { type: "string", description: "Short clear description" },
        merchant: { type: "string", description: "Merchant or counterparty name (e.g. Swiggy, IndianOil)" },
        categoryName: {
          type: "string",
          description: "Matching category name (e.g. Dining & Eating Out, Groceries, Petrol & Fuel, Flights, Rent)",
        },
        sourceAccountName: {
          type: "string",
          description: "Account paid from (for EXPENSE, TRANSFER, CC_REPAYMENT)",
        },
        destinationAccountName: {
          type: "string",
          description: "Account received into (for INCOME, TRANSFER, CC_REPAYMENT, REFUND)",
        },
        paymentMethod: {
          type: "string",
          enum: ["UPI", "CREDIT_CARD", "DEBIT_CARD", "CASH", "NET_BANKING", "IMPS", "NEFT", "RTGS", "WALLET", "AUTO_DEBIT", "OTHER"],
        },
        notes: { type: "string" },
      },
      required: ["type", "amount", "description"],
    },
  },
  {
    name: "commit_transaction",
    description:
      "Commit a previously proposed transaction (by proposalId) into the double-entry ledger AFTER explicit user approval.",
    parameters: {
      type: "object",
      properties: {
        proposalId: { type: "string", description: "The PendingProposal ID returned by propose_transaction" },
        forceDuplicate: { type: "boolean", description: "Set true only if user explicitly confirms a flagged duplicate" },
      },
      required: ["proposalId"],
    },
  },
  {
    name: "update_transaction",
    description: "Update an existing transaction using immutable double-entry reversal + replacement.",
    parameters: {
      type: "object",
      properties: {
        transactionId: { type: "string" },
        amount: { type: "number" },
        transactionDate: { type: "string" },
        description: { type: "string" },
        merchant: { type: "string" },
        categoryName: { type: "string" },
        paymentMethod: { type: "string" },
      },
      required: ["transactionId"],
    },
  },
  {
    name: "void_transaction",
    description: "Void/delete an existing transaction by posting balanced reversal ledger entries.",
    parameters: {
      type: "object",
      properties: {
        transactionId: { type: "string" },
        reason: { type: "string" },
      },
      required: ["transactionId"],
    },
  },
  {
    name: "create_category",
    description: "Create a new custom Expense or Income category backed by its own ledger account.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string" },
        type: { type: "string", enum: ["EXPENSE", "INCOME"] },
        color: { type: "string", description: "Hex color e.g. #6366f1" },
      },
      required: ["name", "type"],
    },
  },
];

function fuzzyMatchByName<T extends { name: string }>(items: T[], query?: string | null): T | null {
  if (!query?.trim()) return null;
  const q = query.trim().toLowerCase();
  const exact = items.find((i) => i.name.toLowerCase() === q);
  if (exact) return exact;
  const starts = items.find((i) => i.name.toLowerCase().startsWith(q));
  if (starts) return starts;
  const contains = items.find(
    (i) => i.name.toLowerCase().includes(q) || q.includes(i.name.toLowerCase())
  );
  if (contains) return contains;

  // Token overlap fallback (e.g. "dinner" -> "Dining & Eating Out", "ebill" -> "Electricity & e-Bill")
  const synonyms: Record<string, string[]> = {
    "dining & eating out": ["dinner", "lunch", "breakfast", "food", "restaurant", "cafe", "coffee", "swiggy", "zomato", "eat"],
    groceries: ["grocery", "veggies", "vegetables", "milk", "blinkit", "zepto", "bigbasket", "supermarket", "dmart"],
    "petrol & fuel": ["petrol", "diesel", "fuel", "gas", "cng", "pump", "indianoil", "hpcl", "bpcl"],
    flights: ["flight", "indigo", "air india", "vistara", "akasa", "airport", "ticket"],
    "travel & stays": ["hotel", "trip", "vacation", "stay", "makemytrip", "airbnb", "train", "irctc"],
    "local transport": ["uber", "ola", "rapido", "auto", "cab", "metro", "bus", "commute"],
    "electricity & e-bill": ["electricity", "ebill", "e-bill", "power", "bill", "broadband", "wifi", "internet", "water", "bescom", "airtel", "jio"],
    household: ["house", "home", "cleaning", "detergent", "furniture", "maid", "maintenance", "repair"],
    gifting: ["gift", "birthday", "present", "wedding", "anniversary"],
    subscriptions: ["netflix", "spotify", "prime", "youtube", "hotstar", "ott", "icloud", "chatgpt", "subscription"],
    healthcare: ["doctor", "medicine", "pharmacy", "hospital", "clinic", "health", "medical", "apollo", "1mg"],
    rent: ["rent", "landlord", "flat", "apartment"],
  };

  for (const item of items) {
    const key = item.name.toLowerCase();
    const syns = synonyms[key];
    if (syns?.some((s) => q.includes(s) || s.includes(q))) {
      return item;
    }
  }
  return null;
}

const ProposeSchema = z.object({
  type: z.enum(["EXPENSE", "INCOME", "TRANSFER", "CC_REPAYMENT", "REFUND"]),
  amount: z.union([z.number(), z.string()]),
  transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  description: z.string().trim().min(1).max(200),
  merchant: z.string().trim().max(120).optional(),
  categoryName: z.string().trim().optional(),
  sourceAccountName: z.string().trim().optional(),
  destinationAccountName: z.string().trim().optional(),
  paymentMethod: z.string().optional(),
  notes: z.string().trim().max(500).optional(),
  spendingNature: z.enum(["ESSENTIAL", "DISCRETIONARY", "MIXED"]).optional(),
  discretionaryCategory: z.string().optional(),
  discretionaryPaise: z.string().optional(),
  classificationSource: z.enum(["AI_RECEIPT", "RULE", "USER_OVERRIDE"]).optional(),
  classificationReason: z.string().max(200).optional(),
  classificationConfidence: z.enum(["HIGH", "MEDIUM", "LOW"]).optional(),
  lineItems: z
    .array(
      z.object({
        name: z.string(),
        quantity: z.number().optional(),
        amount: z.number().optional(),
        spendingNature: z.enum(["ESSENTIAL", "DISCRETIONARY"]).optional(),
        discretionaryCategory: z.string().optional(),
        reason: z.string().optional(),
      })
    )
    .optional(),
});

export async function executeFinancialTool(
  db: PrismaClient,
  userId: string,
  toolName: string,
  rawArgs: Record<string, unknown> = {},
  context?: { threadId?: string }
): Promise<Record<string, unknown>> {
  switch (toolName) {
    case "get_accounts_and_categories": {
      const [accounts, categories] = await Promise.all([
        db.financialAccount.findMany({
          where: { userId, status: "ACTIVE" },
          include: { ledgerAccount: true },
          orderBy: { name: "asc" },
        }),
        db.category.findMany({
          where: { userId, archivedAt: null },
          orderBy: [{ type: "asc" }, { sortOrder: "asc" }],
        }),
      ]);
      return {
        today: formatLocalDate(),
        accounts: accounts.map((a) => ({
          id: a.id,
          name: a.name,
          institution: a.institution,
          type: a.accountType,
          balanceFormatted: formatINR(a.ledgerAccount.cachedBalancePaise),
        })),
        expenseCategories: categories.filter((c) => c.type === "EXPENSE").map((c) => c.name),
        incomeCategories: categories.filter((c) => c.type === "INCOME").map((c) => c.name),
      };
    }

    case "get_account_balance": {
      const accounts = await db.financialAccount.findMany({
        where: { userId, status: "ACTIVE" },
        include: { ledgerAccount: true },
        orderBy: [{ accountType: "asc" }, { name: "asc" }],
      });
      let liquid = 0n;
      let ccDue = 0n;
      const items = accounts.map((a) => {
        const bal = a.ledgerAccount.cachedBalancePaise;
        if (a.ledgerAccount.kind === "ASSET") liquid += bal;
        else if (a.ledgerAccount.kind === "LIABILITY") ccDue += bal;
        return {
          name: a.name,
          type: a.accountType,
          balanceFormatted: formatINR(bal),
          creditLimitFormatted: a.creditLimitPaise ? formatINR(a.creditLimitPaise) : null,
          utilizationPercent:
            a.creditLimitPaise && a.creditLimitPaise > 0n
              ? percentOf(bal, a.creditLimitPaise)
              : null,
        };
      });
      return {
        totalLiquidBalanceFormatted: formatINR(liquid),
        totalCreditCardOutstandingFormatted: formatINR(ccDue),
        netWorthFormatted: formatINR(liquid - ccDue),
        accounts: items,
      };
    }

    case "get_monthly_spending": {
      const preset = ((rawArgs.preset as string) || "this_month") as TimeRangePreset;
      const range = resolveDateRange(
        preset,
        rawArgs.startDate as string | undefined,
        rawArgs.endDate as string | undefined
      );
      const summary = await computeAnalytics(db, userId, range.startDate, range.endDate);
      return {
        period: range.label,
        startDate: range.startDate,
        endDate: range.endDate,
        totalSpent: formatINR(BigInt(summary.kpis.totalExpensePaise)),
        totalIncome: formatINR(BigInt(summary.kpis.totalIncomePaise)),
        netSavings: formatINR(BigInt(summary.kpis.netSavingsPaise), { signed: true }),
        savingsRatePercent: summary.kpis.savingsRatePercent,
        safeToSpendPerDay: summary.kpis.safeToSpendPerDayPaise
          ? formatINR(BigInt(summary.kpis.safeToSpendPerDayPaise))
          : null,
        categories: summary.categoryBreakdown.map((c) => ({
          name: c.name,
          amount: formatINR(BigInt(c.amountPaise)),
          percent: c.percent,
          count: c.transactionCount,
        })),
        paymentMethods: summary.paymentMethodBreakdown.map((p) => ({
          method: p.paymentMethod,
          amount: formatINR(BigInt(p.amountPaise)),
          percent: p.percent,
        })),
        topMerchants: summary.topMerchants.slice(0, 5).map((m) => ({
          merchant: m.merchant,
          amount: formatINR(BigInt(m.amountPaise)),
          count: m.count,
        })),
      };
    }

    case "compare_monthly_expenses": {
      return compareMonthlyExpenses(
        db,
        userId,
        rawArgs.currentMonth as string | undefined,
        rawArgs.baselineMonth as string | undefined
      );
    }

    case "get_budget_status": {
      const range = resolveDateRange("this_month");
      const summary = await computeAnalytics(db, userId, range.startDate, range.endDate);
      return {
        month: range.label,
        budgets: summary.budgets.map((b) => ({
          name: b.name,
          scope: b.scope,
          periodType: b.periodType,
          spent: formatINR(BigInt(b.spentPaise)),
          limit: formatINR(BigInt(b.limitPaise)),
          remaining: formatINR(BigInt(b.remainingPaise)),
          utilizationPercent: b.utilizationPercent,
          alertLevel: b.alertLevel,
        })),
      };
    }

    case "detect_spending_anomalies": {
      return detectSpendingAnomalies(db, userId);
    }

    case "forecast_month_end_spend": {
      return forecastMonthEndSpend(db, userId);
    }

    case "find_recurring_transactions": {
      return findRecurringTransactions(db, userId);
    }

    case "get_discretionary_insights": {
      const period = (["weekly", "monthly", "yearly", "custom"].includes(
        String(rawArgs.period ?? "")
      )
        ? String(rawArgs.period)
        : "monthly") as InsightsPeriod;
      const result = await computeSpendingInsights(db, userId, {
        period,
        startDate: rawArgs.startDate ? String(rawArgs.startDate) : undefined,
        endDate: rawArgs.endDate ? String(rawArgs.endDate) : undefined,
      });
      return {
        period: result.period,
        range: result.range,
        totalExpense: formatINR(BigInt(result.summary.totalExpensePaise)),
        discretionarySpend: formatINR(BigInt(result.summary.discretionaryPaise)),
        essentialSpend: formatINR(BigInt(result.summary.essentialPaise)),
        discretionaryPercent: result.summary.discretionaryPercent,
        deltaVsPreviousPercent: result.summary.discretionaryDeltaPercent,
        junkAndSnacks: formatINR(BigInt(result.summary.junkAndSnacksPaise)),
        diningAndDelivery: formatINR(BigInt(result.summary.diningAndDeliveryPaise)),
        impulseShopping: formatINR(BigInt(result.summary.impulseShoppingPaise)),
        ytdDiscretionary: formatINR(BigInt(result.summary.ytdDiscretionaryPaise)),
        trailing12MonthDiscretionary: formatINR(
          BigInt(result.summary.trailing12MonthDiscretionaryPaise)
        ),
        topDiscretionaryCategories: result.discretionaryBreakdown.slice(0, 5).map((c) => ({
          category: c.label,
          amount: formatINR(BigInt(c.amountPaise)),
          percentOfDiscretionary: c.percentOfDiscretionary,
          entries: c.transactionCount,
        })),
        insights: result.insights.map((i) => i.text),
        recommendations: result.recommendations.map((r) => ({
          title: r.title,
          detail: r.detail,
          monthlySavings: formatINR(BigInt(r.estimatedMonthlySavingsPaise)),
          annualSavings: formatINR(BigInt(r.estimatedAnnualSavingsPaise)),
        })),
      };
    }

    case "generate_monthly_report": {
      return generateMonthlyReport(db, userId, rawArgs.yearMonth as string | undefined);
    }

    case "list_transactions": {
      const limit = Math.min(50, Math.max(1, Number(rawArgs.limit ?? 15)));
      const q = (rawArgs.query as string | undefined)?.trim();
      const catQuery = (rawArgs.categoryName as string | undefined)?.trim();
      let categoryId: string | undefined;
      if (catQuery) {
        const cats = await db.category.findMany({ where: { userId, archivedAt: null } });
        categoryId = fuzzyMatchByName(cats, catQuery)?.id;
      }

      const rows = await db.transaction.findMany({
        where: {
          userId,
          status: "POSTED",
          type: { not: "REVERSAL" },
          ...(categoryId ? { categoryId } : {}),
          ...(rawArgs.startDate || rawArgs.endDate
            ? {
                transactionDate: {
                  ...(rawArgs.startDate ? { gte: String(rawArgs.startDate) } : {}),
                  ...(rawArgs.endDate ? { lte: String(rawArgs.endDate) } : {}),
                },
              }
            : {}),
          ...(q
            ? {
                OR: [
                  { description: { contains: q } },
                  { merchant: { contains: q } },
                  { notes: { contains: q } },
                ],
              }
            : {}),
        },
        include: { category: true, sourceAccount: true, destinationAccount: true },
        orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }],
        take: limit,
      });

      return {
        count: rows.length,
        transactions: rows.map((r) => ({
          id: r.id,
          date: r.transactionDate,
          type: r.type,
          amount: formatINR(r.amountPaise),
          category: r.category?.name ?? null,
          merchant: r.merchant || r.description,
          description: r.description,
          paymentMethod: r.paymentMethod,
          sourceAccount: r.sourceAccount?.name ?? null,
          destinationAccount: r.destinationAccount?.name ?? null,
        })),
      };
    }

    case "propose_transaction": {
      const parsed = ProposeSchema.parse(rawArgs);
      const amountPaise = parseRupeesToPaise(parsed.amount);
      if (amountPaise <= 0n) throw new Error("Amount must be greater than ₹0.");

      const [accounts, categories] = await Promise.all([
        db.financialAccount.findMany({
          where: { userId, status: "ACTIVE" },
          orderBy: { createdAt: "asc" },
        }),
        db.category.findMany({
          where: { userId, archivedAt: null },
          orderBy: { sortOrder: "asc" },
        }),
      ]);

      const assetAccounts = accounts.filter((a) => a.accountType !== "CREDIT_CARD");
      const creditCards = accounts.filter((a) => a.accountType === "CREDIT_CARD");

      let sourceAcc = fuzzyMatchByName(accounts, parsed.sourceAccountName);
      let destAcc = fuzzyMatchByName(accounts, parsed.destinationAccountName);

      if (parsed.type === "EXPENSE") {
        if (!sourceAcc) sourceAcc = assetAccounts[0] ?? accounts[0] ?? null;
      } else if (parsed.type === "INCOME" || parsed.type === "REFUND") {
        if (!destAcc) destAcc = sourceAcc ?? assetAccounts[0] ?? accounts[0] ?? null;
        sourceAcc = null;
      } else if (parsed.type === "CC_REPAYMENT") {
        if (!sourceAcc) sourceAcc = assetAccounts[0] ?? null;
        if (!destAcc) destAcc = creditCards[0] ?? null;
      } else if (parsed.type === "TRANSFER") {
        if (!sourceAcc) sourceAcc = assetAccounts[0] ?? null;
        if (!destAcc) destAcc = assetAccounts.find((a) => a.id !== sourceAcc?.id) ?? null;
      }

      let category = null;
      if (parsed.type === "EXPENSE" || parsed.type === "REFUND") {
        const expCats = categories.filter((c) => c.type === "EXPENSE");
        category =
          fuzzyMatchByName(expCats, parsed.categoryName) ??
          fuzzyMatchByName(expCats, `${parsed.merchant ?? ""} ${parsed.description}`) ??
          expCats.find((c) => c.name === "Other") ??
          expCats[0] ??
          null;
      } else if (parsed.type === "INCOME") {
        const incCats = categories.filter((c) => c.type === "INCOME");
        category =
          fuzzyMatchByName(incCats, parsed.categoryName) ??
          fuzzyMatchByName(incCats, `${parsed.merchant ?? ""} ${parsed.description}`) ??
          incCats.find((c) => c.name === "Other Income") ??
          incCats[0] ??
          null;
      }

      const resolvedType =
        parsed.type === "EXPENSE" && sourceAcc?.accountType === "CREDIT_CARD"
          ? "CC_PURCHASE"
          : parsed.type;

      let paymentMethod = parsed.paymentMethod;
      if (!paymentMethod) {
        if (sourceAcc?.accountType === "CREDIT_CARD") paymentMethod = "CREDIT_CARD";
        else if (sourceAcc?.accountType === "CASH") paymentMethod = "CASH";
        else if (parsed.type === "CC_REPAYMENT") paymentMethod = "NET_BANKING";
        else paymentMethod = "UPI";
      }

      const transactionDate = parsed.transactionDate ?? formatLocalDate();
      const engine = new LedgerEngine(db);
      const duplicate = await engine.checkPossibleDuplicate({
        userId,
        type: resolvedType as TransactionType,
        transactionDate,
        amountPaise,
        description: parsed.description,
        sourceAccountId: sourceAcc?.id ?? null,
        destinationAccountId: destAcc?.id ?? null,
      });

      const payload: ProposalPayload = {
        type: resolvedType,
        amount: String(parsed.amount),
        amountPaise: amountPaise.toString(),
        amountFormatted: formatINR(amountPaise),
        transactionDate,
        description: parsed.description,
        merchant: parsed.merchant ?? "",
        categoryId: category?.id ?? null,
        categoryName: category?.name ?? null,
        categoryColor: category?.color ?? null,
        sourceAccountId: sourceAcc?.id ?? null,
        sourceAccountName: sourceAcc?.name ?? null,
        destinationAccountId: destAcc?.id ?? null,
        destinationAccountName: destAcc?.name ?? null,
        paymentMethod,
        notes: parsed.notes ?? "",
        ...(parsed.spendingNature ? { spendingNature: parsed.spendingNature } : {}),
        ...(parsed.discretionaryCategory
          ? { discretionaryCategory: parsed.discretionaryCategory as SpendingCategoryCode }
          : {}),
        ...(parsed.discretionaryPaise ? { discretionaryPaise: parsed.discretionaryPaise } : {}),
        ...(parsed.classificationSource
          ? { classificationSource: parsed.classificationSource }
          : {}),
        ...(parsed.classificationReason
          ? { classificationReason: parsed.classificationReason }
          : {}),
        ...(parsed.classificationConfidence
          ? { classificationConfidence: parsed.classificationConfidence }
          : {}),
        ...(parsed.lineItems && parsed.lineItems.length > 0
          ? {
              lineItems: parsed.lineItems.map((li) => ({
                name: li.name,
                quantity: li.quantity,
                amount: li.amount,
                spendingNature: li.spendingNature,
                discretionaryCategory: li.discretionaryCategory as
                  | SpendingCategoryCode
                  | undefined,
                reason: li.reason,
              })),
            }
          : {}),
      };

      const duplicateWarning = duplicate
        ? `Possible duplicate of "${duplicate.description}" (${formatINR(duplicate.amountPaise)}) on ${duplicate.transactionDate}.`
        : null;

      const proposal = await db.pendingProposal.create({
        data: {
          userId,
          threadId: context?.threadId ?? null,
          status: "PENDING",
          payloadJson: JSON.stringify(payload),
          duplicateWarning,
        },
      });

      return {
        proposalId: proposal.id,
        status: "PENDING_USER_APPROVAL",
        proposal: payload,
        duplicateWarning,
        message:
          "Proposal created and ready for user confirmation. Do NOT commit until the user explicitly approves.",
      };
    }

    case "commit_transaction": {
      const proposalId = String(rawArgs.proposalId ?? "");
      const proposal = await db.pendingProposal.findFirst({
        where: { id: proposalId, userId },
      });
      if (!proposal) throw new Error("Proposal not found.");
      if (proposal.status === "APPROVED") {
        return { status: "ALREADY_COMMITTED", transactionId: proposal.committedTransactionId };
      }
      if (proposal.status === "REJECTED") {
        throw new Error("This proposal was already discarded.");
      }

      const payload: ProposalPayload = JSON.parse(proposal.payloadJson);
      const engine = new LedgerEngine(db);
      const created = await engine.postTransaction({
        userId,
        type: payload.type as TransactionType,
        transactionDate: payload.transactionDate,
        amountPaise: BigInt(payload.amountPaise),
        description: payload.description,
        merchant: payload.merchant,
        categoryId: payload.categoryId,
        sourceAccountId: payload.sourceAccountId,
        destinationAccountId: payload.destinationAccountId,
        paymentMethod: payload.paymentMethod,
        notes: payload.notes,
        skipDuplicateCheck: Boolean(rawArgs.forceDuplicate),
        spendingNature: payload.spendingNature,
        discretionaryCategory: payload.discretionaryCategory,
        discretionaryPaise:
          payload.discretionaryPaise && /^\d+$/.test(payload.discretionaryPaise)
            ? BigInt(payload.discretionaryPaise)
            : undefined,
        classificationSource: payload.classificationSource,
        classificationReason: payload.classificationReason,
        classificationConfidence: payload.classificationConfidence,
        lineItems: payload.lineItems?.map((li) => ({
          name: li.name,
          quantity: li.quantity ?? 1,
          amountPaise:
            li.amount !== undefined && li.amount > 0
              ? parseRupeesToPaise(li.amount)
              : null,
          spendingNature: li.spendingNature,
          discretionaryCategory: li.discretionaryCategory,
          reason: li.reason,
        })),
      });

      await db.pendingProposal.update({
        where: { id: proposal.id },
        data: {
          status: "APPROVED",
          committedTransactionId: created.id,
          resolvedAt: new Date(),
        },
      });

      return {
        status: "COMMITTED",
        transactionId: created.id,
        amountFormatted: formatINR(created.amountPaise),
        category: created.category?.name ?? null,
        date: created.transactionDate,
      };
    }

    case "update_transaction": {
      const id = String(rawArgs.transactionId ?? "");
      const existing = await db.transaction.findFirst({
        where: { id, userId, status: "POSTED" },
      });
      if (!existing) throw new Error("Active transaction not found.");

      let categoryId = existing.categoryId;
      if (rawArgs.categoryName) {
        const cats = await db.category.findMany({ where: { userId, archivedAt: null } });
        const matched = fuzzyMatchByName(cats, String(rawArgs.categoryName));
        if (matched) categoryId = matched.id;
      }

      const engine = new LedgerEngine(db);
      const updated = await engine.replaceTransaction(userId, id, {
        type: existing.type as TransactionType,
        transactionDate: (rawArgs.transactionDate as string) ?? existing.transactionDate,
        amountPaise:
          rawArgs.amount !== undefined
            ? parseRupeesToPaise(rawArgs.amount as number | string)
            : existing.amountPaise,
        description: (rawArgs.description as string) ?? existing.description,
        merchant: (rawArgs.merchant as string) ?? existing.merchant,
        categoryId,
        sourceAccountId: existing.sourceAccountId,
        destinationAccountId: existing.destinationAccountId,
        paymentMethod: (rawArgs.paymentMethod as string) ?? existing.paymentMethod,
        notes: existing.notes,
      });

      return {
        status: "UPDATED",
        transactionId: updated.id,
        amountFormatted: formatINR(updated.amountPaise),
        category: updated.category?.name ?? null,
        date: updated.transactionDate,
      };
    }

    case "void_transaction": {
      const id = String(rawArgs.transactionId ?? "");
      const engine = new LedgerEngine(db);
      const res = await engine.voidTransaction(
        userId,
        id,
        (rawArgs.reason as string) || "Voided via AI assistant"
      );
      return { status: "VOIDED", ...res };
    }

    case "create_category": {
      const name = String(rawArgs.name ?? "").trim();
      const type = String(rawArgs.type ?? "EXPENSE") as "EXPENSE" | "INCOME";
      if (!name) throw new Error("Category name is required.");
      const existing = await db.category.findFirst({
        where: { userId, name, type, archivedAt: null },
      });
      if (existing) return { status: "ALREADY_EXISTS", category: existing.name };

      const created = await db.$transaction(async (tx) => {
        const ledger = await tx.ledgerAccount.create({
          data: { userId, kind: type, name },
        });
        return tx.category.create({
          data: {
            userId,
            ledgerAccountId: ledger.id,
            name,
            type,
            icon: "tag",
            color: (rawArgs.color as string) || "#6366f1",
            isDefault: false,
            sortOrder: 99,
          },
        });
      });
      return { status: "CREATED", id: created.id, name: created.name, type: created.type };
    }

    default:
      throw new Error(`Unknown financial tool: ${toolName}`);
  }
}
