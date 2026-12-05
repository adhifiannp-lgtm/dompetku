import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanReceiptIds, parseReceiptText } from "./receipt.ts";
import { parsePhoneBook } from "./phone-file.ts";
import { freshLedger } from "./seed.ts";

test("receipt total ignores cash, change, tax, and subtotal", () => {
  const guess = parseReceiptText(`
INDOMARET
Jl. Melati 1
26/09/2026 21:10
TEH BOTOL 5.000
NASI GORENG 15.000
SUBTOTAL 20.000
PPN 2.200
TOTAL 22.200
TUNAI 50.000
KEMBALIAN 27.800
`);
  assert.equal(guess.amount, 22200);
  assert.equal(guess.date, "2026-09-26");
  assert.equal(guess.merchant, "INDOMARET");
  assert.equal(guess.confident, true);
});

test("grand total with rupiah grouping wins over item prices", () => {
  const guess = parseReceiptText(`
WARUNG BU SITI
01-09-2026
AYAM 40.000
GRAND TOTAL Rp 125.000
`);
  assert.equal(guess.amount, 125000);
  assert.equal(guess.date, "2026-09-01");
  assert.equal(guess.merchant, "WARUNG BU SITI");
  assert.equal(guess.confident, true);
});

test("a receipt without a total line is not a confident amount", () => {
  const guess = parseReceiptText(`
KOPI SUSU 18.000
Rp 18.000
`);
  assert.equal(guess.amount, 18000);
  assert.equal(guess.confident, false);
  assert.equal(guess.date, null);
});

test("iso dates and decimal rupiah totals still parse", () => {
  const guess = parseReceiptText(`
TOKO MAJU
2026-03-08 10:11
TOTAL Rp 1.250.000,00
`);
  assert.equal(guess.amount, 1250000);
  assert.equal(guess.date, "2026-03-08");
  assert.equal(guess.confident, true);
});

test("a book keeps receipt ids and still opens when they are absent", () => {
  const ledger = freshLedger("Nota", 1);
  const walletId = ledger.wallets[0]?.id ?? "w";
  ledger.transactions.push({
    id: "t-nota",
    walletId,
    categoryId: "makan",
    amount: 22000,
    direction: "out",
    date: "2026-09-26",
    note: "belanja",
    excludeFromReport: false,
    transferGroupId: null,
    destinationWalletId: null,
    transferLeg: null,
    recurringRuleId: null,
    splitParentId: null,
    splitContainer: false,
    createdAt: "2026-09-26",
    updatedAt: "2026-09-26",
    deletedAt: null,
    receiptIds: ["rc_a", "rc_a", "rc_b"],
  });
  const book = parsePhoneBook(JSON.stringify({ app: "dompetku", savedAt: "2026-09-26T00:00:00.000Z", ledger }));
  assert.deepEqual(book?.ledger.transactions.find((tx) => tx.id === "t-nota")?.receiptIds, ["rc_a", "rc_b"]);
  const older = parsePhoneBook(JSON.stringify({ app: "dompetku", savedAt: "2026-09-26T00:00:00.000Z", ledger: freshLedger("Lama", 1) }));
  assert.equal(older?.ledger.transactions[0]?.receiptIds, undefined);
  assert.deepEqual(cleanReceiptIds(["a", " a", "b", "c", "d"]), ["a", "b", "c"]);
});
