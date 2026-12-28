import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execSync } from "child_process";
import fs from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";
import { LedgerEngine } from "@/server/ledger/engine";
import { bootstrapNewUser, hashPassword } from "@/server/modules/auth/auth.service";
import {
  createFinancialAccount,
  adjustAccountBalance,
} from "@/server/modules/accounts/accounts.service";
import { computeAnalytics } from "@/server/modules/analytics/analytics.service";
import { parseRupeesToPaise, formatINR } from "@/lib/money";
import { formatLocalDate } from "@/lib/dates";

const TEST_DB_PATH = path.resolve(process.cwd(), "prisma/test.db");
const TEST_DB_URL = `file:${TEST_DB_PATH}`;

let db: PrismaClient;
let engine: LedgerEngine;

beforeAll(() => {
  if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);
  execSync("npx prisma db push --skip-generate", {
    env: { ...process.env, DATABASE_URL: TEST_DB_URL },
    stdio: "pipe",
  });
  db = new PrismaClient({ datasources: { db: { url: TEST_DB_URL } } });
  engine = new LedgerEngine(db);
});

afterAll(async () => {
  await db.$disconnect();
  if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);
});

async function createTestUser(email: string) {
  const user = await db.user.create({
    data: {
      email,
      name: "Test User",
      passwordHash: hashPassword("secret123"),
    },
  });
  await bootstrapNewUser(db, user.id);
  const categories = await db.category.findMany({ where: { userId: user.id } });
  const catMap = new Map(categories.map((c) => [c.name, c.id]));
  return { user, catMap };
}

describe("Exact INR Monetary Utilities", () => {
  it("parses and formats Indian numbering without floating-point drift", () => {
    expect(parseRupeesToPaise("124500.50")).toBe(12450050n);
    expect(parseRupeesToPaise("₹1,24,500.05")).toBe(12450005n);
    expect(formatINR(12450000n)).toBe("₹1,24,500");
    expect(formatINR(12450050n)).toBe("₹1,24,500.50");
    expect(formatINR(1000000000n)).toBe("₹1,00,00,000");
  });
});

