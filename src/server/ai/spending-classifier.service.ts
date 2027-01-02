import { PrismaClient } from "@prisma/client";
import {
  coerceSpendingCategoryCode,
  isDiscretionaryCode,
  type ItemSpendingNature,
  type SpendingCategoryCode,
  type SpendingNature,
} from "@/lib/spending-categories";

export interface ClassifiedLineItemInput {
  name: string;
  quantity?: number;
  amountPaise?: bigint | null;
  spendingNature?: ItemSpendingNature;
  discretionaryCategory?: SpendingCategoryCode;
  reason?: string;
  userOverridden?: boolean;
}

export interface ClassificationResult {
  spendingNature: SpendingNature;
  discretionaryCategory: SpendingCategoryCode;
  discretionaryPaise: bigint;
  classificationSource: "AI_RECEIPT" | "RULE" | "USER_OVERRIDE";
  classificationReason: string;
  classificationConfidence: "HIGH" | "MEDIUM" | "LOW";
  lineItems?: Array<{
    name: string;
    quantity: number;
    amountPaise: bigint | null;
    spendingNature: ItemSpendingNature;
    discretionaryCategory: SpendingCategoryCode;
    reason: string;
    userOverridden: boolean;
  }>;
}

export interface UserRuleRecord {
  matchType: string; // MERCHANT | ITEM_KEYWORD
  matchValue: string;
  spendingNature: string;
  discretionaryCategory: string;
}

interface KeywordRule {
  pattern: RegExp;
  nature: ItemSpendingNature;
  category: SpendingCategoryCode;
  reason: string;
  confidence: "HIGH" | "MEDIUM";
}

