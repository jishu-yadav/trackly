export type SpendingNature = "ESSENTIAL" | "DISCRETIONARY" | "MIXED";
export type ItemSpendingNature = "ESSENTIAL" | "DISCRETIONARY";

export type DiscretionaryBucketCode =
  | "JUNK_FAST_FOOD"
  | "SNACKS_SWEETS"
  | "SUGARY_DRINKS"
  | "DINING_CAFE"
  | "FOOD_DELIVERY"
  | "IMPULSE_SHOPPING"
  | "ENTERTAINMENT_LEISURE"
  | "OTHER_DISCRETIONARY";

export type EssentialBucketCode =
  | "GROCERIES_ESSENTIALS"
  | "RENT_UTILITIES"
  | "MEDICAL"
  | "EDUCATION"
  | "DAILY_TRANSPORT"
  | "INSURANCE_BILLS"
  | "OTHER_ESSENTIAL";

export type SpendingCategoryCode =
  | DiscretionaryBucketCode
  | EssentialBucketCode;

export interface SpendingCategoryMeta {
  code: SpendingCategoryCode;
  nature: ItemSpendingNature;
  label: string;
  labelHi: string;
  shortLabel: string;
  color: string;
  group:
    | "JUNK_AND_SNACKS"
    | "DINING_AND_DELIVERY"
    | "IMPULSE_SHOPPING"
    | "ENTERTAINMENT_AND_OTHER"
    | "ESSENTIAL";
}

export const SPENDING_CATEGORIES: SpendingCategoryMeta[] = [
  // Discretionary / Potentially Avoidable
  {
    code: "JUNK_FAST_FOOD",
    nature: "DISCRETIONARY",
    label: "Junk & Fast Food",
    labelHi: "जंक और फ़ास्ट फ़ूड",
    shortLabel: "Fast Food",
    color: "#ef4444",
    group: "JUNK_AND_SNACKS",
  },
  {
    code: "SNACKS_SWEETS",
    nature: "DISCRETIONARY",
    label: "Snacks, Chips & Sweets",
    labelHi: "स्नैक्स, चिप्स और मिठाई",
    shortLabel: "Snacks",
    color: "#f97316",
    group: "JUNK_AND_SNACKS",
  },
  {
    code: "SUGARY_DRINKS",
    nature: "DISCRETIONARY",
    label: "Cold Drinks & Beverages",
    labelHi: "कोल्ड ड्रिंक और पेय",
    shortLabel: "Cold Drinks",
    color: "#f59e0b",
    group: "JUNK_AND_SNACKS",
  },
  {
    code: "DINING_CAFE",
    nature: "DISCRETIONARY",
    label: "Restaurants & Cafés",
    labelHi: "रेस्तरां और कैफ़े",
    shortLabel: "Dining & Café",
    color: "#ec4899",
    group: "DINING_AND_DELIVERY",
  },
  {
    code: "FOOD_DELIVERY",
    nature: "DISCRETIONARY",
    label: "Food Delivery",
    labelHi: "फ़ूड डिलीवरी",
    shortLabel: "Food Delivery",
    color: "#e11d48",
    group: "DINING_AND_DELIVERY",
  },
  {
    code: "IMPULSE_SHOPPING",
    nature: "DISCRETIONARY",
    label: "Non-Essential & Impulse Shopping",
    labelHi: "ग़ैर-ज़रूरी शॉपिंग",
    shortLabel: "Shopping",
    color: "#a855f7",
    group: "IMPULSE_SHOPPING",
  },
  {
    code: "ENTERTAINMENT_LEISURE",
    nature: "DISCRETIONARY",
    label: "Entertainment & Leisure",
    labelHi: "मनोरंजन और सैर",
    shortLabel: "Entertainment",
    color: "#6366f1",
    group: "ENTERTAINMENT_AND_OTHER",
  },
  {
    code: "OTHER_DISCRETIONARY",
    nature: "DISCRETIONARY",
    label: "Other Non-Essential",
    labelHi: "अन्य वैकल्पिक ख़र्च",
    shortLabel: "Other Discretionary",
    color: "#8b5cf6",
    group: "ENTERTAINMENT_AND_OTHER",
  },

  // Essential / Relatively Necessary
  {
    code: "GROCERIES_ESSENTIALS",
    nature: "ESSENTIAL",
    label: "Groceries & Household",
    labelHi: "किराना और घरेलू सामान",
    shortLabel: "Groceries",
    color: "#10b981",
    group: "ESSENTIAL",
  },
  {
    code: "RENT_UTILITIES",
    nature: "ESSENTIAL",
    label: "Rent & Utilities",
    labelHi: "किराया और बिजली-पानी",
    shortLabel: "Rent & Bills",
    color: "#0ea5e9",
    group: "ESSENTIAL",
  },
  {
    code: "MEDICAL",
    nature: "ESSENTIAL",
    label: "Medical & Healthcare",
    labelHi: "दवाई और स्वास्थ्य",
    shortLabel: "Medical",
    color: "#14b8a6",
    group: "ESSENTIAL",
  },
  {
    code: "EDUCATION",
    nature: "ESSENTIAL",
    label: "Education",
    labelHi: "शिक्षा",
    shortLabel: "Education",
    color: "#2563eb",
    group: "ESSENTIAL",
  },
  {
    code: "DAILY_TRANSPORT",
    nature: "ESSENTIAL",
    label: "Daily Transport & Fuel",
    labelHi: "रोज़ाना यात्रा और पेट्रोल",
    shortLabel: "Transport",
    color: "#3b82f6",
    group: "ESSENTIAL",
  },
  {
    code: "INSURANCE_BILLS",
    nature: "ESSENTIAL",
    label: "Insurance & Recurring Bills",
    labelHi: "बीमा और ज़रूरी बिल",
    shortLabel: "Insurance",
    color: "#64748b",
    group: "ESSENTIAL",
  },
  {
    code: "OTHER_ESSENTIAL",
    nature: "ESSENTIAL",
    label: "Other Essential",
    labelHi: "अन्य ज़रूरी ख़र्च",
    shortLabel: "Other Essential",
    color: "#475569",
    group: "ESSENTIAL",
  },
];

