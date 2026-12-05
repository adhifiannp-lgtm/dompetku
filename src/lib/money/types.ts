export type Locale = "id" | "en";
export type WalletType = "cash" | "bank" | "ewallet" | "goal" | "credit" | "other";
export type CategoryType = "expense" | "income" | "debt_loan";
export type Direction = "in" | "out" | "transfer";
export type TransferLeg = "source" | "dest";
export type BudgetMode = "single_category" | "multi_category" | "all_categories";
export type PeriodType = "week" | "month" | "quarter" | "custom";
export type WalletScope = "all" | "single";
export type Frequency = "daily" | "weekly" | "monthly" | "yearly";
export type AlertType = "budget_75" | "budget_100" | "bill_due" | "credit_due";
export type BarColor = "gray" | "green" | "orange" | "red";

export type Profile = {
  name: string;
  firstDayOfMonth: number;
  locale: Locale;
  baseCurrency: "IDR";
  pinEnabled: boolean;
  pinHash: string | null;
  pinSalt: string | null;
  hideAmounts: boolean;
  autoLock: "immediate" | "1m";
  dark: boolean;
  insiderOnTop: boolean;
  onboarded: boolean;
};

export type Wallet = {
  id: string;
  name: string;
  icon: string;
  type: WalletType;
  includeInTotal: boolean;
  openingBalance: number;
  creditLimit: number | null;
  dueDay: number | null;
  goalAmount: number | null;
  goalDeadline: string | null;
  sortOrder: number;
  archived: boolean;
  createdAt: string;
};

export type Category = {
  id: string;
  name: string;
  icon: string;
  type: CategoryType;
  parentId: string | null;
  isSystem: boolean;
  createdAt: string;
};

export type Transaction = {
  id: string;
  walletId: string;
  categoryId: string;
  /** Always a positive integer (IDR minor unit = 1 rupiah). */
  amount: number;
  direction: Direction;
  date: string;
  note: string;
  excludeFromReport: boolean;
  transferGroupId: string | null;
  destinationWalletId: string | null;
  transferLeg: TransferLeg | null;
  recurringRuleId: string | null;
  splitParentId: string | null;
  /** Parent row of a split. Ignored by sums; children carry the amounts. */
  splitContainer: boolean;
  /** Local photo ids. Image bytes stay out of the book file. */
  receiptIds?: string[];
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
};

export type Budget = {
  id: string;
  name: string;
  walletScope: WalletScope;
  walletId: string | null;
  periodType: PeriodType;
  startDate: string;
  endDate: string;
  amount: number;
  mode: BudgetMode;
  categoryIds: string[];
  isFinished: boolean;
  createdAt: string;
};

export type RecurringRule = {
  id: string;
  walletId: string;
  categoryId: string;
  amount: number;
  note: string;
  direction: "in" | "out";
  frequency: Frequency;
  interval: number;
  startDate: string;
  endDate: string | null;
  remindDaysBefore: number;
  nextRunAt: string;
  isActive: boolean;
};

export type AlertLog = {
  id: string;
  type: AlertType;
  sentAt: string;
  payload: string;
  refKey: string;
  read: boolean;
};

export type LedgerMeta = {
  demo: boolean;
  lastWalletId: string | null;
  lastCategoryId: string | null;
};

export type Ledger = {
  profile: Profile;
  wallets: Wallet[];
  categories: Category[];
  /** `${walletId}:${categoryId}` links explicitly turned off. Missing = active. */
  inactiveLinks: string[];
  transactions: Transaction[];
  budgets: Budget[];
  rules: RecurringRule[];
  alerts: AlertLog[];
  meta: LedgerMeta;
};
