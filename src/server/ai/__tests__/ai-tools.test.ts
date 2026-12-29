import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execSync } from "child_process";
import fs from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";
import { LedgerEngine } from "@/server/ledger/engine";
import { bootstrapNewUser, hashPassword } from "@/server/modules/auth/auth.service";
import { createFinancialAccount } from "@/server/modules/accounts/accounts.service";
import { executeFinancialTool } from "@/server/ai/tools";
import { runLocalDeterministicAgent } from "@/server/ai/agent.service";
import { parseRupeesToPaise } from "@/lib/money";
import { formatLocalDate } from "@/lib/dates";

const TEST_DB_PATH = path.resolve(process.cwd(), "prisma/test-ai.db");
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

function daysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return formatLocalDate(d);
}

describe("AI-Native Financial Tools & Human-in-the-Loop Eval Suite", () => {
  it("extracts natural-language Indian expense into a PENDING HITL proposal without prematurely mutating ledger, then commits atomically on approval", async () => {
    const user = await db.user.create({
      data: {
        email: "ai-hitl@test.in",
        name: "AI Eval User",
        passwordHash: hashPassword("secret123"),
      },
    });
    await bootstrapNewUser(db, user.id);

    const hdfc = await createFinancialAccount(db, {
      userId: user.id,
      name: "HDFC Bank",
      accountType: "SALARY",
      openingBalancePaise: parseRupeesToPaise("50000"),
    });

    const thread = await db.chatThread.create({ data: { userId: user.id } });

    // Natural-language message: should propose, NOT directly commit!
    const res = await runLocalDeterministicAgent(
      db,
      user.id,
      thread.id,
      "I spent ₹450 on dinner yesterday using HDFC via UPI"
    );

    expect(res.createdProposalId).toBeTruthy();

    // Balance MUST still be ₹50,000 before user approves!
    const beforeApproval = await db.financialAccount.findUniqueOrThrow({
      where: { id: hdfc.id },
      include: { ledgerAccount: true },
    });
    expect(beforeApproval.ledgerAccount.cachedBalancePaise).toBe(parseRupeesToPaise("50000"));

    // Verify extracted proposal fields
    const proposal = await db.pendingProposal.findUniqueOrThrow({
      where: { id: res.createdProposalId! },
    });
    const payload = JSON.parse(proposal.payloadJson);
    expect(payload.amountPaise).toBe("45000");
    expect(payload.transactionDate).toBe(daysAgo(1));
    expect(payload.categoryName).toBe("Dining & Eating Out");
    expect(payload.sourceAccountId).toBe(hdfc.id);
    expect(payload.paymentMethod).toBe("UPI");

    // Now user approves -> commit_transaction writes to double-entry ledger
    const commitRes = await executeFinancialTool(db, user.id, "commit_transaction", {
      proposalId: proposal.id,
    });
    expect(commitRes.status).toBe("COMMITTED");

    const afterApproval = await db.financialAccount.findUniqueOrThrow({
      where: { id: hdfc.id },
      include: { ledgerAccount: true },
    });
    expect(afterApproval.ledgerAccount.cachedBalancePaise).toBe(parseRupeesToPaise("49550"));
    const recon = await engine.verifyAccountReconciliation(user.id);
    expect(recon.balanced).toBe(true);
  });

  it("computes exact MoM variance, flags anomalies, forecasts month-end spend, and detects recurring bills + price increases", async () => {
    const user = await db.user.create({
      data: {
        email: "ai-analyst@test.in",
        name: "Analyst User",
        passwordHash: hashPassword("secret123"),
      },
    });
    await bootstrapNewUser(db, user.id);

    const bank = await createFinancialAccount(db, {
      userId: user.id,
      name: "ICICI Savings",
      accountType: "SAVINGS",
      openingBalancePaise: parseRupeesToPaise("200000"),
    });

    const cats = await db.category.findMany({ where: { userId: user.id } });
    const cat = (name: string) => cats.find((c) => c.name === name)!.id;

    const now = new Date();
    const curYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 10);
    const prevYm = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, "0")}`;

    // Previous month: Rent ₹20,000 + Netflix ₹649 + Dining ₹1,000
    await engine.postTransaction({
      userId: user.id,
      type: "EXPENSE",
      transactionDate: `${prevYm}-05`,
      amountPaise: parseRupeesToPaise("20000"),
      description: "Apartment Rent",
      merchant: "Landlord",
      categoryId: cat("Rent"),
      sourceAccountId: bank.id,
      paymentMethod: "IMPS",
    });
    await engine.postTransaction({
      userId: user.id,
      type: "EXPENSE",
      transactionDate: `${prevYm}-12`,
      amountPaise: parseRupeesToPaise("649"),
      description: "Netflix plan",
      merchant: "Netflix",
      categoryId: cat("Subscriptions"),
      sourceAccountId: bank.id,
      paymentMethod: "UPI",
    });
    await engine.postTransaction({
      userId: user.id,
      type: "EXPENSE",
      transactionDate: `${prevYm}-15`,
      amountPaise: parseRupeesToPaise("1000"),
      description: "Lunch",
      merchant: "Cafe",
      categoryId: cat("Dining & Eating Out"),
      sourceAccountId: bank.id,
      paymentMethod: "UPI",
    });

    // Current month: Rent ₹20,000 + Netflix hiked to ₹799 + Flights ₹8,000 + Outlier Dining ₹6,500
    await engine.postTransaction({
      userId: user.id,
      type: "EXPENSE",
      transactionDate: `${curYm}-05`,
      amountPaise: parseRupeesToPaise("20000"),
      description: "Apartment Rent",
      merchant: "Landlord",
      categoryId: cat("Rent"),
      sourceAccountId: bank.id,
      paymentMethod: "IMPS",
    });
    await engine.postTransaction({
      userId: user.id,
      type: "EXPENSE",
      transactionDate: `${curYm}-12`,
      amountPaise: parseRupeesToPaise("799"),
      description: "Netflix plan",
      merchant: "Netflix",
      categoryId: cat("Subscriptions"),
      sourceAccountId: bank.id,
      paymentMethod: "UPI",
    });
    await engine.postTransaction({
      userId: user.id,
      type: "EXPENSE",
      transactionDate: `${curYm}-08`,
      amountPaise: parseRupeesToPaise("8000"),
      description: "IndiGo Flight",
      merchant: "IndiGo",
      categoryId: cat("Flights"),
      sourceAccountId: bank.id,
      paymentMethod: "UPI",
    });
    await engine.postTransaction({
      userId: user.id,
      type: "EXPENSE",
      transactionDate: `${curYm}-10`,
      amountPaise: parseRupeesToPaise("500"),
      description: "Snacks",
      merchant: "Cafe",
      categoryId: cat("Dining & Eating Out"),
      sourceAccountId: bank.id,
      paymentMethod: "UPI",
    });
    await engine.postTransaction({
      userId: user.id,
      type: "EXPENSE",
      transactionDate: `${curYm}-11`,
      amountPaise: parseRupeesToPaise("6500"),
      description: "Team celebration dinner",
      merchant: "Taj Dining",
      categoryId: cat("Dining & Eating Out"),
      sourceAccountId: bank.id,
      paymentMethod: "UPI",
    });

    // 1. Compare MoM -> Flights (+₹8,000) and Dining (+₹6,000)
    const cmp = (await executeFinancialTool(db, user.id, "compare_monthly_expenses", {
      currentMonth: curYm,
      baselineMonth: prevYm,
    })) as {
      direction: string;
      topIncreases: Array<{ category: string; deltaFormatted: string }>;
    };
    expect(cmp.direction).toBe("HIGHER");
    expect(cmp.topIncreases[0].category).toBe("Flights");
    expect(cmp.topIncreases[0].deltaFormatted).toBe("+₹8,000");

    // 2. Anomalies -> catches Taj Dining ₹6,500 spike vs Dining baseline
    const anom = (await executeFinancialTool(db, user.id, "detect_spending_anomalies")) as {
      anomalies: Array<{ merchant: string; category: string }>;
    };
    expect(anom.anomalies.some((a) => a.merchant === "Taj Dining")).toBe(true);

    // 3. Recurring -> detects Landlord (MONTHLY) & Netflix (MONTHLY with positive price hike)
    const rec = (await executeFinancialTool(db, user.id, "find_recurring_transactions")) as {
      items: Array<{ merchant: string; cadence: string; priceChangePercent: number }>;
    };
    const netflix = rec.items.find((i) => i.merchant === "Netflix");
    expect(netflix).toBeDefined();
    expect(netflix?.cadence).toBe("MONTHLY");
    expect(netflix?.priceChangePercent).toBeGreaterThan(20);

    // 4. Forecast -> produces positive projected month-end spend
    const fc = (await executeFinancialTool(db, user.id, "forecast_month_end_spend")) as {
      projectedMonthEndPaise: string;
    };
    expect(BigInt(fc.projectedMonthEndPaise)).toBeGreaterThan(0n);
  });
});
