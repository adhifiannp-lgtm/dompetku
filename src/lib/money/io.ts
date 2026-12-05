import { uid } from "./format.ts";
import type { Direction, Ledger, Transaction } from "./types.ts";

function csvEscape(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replaceAll('"', '""')}"`;
  return value;
}

export function ledgerToCsv(ledger: Ledger): string {
  const header = ["date", "wallet", "category", "direction", "amount", "note", "exclude"];
  const lines = [header.join(",")];
  const wallets = new Map(ledger.wallets.map((wallet) => [wallet.id, wallet.name]));
  const categories = new Map(ledger.categories.map((category) => [category.id, category.name]));
  for (const tx of ledger.transactions) {
    if (tx.deletedAt || tx.splitContainer) continue;
    const direction = tx.direction === "transfer" ? (tx.transferLeg === "dest" ? "transfer_in" : "transfer_out") : tx.direction;
    lines.push(
      [
        tx.date,
        csvEscape(wallets.get(tx.walletId) ?? ""),
        csvEscape(categories.get(tx.categoryId) ?? ""),
        direction,
        String(tx.amount),
        csvEscape(tx.note),
        tx.excludeFromReport ? "1" : "0",
      ].join(","),
    );
  }
  return lines.join("\n");
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (quoted && char === '"' && line[i + 1] === '"') {
      current += '"';
      i += 1;
    } else if (char === '"') quoted = !quoted;
    else if (char === "," && !quoted) {
      cells.push(current);
      current = "";
    } else current += char;
  }
  cells.push(current);
  return cells;
}

export function csvToTransactions(text: string, ledger: Ledger): { rows: Transaction[]; skipped: number } {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim());
  if (lines.length < 2) return { rows: [], skipped: 0 };
  const header = parseCsvLine(lines[0] ?? "").map((cell) => cell.trim().toLowerCase());
  const index = (name: string) => header.indexOf(name);
  const dateI = index("date");
  const amountI = index("amount");
  const noteI = index("note");
  const categoryI = index("category");
  const walletI = index("wallet");
  const directionI = index("direction");
  if (dateI < 0 || amountI < 0) return { rows: [], skipped: lines.length - 1 };
  const rows: Transaction[] = [];
  let skipped = 0;
  for (const line of lines.slice(1)) {
    const cells = parseCsvLine(line);
    const date = cells[dateI]?.trim() ?? "";
    const amount = Math.round(Number(cells[amountI]?.replaceAll(".", "").replace(",", ".")));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(amount) || amount <= 0) {
      skipped += 1;
      continue;
    }
    const walletName = (cells[walletI] ?? "").trim().toLowerCase();
    const categoryName = (cells[categoryI] ?? "").trim().toLowerCase();
    const wallet = ledger.wallets.find((item) => item.name.toLowerCase() === walletName) ?? ledger.wallets[0];
    const category =
      ledger.categories.find((item) => item.name.toLowerCase() === categoryName) ??
      ledger.categories.find((item) => item.id === "cat_exp_uncat");
    if (!wallet || !category) {
      skipped += 1;
      continue;
    }
    const raw = (cells[directionI] ?? "out").trim().toLowerCase();
    const direction: Direction = raw === "in" || raw === "income" ? "in" : raw.startsWith("transfer") ? "transfer" : "out";
    if (direction === "transfer") {
      skipped += 1;
      continue;
    }
    const stamp = new Date().toISOString();
    rows.push({
      id: uid("tx"),
      walletId: wallet.id,
      categoryId: category.id,
      amount,
      direction,
      date,
      note: noteI >= 0 ? (cells[noteI] ?? "").trim() : "",
      excludeFromReport: (cells[index("exclude")] ?? "") === "1",
      transferGroupId: null,
      destinationWalletId: null,
      transferLeg: null,
      recurringRuleId: null,
      splitParentId: null,
      splitContainer: false,
      createdAt: stamp,
      updatedAt: stamp,
      deletedAt: null,
    });
  }
  return { rows, skipped };
}

export function isEncryptedBackup(raw: string): boolean {
  try {
    const parsed = JSON.parse(raw) as { v?: unknown; salt?: unknown; iv?: unknown; data?: unknown };
    return parsed?.v === 1 && typeof parsed.salt === "string" && typeof parsed.iv === "string" && typeof parsed.data === "string";
  } catch {
    return false;
  }
}

function bytesToB64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function b64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: materialBuffer(salt), iterations: 120_000, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

function materialBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export async function encryptLedger(password: string, ledger: Ledger): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: materialBuffer(iv) },
    key,
    new TextEncoder().encode(JSON.stringify(ledger)),
  );
  return JSON.stringify({
    v: 1,
    salt: bytesToB64(salt),
    iv: bytesToB64(iv),
    data: bytesToB64(new Uint8Array(cipher)),
  });
}

export async function decryptLedger(password: string, raw: string): Promise<Ledger> {
  const parsed = JSON.parse(raw) as { v?: number; salt?: string; iv?: string; data?: string };
  if (parsed.v !== 1 || !parsed.salt || !parsed.iv || !parsed.data) throw new Error("Berkas tidak dikenali.");
  const salt = b64ToBytes(parsed.salt);
  const iv = b64ToBytes(parsed.iv);
  const key = await deriveKey(password, salt);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: materialBuffer(iv) }, key, materialBuffer(b64ToBytes(parsed.data)));
  const ledger = JSON.parse(new TextDecoder().decode(plain)) as Ledger;
  if (!ledger.profile || !Array.isArray(ledger.transactions) || !Array.isArray(ledger.wallets)) {
    throw new Error("Isi cadangan tidak lengkap.");
  }
  return ledger;
}
