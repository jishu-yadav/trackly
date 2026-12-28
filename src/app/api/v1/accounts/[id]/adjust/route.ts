import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db/prisma";
import { requireUser } from "@/server/modules/auth/auth.service";
import { adjustAccountBalance } from "@/server/modules/accounts/accounts.service";
import { parseRupeesToPaise } from "@/lib/money";
import { handleApiError, jsonOk } from "@/server/http";

const AdjustSchema = z.object({
  targetBalance: z.union([z.string(), z.number()]),
  note: z.string().trim().max(160).optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const body = AdjustSchema.parse(await req.json());
    const result = await adjustAccountBalance(
      prisma,
      user.id,
      id,
      parseRupeesToPaise(body.targetBalance),
      body.note || "Manual balance reconciliation"
    );
    return jsonOk({
      adjusted: result.adjusted,
      currentBalancePaise: result.currentBalancePaise.toString(),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
