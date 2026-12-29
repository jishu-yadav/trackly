import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db/prisma";
import { requireUser } from "@/server/modules/auth/auth.service";
import { parseRupeesToPaise } from "@/lib/money";
import { handleApiError, jsonOk } from "@/server/http";

const BudgetSchema = z.object({
  name: z.string().trim().min(1).max(80),
  scope: z.enum(["OVERALL", "CATEGORY"]),
  categoryId: z.string().nullable().optional(),
  periodType: z.enum(["MONTHLY", "WEEKLY"]).default("MONTHLY"),
  limit: z.union([z.string(), z.number()]),
});

export async function GET() {
  try {
    const user = await requireUser();
    const budgets = await prisma.budget.findMany({
      where: { userId: user.id, isActive: true },
      include: { category: true },
      orderBy: [{ scope: "desc" }, { name: "asc" }],
    });
    return jsonOk({
      budgets: budgets.map((b) => ({
        ...b,
        limitPaise: b.limitPaise.toString(),
      })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    const body = BudgetSchema.parse(await req.json());
    const limitPaise = parseRupeesToPaise(body.limit);
    if (limitPaise <= 0n) {
      return jsonOk({ error: "Budget limit must be greater than ₹0." }, 400);
    }
    if (body.scope === "CATEGORY") {
      if (!body.categoryId) {
        return jsonOk({ error: "Please select a category for a category budget." }, 400);
      }
      const ownedCat = await prisma.category.findFirst({
        where: { id: body.categoryId, userId: user.id, archivedAt: null },
        select: { id: true },
      });
      if (!ownedCat) {
        return jsonOk({ error: "Category not found." }, 404);
      }
    }

    const existing = await prisma.budget.findFirst({
      where: {
        userId: user.id,
        isActive: true,
        scope: body.scope,
        periodType: body.periodType,
        categoryId: body.scope === "CATEGORY" ? body.categoryId : null,
      },
    });

    const budget = existing
      ? await prisma.budget.update({
          where: { id: existing.id },
          data: { name: body.name, limitPaise },
        })
      : await prisma.budget.create({
          data: {
            userId: user.id,
            name: body.name,
            scope: body.scope,
            categoryId: body.scope === "CATEGORY" ? body.categoryId ?? null : null,
            periodType: body.periodType,
            limitPaise,
          },
        });

    return jsonOk(
      { budget: { ...budget, limitPaise: budget.limitPaise.toString() } },
      existing ? 200 : 201
    );
  } catch (err) {
    return handleApiError(err);
  }
}
