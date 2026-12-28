import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db/prisma";
import { requireUser } from "@/server/modules/auth/auth.service";
import { paiseToDecimalString } from "@/lib/money";
import { escapeCsvCell } from "@/lib/csv";
import { handleApiError } from "@/server/http";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(req: NextRequest) {
  try {
    const user = await requireUser();
    const { searchParams } = new URL(req.url);
    const rawStart = searchParams.get("startDate");
    const rawEnd = searchParams.get("endDate");
    const startDate = rawStart && ISO_DATE_RE.test(rawStart) ? rawStart : null;
    const endDate = rawEnd && ISO_DATE_RE.test(rawEnd) ? rawEnd : null;

    const rows = await prisma.transaction.findMany({
      where: {
        userId: user.id,
        status: "POSTED",
        type: { not: "REVERSAL" },
        ...(startDate || endDate
          ? {
              transactionDate: {
                ...(startDate ? { gte: startDate } : {}),
                ...(endDate ? { lte: endDate } : {}),
              },
            }
          : {}),
      },
      include: {
        category: true,
        sourceAccount: true,
        destinationAccount: true,
      },
      orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }],
    });

    const header = [
      "Date",
      "Type",
      "Category",
      "Merchant",
      "Description",
      "Amount (INR)",
      "Payment Method",
      "Source Account",
      "Destination Account",
      "Reference",
      "Notes",
    ];

    const lines = [
      header.join(","),
      ...rows.map((r) =>
        [
          r.transactionDate,
          r.type,
          r.category?.name ?? "",
          r.merchant,
          r.description,
          paiseToDecimalString(r.amountPaise),
          r.paymentMethod,
          r.sourceAccount?.name ?? "",
          r.destinationAccount?.name ?? "",
          r.paymentReference,
          r.notes,
        ]
          .map(escapeCsvCell)
          .join(",")
      ),
    ];

    return new NextResponse(lines.join("\n"), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="expenses-${startDate ?? "all"}-to-${endDate ?? "now"}.csv"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
