import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db/prisma";
import { requireUser } from "@/server/modules/auth/auth.service";
import { LedgerEngine, TransactionType } from "@/server/ledger/engine";
import { parseRupeesToPaise } from "@/lib/money";
import { handleApiError, jsonOk, serializeTransaction } from "@/server/http";
import type {
  ItemSpendingNature,
  SpendingCategoryCode,
  SpendingNature,
} from "@/lib/spending-categories";

const LineItemInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  quantity: z.number().positive().optional(),
  amount: z.union([z.number(), z.string()]).nullable().optional(),
  spendingNature: z.enum(["ESSENTIAL", "DISCRETIONARY"]).optional(),
  discretionaryCategory: z.string().optional(),
  reason: z.string().max(160).optional(),
});

const CreateTransactionSchema = z.object({
  type: z.enum([
    "EXPENSE",
    "INCOME",
    "TRANSFER",
    "CC_PURCHASE",
    "CC_REPAYMENT",
    "REFUND",
  ]),
  transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  amount: z.union([z.string(), z.number()]),
  description: z.string().trim().min(1, "Description is required").max(200),
  merchant: z.string().trim().max(120).optional(),
  categoryId: z.string().nullable().optional(),
  sourceAccountId: z.string().nullable().optional(),
  destinationAccountId: z.string().nullable().optional(),
  paymentMethod: z.string().default("UPI"),
  paymentReference: z.string().trim().max(100).optional(),
  notes: z.string().trim().max(500).optional(),
  tags: z.array(z.string().trim().max(30)).max(10).optional(),
  forceDuplicate: z.boolean().optional(),
  spendingNature: z.enum(["ESSENTIAL", "DISCRETIONARY", "MIXED"]).optional(),
  discretionaryCategory: z.string().optional(),
  discretionaryPaise: z.string().optional(),
  classificationSource: z.enum(["AI_RECEIPT", "RULE", "USER_OVERRIDE"]).optional(),
  classificationReason: z.string().max(200).optional(),
  classificationConfidence: z.enum(["HIGH", "MEDIUM", "LOW"]).optional(),
  userOverridden: z.boolean().optional(),
  lineItems: z.array(LineItemInputSchema).max(30).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const user = await requireUser();
    const { searchParams } = new URL(req.url);
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");
    const categoryId = searchParams.get("categoryId");
    const accountId = searchParams.get("accountId");
    const type = searchParams.get("type");
    const paymentMethod = searchParams.get("paymentMethod");
    const q = searchParams.get("q")?.trim();
    const limit = Math.min(500, Math.max(1, Number(searchParams.get("limit") ?? 200)));

    const where: Record<string, unknown> = {
      userId: user.id,
      status: "POSTED",
      type: { not: "REVERSAL" },
    };

    if (startDate || endDate) {
      where.transactionDate = {
        ...(startDate ? { gte: startDate } : {}),
        ...(endDate ? { lte: endDate } : {}),
      };
    }
    if (categoryId) where.categoryId = categoryId;
    if (type && type !== "ALL") {
      if (type === "ALL_SPEND") {
        where.type = { in: ["EXPENSE", "CC_PURCHASE"] };
      } else {
        where.type = type;
      }
    }
    if (paymentMethod && paymentMethod !== "ALL") where.paymentMethod = paymentMethod;
    if (accountId) {
      where.OR = [{ sourceAccountId: accountId }, { destinationAccountId: accountId }];
    }
    if (q) {
      where.AND = [
        {
          OR: [
            { description: { contains: q } },
            { merchant: { contains: q } },
            { notes: { contains: q } },
          ],
        },
      ];
    }

    const rows = await prisma.transaction.findMany({
      where,
      include: {
        category: true,
        sourceAccount: true,
        destinationAccount: true,
        lineItems: true,
      },
      orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }],
      take: limit,
    });

    return jsonOk({ transactions: rows.map(serializeTransaction) });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    const body = CreateTransactionSchema.parse(await req.json());
    const amountPaise = parseRupeesToPaise(body.amount);
    const engine = new LedgerEngine(prisma);

    const payload = {
      userId: user.id,
      type: body.type as TransactionType,
      transactionDate: body.transactionDate,
      amountPaise,
      description: body.description,
      merchant: body.merchant,
      categoryId: body.categoryId,
      sourceAccountId: body.sourceAccountId,
      destinationAccountId: body.destinationAccountId,
      paymentMethod: body.paymentMethod,
      paymentReference: body.paymentReference,
      notes: body.notes,
      tags: body.tags,
      spendingNature: body.spendingNature as SpendingNature | undefined,
      discretionaryCategory: body.discretionaryCategory as SpendingCategoryCode | undefined,
      discretionaryPaise:
        body.discretionaryPaise && /^\d+$/.test(body.discretionaryPaise)
          ? BigInt(body.discretionaryPaise)
          : undefined,
      classificationSource: body.classificationSource,
      classificationReason: body.classificationReason,
      classificationConfidence: body.classificationConfidence,
      userOverridden: body.userOverridden,
      lineItems: body.lineItems?.map((li) => ({
        name: li.name,
        quantity: li.quantity ?? 1,
        amountPaise:
          li.amount !== null && li.amount !== undefined && String(li.amount).trim() !== ""
            ? parseRupeesToPaise(li.amount)
            : null,
        spendingNature: li.spendingNature as ItemSpendingNature | undefined,
        discretionaryCategory: li.discretionaryCategory as SpendingCategoryCode | undefined,
        reason: li.reason,
      })),
    };

    if (!body.forceDuplicate) {
      const duplicate = await engine.checkPossibleDuplicate(payload);
      if (duplicate) {
        return jsonOk(
          {
            warning: "POSSIBLE_DUPLICATE",
            error: `A matching transaction ("${duplicate.description}" on ${duplicate.transactionDate}) already exists. Confirm to save anyway.`,
            existingId: duplicate.id,
          },
          409
        );
      }
    }

    const created = await engine.postTransaction(payload);
    return jsonOk({ transaction: serializeTransaction(created) }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
