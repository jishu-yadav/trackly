import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db/prisma";
import { requireUser } from "@/server/modules/auth/auth.service";
import {
  commitCsvImport,
  previewCsvImport,
} from "@/server/modules/imports/csv-import.service";
import { handleApiError, jsonOk } from "@/server/http";

const PreviewSchema = z.object({
  mode: z.literal("preview"),
  accountId: z.string().min(1),
  csvText: z.string().min(5).max(500_000),
});

const CommitSchema = z.object({
  mode: z.literal("commit"),
  accountId: z.string().min(1),
  rows: z
    .array(
      z.object({
        transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        description: z.string().min(1).max(200),
        merchant: z.string().max(120).optional(),
        type: z.enum(["EXPENSE", "INCOME", "CC_PURCHASE"]),
        amountPaise: z.string().regex(/^\d+$/),
        categoryId: z.string().nullable(),
        paymentMethod: z.string().optional(),
        paymentReference: z.string().optional(),
      })
    )
    .min(1)
    .max(500),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    const raw = await req.json();

    if (raw?.mode === "commit") {
      const body = CommitSchema.parse(raw);
      const res = await commitCsvImport(prisma, user.id, body.accountId, body.rows);
      return jsonOk(res, 201);
    }

    const body = PreviewSchema.parse(raw);
    const preview = await previewCsvImport(
      prisma,
      user.id,
      body.accountId,
      body.csvText
    );
    return jsonOk(preview);
  } catch (err) {
    return handleApiError(err);
  }
}
