/**
 * Dompetku money rules. Reports, budgets, and home insights must use these
 * functions — never recompute from UI state.
 *
 * Amounts are integer rupiah. Transfers never enter income, expense, net,
 * budget, or top spending. `excludeFromReport` drops a row from those same
 * views but not from wallet balance.
 */
import type { BarColor, Budget, Category, Transaction } from "./types.ts";
import {
  cycleContaining,
  daysElapsedInclusive,
  daysLeftIncludingToday,
  eachDate,
  shiftCycle,
  type DateRange,
} from "./period.ts";

export type { DateRange };

export function isLive(tx: Transaction): boolean {
  return tx.deletedAt == null;
}

export function inRange(date: string, range: DateRange): boolean {
  return date >= range.start && date <= range.end;
}

export function isTransfer(tx: Transaction): boolean {
  return tx.direction === "transfer";
}

/** Included in income, expense, net, budget, trends, and top spending. */
export function countsInReport(tx: Transaction): boolean {
  return isLive(tx) && !tx.excludeFromReport && !isTransfer(tx) && !tx.splitContainer;
}

export function categoryDescendants(categories: Category[], rootId: string): string[] {
  const ids = new Set<string>([rootId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const category of categories) {
      if (category.parentId && ids.has(category.parentId) && !ids.has(category.id)) {
        ids.add(category.id);
        grew = true;
      }
    }
  }
  return [...ids];
}

export function walletEffect(tx: Transaction): number {
  if (!isLive(tx) || tx.splitContainer) return 0;
  if (tx.direction === "in") return tx.amount;
  if (tx.direction === "out") return -tx.amount;
  if (tx.direction === "transfer") return tx.transferLeg === "dest" ? tx.amount : -tx.amount;
  return 0;
}

export function walletBalance(
  openingBalance: number,
  walletId: string,
  transactions: Transaction[],
): number {
  let balance = openingBalance;
  for (const tx of transactions) {
    if (tx.walletId !== walletId) continue;
    balance += walletEffect(tx);
  }
  return balance;
}

export function netIncome(
  transactions: Transaction[],
  range: DateRange,
  walletIds: string[] | null,
): number {
  let net = 0;
  for (const tx of transactions) {
    if (!countsInReport(tx) || !inRange(tx.date, range)) continue;
    if (walletIds && !walletIds.includes(tx.walletId)) continue;
    if (tx.direction === "in") net += tx.amount;
    else if (tx.direction === "out") net -= tx.amount;
  }
  return net;
}

export function sumDirection(
  transactions: Transaction[],
  range: DateRange,
  walletIds: string[] | null,
  direction: "in" | "out",
): number {
  let total = 0;
  for (const tx of transactions) {
    if (!countsInReport(tx) || tx.direction !== direction || !inRange(tx.date, range)) continue;
    if (walletIds && !walletIds.includes(tx.walletId)) continue;
    total += tx.amount;
  }
  return total;
}

export function sumExcluded(
  transactions: Transaction[],
  range: DateRange,
  walletIds: string[] | null,
): number {
  let total = 0;
  for (const tx of transactions) {
    if (!isLive(tx) || !tx.excludeFromReport || isTransfer(tx) || tx.splitContainer) continue;
    if (!inRange(tx.date, range)) continue;
    if (walletIds && !walletIds.includes(tx.walletId)) continue;
    total += tx.direction === "in" ? tx.amount : tx.direction === "out" ? -tx.amount : 0;
  }
  return total;
}

function budgetCategorySet(budget: Budget, categories: Category[]): Set<string> | null {
  if (budget.mode === "all_categories") return null;
  const ids = new Set<string>();
  for (const id of budget.categoryIds) {
    for (const descendant of categoryDescendants(categories, id)) ids.add(descendant);
  }
  return ids;
}

export function spentForBudget(
  budget: Budget,
  transactions: Transaction[],
  categories: Category[],
): number {
  const categoriesInBudget = budgetCategorySet(budget, categories);
  let spent = 0;
  for (const tx of transactions) {
    if (!countsInReport(tx) || tx.direction !== "out") continue;
    if (tx.date < budget.startDate || tx.date > budget.endDate) continue;
    if (budget.walletScope === "single" && budget.walletId && tx.walletId !== budget.walletId) continue;
    if (categoriesInBudget && !categoriesInBudget.has(tx.categoryId)) continue;
    spent += tx.amount;
  }
  return spent;
}

export function budgetHasTxn(
  budget: Budget,
  transactions: Transaction[],
  categories: Category[],
): boolean {
  return spentForBudget(budget, transactions, categories) > 0;
}

