import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db/prisma";
import { requireUser } from "@/server/modules/auth/auth.service";
import { LedgerEngine, TransactionType } from "@/server/ledger/engine";
import { parseRupeesToPaise } from "@/lib/money";
import { handleApiError, jsonOk, serializeTransaction } from "@/server/http";

const UpdateTransactionSchema = z.object({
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
  description: z.string().trim().min(1).max(200),
  merchant: z.string().trim().max(120).optional(),
  categoryId: z.string().nullable().optional(),
  sourceAccountId: z.string().nullable().optional(),
  destinationAccountId: z.string().nullable().optional(),
  paymentMethod: z.string().default("UPI"),
  paymentReference: z.string().trim().max(100).optional(),
  notes: z.string().trim().max(500).optional(),
  tags: z.array(z.string().trim().max(30)).max(10).optional(),
});

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const body = UpdateTransactionSchema.parse(await req.json());
    const engine = new LedgerEngine(prisma);

    const updated = await engine.replaceTransaction(user.id, id, {
      type: body.type as TransactionType,
      transactionDate: body.transactionDate,
      amountPaise: parseRupeesToPaise(body.amount),
      description: body.description,
      merchant: body.merchant,
      categoryId: body.categoryId,
      sourceAccountId: body.sourceAccountId,
      destinationAccountId: body.destinationAccountId,
      paymentMethod: body.paymentMethod,
      paymentReference: body.paymentReference,
      notes: body.notes,
      tags: body.tags,
    });

    return jsonOk({ transaction: serializeTransaction(updated) });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const engine = new LedgerEngine(prisma);
    const result = await engine.voidTransaction(user.id, id);
    return jsonOk({ ok: true, ...result });
  } catch (err) {
    return handleApiError(err);
  }
}
