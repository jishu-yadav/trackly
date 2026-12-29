import { PrismaClient } from "@prisma/client";
import { LedgerEngine } from "@/server/ledger/engine";
import { formatLocalDate } from "@/lib/dates";

export interface CreateAccountInput {
  userId: string;
  name: string;
  institution?: string;
  accountType: string; // SAVINGS | SALARY | CURRENT | CASH | DIGITAL_WALLET | CREDIT_CARD | INVESTMENT
  openingBalancePaise?: bigint;
  creditLimitPaise?: bigint | null;
  billingCycleDay?: number | null;
  paymentDueDay?: number | null;
}

export async function createFinancialAccount(
  db: PrismaClient,
  input: CreateAccountInput
) {
  const isCreditCard = input.accountType === "CREDIT_CARD";
  const kind = isCreditCard ? "LIABILITY" : "ASSET";

  const account = await db.$transaction(async (tx) => {
    const ledger = await tx.ledgerAccount.create({
      data: {
        userId: input.userId,
        kind,
        name: input.name.trim(),
      },
    });
    return tx.financialAccount.create({
      data: {
        userId: input.userId,
        ledgerAccountId: ledger.id,
        name: input.name.trim(),
        institution: (input.institution ?? "").trim(),
        accountType: input.accountType,
        creditLimitPaise: isCreditCard ? (input.creditLimitPaise ?? 0n) : null,
        billingCycleDay: isCreditCard ? (input.billingCycleDay ?? 15) : null,
        paymentDueDay: isCreditCard ? (input.paymentDueDay ?? 5) : null,
      },
      include: { ledgerAccount: true },
    });
  });

  if (input.openingBalancePaise && input.openingBalancePaise > 0n) {
    const engine = new LedgerEngine(db);
    await engine.postTransaction({
      userId: input.userId,
      type: "OPENING_BALANCE",
      transactionDate: formatLocalDate(),
      amountPaise: input.openingBalancePaise,
      description: `Opening balance — ${account.name}`,
      destinationAccountId: account.id,
      paymentMethod: "OTHER",
    });
  }

  return db.financialAccount.findUniqueOrThrow({
    where: { id: account.id },
    include: { ledgerAccount: true },
  });
}

export async function adjustAccountBalance(
  db: PrismaClient,
  userId: string,
  accountId: string,
  targetBalancePaise: bigint,
  note = "Manual balance reconciliation"
) {
  const account = await db.financialAccount.findFirst({
    where: { id: accountId, userId },
    include: { ledgerAccount: true },
  });
  if (!account) throw new Error("Account not found.");

  const currentBalance = account.ledgerAccount.cachedBalancePaise;
  const diff = targetBalancePaise - currentBalance;
  if (diff === 0n) return { adjusted: false, currentBalancePaise: currentBalance };

  const engine = new LedgerEngine(db);
  if (diff > 0n) {
    await engine.postTransaction({
      userId,
      type: "ADJUSTMENT",
      transactionDate: formatLocalDate(),
      amountPaise: diff,
      description: note,
      destinationAccountId: account.id,
      paymentMethod: "OTHER",
    });
  } else {
    await engine.postTransaction({
      userId,
      type: "ADJUSTMENT",
      transactionDate: formatLocalDate(),
      amountPaise: -diff,
      description: note,
      sourceAccountId: account.id,
      paymentMethod: "OTHER",
    });
  }

  return { adjusted: true, currentBalancePaise: targetBalancePaise };
}