export function budgetBarColor(spent: number, amount: number, hasTxn: boolean): BarColor {
  if (!hasTxn || spent <= 0) return "gray";
  if (amount <= 0 || spent >= amount) return "red";
  if (spent * 100 >= amount * 75) return "orange";
  return "green";
}

function ancestorIsBudgeted(
  categoryId: string,
  budgetId: string,
  budgets: Budget[],
  categories: Category[],
): boolean {
  let parentId = categories.find((category) => category.id === categoryId)?.parentId ?? null;
  while (parentId) {
    const parent = parentId;
    const covered = budgets.some(
      (budget) => budget.id !== budgetId && budget.mode !== "all_categories" && budget.categoryIds.includes(parent),
    );
    if (covered) return true;
    parentId = categories.find((category) => category.id === parent)?.parentId ?? null;
  }
  return false;
}

/**
 * Case 1: a child budget under a budgeted parent is not added again.
 * Case 2: a child budget whose parent has no budget is counted.
 * Case 3: an All Categories budget replaces the sum — total is that amount.
 */
export function totalDisplayedBudgets(budgets: Budget[], categories: Category[]): number {
  const active = budgets.filter((budget) => !budget.isFinished);
  const allCategories = active.filter((budget) => budget.mode === "all_categories");
  if (allCategories.length > 0) {
    return allCategories.reduce((sum, budget) => sum + budget.amount, 0);
  }
  const specific = active.filter((budget) => budget.mode !== "all_categories");
  let total = 0;
  for (const budget of specific) {
    const nested =
      budget.categoryIds.length > 0 &&
      budget.categoryIds.every((id) => ancestorIsBudgeted(id, budget.id, specific, categories));
    if (!nested) total += budget.amount;
  }
  return total;
}

/** How much an All Categories budget sits under the sum of specific budgets. 0 if none. */
export function allCategoriesShortfall(budgets: Budget[], categories: Category[]): number {
  const active = budgets.filter((budget) => !budget.isFinished);
  const allCategories = active.filter((budget) => budget.mode === "all_categories");
  if (allCategories.length === 0) return 0;
  const specifics = active.filter((budget) => budget.mode !== "all_categories");
  const specificTotal = totalDisplayedBudgets(specifics, categories);
  const allTotal = allCategories.reduce((sum, budget) => sum + budget.amount, 0);
  return Math.max(0, specificTotal - allTotal);
}

export function recommendedDaily(amount: number, spent: number, daysLeft: number): number {
  if (daysLeft <= 0) return 0;
  return Math.max(0, Math.floor((amount - spent) / daysLeft));
}

export function projectedSpending(
  actualDaily: number,
  daysElapsed: number,
  daysInPeriod: number,
  spent: number,
): number {
  const daysLeft = Math.max(0, daysInPeriod - Math.max(0, daysElapsed));
  return Math.round(spent + actualDaily * daysLeft);
}

export function actualDailyRate(spent: number, daysElapsed: number): number {
  if (daysElapsed <= 0) return 0;
  return spent / daysElapsed;
}

export type FlowKind = "expense" | "income";

function reportAmount(tx: Transaction, kind: FlowKind): number | null {
  if (!countsInReport(tx)) return null;
  if (kind === "expense" && tx.direction === "out") return tx.amount;
  if (kind === "income" && tx.direction === "in") return tx.amount;
  return null;
}

function cumulativeByDate(
  dates: string[],
  transactions: Transaction[],
  walletIds: string[] | null,
  kind: FlowKind,
): (number | null)[] {
  const daily = dates.map((date) => {
    let sum = 0;
    let any = false;
    for (const tx of transactions) {
      if (tx.date !== date) continue;
      if (walletIds && !walletIds.includes(tx.walletId)) continue;
      const amount = reportAmount(tx, kind);
      if (amount == null) continue;
      sum += amount;
      any = true;
    }
    return { sum, any };
  });
  const first = daily.findIndex((day) => day.any);
  if (first < 0) return dates.map(() => null);
  let running = 0;
  return daily.map((day, index) => {
    if (index < first) return null;
    running += day.sum;
    return running;
  });
}

export type SeriesPoint = {
  date: string;
  offset: number;
  expense: number | null;
  income: number | null;
  averageExpense: number | null;
};

/**
 * Cumulative series for the cycle that contains `anchorDate`.
 * Day 0 is the cycle start. A previous month contributes to an offset only
 * when that cycle is long enough and already has at least one included
 * transaction on or before that day. Shorter months (no day 31) are skipped.
 * The current line is null before the first transaction of the cycle and
 * null after `anchorDate`.
 */
