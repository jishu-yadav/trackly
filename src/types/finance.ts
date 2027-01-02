export interface UserDTO {
  id: string;
  name: string;
  email: string;
  currency: string;
}

export interface CategoryDTO {
  id: string;
  name: string;
  type: "EXPENSE" | "INCOME";
  icon: string;
  color: string;
  isDefault: boolean;
  sortOrder: number;
}

export interface AccountDTO {
  id: string;
  name: string;
  institution: string;
  accountType:
    | "SAVINGS"
    | "SALARY"
    | "CURRENT"
    | "CASH"
    | "DIGITAL_WALLET"
    | "CREDIT_CARD"
    | "INVESTMENT";
  kind: "ASSET" | "LIABILITY";
  balancePaise: string;
  creditLimitPaise: string | null;
  availableCreditPaise: string | null;
  billingCycleDay: number | null;
  paymentDueDay: number | null;
}

export interface TransactionLineItemDTO {
  id: string;
  name: string;
  quantity: number;
  amountPaise: string | null;
  spendingNature: "ESSENTIAL" | "DISCRETIONARY";
  discretionaryCategory: string;
  reason: string;
  userOverridden: boolean;
}

export interface TransactionDTO {
  id: string;
  type:
    | "EXPENSE"
    | "INCOME"
    | "TRANSFER"
    | "CC_PURCHASE"
    | "CC_REPAYMENT"
    | "REFUND"
    | "OPENING_BALANCE"
    | "ADJUSTMENT";
  status: string;
  transactionDate: string;
  amountPaise: string;
  currency: string;
  description: string;
  merchant: string;
  categoryId: string | null;
  sourceAccountId: string | null;
  destinationAccountId: string | null;
  paymentMethod: string;
  paymentReference: string;
  notes: string;
  tags: string[];
  spendingNature?: "ESSENTIAL" | "DISCRETIONARY" | "MIXED" | null;
  discretionaryCategory?: string | null;
  discretionaryPaise?: string | null;
  classificationSource?: string | null;
  classificationReason?: string | null;
  classificationConfidence?: string | null;
  userOverridden?: boolean;
  lineItems?: TransactionLineItemDTO[];
  createdAt: string;
  category: {
    id: string;
    name: string;
    icon: string;
    color: string;
    type: string;
  } | null;
  sourceAccount: {
    id: string;
    name: string;
    accountType: string;
  } | null;
  destinationAccount: {
    id: string;
    name: string;
    accountType: string;
  } | null;
}

export interface AnalyticsDTO {
  range: { startDate: string; endDate: string };
  rangeLabel: string;
  kpis: {
    totalLiquidBalancePaise: string;
    totalCreditCardOutstandingPaise: string;
    netWorthPaise: string;
    totalIncomePaise: string;
    totalExpensePaise: string;
    netSavingsPaise: string;
    savingsRatePercent: number;
    safeToSpendPerDayPaise: string | null;
    transactionCount: number;
  };
  categoryBreakdown: Array<{
    categoryId: string;
    name: string;
    icon: string;
    color: string;
    amountPaise: string;
    percent: number;
    transactionCount: number;
  }>;
  dailyTrend: Array<{
    date: string;
    expensePaise: string;
    incomePaise: string;
  }>;
  monthlyComparison: Array<{
    month: string;
    label: string;
    incomePaise: string;
    expensePaise: string;
    savingsPaise: string;
  }>;
  paymentMethodBreakdown: Array<{
    paymentMethod: string;
    amountPaise: string;
    percent: number;
    count: number;
  }>;
  topMerchants: Array<{
    merchant: string;
    amountPaise: string;
    count: number;
  }>;
  budgets: Array<{
    id: string;
    name: string;
    scope: string;
    categoryId: string | null;
    categoryName: string | null;
    categoryColor: string | null;
    periodType: string;
    limitPaise: string;
    spentPaise: string;
    remainingPaise: string;
    utilizationPercent: number;
    alertLevel: "OK" | "INFO_50" | "WARN_75" | "HIGH_90" | "EXCEEDED_100";
  }>;
}
