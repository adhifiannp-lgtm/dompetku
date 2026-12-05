import { Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { formatDayMonth } from "@/lib/money/period";
import { categoryName, walletById } from "@/lib/money/select";
import { useMoney } from "@/lib/money/store";
import { Empty, Glyph, Money, PageHead, TextInput, useLang } from "./chrome";

export function TransactionsScreen() {
  const L = useLang();
  const ledger = useMoney();
  const [walletId, setWalletId] = useState("all");
  const [categoryId, setCategoryId] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [mode, setMode] = useState<"all" | "included" | "excluded">("all");
  const [query, setQuery] = useState("");

  const rows = useMemo(() => {
    return ledger.transactions
      .filter((tx) => tx.deletedAt == null && tx.splitParentId == null)
      .filter((tx) => (mode === "excluded" ? tx.excludeFromReport : mode === "included" ? !tx.excludeFromReport : true))
      .filter((tx) => (walletId === "all" ? true : tx.walletId === walletId))
      .filter((tx) => (categoryId === "all" ? true : tx.categoryId === categoryId))
      .filter((tx) => (from ? tx.date >= from : true))
      .filter((tx) => (to ? tx.date <= to : true))
      .filter((tx) => (query ? `${tx.note} ${categoryName(ledger, tx.categoryId)}`.toLowerCase().includes(query.toLowerCase()) : true))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [ledger, walletId, categoryId, from, to, mode, query]);

  return (
    <div className="px-4 pt-5 pb-8">
      <PageHead title={L("Transaksi", "Activity")} />
      <TextInput value={query} onChange={(event) => setQuery(event.target.value)} placeholder={L("Cari catatan", "Search notes")} />
      <div className="mt-3 grid grid-cols-2 gap-2">
        <select className="min-h-12 rounded-2xl border border-line bg-surface px-3 text-sm" value={walletId} onChange={(event) => setWalletId(event.target.value)}>
          <option value="all">{L("Semua dompet", "All wallets")}</option>
          {ledger.wallets.filter((wallet) => !wallet.archived).map((wallet) => (
            <option key={wallet.id} value={wallet.id}>{wallet.name}</option>
          ))}
        </select>
        <select className="min-h-12 rounded-2xl border border-line bg-surface px-3 text-sm" value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
          <option value="all">{L("Semua kategori", "All categories")}</option>
          {ledger.categories.map((category) => (
            <option key={category.id} value={category.id}>{category.name}</option>
          ))}
        </select>
        <TextInput type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
        <TextInput type="date" value={to} onChange={(event) => setTo(event.target.value)} />
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {(
          [
            ["all", L("Semua", "All")],
            ["included", L("Masuk laporan", "In report")],
            ["excluded", L("Dikecualikan", "Excluded")],
          ] as const
        ).map(([value, label]) => (
          <button key={value} type="button" className={`min-h-12 rounded-full text-sm ${mode === value ? "bg-accent text-accent-fg" : "bg-soft"}`} onClick={() => setMode(value)}>
            {label}
          </button>
        ))}
      </div>
      <ul className="mt-4 flex flex-col gap-2">
        {rows.length === 0 ? (
          <Empty title={L("Belum ada transaksi", "No transactions")} body={L("Tekan tombol tambah untuk mencatat.", "Use the add button to record one.")} />
        ) : (
          rows.map((tx) => {
            const tone = tx.direction === "in" ? "income" : tx.direction === "transfer" ? "transfer" : "expense";
            const signed = tx.direction === "in" || tx.transferLeg === "dest" ? tx.amount : -tx.amount;
            return (
              <li key={tx.id}>
                <Link to="/add" search={{ edit: tx.id }} className="flex items-center gap-3 rounded-[1.4rem] bg-surface px-3 py-3 shadow-sm">
                  <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-ink text-bg">
                    <Glyph name={ledger.categories.find((category) => category.id === tx.categoryId)?.icon ?? "circle"} className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">{tx.note || categoryName(ledger, tx.categoryId)}</span>
                    <span className="text-xs text-muted">
                      {walletById(ledger, tx.walletId)?.name} · {formatDayMonth(tx.date, ledger.profile.locale)}
                      {tx.receiptIds?.length ? ` · ${L("nota", "receipt")}` : ""}
                      {tx.excludeFromReport ? ` · ${L("di luar laporan", "excluded")}` : ""}
                    </span>
                  </span>
                  <Money amount={signed} tone={tone} className="text-base" />
                </Link>
              </li>
            );
          })
        )}
      </ul>
    </div>
  );
}
