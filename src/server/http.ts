import { NextResponse } from "next/server";
import { ZodError } from "zod";

export function jsonOk<T>(data: T, status = 200) {
  return NextResponse.json(data, { status });
}

export function handleApiError(error: unknown) {
  if (error instanceof ZodError) {
    return NextResponse.json(
      { error: "Validation failed", details: error.flatten().fieldErrors },
      { status: 400 }
    );
  }
  if (error instanceof Error) {
    if (error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
    }
    // Never leak internal Prisma or database engine error details to API clients
    if (
      error.name.startsWith("Prisma") ||
      error.message.includes("prisma.") ||
      error.message.includes("SQLITE_") ||
      error.message.includes("P20")
    ) {
      console.error("[trackly-api] Database error:", error.name);
      return NextResponse.json({ error: "A database error occurred." }, { status: 500 });
    }
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  return NextResponse.json({ error: "Unexpected server error" }, { status: 500 });
}

export function serializeTransaction(t: {
  id: string;
  type: string;
  status: string;
  transactionDate: string;
  amountPaise: bigint;
  currency: string;
  description: string;
  merchant: string;
  categoryId: string | null;
  sourceAccountId: string | null;
  destinationAccountId: string | null;
  paymentMethod: string;
  paymentReference: string;
  notes: string;
  tags: string;
  spendingNature?: string | null;
  discretionaryCategory?: string | null;
  discretionaryPaise?: bigint | null;
  classificationSource?: string | null;
  classificationReason?: string | null;
  classificationConfidence?: string | null;
  userOverridden?: boolean;
  createdAt: Date;
  category?: { id: string; name: string; icon: string; color: string; type: string } | null;
  sourceAccount?: { id: string; name: string; accountType: string } | null;
  destinationAccount?: { id: string; name: string; accountType: string } | null;
  lineItems?: Array<{
    id: string;
    name: string;
    quantity: number;
    amountPaise: bigint | null;
    spendingNature: string;
    discretionaryCategory: string;
    reason: string;
    userOverridden: boolean;
  }>;
}) {
  let parsedTags: string[] = [];
  try {
    parsedTags = JSON.parse(t.tags);
  } catch {
    parsedTags = [];
  }
  return {
    id: t.id,
    type: t.type,
    status: t.status,
    transactionDate: t.transactionDate,
    amountPaise: t.amountPaise.toString(),
    currency: t.currency,
    description: t.description,
    merchant: t.merchant,
    categoryId: t.categoryId,
    sourceAccountId: t.sourceAccountId,
    destinationAccountId: t.destinationAccountId,
    paymentMethod: t.paymentMethod,
    paymentReference: t.paymentReference,
    notes: t.notes,
    tags: parsedTags,
    spendingNature: t.spendingNature ?? null,
    discretionaryCategory: t.discretionaryCategory ?? null,
    discretionaryPaise:
      t.discretionaryPaise !== undefined && t.discretionaryPaise !== null
        ? t.discretionaryPaise.toString()
        : null,
    classificationSource: t.classificationSource ?? null,
    classificationReason: t.classificationReason ?? null,
    classificationConfidence: t.classificationConfidence ?? null,
    userOverridden: Boolean(t.userOverridden),
    lineItems: (t.lineItems ?? []).map((li) => ({
      id: li.id,
      name: li.name,
      quantity: li.quantity,
      amountPaise: li.amountPaise !== null ? li.amountPaise.toString() : null,
      spendingNature: li.spendingNature,
      discretionaryCategory: li.discretionaryCategory,
      reason: li.reason,
      userOverridden: li.userOverridden,
    })),
    createdAt: t.createdAt.toISOString(),
    category: t.category
      ? {
          id: t.category.id,
          name: t.category.name,
          icon: t.category.icon,
          color: t.category.color,
          type: t.category.type,
        }
      : null,
    sourceAccount: t.sourceAccount
      ? {
          id: t.sourceAccount.id,
          name: t.sourceAccount.name,
          accountType: t.sourceAccount.accountType,
        }
      : null,
    destinationAccount: t.destinationAccount
      ? {
          id: t.destinationAccount.id,
          name: t.destinationAccount.name,
          accountType: t.destinationAccount.accountType,
        }
      : null,
  };
}