export function cumulativeSeries(input: {
  transactions: Transaction[];
  anchorDate: string;
  firstDay: number;
  walletIds: string[] | null;
}): SeriesPoint[] {
  const cycle = cycleContaining(input.anchorDate, input.firstDay);
  const dates = eachDate(cycle.start, cycle.end);
  const currentExpense = cumulativeByDate(dates, input.transactions, input.walletIds, "expense");
  const currentIncome = cumulativeByDate(dates, input.transactions, input.walletIds, "income");
  const previous = [1, 2, 3].map((back) => {
    const prev = shiftCycle(cycle.start, input.firstDay, -back);
    return cumulativeByDate(eachDate(prev.start, prev.end), input.transactions, input.walletIds, "expense");
  });

  return dates.map((date, offset) => {
    const samples = previous
      .map((series) => (offset < series.length ? series[offset] : null))
      .filter((value): value is number => value != null);
    const future = date > input.anchorDate;
    return {
      date,
      offset,
      expense: future ? null : (currentExpense[offset] ?? null),
      income: future ? null : (currentIncome[offset] ?? null),
      averageExpense: samples.length ? samples.reduce((sum, value) => sum + value, 0) / samples.length : null,
    };
  });
}

export function openingEndingBalance(
  wallets: { id: string; openingBalance: number }[],
  transactions: Transaction[],
  range: DateRange,
  walletIds: string[],
): { opening: number; ending: number; flow: number } {
  const ids = new Set(walletIds);
  const openingBase = wallets.filter((wallet) => ids.has(wallet.id)).reduce((sum, wallet) => sum + wallet.openingBalance, 0);
  let before = 0;
  let during = 0;
  for (const tx of transactions) {
    if (!ids.has(tx.walletId)) continue;
    if (!isLive(tx) || tx.excludeFromReport || tx.splitContainer) continue;
    const effect = walletEffect(tx);
    if (tx.date < range.start) before += effect;
    else if (tx.date <= range.end) during += effect;
  }
  return { opening: openingBase + before, ending: openingBase + before + during, flow: during };
}

export type TransferPair = { groupId: string; sourceId: string; destId: string };

export function transferPairs(transactions: Transaction[]): TransferPair[] {
  const groups = new Map<string, Transaction[]>();
  for (const tx of transactions) {
    if (!isLive(tx) || !tx.transferGroupId) continue;
    const list = groups.get(tx.transferGroupId) ?? [];
    list.push(tx);
    groups.set(tx.transferGroupId, list);
  }
  const pairs: TransferPair[] = [];
  for (const [groupId, list] of groups) {
    const source = list.find((tx) => tx.transferLeg === "source");
    const dest = list.find((tx) => tx.transferLeg === "dest");
    if (source && dest) pairs.push({ groupId, sourceId: source.id, destId: dest.id });
  }
  return pairs;
}

export function excludeFilter(
  transactions: Transaction[],
  mode: "all" | "included" | "excluded",
): Transaction[] {
  return transactions.filter((tx) => {
    if (!isLive(tx) || tx.splitContainer) return false;
    if (mode === "excluded") return tx.excludeFromReport;
    if (mode === "included") return !tx.excludeFromReport;
    return true;
  });
}

export function budgetPace(input: {
  budget: Budget;
  transactions: Transaction[];
  categories: Category[];
  today: string;
}): {
  spent: number;
  left: number;
  overspent: number;
  hasTxn: boolean;
  color: BarColor;
  daysInPeriod: number;
  daysElapsed: number;
  daysLeft: number;
  recommended: number;
  actual: number;
  projected: number;
  ratio: number;
} {
  const spent = spentForBudget(input.budget, input.transactions, input.categories);
  const hasTxn = spent > 0;
  const daysInPeriod = eachDate(input.budget.startDate, input.budget.endDate).length;
  const daysElapsed = daysElapsedInclusive(input.today, input.budget.startDate, input.budget.endDate);
  const daysLeft = daysLeftIncludingToday(input.today, input.budget.startDate, input.budget.endDate);
  const actual = actualDailyRate(spent, daysElapsed);
  const left = input.budget.amount - spent;
  return {
    spent,
    left,
    overspent: Math.max(0, spent - input.budget.amount),
    hasTxn,
    color: budgetBarColor(spent, input.budget.amount, hasTxn),
    daysInPeriod,
    daysElapsed,
    daysLeft,
    recommended: recommendedDaily(input.budget.amount, spent, daysLeft),
    actual,
    projected: projectedSpending(actual, daysElapsed, daysInPeriod, spent),
    ratio: input.budget.amount > 0 ? spent / input.budget.amount : spent > 0 ? 1 : 0,
  };
}
