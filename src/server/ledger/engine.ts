import crypto from "crypto";
import { Prisma, PrismaClient } from "@prisma/client";
import {
  classifyTransactionDeterministic,
  type ClassifiedLineItemInput,
} from "@/server/ai/spending-classifier.service";
import type {
  ItemSpendingNature,
  SpendingCategoryCode,
  SpendingNature,
} from "@/lib/spending-categories";

export type LedgerKind = "ASSET" | "LIABILITY" | "INCOME" | "EXPENSE" | "EQUITY";
export type LedgerDirection = "DEBIT" | "CREDIT";

export type TransactionType =
  | "EXPENSE"
  | "INCOME"
  | "TRANSFER"
  | "CC_PURCHASE"
  | "CC_REPAYMENT"
  | "REFUND"
  | "OPENING_BALANCE"
  | "ADJUSTMENT"
  | "REVERSAL";

export interface JournalLineInput {
  ledgerAccountId: string;
  direction: LedgerDirection;
  amountPaise: bigint;
}

export interface PostTransactionInput {
  userId: string;
  type: TransactionType;
  transactionDate: string; // YYYY-MM-DD
  amountPaise: bigint;
  currency?: string;
  description: string;
  merchant?: string;
  categoryId?: string | null;
  sourceAccountId?: string | null;
  destinationAccountId?: string | null;
  paymentMethod?: string;
  paymentReference?: string;
  notes?: string;
  tags?: string[];
  parentTransactionId?: string | null;
  supersedesTransactionId?: string | null;
  skipDuplicateCheck?: boolean;
  spendingNature?: SpendingNature | null;
  discretionaryCategory?: SpendingCategoryCode | null;
  discretionaryPaise?: bigint | null;
  classificationSource?: "AI_RECEIPT" | "RULE" | "USER_OVERRIDE" | null;
  classificationReason?: string | null;
  classificationConfidence?: "HIGH" | "MEDIUM" | "LOW" | null;
  userOverridden?: boolean;
  lineItems?: ClassifiedLineItemInput[];
}

/**
 * Normal balance rules:
 *  - ASSET & EXPENSE: DEBIT increases (+), CREDIT decreases (-)
 *  - LIABILITY, INCOME & EQUITY: CREDIT increases (+), DEBIT decreases (-)
 */
export function computeBalanceDelta(
  kind: LedgerKind,
  direction: LedgerDirection,
  amountPaise: bigint
): bigint {
  const isNormalDebit = kind === "ASSET" || kind === "EXPENSE";
  if (isNormalDebit) {
    return direction === "DEBIT" ? amountPaise : -amountPaise;
  }
  return direction === "CREDIT" ? amountPaise : -amountPaise;
}

export function buildFingerprint(params: {
  type: string;
  transactionDate: string;
  amountPaise: bigint;
  sourceAccountId?: string | null;
  destinationAccountId?: string | null;
  description: string;
}): string {
  const normalized = [
    params.type,
    params.transactionDate,
    params.amountPaise.toString(),
    params.sourceAccountId ?? "",
    params.destinationAccountId ?? "",
    params.description.trim().toLowerCase(),
  ].join("|");
  return crypto.createHash("sha256").update(normalized).digest("hex").slice(0, 24);
}

type DbClient = PrismaClient | Prisma.TransactionClient;

async function getSystemEquityAccount(
  tx: Prisma.TransactionClient,
  userId: string,
  systemKey: "OPENING_BALANCES" | "ADJUSTMENTS",
  fallbackName: string
) {
  let account = await tx.ledgerAccount.findUnique({
    where: { userId_systemKey: { userId, systemKey } },
  });
  if (!account) {
    account = await tx.ledgerAccount.create({
      data: {
        userId,
        kind: "EQUITY",
        name: fallbackName,
        isSystem: true,
        systemKey,
      },
    });
  }
  return account;
}

