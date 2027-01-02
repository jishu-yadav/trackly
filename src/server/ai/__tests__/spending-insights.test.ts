import { describe, it, expect } from "vitest";
import { classifyTransactionDeterministic } from "../spending-classifier.service";
import { parseReceiptExtractionJson } from "../receipt.service";
import { resolveInsightsDateRanges } from "@/server/modules/insights/spending-insights.service";

describe("AI Spending Classification & Mixed-Receipt Splitting", () => {
  it("classifies fast food, delivery, and essential utilities accurately", () => {
    const mcd = classifyTransactionDeterministic({
      amountPaise: 45000n,
      merchant: "McDonald's",
      description: "McSpicy Chicken Meal",
      categoryName: "Dining & Eating Out",
    });
    expect(mcd.spendingNature).toBe("DISCRETIONARY");
    expect(mcd.discretionaryCategory).toBe("JUNK_FAST_FOOD");
    expect(mcd.discretionaryPaise).toBe(45000n);

    const swiggy = classifyTransactionDeterministic({
      amountPaise: 62000n,
      merchant: "Swiggy",
      description: "Dinner order",
      categoryName: "Dining & Eating Out",
    });
    expect(swiggy.spendingNature).toBe("DISCRETIONARY");
    expect(swiggy.discretionaryCategory).toBe("FOOD_DELIVERY");

    const bescom = classifyTransactionDeterministic({
      amountPaise: 240000n,
      merchant: "BESCOM",
      description: "Monthly electricity bill",
      categoryName: "Electricity & e-Bill",
    });
    expect(bescom.spendingNature).toBe("ESSENTIAL");
    expect(bescom.discretionaryCategory).toBe("RENT_UTILITIES");
    expect(bescom.discretionaryPaise).toBe(0n);
  });

  it("splits a mixed supermarket receipt into essential groceries and discretionary snacks with proportional tax allocation", () => {
    // Subtotal = ₹1,000 (₹800 groceries + ₹200 chips/cola), Total with 10% tax = ₹1,100
    const res = classifyTransactionDeterministic({
      amountPaise: 110000n,
      merchant: "DMart",
      description: "Weekly supermarket run",
      categoryName: "Groceries",
      sourceHint: "AI_RECEIPT",
      lineItems: [
        { name: "Amul Gold Milk", quantity: 2, amountPaise: 15000n },
        { name: "Aashirvaad Atta 10kg", quantity: 1, amountPaise: 45000n },
        { name: "Surf Excel Detergent", quantity: 1, amountPaise: 20000n },
        { name: "Lay's Magic Masala Chips", quantity: 2, amountPaise: 10000n },
        { name: "Coca Cola 2L", quantity: 1, amountPaise: 10000n },
      ],
    });

    expect(res.spendingNature).toBe("MIXED");
    // 20% of ₹1,100 = ₹220 (22000 paise)
    expect(res.discretionaryPaise).toBe(22000n);
    expect(res.lineItems).toHaveLength(5);
    expect(
      res.lineItems?.filter((i) => i.spendingNature === "DISCRETIONARY")
    ).toHaveLength(2);
    expect(
      res.lineItems?.filter((i) => i.spendingNature === "ESSENTIAL")
    ).toHaveLength(3);
  });

  it("respects user override rules over default merchant rules", () => {
    const res = classifyTransactionDeterministic({
      amountPaise: 35000n,
      merchant: "Starbucks",
      description: "Client meeting coffee",
      categoryName: "Dining & Eating Out",
      userRules: [
        {
          matchType: "MERCHANT",
          matchValue: "starbucks",
          spendingNature: "ESSENTIAL",
          discretionaryCategory: "OTHER_ESSENTIAL",
        },
      ],
    });

    expect(res.spendingNature).toBe("ESSENTIAL");
    expect(res.discretionaryPaise).toBe(0n);
    expect(res.classificationSource).toBe("USER_OVERRIDE");
  });

  it("parses item-level spendingNature and discretionaryCategory from Gemini Vision JSON", () => {
    const raw = JSON.stringify({
      isReceipt: true,
      merchant: "Reliance Smart",
      totalAmount: 550,
      subtotalAmount: 500,
      taxAmount: 50,
      currency: "INR",
      transactionDate: "2027-01-02",
      categoryName: "Groceries",
      paymentMethod: "UPI",
      description: "Groceries and snacks",
      spendingNature: "MIXED",
      discretionaryCategory: "SNACKS_SWEETS",
      classificationReason: "Contains essential groceries and a snack item",
      lineItems: [
        {
          name: "Fresh Vegetables",
          quantity: 1,
          amount: 400,
          spendingNature: "ESSENTIAL",
          discretionaryCategory: "GROCERIES_ESSENTIALS",
          reason: "Daily kitchen staple",
        },
        {
          name: "Dairy Milk Silk",
          quantity: 1,
          amount: 100,
          spendingNature: "DISCRETIONARY",
          discretionaryCategory: "SNACKS_SWEETS",
          reason: "Chocolate treat",
        },
      ],
      confidence: "HIGH",
      warning: null,
    });

    const parsed = parseReceiptExtractionJson(raw, "2027-01-02");
    expect(parsed.spendingNature).toBe("MIXED");
    expect(parsed.lineItems).toHaveLength(2);
    expect(parsed.lineItems[0].spendingNature).toBe("ESSENTIAL");
    expect(parsed.lineItems[1].spendingNature).toBe("DISCRETIONARY");
    expect(parsed.lineItems[1].discretionaryCategory).toBe("SNACKS_SWEETS");
  });

  it("resolves weekly, monthly, yearly, and custom insights comparison ranges accurately", () => {
    const refDate = new Date(2027, 0, 15); // Jan 15, 2027
    const monthly = resolveInsightsDateRanges("monthly", undefined, undefined, refDate);
    expect(monthly.current.startDate).toBe("2027-01-01");
    expect(monthly.current.endDate).toBe("2027-01-31");
    expect(monthly.previous.startDate).toBe("2026-12-01");
    expect(monthly.previous.endDate).toBe("2026-12-31");

    const yearly = resolveInsightsDateRanges("yearly", undefined, undefined, refDate);
    expect(yearly.current.startDate).toBe("2027-01-01");
    expect(yearly.previous.startDate).toBe("2026-01-01");

    const custom = resolveInsightsDateRanges("custom", "2027-01-10", "2027-01-15", refDate);
    expect(custom.current.startDate).toBe("2027-01-10");
    expect(custom.current.endDate).toBe("2027-01-15");
    expect(custom.previous.startDate).toBe("2027-01-04");
    expect(custom.previous.endDate).toBe("2027-01-09");
  });
});
