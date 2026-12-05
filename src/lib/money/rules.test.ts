import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cycleContaining, eachDate } from "./period.ts";
import {
  allCategoriesShortfall,
  budgetBarColor,
  cumulativeSeries,
  netIncome,
  openingEndingBalance,
  projectedSpending,
  recommendedDaily,
  spentForBudget,
  totalDisplayedBudgets,
  transferPairs,
  walletBalance,
} from "./rules.ts";
import type { Budget, Category, Transaction } from "./types.ts";

function tx(partial: Partial<Transaction> & Pick<Transaction, "id" | "amount" | "direction" | "walletId" | "date">): Transaction {
  return {
    categoryId: partial.categoryId ?? "cat",
    note: "",
    excludeFromReport: false,
    transferGroupId: null,
    destinationWalletId: null,
    transferLeg: null,
    recurringRuleId: null,
    splitParentId: null,
    splitContainer: false,
    createdAt: partial.date,
    updatedAt: partial.date,
    deletedAt: null,
    ...partial,
  };
}

function category(partial: Partial<Category> & Pick<Category, "id" | "name">): Category {
  return {
    icon: "circle",
    type: "expense",
    parentId: null,
    isSystem: false,
    createdAt: "2024-01-01",
    ...partial,
  };
}

function budget(partial: Partial<Budget> & Pick<Budget, "id" | "amount" | "categoryIds" | "mode">): Budget {
  return {
    name: partial.id,
    walletScope: "all",
    walletId: null,
    periodType: "month",
    startDate: "2024-03-01",
    endDate: "2024-03-31",
    isFinished: false,
    createdAt: "2024-03-01",
    ...partial,
  };
}

describe("netIncome and transfers", () => {
  const rows = [
    tx({ id: "in", amount: 1000, direction: "in", walletId: "bank", date: "2024-03-02", categoryId: "salary" }),
    tx({ id: "out", amount: 200, direction: "out", walletId: "cash", date: "2024-03-03", categoryId: "food" }),
    tx({
      id: "src",
      amount: 300,
      direction: "transfer",
      walletId: "bank",
      date: "2024-03-04",
      categoryId: "out-transfer",
      transferGroupId: "g1",
      transferLeg: "source",
      destinationWalletId: "cash",
    }),
    tx({
      id: "dst",
      amount: 300,
      direction: "transfer",
      walletId: "cash",
      date: "2024-03-04",
      categoryId: "in-transfer",
      transferGroupId: "g1",
      transferLeg: "dest",
    }),
    tx({
      id: "skip",
      amount: 50,
      direction: "out",
      walletId: "cash",
      date: "2024-03-05",
      excludeFromReport: true,
    }),
    tx({ id: "gone", amount: 999, direction: "out", walletId: "cash", date: "2024-03-06", deletedAt: "2024-03-07" }),
  ];

  it("ignores transfers, excluded rows, and soft deletes", () => {
    assert.equal(netIncome(rows, { start: "2024-03-01", end: "2024-03-31" }, null), 800);
  });

  it("does not double-count a transfer in either wallet expense", () => {
    assert.equal(netIncome(rows, { start: "2024-03-01", end: "2024-03-31" }, ["bank"]), 1000);
    assert.equal(netIncome(rows, { start: "2024-03-01", end: "2024-03-31" }, ["cash"]), -200);
  });

  it("keeps all-wallet balance neutral on an internal transfer", () => {
    const bank = walletBalance(5000, "bank", rows);
    const cash = walletBalance(100, "cash", rows);
    assert.equal(bank, 5000 + 1000 - 300);
    assert.equal(cash, 100 - 200 + 300 - 50 - 0);
    assert.equal(bank + cash, 5000 + 100 + 1000 - 200 - 50);
  });

  it("detects transfer pairs", () => {
    assert.deepEqual(transferPairs(rows), [{ groupId: "g1", sourceId: "src", destId: "dst" }]);
  });
});

describe("budgets", () => {
  const categories = [
    category({ id: "food", name: "Food" }),
    category({ id: "bills", name: "Bills" }),
    category({ id: "phone", name: "Phone", parentId: "bills" }),
    category({ id: "breakfast", name: "Breakfast", parentId: "food" }),
  ];

  it("rolls child spending into a parent budget and skips transfers", () => {
    const food = budget({ id: "b-food", amount: 800, mode: "single_category", categoryIds: ["food"] });
    const rows = [
      tx({ id: "1", amount: 100, direction: "out", walletId: "cash", date: "2024-03-02", categoryId: "breakfast" }),
      tx({ id: "2", amount: 40, direction: "out", walletId: "cash", date: "2024-03-03", categoryId: "phone" }),
      tx({
        id: "3",
        amount: 999,
        direction: "transfer",
        walletId: "cash",
        date: "2024-03-04",
        transferLeg: "source",
        categoryId: "out-transfer",
      }),
      tx({
        id: "4",
        amount: 15,
        direction: "out",
        walletId: "cash",
        date: "2024-03-05",
        categoryId: "food",
        excludeFromReport: true,
      }),
    ];
    assert.equal(spentForBudget(food, rows, categories), 100);
  });

  it("colors the bar at 0 / under 75 / 75 / over", () => {
    assert.equal(budgetBarColor(0, 100, false), "gray");
    assert.equal(budgetBarColor(74, 100, true), "green");
    assert.equal(budgetBarColor(75, 100, true), "orange");
    assert.equal(budgetBarColor(100, 100, true), "red");
  });

  it("case 1 counts the parent only", () => {
    const budgets = [
      budget({ id: "food", amount: 8, mode: "single_category", categoryIds: ["food"] }),
      budget({ id: "bills", amount: 9, mode: "single_category", categoryIds: ["bills"] }),
      budget({ id: "phone", amount: 6, mode: "single_category", categoryIds: ["phone"] }),
    ];
    assert.equal(totalDisplayedBudgets(budgets, categories), 17);
  });

  it("case 2 counts an unbudgeted parent's child", () => {
    const budgets = [
      budget({ id: "food", amount: 8, mode: "single_category", categoryIds: ["food"] }),
      budget({ id: "phone", amount: 6, mode: "single_category", categoryIds: ["phone"] }),
    ];
    assert.equal(totalDisplayedBudgets(budgets, categories), 14);
  });

  it("case 3 uses the all-categories amount alone", () => {
    const budgets = [
      budget({ id: "all", amount: 20, mode: "all_categories", categoryIds: [] }),
      budget({ id: "food", amount: 8, mode: "single_category", categoryIds: ["food"] }),
      budget({ id: "phone", amount: 6, mode: "single_category", categoryIds: ["phone"] }),
    ];
    assert.equal(totalDisplayedBudgets(budgets, categories), 20);
    assert.equal(allCategoriesShortfall(budgets, categories), 0);
  });

  it("warns when all-categories is smaller than specific budgets", () => {
    const budgets = [
      budget({ id: "all", amount: 10, mode: "all_categories", categoryIds: [] }),
      budget({ id: "food", amount: 8, mode: "single_category", categoryIds: ["food"] }),
      budget({ id: "bills", amount: 9, mode: "single_category", categoryIds: ["bills"] }),
    ];
    assert.equal(allCategoriesShortfall(budgets, categories), 7);
  });
});