/**
 * Core Double-Entry Ledger Engine.
 * All financial mutations MUST flow through this engine to guarantee:
 *  1. Every posted transaction has balanced DEBIT and CREDIT entries (sum == 0).
 *  2. Cached account balances stay strictly synchronized with ledger entries.
 *  3. Credit card repayments and self-transfers never pollute income or expenses.
 *  4. Edits and deletions use immutable reversal entries.
 */
export class LedgerEngine {
  constructor(private readonly db: PrismaClient) {}

  async checkPossibleDuplicate(input: PostTransactionInput) {
    const fingerprintHash = buildFingerprint({
      type: input.type,
      transactionDate: input.transactionDate,
      amountPaise: input.amountPaise,
      sourceAccountId: input.sourceAccountId,
      destinationAccountId: input.destinationAccountId,
      description: input.description,
    });
    return this.db.transaction.findFirst({
      where: {
        userId: input.userId,
        status: "POSTED",
        OR: [
          { fingerprintHash },
          {
            type: input.type,
            transactionDate: input.transactionDate,
            amountPaise: input.amountPaise,
            sourceAccountId: input.sourceAccountId ?? null,
            destinationAccountId: input.destinationAccountId ?? null,
          },
        ],
      },
      select: {
        id: true,
        description: true,
        amountPaise: true,
        transactionDate: true,
      },
    });
  }

  async postTransaction(input: PostTransactionInput) {
    if (input.amountPaise <= 0n) {
      throw new Error("Transaction amount must be strictly positive.");
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.transactionDate)) {
      throw new Error("Invalid transaction date format. Expected YYYY-MM-DD.");
    }

