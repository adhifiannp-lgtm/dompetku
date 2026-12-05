import type { Locale } from "./types.ts";

export function formatMoney(amount: number, locale: Locale, hide: boolean): string {
  if (hide) return "Rp ••••••";
  const rounded = Math.round(amount);
  const formatted = new Intl.NumberFormat(locale === "id" ? "id-ID" : "en-US", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Math.abs(rounded));
  return rounded < 0 ? `−${formatted}` : formatted;
}

export function formatPlain(amount: number, locale: Locale): string {
  return new Intl.NumberFormat(locale === "id" ? "id-ID" : "en-US", {
    maximumFractionDigits: 0,
  }).format(Math.round(amount));
}

export function uid(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const time = Date.now().toString(36).slice(-4);
  return `${prefix}_${rand}${time}`;
}
