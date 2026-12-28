import { PrismaClient } from "@prisma/client";
import { hashPassword, bootstrapNewUser } from "../src/server/modules/auth/auth.service";
import { createFinancialAccount } from "../src/server/modules/accounts/accounts.service";
import { LedgerEngine } from "../src/server/ledger/engine";
import { parseRupeesToPaise } from "../src/lib/money";
import { formatLocalDate } from "../src/lib/dates";

const prisma = new PrismaClient();

function daysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return formatLocalDate(d);
}

async function seed() {
  const demoEmail = "demo@paisatrack.in";
  const existing = await prisma.user.findUnique({ where: { email: demoEmail } });
  if (existing) {
    console.log("Demo workspace already exists:", demoEmail);
    return;
  }

  const user = await prisma.user.create({
    data: {
      email: demoEmail,
      name: "Demo User",
      passwordHash: hashPassword("demo1234"),
      currency: "INR",
    },
  });

  await bootstrapNewUser(prisma, user.id);

  // Remove minimal starter accounts and create realistic Indian accounts
  const starterAccs = await prisma.financialAccount.findMany({ where: { userId: user.id } });
  for (const s of starterAccs) {
    await prisma.financialAccount.delete({ where: { id: s.id } });
    await prisma.ledgerAccount.delete({ where: { id: s.ledgerAccountId } });
  }

  const hdfcSalary = await createFinancialAccount(prisma, {
    userId: user.id,
    name: "HDFC Salary",
    institution: "HDFC Bank",
    accountType: "SALARY",
    openingBalancePaise: parseRupeesToPaise("145000"),
  });

  const sbiSavings = await createFinancialAccount(prisma, {
    userId: user.id,
    name: "SBI Savings",
    institution: "State Bank of India",
    accountType: "SAVINGS",
    openingBalancePaise: parseRupeesToPaise("85000"),
  });

  const cashWallet = await createFinancialAccount(prisma, {
    userId: user.id,
    name: "Cash Wallet",
    institution: "Cash",
    accountType: "CASH",
    openingBalancePaise: parseRupeesToPaise("6500"),
  });

  const hdfcCC = await createFinancialAccount(prisma, {
    userId: user.id,
    name: "HDFC Millennia CC",
    institution: "HDFC Bank",
    accountType: "CREDIT_CARD",
    creditLimitPaise: parseRupeesToPaise("250000"),
    billingCycleDay: 15,
    paymentDueDay: 5,
  });

  const categories = await prisma.category.findMany({ where: { userId: user.id } });
  const catByName = new Map(categories.map((c) => [c.name, c.id]));
  const cat = (name: string) => {
    const id = catByName.get(name);
    if (!id) throw new Error(`Missing seeded category: ${name}`);
    return id;
  };

  const engine = new LedgerEngine(prisma);

  const sampleTxns: Array<Parameters<LedgerEngine["postTransaction"]>[0]> = [
    // Salary this month & last month
    {
      userId: user.id,
      type: "INCOME",
      transactionDate: daysAgo(22),
      amountPaise: parseRupeesToPaise("115000"),
      description: "Monthly Salary Credit",
      merchant: "Employer Payroll",
      categoryId: cat("Salary"),
      destinationAccountId: hdfcSalary.id,
      paymentMethod: "NEFT",
    },
    {
      userId: user.id,
      type: "INCOME",
      transactionDate: daysAgo(52),
      amountPaise: parseRupeesToPaise("115000"),
      description: "Monthly Salary Credit (Prev Month)",
      merchant: "Employer Payroll",
      categoryId: cat("Salary"),
      destinationAccountId: hdfcSalary.id,
      paymentMethod: "NEFT",
    },
    // Today's spending
    {
      userId: user.id,
      type: "EXPENSE",
      transactionDate: daysAgo(0),
      amountPaise: parseRupeesToPaise("845.50"),
      description: "Fresh vegetables, milk & staples",
      merchant: "Blinkit",
      categoryId: cat("Groceries"),
      sourceAccountId: hdfcSalary.id,
      paymentMethod: "UPI",
      notes: "Weekly restock",
    },
    {
      userId: user.id,
      type: "EXPENSE",
      transactionDate: daysAgo(0),
      amountPaise: parseRupeesToPaise("1650"),
      description: "Petrol tank refill",
      merchant: "IndianOil Petrol Pump",
      categoryId: cat("Petrol & Fuel"),
      sourceAccountId: hdfcCC.id,
      paymentMethod: "CREDIT_CARD",
    },
    {
      userId: user.id,
      type: "EXPENSE",
      transactionDate: daysAgo(0),
      amountPaise: parseRupeesToPaise("380"),
      description: "Filter coffee & snacks",
      merchant: "Third Wave Coffee",
      categoryId: cat("Dining & Eating Out"),
      sourceAccountId: cashWallet.id,
      paymentMethod: "CASH",
    },
    // This week & this month across requested categories
    {
      userId: user.id,
      type: "EXPENSE",
      transactionDate: daysAgo(1),
      amountPaise: parseRupeesToPaise("1890"),
      description: "Dinner with friends",
      merchant: "Social Kitchen",
      categoryId: cat("Dining & Eating Out"),
      sourceAccountId: hdfcCC.id,
      paymentMethod: "CREDIT_CARD",
    },
    {
      userId: user.id,
      type: "EXPENSE",
      transactionDate: daysAgo(2),
      amountPaise: parseRupeesToPaise("2450"),
      description: "Birthday gift hamper",
      merchant: "Amazon India",
      categoryId: cat("Gifting"),
      sourceAccountId: hdfcCC.id,
      paymentMethod: "CREDIT_CARD",
    },
    {
      userId: user.id,
      type: "EXPENSE",
      transactionDate: daysAgo(3),
      amountPaise: parseRupeesToPaise("3240"),
      description: "Electricity e-Bill (BESCOM)",
      merchant: "BESCOM Power",
      categoryId: cat("Electricity & e-Bill"),
      sourceAccountId: hdfcSalary.id,
      paymentMethod: "UPI",
      paymentReference: "UTR436192837412",
    },
    {
      userId: user.id,
      type: "EXPENSE",
      transactionDate: daysAgo(4),
      amountPaise: parseRupeesToPaise("999"),
      description: "Fiber broadband monthly bill",
      merchant: "Airtel Xstream",
      categoryId: cat("Electricity & e-Bill"),
      sourceAccountId: hdfcSalary.id,
      paymentMethod: "AUTO_DEBIT",
    },
    {
      userId: user.id,
      type: "EXPENSE",
      transactionDate: daysAgo(5),
      amountPaise: parseRupeesToPaise("22000"),
      description: "Monthly apartment rent",
      merchant: "Landlord Transfer",
      categoryId: cat("Rent"),
      sourceAccountId: hdfcSalary.id,
      paymentMethod: "IMPS",
    },
    {
      userId: user.id,
      type: "EXPENSE",
      transactionDate: daysAgo(6),
      amountPaise: parseRupeesToPaise("6850"),
      description: "Return flight BLR ↔ DEL",
      merchant: "IndiGo Airlines",
      categoryId: cat("Flights"),
      sourceAccountId: hdfcCC.id,
      paymentMethod: "CREDIT_CARD",
      notes: "Weekend family visit",
    },
    {
      userId: user.id,
      type: "EXPENSE",
      transactionDate: daysAgo(7),
      amountPaise: parseRupeesToPaise("4200"),
      description: "Hotel stay & airport cab",
      merchant: "MakeMyTrip",
      categoryId: cat("Travel & Stays"),
      sourceAccountId: hdfcCC.id,
      paymentMethod: "CREDIT_CARD",
    },
    {
      userId: user.id,
      type: "EXPENSE",
      transactionDate: daysAgo(8),
      amountPaise: parseRupeesToPaise("2150"),
      description: "Kitchen supplies & detergent",
      merchant: "DMart",
      categoryId: cat("Household"),
      sourceAccountId: hdfcSalary.id,
      paymentMethod: "UPI",
    },
    {
      userId: user.id,
      type: "EXPENSE",
      transactionDate: daysAgo(10),
      amountPaise: parseRupeesToPaise("1980"),
      description: "Supermarket groceries",
      merchant: "Zepto",
      categoryId: cat("Groceries"),
      sourceAccountId: hdfcSalary.id,
      paymentMethod: "UPI",
    },
    {
      userId: user.id,
      type: "EXPENSE",
      transactionDate: daysAgo(11),
      amountPaise: parseRupeesToPaise("1450"),
      description: "Petrol refill",
      merchant: "HPCL Pump",
      categoryId: cat("Petrol & Fuel"),
      sourceAccountId: hdfcSalary.id,
      paymentMethod: "UPI",
    },
    {
      userId: user.id,
      type: "EXPENSE",
      transactionDate: daysAgo(12),
      amountPaise: parseRupeesToPaise("649"),
      description: "Netflix & Spotify bundle",
      merchant: "Netflix India",
      categoryId: cat("Subscriptions"),
      sourceAccountId: hdfcCC.id,
      paymentMethod: "CREDIT_CARD",
    },
    // Refund reducing net dining spend
    {
      userId: user.id,
      type: "REFUND",
      transactionDate: daysAgo(1),
      amountPaise: parseRupeesToPaise("240"),
      description: "Missing item refund",
      merchant: "Social Kitchen",
      categoryId: cat("Dining & Eating Out"),
      destinationAccountId: hdfcCC.id,
      paymentMethod: "CREDIT_CARD",
    },
    // Self-transfer (NOT counted as expense or income)
    {
      userId: user.id,
      type: "TRANSFER",
      transactionDate: daysAgo(9),
      amountPaise: parseRupeesToPaise("25000"),
      description: "Monthly savings transfer to SBI",
      sourceAccountId: hdfcSalary.id,
      destinationAccountId: sbiSavings.id,
      paymentMethod: "IMPS",
    },
    // Credit card partial bill repayment (NOT double-counted as expense!)
    {
      userId: user.id,
      type: "CC_REPAYMENT",
      transactionDate: daysAgo(4),
      amountPaise: parseRupeesToPaise("6500"),
      description: "HDFC Millennia Credit Card Bill Payment",
      merchant: "HDFC Card Bill",
      sourceAccountId: hdfcSalary.id,
      destinationAccountId: hdfcCC.id,
      paymentMethod: "NET_BANKING",
    },
    // Previous month sample expenses for MoM comparison
    {
      userId: user.id,
      type: "EXPENSE",
      transactionDate: daysAgo(35),
      amountPaise: parseRupeesToPaise("22000"),
      description: "Monthly apartment rent",
      merchant: "Landlord Transfer",
      categoryId: cat("Rent"),
      sourceAccountId: hdfcSalary.id,
      paymentMethod: "IMPS",
    },
    {
      userId: user.id,
      type: "EXPENSE",
      transactionDate: daysAgo(37),
      amountPaise: parseRupeesToPaise("6200"),
      description: "Monthly groceries & produce",
      merchant: "BigBasket",
      categoryId: cat("Groceries"),
      sourceAccountId: hdfcSalary.id,
      paymentMethod: "UPI",
    },
    {
      userId: user.id,
      type: "EXPENSE",
      transactionDate: daysAgo(40),
      amountPaise: parseRupeesToPaise("4800"),
      description: "Weekend dining & cafes",
      merchant: "Swiggy Dineout",
      categoryId: cat("Dining & Eating Out"),
      sourceAccountId: hdfcCC.id,
      paymentMethod: "CREDIT_CARD",
    },
    {
      userId: user.id,
      type: "EXPENSE",
      transactionDate: daysAgo(42),
      amountPaise: parseRupeesToPaise("3400"),
      description: "Petrol refills",
      merchant: "IndianOil",
      categoryId: cat("Petrol & Fuel"),
      sourceAccountId: hdfcSalary.id,
      paymentMethod: "UPI",
    },
    {
      userId: user.id,
      type: "EXPENSE",
      transactionDate: daysAgo(44),
      amountPaise: parseRupeesToPaise("2950"),
      description: "Electricity & Gas e-Bill",
      merchant: "BESCOM Power",
      categoryId: cat("Electricity & e-Bill"),
      sourceAccountId: hdfcSalary.id,
      paymentMethod: "UPI",
    },
  ];

  for (const t of sampleTxns) {
    await engine.postTransaction(t);
  }

  // Monthly Budgets
  await prisma.budget.createMany({
    data: [
      {
        userId: user.id,
        name: "Overall Monthly Spend",
        scope: "OVERALL",
        periodType: "MONTHLY",
        limitPaise: parseRupeesToPaise("65000"),
      },
      {
        userId: user.id,
        name: "Groceries Budget",
        scope: "CATEGORY",
        categoryId: cat("Groceries"),
        periodType: "MONTHLY",
        limitPaise: parseRupeesToPaise("8000"),
      },
      {
        userId: user.id,
        name: "Dining & Eating Out",
        scope: "CATEGORY",
        categoryId: cat("Dining & Eating Out"),
        periodType: "MONTHLY",
        limitPaise: parseRupeesToPaise("5000"),
      },
      {
        userId: user.id,
        name: "Petrol & Fuel",
        scope: "CATEGORY",
        categoryId: cat("Petrol & Fuel"),
        periodType: "MONTHLY",
        limitPaise: parseRupeesToPaise("4000"),
      },
      {
        userId: user.id,
        name: "Travel & Flights",
        scope: "CATEGORY",
        categoryId: cat("Flights"),
        periodType: "MONTHLY",
        limitPaise: parseRupeesToPaise("8000"),
      },
    ],
  });

  console.log("Seeded demo workspace: demo@paisatrack.in / demo1234");
}

seed()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
