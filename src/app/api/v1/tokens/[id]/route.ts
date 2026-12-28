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
    const updated = await prisma.apiToken.updateMany({
      where: { id, userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (updated.count === 0) {
      return jsonOk({ error: "Token not found." }, 404);
    }
    return jsonOk({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
