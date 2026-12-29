import { NextRequest } from "next/server";
import { prisma } from "@/server/db/prisma";
import { requireUser } from "@/server/modules/auth/auth.service";
import { computeAnalytics } from "@/server/modules/analytics/analytics.service";
import { resolveDateRange, TimeRangePreset } from "@/lib/dates";
import { handleApiError, jsonOk } from "@/server/http";

export async function GET(req: NextRequest) {
  try {
    const user = await requireUser();
    const { searchParams } = new URL(req.url);
    const preset = (searchParams.get("preset") ?? "this_month") as TimeRangePreset;
    const customStart = searchParams.get("startDate") ?? undefined;
    const customEnd = searchParams.get("endDate") ?? undefined;

    const { startDate, endDate, label } = resolveDateRange(preset, customStart, customEnd);
    const summary = await computeAnalytics(prisma, user.id, startDate, endDate);
    return jsonOk({ ...summary, rangeLabel: label });
  } catch (err) {
    return handleApiError(err);
  }
}
