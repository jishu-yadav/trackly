import { describe, it, expect } from "vitest";
import {
  validateReceiptImage,
  parseReceiptExtractionJson,
  formatReceiptAssistantReply,
  MAX_RECEIPT_BYTES,
} from "../receipt.service";
import type { ProposalPayload } from "../tools";

describe("Smart Receipt OCR (Multimodal Vision v2.0)", () => {
  it("validates image magic bytes and rejects spoofed or oversized files", () => {
    const validPng = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52,
    ]);
    const validJpeg = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1,
    ]);
    const validWebp = Buffer.concat([
      Buffer.from("RIFF"),
      Buffer.from([0x24, 0, 0, 0]),
      Buffer.from("WEBP"),
      Buffer.from("VP8 "),
    ]);
    const fakeSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    const oversized = Buffer.alloc(MAX_RECEIPT_BYTES + 10, 0xff);
    oversized[0] = 0xff;
    oversized[1] = 0xd8;
    oversized[2] = 0xff;

    expect(validateReceiptImage(validPng, "image/png")).toEqual({ ok: true, mimeType: "image/png" });
    expect(validateReceiptImage(validJpeg, "application/octet-stream")).toEqual({
      ok: true,
      mimeType: "image/jpeg",
    });
    expect(validateReceiptImage(validWebp, "image/webp")).toEqual({
      ok: true,
      mimeType: "image/webp",
    });
    expect(validateReceiptImage(fakeSvg, "image/png").ok).toBe(false);
    expect(validateReceiptImage(oversized, "image/jpeg").ok).toBe(false);
    expect(validateReceiptImage(Buffer.from("tiny"), "image/jpeg").ok).toBe(false);
  });

  it("parses fenced Gemini Vision JSON with Indian ₹ amounts, GST, and line items", () => {
    const raw = `\`\`\`json
    {
      "isReceipt": true,
      "merchant": "Truffles Indiranagar",
      "totalAmount": "₹1,245.50",
      "subtotalAmount": "1,186.19",
      "taxAmount": 59.31,
      "currency": "INR",
      "transactionDate": "2026-12-28",
      "categoryName": "Dining & Eating Out",
      "paymentMethod": "credit card",
      "accountHint": "HDFC",
      "description": "Dinner with friends at Truffles",
      "lineItems": [
        { "name": "All American Cheese Burger", "quantity": 2, "amount": "₹640" },
        { "name": "Peri Peri Fries", "quantity": 1, "amount": 220 }
      ],
      "confidence": "HIGH",
      "warning": null
    }
    \`\`\``;

    const extracted = parseReceiptExtractionJson(raw, "2026-12-29");
    expect(extracted.isReceipt).toBe(true);
    expect(extracted.merchant).toBe("Truffles Indiranagar");
    expect(extracted.totalAmount).toBe(1245.5);
    expect(extracted.taxAmount).toBe(59.31);
    expect(extracted.transactionDate).toBe("2026-12-28");
    expect(extracted.paymentMethod).toBe("CREDIT_CARD");
    expect(extracted.categoryName).toBe("Dining & Eating Out");
    expect(extracted.lineItems).toHaveLength(2);
    expect(extracted.lineItems[0].amount).toBe(640);
    expect(extracted.confidence).toBe("HIGH");
  });

  it("formats clear English and Hindi assistant summaries with localized categories", () => {
    const extraction = parseReceiptExtractionJson(
      JSON.stringify({
        isReceipt: true,
        merchant: "Reliance Fresh",
        totalAmount: 685,
        taxAmount: 32.5,
        transactionDate: "2026-12-28",
        categoryName: "Groceries",
        paymentMethod: "UPI",
        description: "Fresh vegetables and milk",
        lineItems: [{ name: "Amul Gold Milk", quantity: 2, amount: 132 }],
        confidence: "HIGH",
      }),
      "2026-12-28"
    );

    const proposal: ProposalPayload = {
      type: "EXPENSE",
      amount: "685",
      amountPaise: "68500",
      amountFormatted: "₹685",
      transactionDate: "2026-12-28",
      description: "Fresh vegetables and milk",
      merchant: "Reliance Fresh",
      categoryId: "cat-1",
      categoryName: "Groceries",
      categoryColor: "#10b981",
      sourceAccountId: "acc-1",
      sourceAccountName: "HDFC Salary",
      destinationAccountId: null,
      destinationAccountName: null,
      paymentMethod: "UPI",
      notes: "Receipt OCR (HIGH)",
    };

    const enReply = formatReceiptAssistantReply(extraction, proposal, "en");
    expect(enReply).toContain("Reliance Fresh");
    expect(enReply).toContain("₹685");
    expect(enReply).toContain("Groceries");
    expect(enReply).toContain("Approve & Save");

    const hiReply = formatReceiptAssistantReply(extraction, proposal, "hi");
    expect(hiReply).toContain("किराना और सब्ज़ी");
    expect(hiReply).toContain("पुष्टि करें और सेव करें");
  });
});