// Item-level rules (ordered from most specific to general)
const ITEM_RULES: KeywordRule[] = [
  // Junk & Fast Food
  {
    pattern:
      /\b(burger|mcchicken|mcaloo|mcveggie|mcspicy|whopper|pizza|dominos|domino's|pizza hut|kfc|zinger|nuggets|fries|french fries|peri peri|momos|shawarma|hot ?dog|taco|nachos|garlic bread|pasta|noodles|maggi|chowmein|manchurian|chilli potato|spring roll|pav bhaji|vada pav|samosa|kachori|chaat|golgappa|pani puri|bhel|frankie|wrap|sub|subway|sandwich|fried chicken)\b/i,
    nature: "DISCRETIONARY",
    category: "JUNK_FAST_FOOD",
    reason: "Identified as fast food or junk food item",
    confidence: "HIGH",
  },
  // Snacks, Chips & Sweets
  {
    pattern:
      /\b(lays|lay's|kurkure|doritos|pringles|bingo|cheetos|chips|wafers|namkeen|bhujia|haldiram|bikano|mixture|popcorn|chocolate|dairy milk|kitkat|snickers|ferrero|cadbury|munch|perk|5 ?star|oreo|biscuit|cookies|brownie|cake|pastry|donut|doughnut|cupcake|ice ?cream|gelato|kulfi|baskin|kwality|gulab jamun|rasgulla|jalebi|ladoo|barfi|mithai|sweet|dessert|candy|gummy|marshmallow|waffle|pancake|choco)\b/i,
    nature: "DISCRETIONARY",
    category: "SNACKS_SWEETS",
    reason: "Identified as snacks, chips, chocolates, or sweets",
    confidence: "HIGH",
  },
  // Cold Drinks & Sugary Beverages
  {
    pattern:
      /\b(coca ?cola|coke|pepsi|sprite|fanta|thums ?up|thumbs ?up|mountain dew|mirinda|7up|limca|maaza|frooti|slice|appy|red ?bull|monster|sting|gatorade|cold ?drink|soft ?drink|soda|aerated|iced ?tea|milkshake|shake|frappe|boba|bubble ?tea|smoothie|mocktail|mojito|lemonade|energy ?drink|beer|wine|whisky|vodka|rum|cocktail|alcohol)\b/i,
    nature: "DISCRETIONARY",
    category: "SUGARY_DRINKS",
    reason: "Identified as cold drink or sugary/leisure beverage",
    confidence: "HIGH",
  },
  // Cafés & Specialty Coffee
  {
    pattern:
      /\b(cappuccino|latte|espresso|americano|mocha|cold ?brew|frappuccino|macchiato|starbucks|blue tokai|third wave|cafe coffee day|ccd|barista|costa coffee|chaayos|chai point)\b/i,
    nature: "DISCRETIONARY",
    category: "DINING_CAFE",
    reason: "Identified as café beverage or coffeehouse item",
    confidence: "HIGH",
  },
  // Medical & Healthcare
  {
    pattern:
      /\b(tablet|capsule|syrup|paracetamol|dolo|crocin|antibiotic|medicine|pharmacy|bandage|ointment|vitamin|thermometer|prescription|consultation|doctor|lab test|blood test|x-ray|mri|hospital|clinic|dental|apollo pharmacy|1mg|pharmeasy|netmeds)\b/i,
    nature: "ESSENTIAL",
    category: "MEDICAL",
    reason: "Identified as medical or healthcare item",
    confidence: "HIGH",
  },
  // Groceries & Household Essentials
  {
    pattern:
      /\b(milk|curd|dahi|paneer|butter|ghee|egg|eggs|bread|atta|flour|rice|basmati|dal|lentil|pulses|oil|mustard oil|sunflower oil|olive oil|sugar|salt|spice|masala|turmeric|haldi|onion|potato|tomato|garlic|ginger|vegetable|veggie|fruit|apple|banana|orange|mango|spinach|palak|coriander|chicken breast|fish|oats|muesli|poha|suji|rava|besan|tea leaves|coffee powder|detergent|surf|ariel|tide|vim|dishwash|soap|shampoo|toothpaste|colgate|tissue|toilet paper|napkin|sanitary|diaper|cleaner|harpic|lizol|phenyl|broom|mop|garbage bag|foil|LPG|cylinder)\b/i,
    nature: "ESSENTIAL",
    category: "GROCERIES_ESSENTIALS",
    reason: "Identified as grocery staple or household essential",
    confidence: "HIGH",
  },
];

// Merchant & description-level rules
const MERCHANT_RULES: KeywordRule[] = [
  // Food Delivery Platforms
  {
    pattern: /\b(swiggy|zomato|eatsure|ubereats|uber eats|magicpin|box8|faasos|behrouz|oven ?story)\b/i,
    nature: "DISCRETIONARY",
    category: "FOOD_DELIVERY",
    reason: "Food delivery order",
    confidence: "HIGH",
  },
  // Fast Food Chains
  {
    pattern:
      /\b(mcdonald|mcd|kfc|burger king|domino|pizza hut|wendy|taco bell|popeyes|subway|wow!?\s*momo|la pino|mojo pizza|burger singh)\b/i,
    nature: "DISCRETIONARY",
    category: "JUNK_FAST_FOOD",
    reason: "Fast food restaurant purchase",
    confidence: "HIGH",
  },
  // Cafés & Bakeries
  {
    pattern:
      /\b(starbucks|third wave|blue tokai|cafe coffee day|ccd|barista|costa|tim hortons|chaayos|chai point|theobroma|baskin robbins|naturals ice cream|corner house|gianis|krispy kreme|dunkin|cafe|café|bistro|bakery|patisserie|roastery)\b/i,
    nature: "DISCRETIONARY",
    category: "DINING_CAFE",
    reason: "Café or bakery visit",
    confidence: "HIGH",
  },
  // Restaurants & Bars
  {
    pattern:
      /\b(restaurant|barbeque nation|truffles|social|toit|hard rock|haldiram|bikanervala|saravana bhavan|mtr|empire|meghana|paradise biryani|pub|brewery|lounge|diner|dhaba|buffet|dinner|lunch out|brunch|dining)\b/i,
    nature: "DISCRETIONARY",
    category: "DINING_CAFE",
    reason: "Restaurant or dining out expense",
    confidence: "MEDIUM",
  },
  // Entertainment & Leisure
  {
    pattern:
      /\b(bookmyshow|pvr|inox|cinepolis|cinema|movie|netflix|hotstar|jiohotstar|prime video|spotify|apple music|youtube premium|playstation|steam|xbox|bowling|amusement|concert|event|club|gaming|resort|vacation|holiday)\b/i,
    nature: "DISCRETIONARY",
    category: "ENTERTAINMENT_LEISURE",
    reason: "Entertainment, streaming, or leisure spending",
    confidence: "HIGH",
  },
  // Impulse / Non-essential Shopping
  {
    pattern:
      /\b(myntra|ajio|nykaa|zara|h&m|uniqlo|westside|pantaloons|lifestyle|shoppers stop|decathlon|croma|reliance digital|apple store|nike|adidas|puma|sephora|miniso|hamleys|archies|watch|perfume|sneakers|gadget|fashion|apparel|cosmetics)\b/i,
    nature: "DISCRETIONARY",
    category: "IMPULSE_SHOPPING",
    reason: "Retail, fashion, or lifestyle shopping",
    confidence: "MEDIUM",
  },
  // Rent & Utilities
  {
    pattern:
      /\b(rent|landlord|nobroker|maintenance|society|bescom|tata power|adani electricity|mahadiscom|bses|electricity|ebill|e-bill|water bill|indane|hp gas|bharat gas|mahanagar gas|igl|jiofiber|airtel xstream|act fibernet|broadband|wifi|postpaid|recharge)\b/i,
    nature: "ESSENTIAL",
    category: "RENT_UTILITIES",
    reason: "Rent or essential utility bill",
    confidence: "HIGH",
  },
  // Medical & Pharmacy
  {
    pattern:
      /\b(apollo|1mg|pharmeasy|netmeds|medplus|practo|hospital|clinic|doctor|pharmacy|chemist|diagnostic|lal path|thyrocare|dental|medical)\b/i,
    nature: "ESSENTIAL",
    category: "MEDICAL",
    reason: "Medical or healthcare expense",
    confidence: "HIGH",
  },
  // Education
  {
    pattern:
      /\b(school|college|university|tuition|coursera|udemy|edx|upgrad|byju|unacademy|exam fee|textbook|stationery|books|coaching)\b/i,
    nature: "ESSENTIAL",
    category: "EDUCATION",
    reason: "Education or learning expense",
    confidence: "HIGH",
  },
  // Insurance & Necessary Recurring
  {
    pattern:
      /\b(lic|hdfc ergo|icici lombard|star health|niva bupa|acko|digit insurance|policybazaar|insurance|premium|emi|loan)\b/i,
    nature: "ESSENTIAL",
    category: "INSURANCE_BILLS",
    reason: "Insurance or necessary recurring payment",
    confidence: "HIGH",
  },
  // Daily Transport & Fuel
  {
    pattern:
      /\b(indianoil|indian oil|hpcl|bpcl|bharat petroleum|shell|nayara|petrol|diesel|fuel|cng|metro|dmrc|bmrc|uber|ola|rapido|auto|rickshaw|bus|irctc|fastag|toll|parking)\b/i,
    nature: "ESSENTIAL",
    category: "DAILY_TRANSPORT",
    reason: "Daily commute, transport, or fuel expense",
    confidence: "HIGH",
  },
  // Groceries & Supermarkets
  {
    pattern:
      /\b(dmart|d-mart|reliance fresh|reliance smart|bigbasket|bbnow|blinkit|zepto|instamart|more supermarket|spencer|star bazaar|nature's basket|fresh to home|licious|country delight|milk|kirana|supermarket|grocery|groceries|vegetables|fruits|sabzi)\b/i,
    nature: "ESSENTIAL",
    category: "GROCERIES_ESSENTIALS",
    reason: "Grocery or household essentials purchase",
    confidence: "MEDIUM",
  },
];

// Fallback mapping from Trackly's built-in Expense Categories
const TRACKLY_CATEGORY_FALLBACKS: Record<
  string,
  { nature: ItemSpendingNature; category: SpendingCategoryCode; reason: string }
> = {
  groceries: {
    nature: "ESSENTIAL",
    category: "GROCERIES_ESSENTIALS",
    reason: "Categorized under Groceries",
  },
  "dining & eating out": {
    nature: "DISCRETIONARY",
    category: "DINING_CAFE",
    reason: "Categorized under Dining & Eating Out",
  },
  "petrol & fuel": {
    nature: "ESSENTIAL",
    category: "DAILY_TRANSPORT",
    reason: "Categorized under Petrol & Fuel",
  },
  "local transport": {
    nature: "ESSENTIAL",
    category: "DAILY_TRANSPORT",
    reason: "Categorized under Local Transport",
  },
  rent: {
    nature: "ESSENTIAL",
    category: "RENT_UTILITIES",
    reason: "Categorized under Rent",
  },
  "electricity & e-bill": {
    nature: "ESSENTIAL",
    category: "RENT_UTILITIES",
    reason: "Categorized under Electricity & e-Bill",
  },
  household: {
    nature: "ESSENTIAL",
    category: "GROCERIES_ESSENTIALS",
    reason: "Categorized under Household",
  },
  healthcare: {
    nature: "ESSENTIAL",
    category: "MEDICAL",
    reason: "Categorized under Healthcare",
  },
  education: {
    nature: "ESSENTIAL",
    category: "EDUCATION",
    reason: "Categorized under Education",
  },
  shopping: {
    nature: "DISCRETIONARY",
    category: "IMPULSE_SHOPPING",
    reason: "Categorized under Shopping",
  },
  entertainment: {
    nature: "DISCRETIONARY",
    category: "ENTERTAINMENT_LEISURE",
    reason: "Categorized under Entertainment",
  },
  subscriptions: {
    nature: "DISCRETIONARY",
    category: "ENTERTAINMENT_LEISURE",
    reason: "Categorized under Subscriptions",
  },
  gifting: {
    nature: "DISCRETIONARY",
    category: "OTHER_DISCRETIONARY",
    reason: "Categorized under Gifting",
  },
  flights: {
    nature: "DISCRETIONARY",
    category: "ENTERTAINMENT_LEISURE",
    reason: "Categorized under Flights",
  },
  "travel & stays": {
    nature: "DISCRETIONARY",
    category: "ENTERTAINMENT_LEISURE",
    reason: "Categorized under Travel & Stays",
  },
  "personal care": {
    nature: "DISCRETIONARY",
    category: "IMPULSE_SHOPPING",
    reason: "Categorized under Personal Care",
  },
  other: {
    nature: "ESSENTIAL",
    category: "OTHER_ESSENTIAL",
    reason: "Uncategorized expense (defaulted to essential; tap to override)",
  },
};

export function normalizeMatchKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 100);
}

/**
 * Classifies a single receipt line item using user rules first, then item keywords,
 * then an optional AI-provided classification, and finally parent fallback.
 */
export function classifyLineItem(
  item: ClassifiedLineItemInput,
  userRules: UserRuleRecord[],
  parentFallback: {
    nature: ItemSpendingNature;
    category: SpendingCategoryCode;
  }
): {
  name: string;
  quantity: number;
  amountPaise: bigint | null;
  spendingNature: ItemSpendingNature;
  discretionaryCategory: SpendingCategoryCode;
  reason: string;
  userOverridden: boolean;
} {
  const nameNorm = normalizeMatchKey(item.name);
  const qty = item.quantity && item.quantity > 0 ? item.quantity : 1;
  const amountPaise = item.amountPaise ?? null;

  // 1. Respect explicit user override on the item itself
  if (item.userOverridden && item.spendingNature && item.discretionaryCategory) {
    return {
      name: item.name.trim().slice(0, 120),
      quantity: qty,
      amountPaise,
      spendingNature: item.spendingNature,
      discretionaryCategory: coerceSpendingCategoryCode(
        item.discretionaryCategory,
        item.spendingNature
      ),
      reason: item.reason?.trim() || "Manually classified by you",
      userOverridden: true,
    };
  }

  // 2. Check user's saved ITEM_KEYWORD rules
  for (const rule of userRules) {
    if (
      rule.matchType === "ITEM_KEYWORD" &&
      rule.matchValue &&
      nameNorm.includes(rule.matchValue)
    ) {
      const nature: ItemSpendingNature =
        rule.spendingNature === "DISCRETIONARY" ? "DISCRETIONARY" : "ESSENTIAL";
      return {
        name: item.name.trim().slice(0, 120),
        quantity: qty,
        amountPaise,
        spendingNature: nature,
        discretionaryCategory: coerceSpendingCategoryCode(
          rule.discretionaryCategory,
          nature
        ),
        reason: `Matched your saved preference for "${rule.matchValue}"`,
        userOverridden: false,
      };
    }
  }

  // 3. If AI Vision already classified this specific line item, honor it
  if (item.spendingNature && item.discretionaryCategory) {
    const code = coerceSpendingCategoryCode(
      item.discretionaryCategory,
      item.spendingNature
    );
    const nature: ItemSpendingNature = isDiscretionaryCode(code)
      ? "DISCRETIONARY"
      : "ESSENTIAL";
    return {
      name: item.name.trim().slice(0, 120),
      quantity: qty,
      amountPaise,
      spendingNature: nature,
      discretionaryCategory: code,
      reason: item.reason?.trim() || "Classified from receipt item analysis",
      userOverridden: false,
    };
  }

  // 4. Deterministic item keyword match
  for (const rule of ITEM_RULES) {
    if (rule.pattern.test(item.name)) {
      return {
        name: item.name.trim().slice(0, 120),
        quantity: qty,
        amountPaise,
        spendingNature: rule.nature,
        discretionaryCategory: rule.category,
        reason: rule.reason,
        userOverridden: false,
      };
    }
  }

  // 5. Parent fallback
  return {
    name: item.name.trim().slice(0, 120),
    quantity: qty,
    amountPaise,
    spendingNature: parentFallback.nature,
    discretionaryCategory: parentFallback.category,
    reason: "Inherited from receipt merchant/category",
    userOverridden: false,
  };
}

/**
 * Computes transaction-level spendingNature, dominant discretionaryCategory, and exact
 * discretionaryPaise from a list of classified line items, proportionally allocating
 * tax/discounts so the split reconciles cleanly with totalAmountPaise.
 */
export function rollupLineItemsClassification(
  totalAmountPaise: bigint,
  items: Array<{
    name: string;
    quantity: number;
    amountPaise: bigint | null;
    spendingNature: ItemSpendingNature;
    discretionaryCategory: SpendingCategoryCode;
    reason: string;
    userOverridden: boolean;
  }>,
  source: "AI_RECEIPT" | "RULE" | "USER_OVERRIDE"
): ClassificationResult {
  let essentialSum = 0n;
  let discretionarySum = 0n;
  let pricedCount = 0;
  let discretionaryCount = 0;
  let essentialCount = 0;
  const discCategoryTotals = new Map<SpendingCategoryCode, bigint>();
  const essCategoryTotals = new Map<SpendingCategoryCode, bigint>();

  for (const it of items) {
    const amt = it.amountPaise && it.amountPaise > 0n ? it.amountPaise : 0n;
    if (amt > 0n) pricedCount += 1;
    if (it.spendingNature === "DISCRETIONARY") {
      discretionaryCount += 1;
      discretionarySum += amt;
      discCategoryTotals.set(
        it.discretionaryCategory,
        (discCategoryTotals.get(it.discretionaryCategory) ?? 0n) + (amt > 0n ? amt : 1n)
      );
    } else {
      essentialCount += 1;
      essentialSum += amt;
      essCategoryTotals.set(
        it.discretionaryCategory,
        (essCategoryTotals.get(it.discretionaryCategory) ?? 0n) + (amt > 0n ? amt : 1n)
      );
    }
  }

  let discretionaryPaise = 0n;
  if (discretionaryCount === 0) {
    discretionaryPaise = 0n;
  } else if (essentialCount === 0) {
    discretionaryPaise = totalAmountPaise;
  } else if (pricedCount > 0 && essentialSum + discretionarySum > 0n) {
    // Proportional allocation (smoothly accounts for GST, delivery fees, or discounts)
    const itemTotal = essentialSum + discretionarySum;
    discretionaryPaise = (totalAmountPaise * discretionarySum) / itemTotal;
    if (discretionaryPaise > totalAmountPaise) discretionaryPaise = totalAmountPaise;
  } else {
    // Fallback when items have no individual prices: split by item count
    discretionaryPaise =
      (totalAmountPaise * BigInt(discretionaryCount)) / BigInt(items.length);
  }

  let spendingNature: SpendingNature;
  if (discretionaryCount === 0 || discretionaryPaise === 0n) {
    spendingNature = "ESSENTIAL";
  } else if (essentialCount === 0 || discretionaryPaise >= totalAmountPaise) {
    spendingNature = "DISCRETIONARY";
  } else {
    spendingNature = "MIXED";
  }

  // Pick dominant category
  let dominantCategory: SpendingCategoryCode = "OTHER_ESSENTIAL";
  if (spendingNature === "ESSENTIAL") {
    let best = -1n;
    for (const [code, val] of essCategoryTotals.entries()) {
      if (val > best) {
        best = val;
        dominantCategory = code;
      }
    }
  } else {
    let best = -1n;
    for (const [code, val] of discCategoryTotals.entries()) {
      if (val > best) {
        best = val;
        dominantCategory = code;
      }
    }
  }

  const reason =
    spendingNature === "MIXED"
      ? `Mixed receipt: ${discretionaryCount} discretionary and ${essentialCount} essential item${essentialCount === 1 ? "" : "s"}`
      : spendingNature === "DISCRETIONARY"
        ? `All ${discretionaryCount} receipt item${discretionaryCount === 1 ? "" : "s"} classified as discretionary`
        : `All ${essentialCount} receipt item${essentialCount === 1 ? "" : "s"} classified as essential`;

  return {
    spendingNature,
    discretionaryCategory: dominantCategory,
    discretionaryPaise,
    classificationSource: source,
    classificationReason: reason,
    classificationConfidence: pricedCount > 0 ? "HIGH" : "MEDIUM",
    lineItems: items,
  };
}

/**
 * Classifies an expense or refund transaction using:
 *  1. Receipt line-items (if available) -> enables exact mixed-receipt splits
 *  2. User's saved merchant/keyword ClassificationRules
 *  3. India-first merchant & description keyword rules
 *  4. Trackly Category fallback
 */
export function classifyTransactionDeterministic(input: {
  amountPaise: bigint;
  merchant?: string | null;
  description?: string | null;
  notes?: string | null;
  categoryName?: string | null;
  userRules?: UserRuleRecord[];
  lineItems?: ClassifiedLineItemInput[];
  sourceHint?: "AI_RECEIPT" | "RULE";
}): ClassificationResult {
  const userRules = input.userRules ?? [];
  const merchantRaw = (input.merchant ?? "").trim();
  const descRaw = (input.description ?? "").trim();
  const notesRaw = (input.notes ?? "").trim();
  const merchantNorm = normalizeMatchKey(merchantRaw);
  const combinedText = `${merchantRaw} ${descRaw} ${notesRaw}`.trim();

  // Compute baseline transaction-level classification first (used as fallback for line items too)
  let baseNature: ItemSpendingNature = "ESSENTIAL";
  let baseCategory: SpendingCategoryCode = "OTHER_ESSENTIAL";
  let baseReason = "Default classification";
  let baseConfidence: "HIGH" | "MEDIUM" | "LOW" = "LOW";
  let matchedUserRule = false;

  // 1. Check user's MERCHANT override rule
  if (merchantNorm) {
    const exactMerchantRule = userRules.find(
      (r) => r.matchType === "MERCHANT" && r.matchValue === merchantNorm
    );
    if (exactMerchantRule) {
      baseNature =
        exactMerchantRule.spendingNature === "DISCRETIONARY"
          ? "DISCRETIONARY"
          : "ESSENTIAL";
      baseCategory = coerceSpendingCategoryCode(
        exactMerchantRule.discretionaryCategory,
        baseNature
      );
      baseReason = `Applied your saved rule for ${merchantRaw}`;
      baseConfidence = "HIGH";
      matchedUserRule = true;
    }
  }

  // 2. Check user's ITEM_KEYWORD override rule against combined text
  if (!matchedUserRule && combinedText) {
    const lowerCombined = combinedText.toLowerCase();
    const kwRule = userRules.find(
      (r) =>
        r.matchType === "ITEM_KEYWORD" &&
        r.matchValue &&
        lowerCombined.includes(r.matchValue)
    );
    if (kwRule) {
      baseNature =
        kwRule.spendingNature === "DISCRETIONARY" ? "DISCRETIONARY" : "ESSENTIAL";
      baseCategory = coerceSpendingCategoryCode(
        kwRule.discretionaryCategory,
        baseNature
      );
      baseReason = `Applied your saved preference for "${kwRule.matchValue}"`;
      baseConfidence = "HIGH";
      matchedUserRule = true;
    }
  }

  // 3. If line items exist (e.g. from AI Receipt OCR), classify each item and roll up
  if (input.lineItems && input.lineItems.length > 0) {
    // Establish merchant/category fallback for items without explicit tags
    if (!matchedUserRule) {
      const mMatch = matchMerchantOrCategory(
        combinedText,
        input.categoryName
      );
      baseNature = mMatch.nature;
      baseCategory = mMatch.category;
    }

    const classifiedItems = input.lineItems.map((it) =>
      classifyLineItem(it, userRules, {
        nature: baseNature,
        category: baseCategory,
      })
    );
    return rollupLineItemsClassification(
      input.amountPaise,
      classifiedItems,
      input.sourceHint === "AI_RECEIPT" ? "AI_RECEIPT" : "RULE"
    );
  }

  // 4. Otherwise use merchant/item keywords or Trackly Category fallback
  if (!matchedUserRule) {
    const matched = matchMerchantOrCategory(combinedText, input.categoryName);
    baseNature = matched.nature;
    baseCategory = matched.category;
    baseReason = matched.reason;
    baseConfidence = matched.confidence;
  }

  return {
    spendingNature: baseNature,
    discretionaryCategory: baseCategory,
    discretionaryPaise: baseNature === "DISCRETIONARY" ? input.amountPaise : 0n,
    classificationSource: matchedUserRule ? "USER_OVERRIDE" : "RULE",
    classificationReason: baseReason,
    classificationConfidence: baseConfidence,
  };
}

function matchMerchantOrCategory(
  combinedText: string,
  categoryName?: string | null
): {
  nature: ItemSpendingNature;
  category: SpendingCategoryCode;
  reason: string;
  confidence: "HIGH" | "MEDIUM" | "LOW";
} {
  // Check specific item keywords first (e.g. "Zomato burger" or "Blinkit Lay's chips")
  // Wait: check merchant rules first so "Swiggy" -> FOOD_DELIVERY rather than generic item,
  // unless description explicitly mentions snacks/junk food on a grocery merchant!
  const isGroceryMerchant =
    /\b(dmart|d-mart|reliance fresh|reliance smart|bigbasket|blinkit|zepto|instamart|supermarket|kirana|grocery)\b/i.test(
      combinedText
    );

  if (isGroceryMerchant) {
    // Check if the user explicitly described only snacks/cold drinks/fast food (e.g. "Blinkit chips and coke")
    for (const rule of ITEM_RULES.slice(0, 3)) {
      if (rule.pattern.test(combinedText)) {
        return {
          nature: rule.nature,
          category: rule.category,
          reason: `${rule.reason} (from description)`,
          confidence: "MEDIUM",
        };
      }
    }
  }

  for (const rule of MERCHANT_RULES) {
    if (rule.pattern.test(combinedText)) {
      return {
        nature: rule.nature,
        category: rule.category,
        reason: rule.reason,
        confidence: rule.confidence,
      };
    }
  }

  for (const rule of ITEM_RULES) {
    if (rule.pattern.test(combinedText)) {
      return {
        nature: rule.nature,
        category: rule.category,
        reason: rule.reason,
        confidence: rule.confidence,
      };
    }
  }

  const catKey = (categoryName ?? "").trim().toLowerCase();
  if (catKey && TRACKLY_CATEGORY_FALLBACKS[catKey]) {
    const fb = TRACKLY_CATEGORY_FALLBACKS[catKey];
    return {
      nature: fb.nature,
      category: fb.category,
      reason: fb.reason,
      confidence: catKey === "other" ? "LOW" : "MEDIUM",
    };
  }

  return {
    nature: "ESSENTIAL",
    category: "OTHER_ESSENTIAL",
    reason: "Defaulted to essential (no specific discretionary signal found)",
    confidence: "LOW",
  };
}

/**
 * Classifies any unclassified historical EXPENSE / CC_PURCHASE / REFUND transactions
 * for a user. Never overwrites transactions where userOverridden === true.
 */
export async function backfillHistoricalClassifications(
  db: PrismaClient,
  userId: string,
  options?: { forceReclassifyNonOverridden?: boolean }
): Promise<{ processed: number }> {
  const userRules = await db.classificationRule.findMany({
    where: { userId },
  });

  const whereClause = options?.forceReclassifyNonOverridden
    ? {
        userId,
        status: "POSTED",
        type: { in: ["EXPENSE", "CC_PURCHASE", "REFUND"] },
        userOverridden: false,
      }
    : {
        userId,
        status: "POSTED",
        type: { in: ["EXPENSE", "CC_PURCHASE", "REFUND"] },
        spendingNature: null,
      };

  const txns = await db.transaction.findMany({
    where: whereClause,
    include: {
      category: { select: { name: true } },
      lineItems: true,
    },
    take: 1000,
  });

  if (txns.length === 0) return { processed: 0 };

  let processed = 0;
  for (const t of txns) {
    const result = classifyTransactionDeterministic({
      amountPaise: t.amountPaise,
      merchant: t.merchant,
      description: t.description,
      notes: t.notes,
      categoryName: t.category?.name,
      userRules,
      lineItems:
        t.lineItems.length > 0
          ? t.lineItems.map((li) => ({
              name: li.name,
              quantity: li.quantity,
              amountPaise: li.amountPaise,
              spendingNature: li.spendingNature as ItemSpendingNature,
              discretionaryCategory:
                li.discretionaryCategory as SpendingCategoryCode,
              reason: li.reason,
              userOverridden: li.userOverridden,
            }))
          : undefined,
    });

    await db.transaction.update({
      where: { id: t.id },
      data: {
        spendingNature: result.spendingNature,
        discretionaryCategory: result.discretionaryCategory,
        discretionaryPaise: result.discretionaryPaise,
        classificationSource: result.classificationSource,
        classificationReason: result.classificationReason,
        classificationConfidence: result.classificationConfidence,
      },
    });
    processed += 1;
  }

  return { processed };
}
