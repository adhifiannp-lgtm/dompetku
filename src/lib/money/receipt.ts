export type ReceiptGuess = {
  amount: number | null;
  date: string | null;
  merchant: string | null;
  /** True only when a total line was found, not a guessed item price. */
  confident: boolean;
};

const MAX_PHOTOS = 3;

export function cleanReceiptIds(ids: unknown): string[] {
  if (!Array.isArray(ids)) return [];
  const out: string[] = [];
  for (const id of ids) {
    if (typeof id !== "string") continue;
    const trimmed = id.trim();
    if (!trimmed || trimmed.length > 64 || out.includes(trimmed)) continue;
    out.push(trimmed);
    if (out.length >= MAX_PHOTOS) break;
  }
  return out;
}

function parseIdr(raw: string): number | null {
  let token = raw.trim().replace(/rp\.?/gi, "").replace(/\s/g, "").replace(/,-$/, "").replace(/-$/, "");
  if (!token) return null;
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})$/.test(token)) token = token.replace(/\./g, "").replace(/,\d{1,2}$/, "");
  else if (/^\d{1,3}(,\d{3})+(\.\d{1,2})$/.test(token)) token = token.replace(/,/g, "").replace(/\.\d{1,2}$/, "");
  else if (/^\d{1,3}(\.\d{3})+$/.test(token)) token = token.replace(/\./g, "");
  else if (/^\d{1,3}(,\d{3})+$/.test(token)) token = token.replace(/,/g, "");
  else if (/^\d+$/.test(token)) {
    /* already plain */
  } else return null;
  if (!/^\d{1,12}$/.test(token)) return null;
  const amount = Number(token);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return amount;
}

function lineAmount(line: string): number | null {
  const matches = line.match(/(?:rp\.?\s*)?\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|(?:rp\.?\s*)?\d{4,}/gi);
  if (!matches) return null;
  const amounts = matches.map(parseIdr).filter((amount): amount is number => amount != null);
  return amounts.length ? amounts[amounts.length - 1]! : null;
}

function rejectedLine(line: string): boolean {
  return /sub\s*total|ppn|pajak|p\.?\s*b\.?\s*1|diskon|kembal|change|tunai|cash|uang\s*diterima|dibayar|non[-\s]?tunai|qris|voucher|pembulatan|donasi|biaya\s*layanan|service|jumlah\s*(barang|item|qty|pcs)/i.test(
    line,
  );
}

function totalLine(line: string): boolean {
  if (rejectedLine(line)) return false;
  return /grand\s*total|total\s*(belanja|bayar|harga|jual)?|jumlah\s*(bayar|tagihan)?|\btotal\b/i.test(line);
}

function ymd(yearText: string, monthText: string, dayText: string): string | null {
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 2000 || year > 2100) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function lineDate(line: string): string | null {
  const iso = line.match(/\b(20\d{2})[/\-.](\d{1,2})[/\-.](\d{1,2})\b/);
  if (iso) return ymd(iso[1]!, iso[2]!, iso[3]!);
  const dmy = line.match(/\b(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})\b/);
  if (!dmy) return null;
  const rawYear = Number(dmy[3]);
  const year = rawYear < 100 ? rawYear + 2000 : rawYear;
  return ymd(String(year), dmy[2]!, dmy[1]!);
}

function merchantOf(lines: string[]): string | null {
  const noise = /^(struk|nota|kasir|cashier|invoice|receipt|npwp|telp|phone|no\.?\s*tel|jl\.|jalan|www\.|http|tanggal|tgl|waktu|jam)\b/i;
  for (const line of lines.slice(0, 6)) {
    if (lineDate(line) || noise.test(line) || totalLine(line) || rejectedLine(line)) continue;
    if (line.replace(/[^A-Za-z]/g, "").length < 3) continue;
    return line.replace(/\s+/g, " ").slice(0, 48);
  }
  return null;
}

/** Turns OCR text into a suggestion. Never a saved transaction. */
export function parseReceiptText(text: string): ReceiptGuess {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  let amount: number | null = null;
  for (const line of lines) {
    if (!totalLine(line)) continue;
    const found = lineAmount(line);
    if (found != null) amount = found;
  }
  const confident = amount != null;
  if (amount == null) {
    for (const line of lines) {
      if (rejectedLine(line) || !/rp/i.test(line)) continue;
      const found = lineAmount(line);
      if (found != null) amount = found;
    }
  }
  let date: string | null = null;
  for (const line of lines) {
    date = lineDate(line);
    if (date) break;
  }
  return { amount, date, merchant: merchantOf(lines), confident };
}
