export interface CategoryPreset {
  name: string;
  type: "EXPENSE" | "INCOME";
  icon: string;
  color: string;
  sortOrder: number;
}

/**
 * India-first category presets tailored for fast daily tracking
 * ("Where did I spend today?" — groceries, dining out, petrol, flights,
 * travel, rent, electricity/e-bill, household, gifting, etc.).
 */
export const DEFAULT_EXPENSE_CATEGORIES: CategoryPreset[] = [
  { name: "Groceries", type: "EXPENSE", icon: "shopping-basket", color: "#10b981", sortOrder: 1 },
  { name: "Dining & Eating Out", type: "EXPENSE", icon: "utensils", color: "#f97316", sortOrder: 2 },
  { name: "Petrol & Fuel", type: "EXPENSE", icon: "fuel", color: "#ef4444", sortOrder: 3 },
  { name: "Flights", type: "EXPENSE", icon: "plane", color: "#0ea5e9", sortOrder: 4 },
  { name: "Travel & Stays", type: "EXPENSE", icon: "map-pin", color: "#06b6d4", sortOrder: 5 },
  { name: "Local Transport", type: "EXPENSE", icon: "car", color: "#3b82f6", sortOrder: 6 },
  { name: "Rent", type: "EXPENSE", icon: "home", color: "#8b5cf6", sortOrder: 7 },
  { name: "Electricity & e-Bill", type: "EXPENSE", icon: "zap", color: "#eab308", sortOrder: 8 },
  { name: "Household", type: "EXPENSE", icon: "sofa", color: "#14b8a6", sortOrder: 9 },
  { name: "Gifting", type: "EXPENSE", icon: "gift", color: "#ec4899", sortOrder: 10 },
  { name: "Shopping", type: "EXPENSE", icon: "shopping-bag", color: "#a855f7", sortOrder: 11 },
  { name: "Healthcare", type: "EXPENSE", icon: "heart-pulse", color: "#f43f5e", sortOrder: 12 },
  { name: "Subscriptions", type: "EXPENSE", icon: "repeat", color: "#6366f1", sortOrder: 13 },
  { name: "Entertainment", type: "EXPENSE", icon: "film", color: "#d946ef", sortOrder: 14 },
  { name: "Education", type: "EXPENSE", icon: "graduation-cap", color: "#2563eb", sortOrder: 15 },
  { name: "Personal Care", type: "EXPENSE", icon: "sparkles", color: "#f472b6", sortOrder: 16 },
  { name: "Other", type: "EXPENSE", icon: "tag", color: "#64748b", sortOrder: 17 },
];

export const DEFAULT_INCOME_CATEGORIES: CategoryPreset[] = [
  { name: "Salary", type: "INCOME", icon: "briefcase", color: "#10b981", sortOrder: 1 },
  { name: "Freelance", type: "INCOME", icon: "laptop", color: "#0ea5e9", sortOrder: 2 },
  { name: "Business Income", type: "INCOME", icon: "building-2", color: "#6366f1", sortOrder: 3 },
  { name: "Interest", type: "INCOME", icon: "landmark", color: "#14b8a6", sortOrder: 4 },
  { name: "Cashback & Rewards", type: "INCOME", icon: "coins", color: "#f59e0b", sortOrder: 5 },
  { name: "Other Income", type: "INCOME", icon: "plus-circle", color: "#64748b", sortOrder: 6 },
];

export const PAYMENT_METHODS = [
  { value: "UPI", label: "UPI" },
  { value: "CREDIT_CARD", label: "Credit Card" },
  { value: "DEBIT_CARD", label: "Debit Card" },
  { value: "CASH", label: "Cash" },
  { value: "NET_BANKING", label: "Net Banking" },
  { value: "IMPS", label: "IMPS" },
  { value: "NEFT", label: "NEFT" },
  { value: "RTGS", label: "RTGS" },
  { value: "WALLET", label: "Digital Wallet" },
  { value: "AUTO_DEBIT", label: "Auto-Debit / e-Mandate" },
  { value: "OTHER", label: "Other" },
] as const;

export const ACCOUNT_TYPES = [
  { value: "SAVINGS", label: "Savings Account", kind: "ASSET" as const },
  { value: "SALARY", label: "Salary Account", kind: "ASSET" as const },
  { value: "CURRENT", label: "Current Account", kind: "ASSET" as const },
  { value: "CASH", label: "Cash Wallet", kind: "ASSET" as const },
  { value: "DIGITAL_WALLET", label: "Digital Wallet (UPI Lite / Paytm)", kind: "ASSET" as const },
  { value: "CREDIT_CARD", label: "Credit Card", kind: "LIABILITY" as const },
  { value: "INVESTMENT", label: "Investment Account", kind: "ASSET" as const },
] as const;
