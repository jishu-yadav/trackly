import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db/prisma";
import { requireUser } from "@/server/modules/auth/auth.service";
import { handleApiError, jsonOk } from "@/server/http";

const CreateCategorySchema = z.object({
  name: z.string().trim().min(1, "Category name is required").max(60),
  type: z.enum(["EXPENSE", "INCOME"]),
  icon: z.string().trim().max(40).default("tag"),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#6366f1"),
  parentId: z.string().nullable().optional(),
});

export async function GET() {
  try {
    const user = await requireUser();
    const categories = await prisma.category.findMany({
      where: { userId: user.id, archivedAt: null },
      orderBy: [{ type: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
    });
    return jsonOk({ categories });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    const body = CreateCategorySchema.parse(await req.json());

    if (body.parentId) {
      const ownedParent = await prisma.category.findFirst({
        where: { id: body.parentId, userId: user.id, archivedAt: null },
        select: { id: true },
      });
      if (!ownedParent) {
        return jsonOk({ error: "Parent category not found." }, 404);
      }
    }

    const duplicate = await prisma.category.findFirst({
      where: {
        userId: user.id,
        type: body.type,
        name: body.name,
        archivedAt: null,
      },
    });
    if (duplicate) {
      return jsonOk({ error: `Category "${body.name}" already exists.` }, 409);
    }

    const created = await prisma.$transaction(async (tx) => {
      const ledger = await tx.ledgerAccount.create({
        data: {
          userId: user.id,
          kind: body.type,
          name: body.name,
        },
      });
      return tx.category.create({
        data: {
          userId: user.id,
          ledgerAccountId: ledger.id,
          name: body.name,
          type: body.type,
          icon: body.icon,
          color: body.color,
          parentId: body.parentId ?? null,
          isDefault: false,
          sortOrder: 99,
        },
      });
    });

    return jsonOk({ category: created }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
