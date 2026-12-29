import { NextRequest } from "next/server";
import { prisma } from "@/server/db/prisma";
import { requireUser } from "@/server/modules/auth/auth.service";
import { handleApiError, jsonOk } from "@/server/http";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const deleted = await prisma.budget.deleteMany({
      where: { id, userId: user.id },
    });
    if (deleted.count === 0) {
      return jsonOk({ error: "Budget not found." }, 404);
    }
    return jsonOk({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
