import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db/prisma";
import { requireUser } from "@/server/modules/auth/auth.service";
import { handleApiError, jsonOk } from "@/server/http";

const UpdateCategorySchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  icon: z.string().trim().max(40).optional(),
  archive: z.boolean().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const body = UpdateCategorySchema.parse(await req.json());

    const existing = await prisma.category.findFirst({
      where: { id, userId: user.id },
    });
    if (!existing) return jsonOk({ error: "Category not found." }, 404);

    const updated = await prisma.$transaction(async (tx) => {
      if (body.name) {
        await tx.ledgerAccount.update({
          where: { id: existing.ledgerAccountId },
          data: { name: body.name },
        });
      }
      return tx.category.update({
        where: { id: existing.id },
        data: {
          ...(body.name ? { name: body.name } : {}),
          ...(body.color ? { color: body.color } : {}),
          ...(body.icon ? { icon: body.icon } : {}),
          ...(body.archive ? { archivedAt: new Date() } : {}),
        },
      });
    });

    return jsonOk({ category: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
