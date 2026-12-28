import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db/prisma";
import { createApiToken, requireUser } from "@/server/modules/auth/auth.service";
import { handleApiError, jsonOk } from "@/server/http";

const CreateTokenSchema = z.object({
  name: z.string().trim().min(1).max(60),
});

export async function GET() {
  try {
    const user = await requireUser();
    const tokens = await prisma.apiToken.findMany({
      where: { userId: user.id, revokedAt: null },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        tokenPrefix: true,
        lastUsedAt: true,
        createdAt: true,
      },
    });
    return jsonOk({
      tokens: tokens.map((t) => ({
        ...t,
        lastUsedAt: t.lastUsedAt?.toISOString() ?? null,
        createdAt: t.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    const body = CreateTokenSchema.parse(await req.json());
    const created = await createApiToken(user.id, body.name);
    return jsonOk({ token: created }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