describe("Double-Entry Financial Ledger Core", () => {
  it("maintains strict double-entry accuracy across income, expenses, transfers, CC purchases, CC repayments, refunds, and budgets", async () => {
    const { user, catMap } = await createTestUser("ledger@test.in");
    const today = formatLocalDate();

    const bankA = await createFinancialAccount(db, {
      userId: user.id,
      name: "HDFC Bank",
      accountType: "SALARY",
      openingBalancePaise: parseRupeesToPaise("50000"),
    });
    const bankB = await createFinancialAccount(db, {
      userId: user.id,
      name: "SBI Savings",
      accountType: "SAVINGS",
      openingBalancePaise: parseRupeesToPaise("10000"),
    });
    const card = await createFinancialAccount(db, {
      userId: user.id,
      name: "ICICI Amazon CC",
      accountType: "CREDIT_CARD",
      creditLimitPaise: parseRupeesToPaise("100000"),
    });

    // 1. Income: ₹1,00,000 salary -> HDFC becomes ₹1,50,000
    await engine.postTransaction({
      userId: user.id,
      type: "INCOME",
      transactionDate: today,
      amountPaise: parseRupeesToPaise("100000"),
      description: "Salary",
      categoryId: catMap.get("Salary"),
      destinationAccountId: bankA.id,
      paymentMethod: "NEFT",
    });

    // 2. UPI Grocery Expense: ₹2,450.50 from HDFC -> HDFC becomes ₹1,47,549.50
    const groceryTxn = await engine.postTransaction({
      userId: user.id,
      type: "EXPENSE",
      transactionDate: today,
      amountPaise: parseRupeesToPaise("2450.50"),
      description: "Blinkit Groceries",
      merchant: "Blinkit",
      categoryId: catMap.get("Groceries"),
      sourceAccountId: bankA.id,
      paymentMethod: "UPI",
    });
    expect(groceryTxn.type).toBe("EXPENSE");

    // 3. Self-Transfer: ₹20,000 HDFC -> SBI (must NOT affect income or expenses!)
    await engine.postTransaction({
      userId: user.id,
      type: "TRANSFER",
      transactionDate: today,
      amountPaise: parseRupeesToPaise("20000"),
      description: "Move to savings",
      sourceAccountId: bankA.id,
      destinationAccountId: bankB.id,
      paymentMethod: "IMPS",
    });

    // 4. Credit Card Purchase: ₹8,500 Flights on ICICI CC (hits expense + CC liability)
    const ccSpend = await engine.postTransaction({
      userId: user.id,
      type: "EXPENSE",
      transactionDate: today,
      amountPaise: parseRupeesToPaise("8500"),
      description: "IndiGo Flight",
      merchant: "IndiGo",
      categoryId: catMap.get("Flights"),
      sourceAccountId: card.id,
      paymentMethod: "CREDIT_CARD",
    });
    expect(ccSpend.type).toBe("CC_PURCHASE");

    // 5. Credit Card Repayment: ₹8,500 from HDFC -> ICICI CC (reduces bank & CC liability, ZERO extra expense!)
    await engine.postTransaction({
      userId: user.id,
      type: "CC_REPAYMENT",
      transactionDate: today,
      amountPaise: parseRupeesToPaise("8500"),
      description: "Pay ICICI Card Bill",
      sourceAccountId: bankA.id,
      destinationAccountId: card.id,
      paymentMethod: "NET_BANKING",
    });

    // 6. Partial Refund: ₹450.50 on Groceries back to HDFC -> Net groceries = ₹2,000
    await engine.postTransaction({
      userId: user.id,
      type: "REFUND",
      transactionDate: today,
      amountPaise: parseRupeesToPaise("450.50"),
      description: "Damaged item refund",
      categoryId: catMap.get("Groceries"),
      destinationAccountId: bankA.id,
      paymentMethod: "UPI",
    });

    // Set Overall Monthly Budget of ₹20,000
    await db.budget.create({
      data: {
        userId: user.id,
        name: "Monthly Overall",
        scope: "OVERALL",
        periodType: "MONTHLY",
        limitPaise: parseRupeesToPaise("20000"),
      },
    });

    // Verify exact balances
    const [freshA, freshB, freshCard] = await Promise.all([
      db.financialAccount.findUniqueOrThrow({ where: { id: bankA.id }, include: { ledgerAccount: true } }),
      db.financialAccount.findUniqueOrThrow({ where: { id: bankB.id }, include: { ledgerAccount: true } }),
      db.financialAccount.findUniqueOrThrow({ where: { id: card.id }, include: { ledgerAccount: true } }),
    ]);

    // HDFC: 50000 + 100000 - 2450.50 - 20000 - 8500 + 450.50 = 119500.00
    expect(freshA.ledgerAccount.cachedBalancePaise).toBe(parseRupeesToPaise("119500"));
    // SBI: 10000 + 20000 = 30000.00
    expect(freshB.ledgerAccount.cachedBalancePaise).toBe(parseRupeesToPaise("30000"));
    // ICICI CC Liability: 8500 - 8500 = 0
    expect(freshCard.ledgerAccount.cachedBalancePaise).toBe(0n);

    // Verify analytics & budget utilization (NO double-counting of ₹20k transfer or ₹8.5k CC repayment!)
    const summary = await computeAnalytics(db, user.id, "2000-01-01", "2099-12-31");
    expect(summary.kpis.totalIncomePaise).toBe(parseRupeesToPaise("100000").toString());
    // Net Expense = 2450.50 + 8500 - 450.50 = 10500.00
    expect(summary.kpis.totalExpensePaise).toBe(parseRupeesToPaise("10500").toString());
    // Total Liquid = 119500 + 30000 = 149500
    expect(summary.kpis.totalLiquidBalancePaise).toBe(parseRupeesToPaise("149500").toString());
    expect(summary.kpis.totalCreditCardOutstandingPaise).toBe("0");

    // Budget spent must be exactly ₹10,500 (52.5% of ₹20,000), NOT including transfers or CC repayments!
    expect(summary.budgets[0].spentPaise).toBe(parseRupeesToPaise("10500").toString());
    expect(summary.budgets[0].utilizationPercent).toBe(52.5);
    expect(summary.budgets[0].alertLevel).toBe("INFO_50");

    // Verify full ledger reconciliation (cached == SUM(entries))
    const recon = await engine.verifyAccountReconciliation(user.id);
    expect(recon.balanced).toBe(true);
    expect(recon.mismatches).toHaveLength(0);
  });

  it("handles immutable edits (replace) and voids cleanly without corrupting balances", async () => {
    const { user, catMap } = await createTestUser("edits@test.in");
    const today = formatLocalDate();

    const bank = await createFinancialAccount(db, {
      userId: user.id,
      name: "Axis Bank",
      accountType: "SAVINGS",
      openingBalancePaise: parseRupeesToPaise("10000"),
    });

    // Logged ₹4,500 by mistake instead of ₹450
    const typoTxn = await engine.postTransaction({
      userId: user.id,
      type: "EXPENSE",
      transactionDate: today,
      amountPaise: parseRupeesToPaise("4500"),
      description: "Petrol",
      categoryId: catMap.get("Petrol & Fuel"),
      sourceAccountId: bank.id,
      paymentMethod: "UPI",
    });

    // Replace with ₹450
    const fixedTxn = await engine.replaceTransaction(user.id, typoTxn.id, {
      type: "EXPENSE",
      transactionDate: today,
      amountPaise: parseRupeesToPaise("450"),
      description: "Petrol",
      categoryId: catMap.get("Petrol & Fuel"),
      sourceAccountId: bank.id,
      paymentMethod: "UPI",
    });

    let freshBank = await db.financialAccount.findUniqueOrThrow({
      where: { id: bank.id },
      include: { ledgerAccount: true },
    });
    expect(freshBank.ledgerAccount.cachedBalancePaise).toBe(parseRupeesToPaise("9550"));

    // Void the replacement -> back to ₹10,000
    await engine.voidTransaction(user.id, fixedTxn.id);
    freshBank = await db.financialAccount.findUniqueOrThrow({
      where: { id: bank.id },
      include: { ledgerAccount: true },
    });
    expect(freshBank.ledgerAccount.cachedBalancePaise).toBe(parseRupeesToPaise("10000"));

    const recon = await engine.verifyAccountReconciliation(user.id);
    expect(recon.balanced).toBe(true);
  });

  it("detects duplicates, adjusts balances via EQUITY without polluting expenses, and enforces user isolation", async () => {
    const { user: userA, catMap: catA } = await createTestUser("alice@test.in");
    const { user: userB } = await createTestUser("bob@test.in");
    const today = formatLocalDate();

    const cashA = await createFinancialAccount(db, {
      userId: userA.id,
      name: "Alice Cash",
      accountType: "CASH",
      openingBalancePaise: parseRupeesToPaise("2000"),
    });

    const input = {
      userId: userA.id,
      type: "EXPENSE" as const,
      transactionDate: today,
      amountPaise: parseRupeesToPaise("350"),
      description: "Coffee",
      categoryId: catA.get("Dining & Eating Out"),
      sourceAccountId: cashA.id,
      paymentMethod: "CASH",
    };

    expect(await engine.checkPossibleDuplicate(input)).toBeNull();
    const posted = await engine.postTransaction(input);
    expect(await engine.checkPossibleDuplicate(input)).not.toBeNull();

    // Balance adjustment via EQUITY (cash is actually ₹1500 instead of ₹1650)
    await adjustAccountBalance(db, userA.id, cashA.id, parseRupeesToPaise("1500"));
    const summaryA = await computeAnalytics(db, userA.id, "2000-01-01", "2099-12-31");
    // Expense stays ₹350 (₹150 reconciliation went to EQUITY, not expense!)
    expect(summaryA.kpis.totalExpensePaise).toBe(parseRupeesToPaise("350").toString());

    // User B cannot void User A's transaction
    await expect(engine.voidTransaction(userB.id, posted.id)).rejects.toThrow("Transaction not found");
  });
});
