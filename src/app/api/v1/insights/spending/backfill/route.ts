import { NextRequest } from "next/server";
import { prisma } from "@/server/db/prisma";
import { requireUser } from "@/server/modules/auth/auth.service";
import { backfillHistoricalClassifications } from "@/server/ai/spending-classifier.service";
import { handleApiError, jsonOk } from "@/server/http";

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    const body = await req.json().catch(() => ({}));
    const force = Boolean(body?.force);

    const result = await backfillHistoricalClassifications(prisma, user.id, {
      forceReclassifyNonOverridden: force,
    });

    return jsonOk({ ok: true, ...result });
  } catch (err) {
    return handleApiError(err);
  }
}
