import { CAT } from "./catalog.ts";
import { daysUntil, nextDueDate } from "./period.ts";
import {
  budgetPace,
  categoryDescendants,
  netIncome,
  spentForBudget,
  totalDisplayedBudgets,
  walletBalance,
} from "./rules.ts";
import type { Budget, Category, Ledger, Transaction, Wallet } from "./types.ts";

export function linkKey(walletId: string, categoryId: string): string {
  return `${walletId}:${categoryId}`;
}

export function isCategoryActive(ledger: Ledger, walletId: string, categoryId: string): boolean {
  return !ledger.inactiveLinks.includes(linkKey(walletId, categoryId));
}

export function liveTransactions(ledger: Ledger): Transaction[] {
  return ledger.transactions.filter((tx) => tx.deletedAt == null && !tx.splitContainer);
}

export function visibleHistory(ledger: Ledger): Transaction[] {
  return ledger.transactions
    .filter((tx) => tx.deletedAt == null && tx.splitParentId == null)
    .sort((a, b) => (a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : b.date.localeCompare(a.date)));
}

export function activeWallets(ledger: Ledger): Wallet[] {
  return ledger.wallets.filter((wallet) => !wallet.archived).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
}

export function balanceOf(ledger: Ledger, wallet: Wallet): number {
  return walletBalance(wallet.openingBalance, wallet.id, ledger.transactions);
}

export function totalBalance(ledger: Ledger): number {
  return activeWallets(ledger)
    .filter((wallet) => wallet.includeInTotal)
    .reduce((sum, wallet) => sum + balanceOf(ledger, wallet), 0);
}

export function includedWalletIds(ledger: Ledger): string[] {
  return activeWallets(ledger)
    .filter((wallet) => wallet.includeInTotal)
    .map((wallet) => wallet.id);
}

export function categoryById(ledger: Ledger, id: string): Category | undefined {
  return ledger.categories.find((category) => category.id === id);
}

export function walletById(ledger: Ledger, id: string): Wallet | undefined {
  return ledger.wallets.find((wallet) => wallet.id === id);
}

export function categoryName(ledger: Ledger, id: string): string {
  return categoryById(ledger, id)?.name ?? "—";
}

export function runningBudgets(ledger: Ledger): Budget[] {
  return ledger.budgets.filter((budget) => !budget.isFinished);
}

export function otherCategoriesBudget(ledger: Ledger, budgets: Budget[]): Budget | null {
  const all = budgets.find((budget) => budget.mode === "all_categories" && !budget.isFinished);
  if (!all) return null;
  const specifics = budgets.filter((budget) => !budget.isFinished && budget.mode !== "all_categories");
  if (specifics.length === 0) return null;
  const covered = new Set<string>();
  for (const budget of specifics) {
    for (const id of budget.categoryIds) {
      for (const descendant of categoryDescendants(ledger.categories, id)) covered.add(descendant);
    }
  }
  const uncovered = ledger.categories
    .filter((category) => category.type === "expense" && category.id !== CAT.expTransfer && !covered.has(category.id))
    .map((category) => category.id);
  const amount = Math.max(0, all.amount - totalDisplayedBudgets(specifics, ledger.categories));
  return {
    id: `other:${all.id}`,
    name: "Kategori lainnya",
    walletScope: all.walletScope,
    walletId: all.walletId,
    periodType: all.periodType,
    startDate: all.startDate,
    endDate: all.endDate,
    amount,
    mode: "multi_category",
    categoryIds: uncovered,
    isFinished: false,
    createdAt: all.createdAt,
  };
}

export function monthNet(ledger: Ledger, range: { start: string; end: string }): number {
  return netIncome(ledger.transactions, range, includedWalletIds(ledger));
}

export function topSpending(ledger: Ledger, start: string, today: string, limit = 5): Transaction[] {
  const ids = new Set(includedWalletIds(ledger));
  return ledger.transactions
    .filter(
      (tx) =>
        tx.deletedAt == null &&
        !tx.excludeFromReport &&
        !tx.splitContainer &&
        tx.direction === "out" &&
        tx.date >= start &&
        tx.date <= today &&
        ids.has(tx.walletId),
    )
    .sort((a, b) => b.amount - a.amount)
    .slice(0, limit);
}

export function dueSoon(ledger: Ledger, today: string): { wallet: Wallet; due: string; days: number }[] {
  const items: { wallet: Wallet; due: string; days: number }[] = [];
  for (const wallet of activeWallets(ledger)) {
    if (wallet.type !== "credit" || wallet.dueDay == null) continue;
    const due = nextDueDate(today, wallet.dueDay);
    const days = daysUntil(today, due);
    if (days >= 0 && days <= 5) items.push({ wallet, due, days });
  }
  return items;
}

export function budgetSpentMap(ledger: Ledger, budgets: Budget[], today: string) {
  return budgets.map((budget) => ({
    budget,
    pace: budgetPace({
      budget,
      transactions: ledger.transactions,
      categories: ledger.categories,
      today,
    }),
  }));
}

export function spentOf(ledger: Ledger, budget: Budget): number {
  return spentForBudget(budget, ledger.transactions, ledger.categories);
}