    return this.db.$transaction(async (tx) => {
      const { resolvedType, lines } = await this.buildBalancedLines(tx, input);
      this.assertBalanced(lines);

      const fingerprintHash = buildFingerprint({
        type: resolvedType,
        transactionDate: input.transactionDate,
        amountPaise: input.amountPaise,
        sourceAccountId: input.sourceAccountId,
        destinationAccountId: input.destinationAccountId,
        description: input.description,
      });

      const isClassifiable =
        resolvedType === "EXPENSE" ||
        resolvedType === "CC_PURCHASE" ||
        resolvedType === "REFUND";

      let classificationFields: {
        spendingNature: string | null;
        discretionaryCategory: string | null;
        discretionaryPaise: bigint | null;
        classificationSource: string | null;
        classificationReason: string | null;
        classificationConfidence: string | null;
        userOverridden: boolean;
      } = {
        spendingNature: null,
        discretionaryCategory: null,
        discretionaryPaise: null,
        classificationSource: null,
        classificationReason: null,
        classificationConfidence: null,
        userOverridden: false,
      };
      let resolvedLineItems: Array<{
        name: string;
        quantity: number;
        amountPaise: bigint | null;
        spendingNature: ItemSpendingNature;
        discretionaryCategory: SpendingCategoryCode;
        reason: string;
        userOverridden: boolean;
      }> = [];

      if (isClassifiable) {
        if (input.spendingNature && input.discretionaryCategory) {
          classificationFields = {
            spendingNature: input.spendingNature,
            discretionaryCategory: input.discretionaryCategory,
            discretionaryPaise:
              input.discretionaryPaise !== undefined && input.discretionaryPaise !== null
                ? input.discretionaryPaise
                : input.spendingNature === "DISCRETIONARY"
                  ? input.amountPaise
                  : 0n,
            classificationSource: input.classificationSource ?? "RULE",
            classificationReason: input.classificationReason ?? null,
            classificationConfidence: input.classificationConfidence ?? "MEDIUM",
            userOverridden: Boolean(input.userOverridden),
          };
          if (input.lineItems && input.lineItems.length > 0) {
            const [catRow, userRules] = await Promise.all([
              input.categoryId
                ? tx.category.findUnique({ where: { id: input.categoryId }, select: { name: true } })
                : null,
              tx.classificationRule.findMany({ where: { userId: input.userId } }),
            ]);
            const auto = classifyTransactionDeterministic({
              amountPaise: input.amountPaise,
              merchant: input.merchant,
              description: input.description,
              notes: input.notes,
              categoryName: catRow?.name,
              userRules,
              lineItems: input.lineItems,
              sourceHint: input.classificationSource === "AI_RECEIPT" ? "AI_RECEIPT" : "RULE",
            });
            resolvedLineItems = auto.lineItems ?? [];
          }
        } else {
          const [catRow, userRules] = await Promise.all([
            input.categoryId
              ? tx.category.findUnique({ where: { id: input.categoryId }, select: { name: true } })
              : null,
            tx.classificationRule.findMany({ where: { userId: input.userId } }),
          ]);
          const auto = classifyTransactionDeterministic({
            amountPaise: input.amountPaise,
            merchant: input.merchant,
            description: input.description,
            notes: input.notes,
            categoryName: catRow?.name,
            userRules,
            lineItems: input.lineItems,
            sourceHint: input.classificationSource === "AI_RECEIPT" ? "AI_RECEIPT" : "RULE",
          });
          classificationFields = {
            spendingNature: auto.spendingNature,
            discretionaryCategory: auto.discretionaryCategory,
            discretionaryPaise: auto.discretionaryPaise,
            classificationSource: auto.classificationSource,
            classificationReason: auto.classificationReason,
            classificationConfidence: auto.classificationConfidence,
            userOverridden: false,
          };
          resolvedLineItems = auto.lineItems ?? [];
        }
      }

      const created = await tx.transaction.create({
        data: {
          userId: input.userId,
          type: resolvedType,
          status: "POSTED",
          transactionDate: input.transactionDate,
          amountPaise: input.amountPaise,
          currency: input.currency ?? "INR",
          description: input.description.trim(),
          merchant: (input.merchant ?? "").trim(),
          categoryId: input.categoryId ?? null,
          sourceAccountId: input.sourceAccountId ?? null,
          destinationAccountId: input.destinationAccountId ?? null,
          paymentMethod: input.paymentMethod ?? "UPI",
          paymentReference: (input.paymentReference ?? "").trim(),
          notes: (input.notes ?? "").trim(),
          tags: JSON.stringify(input.tags ?? []),
          fingerprintHash,
          parentTransactionId: input.parentTransactionId ?? null,
          supersedesTransactionId: input.supersedesTransactionId ?? null,
          ...classificationFields,
        },
      });

      if (resolvedLineItems.length > 0) {
        await tx.transactionLineItem.createMany({
          data: resolvedLineItems.map((li) => ({
            transactionId: created.id,
            name: li.name,
            quantity: li.quantity,
            amountPaise: li.amountPaise,
            spendingNature: li.spendingNature,
            discretionaryCategory: li.discretionaryCategory,
            reason: li.reason,
            userOverridden: li.userOverridden,
          })),
        });
      }

      await this.commitLines(tx, created.id, input.transactionDate, lines);

      await tx.auditLog.create({
        data: {
          userId: input.userId,
          entityType: "Transaction",
          entityId: created.id,
          action: "POSTED",
          metadata: JSON.stringify({
            type: resolvedType,
            transactionDate: input.transactionDate,
          }),
        },
      });

      return tx.transaction.findUniqueOrThrow({
        where: { id: created.id },
        include: {
          category: true,
          sourceAccount: { include: { ledgerAccount: true } },
          destinationAccount: { include: { ledgerAccount: true } },
          ledgerEntries: true,
          lineItems: true,
        },
      });
    });
  }

  /**
   * Immutable voiding: marks original REVERSED and posts an exact inverse REVERSAL journal.
   */
  async voidTransaction(userId: string, transactionId: string, reason = "Voided by user") {
    return this.db.$transaction(async (tx) => {
      const original = await tx.transaction.findFirst({
        where: { id: transactionId, userId },
        include: { ledgerEntries: true },
      });

      if (!original) {
        throw new Error("Transaction not found.");
      }
      if (original.status === "REVERSED") {
        throw new Error("Transaction is already reversed.");
      }
      if (original.type === "REVERSAL") {
        throw new Error("Cannot reverse a reversal transaction.");
      }

      const invertedLines: JournalLineInput[] = original.ledgerEntries.map((entry) => ({
        ledgerAccountId: entry.ledgerAccountId,
        direction: entry.direction === "DEBIT" ? "CREDIT" : "DEBIT",
        amountPaise: entry.amountPaise,
      }));
      this.assertBalanced(invertedLines);

      await tx.transaction.update({
        where: { id: original.id },
        data: { status: "REVERSED" },
      });

      const reversal = await tx.transaction.create({
        data: {
          userId,
          type: "REVERSAL",
          status: "POSTED",
          transactionDate: original.transactionDate,
          amountPaise: original.amountPaise,
          currency: original.currency,
          description: `Reversal: ${original.description}`,
          merchant: original.merchant,
          categoryId: original.categoryId,
          sourceAccountId: original.sourceAccountId,
          destinationAccountId: original.destinationAccountId,
          paymentMethod: original.paymentMethod,
          notes: reason,
          parentTransactionId: original.id,
        },
      });

      await this.commitLines(tx, reversal.id, original.transactionDate, invertedLines);

      await tx.auditLog.create({
        data: {
          userId,
          entityType: "Transaction",
          entityId: original.id,
          action: "REVERSED",
          metadata: JSON.stringify({ reversalId: reversal.id, reason }),
        },
      });

      return { originalId: original.id, reversalId: reversal.id };
    });
  }

  /**
   * Financial edit: atomically reverses the old transaction and posts a clean replacement.
   */
  async replaceTransaction(
    userId: string,
    transactionId: string,
    updated: Omit<PostTransactionInput, "userId" | "supersedesTransactionId">
  ) {
    if (updated.amountPaise <= 0n) {
      throw new Error("Transaction amount must be strictly positive.");
    }

    return this.db.$transaction(async (tx) => {
      const original = await tx.transaction.findFirst({
        where: { id: transactionId, userId, status: "POSTED" },
        include: { ledgerEntries: true, lineItems: true },
      });
      if (!original) {
        throw new Error("Active transaction not found.");
      }

      // 1. Reverse original
      const invertedLines: JournalLineInput[] = original.ledgerEntries.map((entry) => ({
        ledgerAccountId: entry.ledgerAccountId,
        direction: entry.direction === "DEBIT" ? "CREDIT" : "DEBIT",
        amountPaise: entry.amountPaise,
      }));
      this.assertBalanced(invertedLines);

      await tx.transaction.update({
        where: { id: original.id },
        data: { status: "REVERSED" },
      });

      const reversal = await tx.transaction.create({
        data: {
          userId,
          type: "REVERSAL",
          status: "POSTED",
          transactionDate: original.transactionDate,
          amountPaise: original.amountPaise,
          currency: original.currency,
          description: `Edit reversal: ${original.description}`,
          merchant: original.merchant,
          categoryId: original.categoryId,
          sourceAccountId: original.sourceAccountId,
          destinationAccountId: original.destinationAccountId,
          paymentMethod: original.paymentMethod,
          parentTransactionId: original.id,
        },
      });
      await this.commitLines(tx, reversal.id, original.transactionDate, invertedLines);

      // 2. Post replacement
      const nextInput: PostTransactionInput = {
        ...updated,
        userId,
        supersedesTransactionId: original.id,
      };
      const { resolvedType, lines } = await this.buildBalancedLines(tx, nextInput);
      this.assertBalanced(lines);

      const fingerprintHash = buildFingerprint({
        type: resolvedType,
        transactionDate: nextInput.transactionDate,
        amountPaise: nextInput.amountPaise,
        sourceAccountId: nextInput.sourceAccountId,
        destinationAccountId: nextInput.destinationAccountId,
        description: nextInput.description,
      });

      const isClassifiable =
        resolvedType === "EXPENSE" ||
        resolvedType === "CC_PURCHASE" ||
        resolvedType === "REFUND";

      let repClassFields: {
        spendingNature: string | null;
        discretionaryCategory: string | null;
        discretionaryPaise: bigint | null;
        classificationSource: string | null;
        classificationReason: string | null;
        classificationConfidence: string | null;
        userOverridden: boolean;
      } = {
        spendingNature: null,
        discretionaryCategory: null,
        discretionaryPaise: null,
        classificationSource: null,
        classificationReason: null,
        classificationConfidence: null,
        userOverridden: false,
      };

      if (isClassifiable) {
        if (original.userOverridden && original.spendingNature && original.discretionaryCategory) {
          // Preserve user override on edit, adjusting discretionaryPaise proportionally if amount changed
          const origDisc = original.discretionaryPaise ?? 0n;
          const scaledDisc =
            original.spendingNature === "DISCRETIONARY"
              ? nextInput.amountPaise
              : original.spendingNature === "ESSENTIAL"
                ? 0n
                : original.amountPaise > 0n
                  ? (nextInput.amountPaise * origDisc) / original.amountPaise
                  : 0n;
          repClassFields = {
            spendingNature: original.spendingNature,
            discretionaryCategory: original.discretionaryCategory,
            discretionaryPaise: scaledDisc > nextInput.amountPaise ? nextInput.amountPaise : scaledDisc,
            classificationSource: original.classificationSource,
            classificationReason: original.classificationReason,
            classificationConfidence: original.classificationConfidence,
            userOverridden: true,
          };
        } else {
          const [catRow, userRules] = await Promise.all([
            nextInput.categoryId
              ? tx.category.findUnique({ where: { id: nextInput.categoryId }, select: { name: true } })
              : null,
            tx.classificationRule.findMany({ where: { userId } }),
          ]);
          const auto = classifyTransactionDeterministic({
            amountPaise: nextInput.amountPaise,
            merchant: nextInput.merchant,
            description: nextInput.description,
            notes: nextInput.notes,
            categoryName: catRow?.name,
            userRules,
            lineItems:
              original.lineItems.length > 0
                ? original.lineItems.map((li) => ({
                    name: li.name,
                    quantity: li.quantity,
                    amountPaise: li.amountPaise,
                    spendingNature: li.spendingNature as ItemSpendingNature,
                    discretionaryCategory: li.discretionaryCategory as SpendingCategoryCode,
                    reason: li.reason,
                    userOverridden: li.userOverridden,
                  }))
                : undefined,
          });
          repClassFields = {
            spendingNature: auto.spendingNature,
            discretionaryCategory: auto.discretionaryCategory,
            discretionaryPaise: auto.discretionaryPaise,
            classificationSource: auto.classificationSource,
            classificationReason: auto.classificationReason,
            classificationConfidence: auto.classificationConfidence,
            userOverridden: false,
          };
        }
      }

      const replacement = await tx.transaction.create({
        data: {
          userId,
          type: resolvedType,
          status: "POSTED",
          transactionDate: nextInput.transactionDate,
          amountPaise: nextInput.amountPaise,
          currency: nextInput.currency ?? "INR",
          description: nextInput.description.trim(),
          merchant: (nextInput.merchant ?? "").trim(),
          categoryId: nextInput.categoryId ?? null,
          sourceAccountId: nextInput.sourceAccountId ?? null,
          destinationAccountId: nextInput.destinationAccountId ?? null,
          paymentMethod: nextInput.paymentMethod ?? "UPI",
          paymentReference: (nextInput.paymentReference ?? "").trim(),
          notes: (nextInput.notes ?? "").trim(),
          tags: JSON.stringify(nextInput.tags ?? []),
          fingerprintHash,
          supersedesTransactionId: original.id,
          ...repClassFields,
        },
      });

      if (isClassifiable && original.lineItems.length > 0) {
        await tx.transactionLineItem.createMany({
          data: original.lineItems.map((li) => ({
            transactionId: replacement.id,
            name: li.name,
            quantity: li.quantity,
            amountPaise: li.amountPaise,
            spendingNature: li.spendingNature,
            discretionaryCategory: li.discretionaryCategory,
            reason: li.reason,
            userOverridden: li.userOverridden,
          })),
        });
      }

      await this.commitLines(tx, replacement.id, nextInput.transactionDate, lines);

      await tx.auditLog.create({
        data: {
          userId,
          entityType: "Transaction",
          entityId: replacement.id,
          action: "REPLACED",
          metadata: JSON.stringify({ supersededId: original.id, reversalId: reversal.id }),
        },
      });

      return tx.transaction.findUniqueOrThrow({
        where: { id: replacement.id },
        include: {
          category: true,
          sourceAccount: { include: { ledgerAccount: true } },
          destinationAccount: { include: { ledgerAccount: true } },
          ledgerEntries: true,
          lineItems: true,
        },
      });
    });
  }

  /**
   * Reconciles every ledger account's cachedBalancePaise against SUM(ledger_entries).
   */
  async verifyAccountReconciliation(userId: string) {
    const accounts = await this.db.ledgerAccount.findMany({
      where: { userId },
      include: { ledgerEntries: true },
    });

    const mismatches: Array<{
      ledgerAccountId: string;
      name: string;
      cached: bigint;
      computed: bigint;
    }> = [];

    for (const acc of accounts) {
      let computed = 0n;
      for (const entry of acc.ledgerEntries) {
        computed += computeBalanceDelta(
          acc.kind as LedgerKind,
          entry.direction as LedgerDirection,
          entry.amountPaise
        );
      }
      if (computed !== acc.cachedBalancePaise) {
        mismatches.push({
          ledgerAccountId: acc.id,
          name: acc.name,
          cached: acc.cachedBalancePaise,
          computed,
        });
      }
    }

    return { balanced: mismatches.length === 0, mismatches };
  }

  private assertBalanced(lines: JournalLineInput[]) {
    if (lines.length < 2) {
      throw new Error("A double-entry journal must have at least 2 entries.");
    }
    let debitTotal = 0n;
    let creditTotal = 0n;
    for (const line of lines) {
      if (line.amountPaise <= 0n) {
        throw new Error("Every ledger entry must have a strictly positive amount.");
      }
      if (line.direction === "DEBIT") debitTotal += line.amountPaise;
      else creditTotal += line.amountPaise;
    }
    if (debitTotal !== creditTotal) {
      throw new Error(
        `Unbalanced journal rejected: DEBIT=${debitTotal.toString()} != CREDIT=${creditTotal.toString()}`
      );
    }
  }

  private async commitLines(
    tx: Prisma.TransactionClient,
    transactionId: string,
    entryDate: string,
    lines: JournalLineInput[]
  ) {
    const accountIds = Array.from(new Set(lines.map((l) => l.ledgerAccountId)));
    const accounts = await tx.ledgerAccount.findMany({
      where: { id: { in: accountIds } },
    });
    const accountMap = new Map(accounts.map((a) => [a.id, a]));

    const deltaByAccount = new Map<string, bigint>();
    for (const line of lines) {
      const acc = accountMap.get(line.ledgerAccountId);
      if (!acc) {
        throw new Error(`LedgerAccount not found: ${line.ledgerAccountId}`);
      }
      const delta = computeBalanceDelta(
        acc.kind as LedgerKind,
        line.direction,
        line.amountPaise
      );
      deltaByAccount.set(acc.id, (deltaByAccount.get(acc.id) ?? 0n) + delta);
    }

    await tx.ledgerEntry.createMany({
      data: lines.map((line) => ({
        transactionId,
        ledgerAccountId: line.ledgerAccountId,
        direction: line.direction,
        amountPaise: line.amountPaise,
        entryDate,
      })),
    });

    for (const [accountId, delta] of deltaByAccount.entries()) {
      await tx.ledgerAccount.update({
        where: { id: accountId },
        data: { cachedBalancePaise: { increment: delta } },
      });
    }
  }

  private async buildBalancedLines(
    tx: Prisma.TransactionClient,
    input: PostTransactionInput
  ): Promise<{ resolvedType: TransactionType; lines: JournalLineInput[] }> {
    const amt = input.amountPaise;

    const loadFinancialAccount = async (id: string | null | undefined, label: string) => {
      if (!id) throw new Error(`${label} account is required.`);
      const acc = await tx.financialAccount.findFirst({
        where: { id, userId: input.userId },
        include: { ledgerAccount: true },
      });
      if (!acc) throw new Error(`${label} account not found.`);
      return acc;
    };

    const loadCategory = async (
      id: string | null | undefined,
      expectedType: "EXPENSE" | "INCOME"
    ) => {
      if (!id) throw new Error(`A ${expectedType.toLowerCase()} category is required.`);
      const cat = await tx.category.findFirst({
        where: { id, userId: input.userId },
        include: { ledgerAccount: true },
      });
      if (!cat) throw new Error("Category not found.");
      if (cat.type !== expectedType) {
        throw new Error(`Selected category "${cat.name}" is not a ${expectedType} category.`);
      }
      return cat;
    };

    switch (input.type) {
      case "EXPENSE":
      case "CC_PURCHASE": {
        const source = await loadFinancialAccount(input.sourceAccountId, "Source");
        const category = await loadCategory(input.categoryId, "EXPENSE");
        const isCreditCard = source.accountType === "CREDIT_CARD";
        const resolvedType: TransactionType = isCreditCard ? "CC_PURCHASE" : "EXPENSE";
        // Debit EXPENSE (+), Credit ASSET (-) or Credit LIABILITY (+)
        return {
          resolvedType,
          lines: [
            { ledgerAccountId: category.ledgerAccountId, direction: "DEBIT", amountPaise: amt },
            { ledgerAccountId: source.ledgerAccountId, direction: "CREDIT", amountPaise: amt },
          ],
        };
      }

      case "INCOME": {
        const dest = await loadFinancialAccount(
          input.destinationAccountId ?? input.sourceAccountId,
          "Destination"
        );
        const category = await loadCategory(input.categoryId, "INCOME");
        // Debit ASSET (+), Credit INCOME (+)
        return {
          resolvedType: "INCOME",
          lines: [
            { ledgerAccountId: dest.ledgerAccountId, direction: "DEBIT", amountPaise: amt },
            { ledgerAccountId: category.ledgerAccountId, direction: "CREDIT", amountPaise: amt },
          ],
        };
      }

      case "TRANSFER": {
        const source = await loadFinancialAccount(input.sourceAccountId, "Source");
        const dest = await loadFinancialAccount(input.destinationAccountId, "Destination");
        if (source.id === dest.id) {
          throw new Error("Source and destination accounts must be different.");
        }
        // If transferring into a Credit Card, classify as CC_REPAYMENT!
        const resolvedType: TransactionType =
          dest.accountType === "CREDIT_CARD" ? "CC_REPAYMENT" : "TRANSFER";
        // Debit destination (ASSET+ or LIABILITY-), Credit source (ASSET- or LIABILITY+)
        return {
          resolvedType,
          lines: [
            { ledgerAccountId: dest.ledgerAccountId, direction: "DEBIT", amountPaise: amt },
            { ledgerAccountId: source.ledgerAccountId, direction: "CREDIT", amountPaise: amt },
          ],
        };
      }

      case "CC_REPAYMENT": {
        const source = await loadFinancialAccount(input.sourceAccountId, "Bank/Source");
        const card = await loadFinancialAccount(input.destinationAccountId, "Credit Card");
        if (card.accountType !== "CREDIT_CARD") {
          throw new Error("Destination account must be a Credit Card for bill repayments.");
        }
        if (source.accountType === "CREDIT_CARD") {
          throw new Error("Cannot pay a credit card directly from another credit card.");
        }
        // Debit LIABILITY (-), Credit ASSET (-) -> ZERO expense double-counting!
        return {
          resolvedType: "CC_REPAYMENT",
          lines: [
            { ledgerAccountId: card.ledgerAccountId, direction: "DEBIT", amountPaise: amt },
            { ledgerAccountId: source.ledgerAccountId, direction: "CREDIT", amountPaise: amt },
          ],
        };
      }

      case "REFUND": {
        const target = await loadFinancialAccount(
          input.destinationAccountId ?? input.sourceAccountId,
          "Refund target"
        );
        const category = await loadCategory(input.categoryId, "EXPENSE");
        // Debit ASSET (+) or LIABILITY (-), Credit EXPENSE (-) -> reduces net expense!
        return {
          resolvedType: "REFUND",
          lines: [
            { ledgerAccountId: target.ledgerAccountId, direction: "DEBIT", amountPaise: amt },
            { ledgerAccountId: category.ledgerAccountId, direction: "CREDIT", amountPaise: amt },
          ],
        };
      }

      case "OPENING_BALANCE": {
        const target = await loadFinancialAccount(
          input.destinationAccountId ?? input.sourceAccountId,
          "Account"
        );
        const equity = await getSystemEquityAccount(
          tx,
          input.userId,
          "OPENING_BALANCES",
          "Opening Balances"
        );
        if (target.ledgerAccount.kind === "LIABILITY") {
          // Existing CC outstanding: Debit Equity (-), Credit Liability (+)
          return {
            resolvedType: "OPENING_BALANCE",
            lines: [
              { ledgerAccountId: equity.id, direction: "DEBIT", amountPaise: amt },
              { ledgerAccountId: target.ledgerAccountId, direction: "CREDIT", amountPaise: amt },
            ],
          };
        }
        // Asset opening balance: Debit Asset (+), Credit Equity (+)
        return {
          resolvedType: "OPENING_BALANCE",
          lines: [
            { ledgerAccountId: target.ledgerAccountId, direction: "DEBIT", amountPaise: amt },
            { ledgerAccountId: equity.id, direction: "CREDIT", amountPaise: amt },
          ],
        };
      }

      case "ADJUSTMENT": {
        const equity = await getSystemEquityAccount(
          tx,
          input.userId,
          "ADJUSTMENTS",
          "Reconciliation Adjustments"
        );
        // destinationAccountId increases balance; sourceAccountId decreases balance
        if (input.destinationAccountId) {
          const acc = await loadFinancialAccount(input.destinationAccountId, "Target");
          const isLiability = acc.ledgerAccount.kind === "LIABILITY";
          return {
            resolvedType: "ADJUSTMENT",
            lines: isLiability
              ? [
                  { ledgerAccountId: equity.id, direction: "DEBIT", amountPaise: amt },
                  { ledgerAccountId: acc.ledgerAccountId, direction: "CREDIT", amountPaise: amt },
                ]
              : [
                  { ledgerAccountId: acc.ledgerAccountId, direction: "DEBIT", amountPaise: amt },
                  { ledgerAccountId: equity.id, direction: "CREDIT", amountPaise: amt },
                ],
          };
        }
        const acc = await loadFinancialAccount(input.sourceAccountId, "Target");
        const isLiability = acc.ledgerAccount.kind === "LIABILITY";
        return {
          resolvedType: "ADJUSTMENT",
          lines: isLiability
            ? [
                { ledgerAccountId: acc.ledgerAccountId, direction: "DEBIT", amountPaise: amt },
                { ledgerAccountId: equity.id, direction: "CREDIT", amountPaise: amt },
              ]
            : [
                { ledgerAccountId: equity.id, direction: "DEBIT", amountPaise: amt },
                { ledgerAccountId: acc.ledgerAccountId, direction: "CREDIT", amountPaise: amt },
              ],
        };
      }

      default:
        throw new Error(`Unsupported transaction type: ${input.type}`);
    }
  }
}

export function createLedgerEngine(db: DbClient = undefined as unknown as DbClient) {
  return new LedgerEngine(db as PrismaClient);
}