export const SPENDING_CATEGORY_MAP = new Map<
  SpendingCategoryCode,
  SpendingCategoryMeta
>(SPENDING_CATEGORIES.map((c) => [c.code, c]));

export const VALID_SPENDING_CATEGORY_CODES = new Set<string>(
  SPENDING_CATEGORIES.map((c) => c.code)
);

export const DISCRETIONARY_CATEGORIES = SPENDING_CATEGORIES.filter(
  (c) => c.nature === "DISCRETIONARY"
);

export const ESSENTIAL_CATEGORIES = SPENDING_CATEGORIES.filter(
  (c) => c.nature === "ESSENTIAL"
);

export function getSpendingCategoryMeta(
  code?: string | null
): SpendingCategoryMeta {
  if (code && VALID_SPENDING_CATEGORY_CODES.has(code)) {
    return SPENDING_CATEGORY_MAP.get(code as SpendingCategoryCode)!;
  }
  return SPENDING_CATEGORY_MAP.get("OTHER_ESSENTIAL")!;
}

export function isDiscretionaryCode(code?: string | null): boolean {
  return getSpendingCategoryMeta(code).nature === "DISCRETIONARY";
}

export function coerceSpendingCategoryCode(
  raw?: string | null,
  fallbackNature: ItemSpendingNature = "ESSENTIAL"
): SpendingCategoryCode {
  if (raw) {
    const normalized = raw.trim().toUpperCase().replace(/[\s-]+/g, "_");
    if (VALID_SPENDING_CATEGORY_CODES.has(normalized)) {
      return normalized as SpendingCategoryCode;
    }
  }
  return fallbackNature === "DISCRETIONARY"
    ? "OTHER_DISCRETIONARY"
    : "OTHER_ESSENTIAL";
}

export function localizeSpendingCategory(
  code?: string | null,
  locale: string = "en"
): string {
  const meta = getSpendingCategoryMeta(code);
  return locale === "hi" ? meta.labelHi : meta.label;
}
