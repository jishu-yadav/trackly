import { PrismaClient } from "@prisma/client";
import { buildFingerprint, LedgerEngine, TransactionType } from "@/server/ledger/engine";
import { formatINR, parseRupeesToPaise } from "@/lib/money";

export interface ParsedImportRow {
  rowIndex: number;
  transactionDate: string;
  description: string;
  merchant: string;
  type: "EXPENSE" | "INCOME" | "CC_PURCHASE";
  amountPaise: string;
  amountFormatted: string;
  paymentMethod: string;
  paymentReference: string;
  suggestedCategoryId: string | null;
  suggestedCategoryName: string;
  isDuplicate: boolean;
  duplicateReason: string | null;
}

/**
 * RFC-4180 compliant lightweight CSV parser (supports quoted fields & commas inside amounts).
 */
export function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  const normalized = csvText.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if (inQuotes) {
      if (ch === '"' && normalized[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\n") {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) rows.push(row);
  return rows;
}

const MONTH_MAP: Record<string, string> = {
  jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06",
  jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12",
};

/**
 * Parses common Indian bank statement date formats:
 * YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, DD/MM/YY, DD-MMM-YYYY, DD MMM YY
 */
export function normalizeBankDate(raw: string): string | null {
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (dmy) {
    const day = dmy[1].padStart(2, "0");
    const mon = dmy[2].padStart(2, "0");
    const year = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${year}-${mon}-${day}`;
  }

  const dMonY = s.match(/^(\d{1,2})[\s\-]([A-Za-z]{3})[\s\-](\d{2,4})$/);
  if (dMonY) {
    const day = dMonY[1].padStart(2, "0");
    const mon = MONTH_MAP[dMonY[2].toLowerCase()];
    const year = dMonY[3].length === 2 ? `20${dMonY[3]}` : dMonY[3];
    if (mon) return `${year}-${mon}-${day}`;
  }
  return null;
}

function detectPaymentMethod(narration: string, isCreditCard: boolean): string {
  if (isCreditCard) return "CREDIT_CARD";
  const n = narration.toUpperCase();
  if (n.includes("UPI")) return "UPI";
  if (n.includes("IMPS")) return "IMPS";
  if (n.includes("NEFT")) return "NEFT";
  if (n.includes("RTGS")) return "RTGS";
  if (n.includes("ATM") || n.includes("CASH")) return "CASH";
  if (n.includes("POS") || n.includes("DEBIT")) return "DEBIT_CARD";
  if (n.includes("AUTOPAY") || n.includes("MANDATE") || n.includes("SI-")) return "AUTO_DEBIT";
  return "NET_BANKING";
}

function extractMerchant(narration: string): string {
  const parts = narration.split(/[\/\-|]/).map((p) => p.trim()).filter(Boolean);
  // Indian UPI strings look like: UPI/SWIGGY/swiggy@axis/4361928374
  if (parts[0]?.toUpperCase() === "UPI" && parts[1]) return parts[1];
  if ((parts[0]?.toUpperCase() === "IMPS" || parts[0]?.toUpperCase() === "NEFT") && parts[1]) {
    return parts[1];
  }
  return parts[0] ?? narration.slice(0, 40);
}

const CATEGORY_RULES: Array<{ categoryName: string; keywords: string[] }> = [
  { categoryName: "Groceries", keywords: ["blinkit", "zepto", "bigbasket", "instamart", "dmart", "grocery", "supermarket", "fresh"] },
  { categoryName: "Dining & Eating Out", keywords: ["swiggy", "zomato", "restaurant", "cafe", "coffee", "starbucks", "dominos", "dinner", "lunch", "bakery"] },
  { categoryName: "Petrol & Fuel", keywords: ["indianoil", "hpcl", "bpcl", "petrol", "fuel", "diesel", "shell", "bharat petroleum"] },
  { categoryName: "Flights", keywords: ["indigo", "air india", "akasa", "vistara", "spicejet", "flight", "airline"] },
  { categoryName: "Travel & Stays", keywords: ["makemytrip", "goibibo", "airbnb", "irctc", "hotel", "resort", "booking.com"] },
  { categoryName: "Local Transport", keywords: ["uber", "ola", "rapido", "metro", "bmrc", "dmrc", "cab", "auto"] },
  { categoryName: "Rent", keywords: ["rent", "landlord", "nobroker", "housing"] },
  { categoryName: "Electricity & e-Bill", keywords: ["bescom", "tata power", "adani electricity", "electricity", "ebill", "airtel", "jiofiber", "broadband", "billdesk", "gas bill"] },
  { categoryName: "Household", keywords: ["urban company", "ikea", "detergent", "household", "maintenance", "plumber"] },
  { categoryName: "Gifting", keywords: ["gift", "fnp", "ferns", "hamper", "birthday"] },
  { categoryName: "Subscriptions", keywords: ["netflix", "spotify", "prime", "hotstar", "youtube", "apple.com/bill", "openai", "chatgpt"] },
  { categoryName: "Healthcare", keywords: ["apollo", "1mg", "pharmeasy", "pharmacy", "hospital", "clinic", "diagnostic"] },
  { categoryName: "Shopping", keywords: ["amazon", "flipkart", "myntra", "ajio", "zara", "uniqlo", "nykaa"] },
  { categoryName: "Salary", keywords: ["salary", "payroll", "wages"] },
  { categoryName: "Interest", keywords: ["int.pd", "interest credit", "sb interest"] },
  { categoryName: "Cashback & Rewards", keywords: ["cashback", "reward", "refund"] },
];

export async function previewCsvImport(
  db: PrismaClient,
  userId: string,
  accountId: string,
  csvText: string
) {
  const account = await db.financialAccount.findFirst({
    where: { id: accountId, userId },
  });
  if (!account) throw new Error("Target account not found.");

  const table = parseCsvRows(csvText);
  if (table.length < 2) {
    throw new Error("CSV must contain a header row and at least one transaction row.");
  }

  const headers = table[0].map((h) => h.toLowerCase());
  const findCol = (patterns: string[]) =>
    headers.findIndex((h) => patterns.some((p) => h.includes(p)));

  const dateCol = findCol(["date", "txn dt", "value dt"]);
  const descCol = findCol(["narration", "description", "particulars", "remarks", "details", "merchant"]);
  const debitCol = findCol(["withdrawal", "debit", "dr"]);
  const creditCol = findCol(["deposit", "credit", "cr"]);
  const amountCol = findCol(["amount", "inr", "value"]);
  const refCol = findCol(["ref", "utr", "chq"]);

  if (dateCol < 0 || descCol < 0 || (debitCol < 0 && creditCol < 0 && amountCol < 0)) {
    throw new Error(
      "Could not detect required columns. Expected Date, Description/Narration, and Withdrawal/Deposit (or Amount)."
    );
  }

  const categories = await db.category.findMany({
    where: { userId, archivedAt: null },
  });
  const catByName = new Map(categories.map((c) => [c.name.toLowerCase(), c]));
  const isCreditCard = account.accountType === "CREDIT_CARD";

  const existingFingerprints = new Set(
    (
      await db.transaction.findMany({
        where: { userId, status: "POSTED", type: { not: "REVERSAL" } },
        select: { fingerprintHash: true },
      })
    ).map((t) => t.fingerprintHash)
  );

  const seenInBatch = new Set<string>();
  const rows: ParsedImportRow[] = [];
  const skippedRows: Array<{ rowIndex: number; reason: string }> = [];

  for (let i = 1; i < table.length; i++) {
    const cols = table[i];
    const dateStr = normalizeBankDate(cols[dateCol] ?? "");
    const narration = (cols[descCol] ?? "").trim();
    if (!dateStr || !narration) {
      skippedRows.push({ rowIndex: i + 1, reason: "Missing valid date or description" });
      continue;
    }

    let amountPaise = 0n;
    let isIncome = false;

    const tryParse = (val?: string): bigint => {
      if (!val || !val.trim() || val.trim() === "-" || val.trim() === "0" || val.trim() === "0.00") {
        return 0n;
      }
      try {
        return parseRupeesToPaise(val);
      } catch {
        return 0n;
      }
    };

    if (debitCol >= 0 || creditCol >= 0) {
      const dr = debitCol >= 0 ? tryParse(cols[debitCol]) : 0n;
      const cr = creditCol >= 0 ? tryParse(cols[creditCol]) : 0n;
      if (dr > 0n) {
        amountPaise = dr;
        isIncome = false;
      } else if (cr > 0n) {
        amountPaise = cr;
        isIncome = true;
      }
    } else if (amountCol >= 0) {
      const signed = tryParse(cols[amountCol]);
      if (signed < 0n) {
        amountPaise = -signed;
        isIncome = false;
      } else if (signed > 0n) {
        amountPaise = signed;
        isIncome = false; // Default positive amount in expense CSVs to expense unless narration says salary/credit
        if (/\b(salary|credited|interest|cashback)\b/i.test(narration)) {
          isIncome = true;
        }
      }
    }

    if (amountPaise <= 0n) {
      skippedRows.push({ rowIndex: i + 1, reason: "Zero or unparseable amount" });
      continue;
    }

    const type: "EXPENSE" | "INCOME" | "CC_PURCHASE" = isIncome
      ? "INCOME"
      : isCreditCard
        ? "CC_PURCHASE"
        : "EXPENSE";

    // Auto-suggest category
    const lowerNarr = narration.toLowerCase();
    let matchedCat = null;
    for (const rule of CATEGORY_RULES) {
      if (rule.keywords.some((kw) => lowerNarr.includes(kw))) {
        const candidate = catByName.get(rule.categoryName.toLowerCase());
        if (candidate && candidate.type === (isIncome ? "INCOME" : "EXPENSE")) {
          matchedCat = candidate;
          break;
        }
      }
    }
    if (!matchedCat) {
      matchedCat =
        catByName.get(isIncome ? "other income" : "other") ??
        categories.find((c) => c.type === (isIncome ? "INCOME" : "EXPENSE")) ??
        null;
    }

    const fp = buildFingerprint({
      type,
      transactionDate: dateStr,
      amountPaise,
      sourceAccountId: isIncome ? null : account.id,
      destinationAccountId: isIncome ? account.id : null,
      description: narration,
    });

    const isDupExisting = existingFingerprints.has(fp);
    const isDupInFile = seenInBatch.has(fp);
    seenInBatch.add(fp);

    rows.push({
      rowIndex: i + 1,
      transactionDate: dateStr,
      description: narration,
      merchant: extractMerchant(narration),
      type,
      amountPaise: amountPaise.toString(),
      amountFormatted: formatINR(amountPaise),
      paymentMethod: detectPaymentMethod(narration, isCreditCard),
      paymentReference: refCol >= 0 ? (cols[refCol] ?? "").trim() : "",
      suggestedCategoryId: matchedCat?.id ?? null,
      suggestedCategoryName: matchedCat?.name ?? "Other",
      isDuplicate: isDupExisting || isDupInFile,
      duplicateReason: isDupExisting
        ? "Matches an existing transaction in your ledger"
        : isDupInFile
          ? "Duplicate row within this CSV file"
          : null,
    });
  }

  return {
    accountName: account.name,
    detectedColumns: {
      date: table[0][dateCol],
      description: table[0][descCol],
      debit: debitCol >= 0 ? table[0][debitCol] : null,
      credit: creditCol >= 0 ? table[0][creditCol] : null,
      amount: amountCol >= 0 ? table[0][amountCol] : null,
    },
    totalParsed: rows.length,
    duplicateCount: rows.filter((r) => r.isDuplicate).length,
    skippedCount: skippedRows.length,
    rows,
  };
}

export async function commitCsvImport(
  db: PrismaClient,
  userId: string,
  accountId: string,
  rows: Array<{
    transactionDate: string;
    description: string;
    merchant?: string;
    type: "EXPENSE" | "INCOME" | "CC_PURCHASE";
    amountPaise: string;
    categoryId: string | null;
    paymentMethod?: string;
    paymentReference?: string;
  }>
) {
  const engine = new LedgerEngine(db);
  let importedCount = 0;

  for (const r of rows) {
    const isIncome = r.type === "INCOME";
    await engine.postTransaction({
      userId,
      type: r.type as TransactionType,
      transactionDate: r.transactionDate,
      amountPaise: BigInt(r.amountPaise),
      description: r.description,
      merchant: r.merchant ?? "",
      categoryId: r.categoryId,
      sourceAccountId: isIncome ? null : accountId,
      destinationAccountId: isIncome ? accountId : null,
      paymentMethod: r.paymentMethod || "UPI",
      paymentReference: r.paymentReference || "",
      skipDuplicateCheck: true,
    });
    importedCount++;
  }

  return { importedCount };
}
