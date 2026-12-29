import { describe, it, expect } from "vitest";
import {
  DICTIONARIES,
  SUPPORTED_LOCALES,
  formatTemplate,
  localizeCategoryName,
  localizePaymentMethod,
  localizeAccountType,
  localizeRangeLabel,
} from "../registry";
import {
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
  PAYMENT_METHODS,
  ACCOUNT_TYPES,
} from "@/lib/categories-preset";

function flattenKeys(obj: Record<string, unknown>, prefix = ""): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      keys.push(...flattenKeys(v as Record<string, unknown>, path));
    } else {
      keys.push(path);
    }
  }
  return keys.sort();
}

describe("Multi-Language i18n Engine (EN + HI)", () => {
  it("keeps 100% key parity across every registered locale", () => {
    const enKeys = flattenKeys(DICTIONARIES.en as unknown as Record<string, unknown>);
    for (const meta of SUPPORTED_LOCALES) {
      const dict = DICTIONARIES[meta.code];
      expect(dict).toBeDefined();
      const localeKeys = flattenKeys(dict as unknown as Record<string, unknown>);
      expect(localeKeys).toEqual(enKeys);
    }
  });

  it("provides localized labels for all 23 default categories, payment methods, and account types", () => {
    const allDefaultCats = [
      ...DEFAULT_EXPENSE_CATEGORIES,
      ...DEFAULT_INCOME_CATEGORIES,
    ];
    for (const meta of SUPPORTED_LOCALES) {
      for (const cat of allDefaultCats) {
        const translated = localizeCategoryName(cat.name, meta.code);
        expect(translated.length).toBeGreaterThan(0);
      }
      for (const pm of PAYMENT_METHODS) {
        expect(localizePaymentMethod(pm.value, meta.code).length).toBeGreaterThan(0);
      }
      for (const acc of ACCOUNT_TYPES) {
        expect(localizeAccountType(acc.value, meta.code).length).toBeGreaterThan(0);
      }
    }

    // Verify authentic Hindi translations & custom category pass-through
    expect(localizeCategoryName("Groceries", "hi")).toBe("किराना और सब्ज़ी");
    expect(localizeCategoryName("Petrol & Fuel", "hi")).toBe("पेट्रोल और ईंधन");
    expect(localizeCategoryName("दूध वाला", "hi")).toBe("दूध वाला");
    expect(localizePaymentMethod("CASH", "hi")).toContain("नकद");
  });

  it("interpolates template placeholders and localizes date range labels", () => {
    expect(formatTemplate("{count} एंट्रियाँ", { count: 12 })).toBe("12 एंट्रियाँ");
    expect(localizeRangeLabel("today", "Today", "2026-12-28", "hi")).toBe("आज");
    expect(localizeRangeLabel("this_month", "December 2026", "2026-12-01", "hi")).toContain("2026");
  });
});