describe("pace", () => {
  it("recommends the remainder spread across days including today", () => {
    assert.equal(recommendedDaily(100, 40, 3), 20);
    assert.equal(recommendedDaily(100, 140, 3), 0);
    assert.equal(recommendedDaily(100, 40, 0), 0);
  });

  it("projects spent plus actual daily times days left", () => {
    assert.equal(projectedSpending(10, 5, 10, 50), 100);
  });
});

describe("cumulative series", () => {
  it("example A: month start 5, value on 1 Apr is the cycle from 5 Mar", () => {
    const rows = [
      tx({ id: "a", amount: 10, direction: "out", walletId: "cash", date: "2024-03-05" }),
      tx({ id: "b", amount: 5, direction: "out", walletId: "cash", date: "2024-03-20" }),
      tx({ id: "c", amount: 7, direction: "out", walletId: "cash", date: "2024-04-01" }),
      tx({ id: "d", amount: 100, direction: "out", walletId: "cash", date: "2024-04-04" }),
    ];
    const cycle = cycleContaining("2024-04-01", 5);
    assert.deepEqual(cycle, { start: "2024-03-05", end: "2024-04-04" });
    const series = cumulativeSeries({
      transactions: rows,
      anchorDate: "2024-04-01",
      firstDay: 5,
      walletIds: null,
    });
    const point = series.find((item) => item.date === "2024-04-01");
    assert.equal(point?.expense, 22);
    assert.equal(series.find((item) => item.date === "2024-04-04")?.expense, null);
  });

  it("example B: day 31 average skips months that do not have that day", () => {
    const rows = [
      tx({ id: "feb", amount: 30, direction: "out", walletId: "cash", date: "2024-02-10" }),
      tx({ id: "mar1", amount: 10, direction: "out", walletId: "cash", date: "2024-03-01" }),
      tx({ id: "mar31", amount: 90, direction: "out", walletId: "cash", date: "2024-03-31" }),
      tx({ id: "apr", amount: 40, direction: "out", walletId: "cash", date: "2024-04-15" }),
      tx({ id: "may", amount: 12, direction: "out", walletId: "cash", date: "2024-05-02" }),
      tx({ id: "may31", amount: 8, direction: "out", walletId: "cash", date: "2024-05-31" }),
    ];
    const series = cumulativeSeries({
      transactions: rows,
      anchorDate: "2024-05-31",
      firstDay: 1,
      walletIds: null,
    });
    const may31 = series.find((item) => item.date === "2024-05-31");
    assert.equal(may31?.expense, 20);
    assert.equal(may31?.averageExpense, 100);
    const feb = eachDate("2024-02-01", "2024-02-29");
    const apr = eachDate("2024-04-01", "2024-04-30");
    assert.equal(feb.length < 31, true);
    assert.equal(apr.length < 31, true);
  });
});

describe("opening and ending", () => {
  it("uses included flows around opening balances and lets an internal transfer cancel", () => {
    const wallets = [
      { id: "bank", openingBalance: 1000 },
      { id: "cash", openingBalance: 100 },
    ];
    const rows = [
      tx({ id: "old", amount: 50, direction: "out", walletId: "cash", date: "2024-02-01" }),
      tx({ id: "in", amount: 200, direction: "in", walletId: "bank", date: "2024-03-02" }),
      tx({
        id: "src",
        amount: 80,
        direction: "transfer",
        walletId: "bank",
        date: "2024-03-03",
        transferLeg: "source",
        transferGroupId: "g",
      }),
      tx({
        id: "dst",
        amount: 80,
        direction: "transfer",
        walletId: "cash",
        date: "2024-03-03",
        transferLeg: "dest",
        transferGroupId: "g",
      }),
      tx({
        id: "hidden",
        amount: 10,
        direction: "out",
        walletId: "cash",
        date: "2024-03-04",
        excludeFromReport: true,
      }),
    ];
    const result = openingEndingBalance(wallets, rows, { start: "2024-03-01", end: "2024-03-31" }, ["bank", "cash"]);
    assert.equal(result.opening, 1100 - 50);
    assert.equal(result.flow, 200);
    assert.equal(result.ending, 1050 + 200);
  });
});
