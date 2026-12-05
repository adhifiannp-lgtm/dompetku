import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { formatDayMonth, todayISO } from "@/lib/money/period";
import { categoryName, walletById } from "@/lib/money/select";
import { useMoney } from "@/lib/money/store";
import type { Frequency } from "@/lib/money/types";
import { Button, FieldLabel, Money, PageHead, TextInput, useLang } from "./chrome";

export function RecurringScreen() {
  const L = useLang();
  const ledger = useMoney();
  const addRule = useMoney((state) => state.addRule);
  const confirmRule = useMoney((state) => state.confirmRule);
  const skipRule = useMoney((state) => state.skipRule);
  const setRuleActive = useMoney((state) => state.setRuleActive);
  const deleteRule = useMoney((state) => state.deleteRule);
  const today = todayISO();
  const [amount, setAmount] = useState("329000");
  const [note, setNote] = useState("");
  const [walletId, setWalletId] = useState(ledger.meta.lastWalletId || ledger.wallets[0]?.id || "");
  const [categoryId, setCategoryId] = useState("cat_bills");
  const [direction, setDirection] = useState<"out" | "in">("out");
  const [frequency, setFrequency] = useState<Frequency>("monthly");
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState("");
  const [remind, setRemind] = useState("1");

  const due = ledger.rules.filter((rule) => rule.isActive && rule.nextRunAt <= today);

  return (
    <div className="px-4 pt-5 pb-8">
      <PageHead title={L("Berulang", "Recurring")} back={<Link to="/" className="text-sm text-accent">{L("Beranda", "Home")}</Link>} />
      {due.length > 0 ? (
        <ul className="mb-4 flex flex-col gap-2">
          {due.map((rule) => (
            <li key={rule.id} className="rounded-3xl bg-soft p-4">
              <p className="font-medium">{rule.note || categoryName(ledger, rule.categoryId)}</p>
              <p className="text-sm text-muted">{formatDayMonth(rule.nextRunAt, ledger.profile.locale)} · {walletById(ledger, rule.walletId)?.name}</p>
              <Money amount={rule.amount} className="mt-1 block text-xl" />
              <div className="mt-3 flex gap-2">
                <Button onClick={() => confirmRule(rule.id)}>{L("Catat", "Post")}</Button>
                <Button variant="surface" onClick={() => skipRule(rule.id)}>{L("Lewati", "Skip")}</Button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="rounded-3xl bg-surface p-4">
        <h2 className="font-medium">{L("Aturan baru", "New rule")}</h2>
        <label className="mt-3 block">
          <FieldLabel>{L("Nominal", "Amount")}</FieldLabel>
          <TextInput inputMode="numeric" value={amount} onChange={(event) => setAmount(event.target.value.replace(/\D/g, ""))} />
        </label>
        <label className="mt-3 block">
          <FieldLabel>{L("Catatan", "Note")}</FieldLabel>
          <TextInput value={note} onChange={(event) => setNote(event.target.value)} placeholder={L("Listrik, internet…", "Power, internet…")} />
        </label>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" className={`min-h-12 rounded-full text-sm ${direction === "out" ? "bg-accent text-accent-fg" : "bg-soft"}`} onClick={() => setDirection("out")}>{L("Tagihan", "Bill")}</button>
          <button type="button" className={`min-h-12 rounded-full text-sm ${direction === "in" ? "bg-accent text-accent-fg" : "bg-soft"}`} onClick={() => setDirection("in")}>{L("Pemasukan", "Income")}</button>
        </div>
        <label className="mt-3 block">
          <FieldLabel>{L("Dompet", "Wallet")}</FieldLabel>
          <select className="min-h-12 w-full rounded-2xl border border-line bg-bg px-3" value={walletId} onChange={(event) => setWalletId(event.target.value)}>
            {ledger.wallets.filter((wallet) => !wallet.archived).map((wallet) => (
              <option key={wallet.id} value={wallet.id}>{wallet.name}</option>
            ))}
          </select>
        </label>
        <label className="mt-3 block">
          <FieldLabel>{L("Kategori", "Category")}</FieldLabel>
          <select className="min-h-12 w-full rounded-2xl border border-line bg-bg px-3" value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
            {ledger.categories
              .filter((category) => category.type === (direction === "in" ? "income" : "expense") && !category.isSystem)
              .map((category) => (
                <option key={category.id} value={category.id}>{category.name}</option>
              ))}
          </select>
        </label>
        <label className="mt-3 block">
          <FieldLabel>{L("Frekuensi", "Frequency")}</FieldLabel>
          <select className="min-h-12 w-full rounded-2xl border border-line bg-bg px-3" value={frequency} onChange={(event) => setFrequency(event.target.value as Frequency)}>
            <option value="daily">{L("Harian", "Daily")}</option>
            <option value="weekly">{L("Mingguan", "Weekly")}</option>
            <option value="monthly">{L("Bulanan", "Monthly")}</option>
            <option value="yearly">{L("Tahunan", "Yearly")}</option>
          </select>
        </label>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <label>
            <FieldLabel>{L("Mulai", "Start")}</FieldLabel>
            <TextInput type="date" value={start} onChange={(event) => setStart(event.target.value)} />
          </label>
          <label>
            <FieldLabel>{L("Ingatkan H-", "Remind days before")}</FieldLabel>
            <TextInput inputMode="numeric" value={remind} onChange={(event) => setRemind(event.target.value.replace(/\D/g, ""))} />
          </label>
        </div>
        <label className="mt-3 block">
          <FieldLabel>{L("Berakhir (opsional)", "End (optional)")}</FieldLabel>
          <TextInput type="date" value={end} onChange={(event) => setEnd(event.target.value)} />
        </label>
        <Button
          className="mt-3 w-full"
          onClick={() => {
            const value = Math.round(Number(amount));
            if (!value || !walletId || !categoryId) return;
            addRule({
              walletId,
              categoryId,
              amount: value,
              note: note.trim(),
              direction,
              frequency,
              interval: 1,
              startDate: start,
              endDate: end || null,
              remindDaysBefore: Math.max(0, Number(remind) || 0),
              nextRunAt: start,
            });
            setNote("");
          }}
        >
          {L("Simpan aturan", "Save rule")}
        </Button>
      </div>

      <ul className="mt-4 flex flex-col gap-2">
        {ledger.rules.map((rule) => (
          <li key={rule.id} className="rounded-2xl bg-surface px-3 py-3">
            <div className="flex items-center gap-2">
              <span className="flex-1">
                <span className="block text-sm font-medium">{rule.note || categoryName(ledger, rule.categoryId)}</span>
                <span className="text-xs text-muted">
                  {rule.frequency} · {formatDayMonth(rule.nextRunAt, ledger.profile.locale)} · {walletById(ledger, rule.walletId)?.name}
                </span>
              </span>
              <Money amount={rule.amount} className="text-base" />
            </div>
            <div className="mt-2 flex gap-3 text-sm">
              <button type="button" className="min-h-12 text-accent" onClick={() => setRuleActive(rule.id, !rule.isActive)}>
                {rule.isActive ? L("Matikan", "Pause") : L("Aktifkan", "Resume")}
              </button>
              <button type="button" className="min-h-12 text-expense" onClick={() => deleteRule(rule.id)}>
                {L("Hapus", "Delete")}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
