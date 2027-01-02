import { NextRequest } from "next/server";
import { prisma } from "@/server/db/prisma";
import { requireUser } from "@/server/modules/auth/auth.service";
import {
  computeSpendingInsights,
  type InsightsPeriod,
} from "@/server/modules/insights/spending-insights.service";
import { handleApiError, jsonOk } from "@/server/http";

const VALID_PERIODS = new Set<InsightsPeriod>([
  "weekly",
  "monthly",
  "yearly",
  "custom",
]);

export async function GET(req: NextRequest) {
  try {
    const user = await requireUser();
    const { searchParams } = new URL(req.url);
    const rawPeriod = (searchParams.get("period") ?? "monthly") as InsightsPeriod;
    const period: InsightsPeriod = VALID_PERIODS.has(rawPeriod)
      ? rawPeriod
      : "monthly";
    const startDate = searchParams.get("startDate") ?? undefined;
    const endDate = searchParams.get("endDate") ?? undefined;

    const result = await computeSpendingInsights(prisma, user.id, {
      period,
      startDate,
      endDate,
    });

    return jsonOk(result);
  } catch (err) {
    return handleApiError(err);
  }
}
