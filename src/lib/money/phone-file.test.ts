import assert from "node:assert/strict";
import { test } from "node:test";
import { encryptLedger } from "./io.ts";
import { bookFileNameFrom, parsePhoneBook } from "./phone-file.ts";
import { cumulativeSeries, totalDisplayedBudgets } from "./rules.ts";
import { syncAlerts } from "./store.ts";
import { runningBudgets, totalBalance, visibleHistory } from "./select.ts";
import { freshLedger } from "./seed.ts";

test("account names become distinct file names", () => {
  assert.equal(bookFileNameFrom("Keluarga"), "Keluarga.json");
  assert.equal(bookFileNameFrom("Usaha/2026"), "Usaha 2026.json");
  assert.equal(bookFileNameFrom("a.json"), "a.json");
  assert.equal(bookFileNameFrom(".."), "Dompetku.json");
  assert.equal(bookFileNameFrom(""), "Dompetku.json");
  assert.equal(bookFileNameFrom("x".repeat(200)).length, 85);
});

test("phone book accepts the current file and older backups", () => {
  const ledger = freshLedger("Alya", 1);
  const raw = JSON.stringify({ app: "dompetku", savedAt: "2026-09-26T00:00:00.000Z", ledger });
  assert.equal(parsePhoneBook(raw)?.ledger.profile.name, "Alya");
  assert.equal(parsePhoneBook(JSON.stringify(ledger))?.ledger.wallets.length, ledger.wallets.length);
  assert.equal(parsePhoneBook(JSON.stringify({ state: ledger, version: 0 }))?.ledger.profile.onboarded, true);
  const older = { ...ledger, meta: undefined, budgets: undefined };
  assert.equal(parsePhoneBook(JSON.stringify(older))?.ledger.budgets.length, 0);
  assert.equal(parsePhoneBook("nope"), null);
  assert.equal(parsePhoneBook(JSON.stringify({ app: "other", savedAt: "x", ledger: { nope: true } })), null);
  assert.equal(parsePhoneBook(JSON.stringify({ v: 1, salt: "aa", iv: "bb", data: "cc" })), null);
});

test("an older incomplete book still opens without throwing", () => {
  const old = {
    profile: { name: "Budi", firstDayOfMonth: 1 },
    wallets: [{ id: "w1", name: "Tunai", type: "cash", openingBalance: 50000 }],
    categories: [{ id: "c1", name: "Makan" }],
    transactions: [
      { id: "t1", walletId: "w1", categoryId: "c1", amount: 10000, direction: "out", date: "2026-09-01", note: "nasi" },
      { id: "t2", walletId: "w1", categoryId: "c1", amount: 20000, direction: "out", date: "2026-09-01", note: "kopi" },
    ],
    budgets: [
      { id: "b1", name: "Makan", amount: 100000, startDate: "2026-09-01", endDate: "2026-09-30" },
      { name: "rusak" },
    ],
    rules: [{ id: "r1", isActive: true }, { id: "r2", walletId: "w1", nextRunAt: "2026-09-28", amount: 15000, note: "Listrik" }],
  };
  const book = parsePhoneBook(JSON.stringify({ state: old, version: 0 }));
  assert.ok(book);
  assert.equal(book.ledger.profile.onboarded, true);
  assert.equal(book.ledger.profile.pinEnabled, false);
  assert.equal(book.ledger.wallets[0]?.includeInTotal, true);
  assert.equal(book.ledger.budgets.length, 1);
  assert.equal(book.ledger.budgets[0]?.categoryIds.length, 0);
  assert.equal(book.ledger.rules.length, 1);
  assert.equal(book.ledger.transactions[0]?.splitContainer, false);
  assert.equal(totalBalance(book.ledger), 20000);
  assert.equal(visibleHistory(book.ledger).length, 2);
  assert.doesNotThrow(() => syncAlerts(book.ledger, "2026-09-26"));
  assert.doesNotThrow(() => totalDisplayedBudgets(runningBudgets(book.ledger), book.ledger.categories));
  assert.doesNotThrow(() =>
    cumulativeSeries({
      transactions: book.ledger.transactions,
      anchorDate: "2026-09-26",
      firstDay: book.ledger.profile.firstDayOfMonth,
      walletIds: ["w1"],
    }),
  );
});

test("encrypted backup is not treated as a plain book", async () => {
  const raw = await encryptLedger("rahasia", freshLedger("Sari", 5));
  assert.equal(parsePhoneBook(raw), null);
});
