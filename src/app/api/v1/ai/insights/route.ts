import { prisma } from "@/server/db/prisma";
import { requireUser } from "@/server/modules/auth/auth.service";
import {
  compareMonthlyExpenses,
  detectSpendingAnomalies,
  findRecurringTransactions,
  forecastMonthEndSpend,
} from "@/server/ai/intelligence.service";
import { handleApiError, jsonOk } from "@/server/http";

export async function GET() {
  try {
    const user = await requireUser();
    const [comparison, forecast, anomalies, recurring] = await Promise.all([
      compareMonthlyExpenses(prisma, user.id),
      forecastMonthEndSpend(prisma, user.id),
      detectSpendingAnomalies(prisma, user.id),
      findRecurringTransactions(prisma, user.id),
    ]);
    return jsonOk({ comparison, forecast, anomalies, recurring });
  } catch (err) {
    return handleApiError(err);
  }
}
