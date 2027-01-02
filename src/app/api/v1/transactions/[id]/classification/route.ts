import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db/prisma";
import { requireUser } from "@/server/modules/auth/auth.service";
import { handleApiError, jsonOk } from "@/server/http";
import {
  coerceSpendingCategoryCode,
  isDiscretionaryCode,
  type ItemSpendingNature,
  type SpendingCategoryCode,
} from "@/lib/spending-categories";
import {
  normalizeMatchKey,
  rollupLineItemsClassification,
} from "@/server/ai/spending-classifier.service";
import { parseRupeesToPaise } from "@/lib/money";

const LineItemPatchSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1).max(120),
  quantity: z.number().positive().optional().default(1),
  amount: z.union([z.number(), z.string()]).nullable().optional(),
  spendingNature: z.enum(["ESSENTIAL", "DISCRETIONARY"]),
  discretionaryCategory: z.string(),
  reason: z.string().max(160).optional().default(""),
});

const PatchClassificationSchema = z.object({
  spendingNature: z.enum(["ESSENTIAL", "DISCRETIONARY", "MIXED"]).optional(),
  discretionaryCategory: z.string().optional(),
  discretionaryAmount: z.union([z.number(), z.string()]).optional(),
  classificationReason: z.string().trim().max(200).optional(),
  rememberForMerchant: z.boolean().optional(),
  lineItems: z.array(LineItemPatchSchema).max(30).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const body = PatchClassificationSchema.parse(await req.json());

    const existing = await prisma.transaction.findFirst({
      where: { id, userId: user.id, status: "POSTED" },
      include: { lineItems: true },
    });

    if (!existing) {
      return jsonOk({ error: "Transaction not found." }, 404);
    }

    let nextNature = body.spendingNature ?? (existing.spendingNature as "ESSENTIAL" | "DISCRETIONARY" | "MIXED") ?? "ESSENTIAL";
    let nextCategory: SpendingCategoryCode = coerceSpendingCategoryCode(
      body.discretionaryCategory ?? existing.discretionaryCategory,
      nextNature === "DISCRETIONARY" ? "DISCRETIONARY" : "ESSENTIAL"
    );
    let nextDiscPaise: bigint = existing.discretionaryPaise ?? 0n;
    let nextReason =
      body.classificationReason?.trim() || "Manually updated by you";

    const updated = await prisma.$transaction(async (tx) => {
      if (body.lineItems && body.lineItems.length > 0) {
        const normalizedItems = body.lineItems.map((li) => {
          const code = coerceSpendingCategoryCode(
            li.discretionaryCategory,
            li.spendingNature
          );
          const itemNature: ItemSpendingNature = isDiscretionaryCode(code)
            ? "DISCRETIONARY"
            : "ESSENTIAL";
          let itemPaise: bigint | null = null;
          if (li.amount !== null && li.amount !== undefined && String(li.amount).trim() !== "") {
            try {
              itemPaise = parseRupeesToPaise(li.amount);
            } catch {
              itemPaise = null;
            }
          }
          return {
            name: li.name,
            quantity: li.quantity ?? 1,
            amountPaise: itemPaise,
            spendingNature: itemNature,
            discretionaryCategory: code,
            reason: li.reason?.trim() || "Edited by you",
            userOverridden: true,
          };
        });

        await tx.transactionLineItem.deleteMany({
          where: { transactionId: existing.id },
        });
        await tx.transactionLineItem.createMany({
          data: normalizedItems.map((li) => ({
            transactionId: existing.id,
            name: li.name,
            quantity: li.quantity,
            amountPaise: li.amountPaise,
            spendingNature: li.spendingNature,
            discretionaryCategory: li.discretionaryCategory,
            reason: li.reason,
            userOverridden: true,
          })),
        });

        const rolled = rollupLineItemsClassification(
          existing.amountPaise,
          normalizedItems,
          "USER_OVERRIDE"
        );
        nextNature = rolled.spendingNature;
        nextCategory = rolled.discretionaryCategory;
        nextDiscPaise = rolled.discretionaryPaise;
        nextReason = body.classificationReason?.trim() || rolled.classificationReason;
      } else {
        if (body.spendingNature === "ESSENTIAL") {
          nextDiscPaise = 0n;
          if (isDiscretionaryCode(nextCategory)) {
            nextCategory = "OTHER_ESSENTIAL";
          }
        } else if (body.spendingNature === "DISCRETIONARY") {
          nextDiscPaise = existing.amountPaise;
          if (!isDiscretionaryCode(nextCategory)) {
            nextCategory = "OTHER_DISCRETIONARY";
          }
        } else if (body.discretionaryAmount !== undefined) {
          const parsed = parseRupeesToPaise(body.discretionaryAmount);
          nextDiscPaise =
            parsed > existing.amountPaise ? existing.amountPaise : parsed;
          nextNature =
            nextDiscPaise === 0n
              ? "ESSENTIAL"
              : nextDiscPaise >= existing.amountPaise
                ? "DISCRETIONARY"
                : "MIXED";
        } else if (body.discretionaryCategory) {
          const disc = isDiscretionaryCode(nextCategory);
          nextNature = disc ? "DISCRETIONARY" : "ESSENTIAL";
          nextDiscPaise = disc ? existing.amountPaise : 0n;
        }
      }

      const savedTxn = await tx.transaction.update({
        where: { id: existing.id },
        data: {
          spendingNature: nextNature,
          discretionaryCategory: nextCategory,
          discretionaryPaise: nextDiscPaise,
          classificationSource: "USER_OVERRIDE",
          classificationReason: nextReason,
          classificationConfidence: "HIGH",
          userOverridden: true,
        },
        include: { lineItems: true },
      });

      // Optionally save merchant rule so future expenses from this merchant learn from user's override
      if (
        body.rememberForMerchant &&
        nextNature !== "MIXED" &&
        (existing.merchant || existing.description)
      ) {
        const matchVal = normalizeMatchKey(
          existing.merchant || existing.description
        );
        if (matchVal) {
          await tx.classificationRule.upsert({
            where: {
              userId_matchType_matchValue: {
                userId: user.id,
                matchType: "MERCHANT",
                matchValue: matchVal,
              },
            },
            create: {
              userId: user.id,
              matchType: "MERCHANT",
              matchValue: matchVal,
              spendingNature: nextNature,
              discretionaryCategory: nextCategory,
            },
            update: {
              spendingNature: nextNature,
              discretionaryCategory: nextCategory,
            },
          });
        }
      }

      return savedTxn;
    });

    return jsonOk({
      ok: true,
      transaction: {
        id: updated.id,
        spendingNature: updated.spendingNature,
        discretionaryCategory: updated.discretionaryCategory,
        discretionaryPaise: (updated.discretionaryPaise ?? 0n).toString(),
        classificationSource: updated.classificationSource,
        classificationReason: updated.classificationReason,
        userOverridden: updated.userOverridden,
        lineItems: updated.lineItems.map((li) => ({
          id: li.id,
          name: li.name,
          quantity: li.quantity,
          amountPaise: li.amountPaise !== null ? li.amountPaise.toString() : null,
          spendingNature: li.spendingNature,
          discretionaryCategory: li.discretionaryCategory,
          reason: li.reason,
          userOverridden: li.userOverridden,
        })),
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
