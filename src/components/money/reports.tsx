import { Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Area, AreaChart, Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import { CAT } from "@/lib/money/catalog";
import {
  addDays,
  cycleContaining,
  eachDate,
  formatDayMonth,
  parseISODate,
  shiftCycle,
  todayISO,
  type DateRange,
} from "@/lib/money/period";
import {
  netIncome,
  openingEndingBalance,
  sumDirection,
  sumExcluded,
} from "@/lib/money/rules";
import { activeWallets, balanceOf, categoryById, categoryName } from "@/lib/money/select";
import { useMoney } from "@/lib/money/store";
import type { Transaction, Wallet } from "@/lib/money/types";
import { Money, PageHead, Panel, TextInput, useLang, useMoneyText } from "./chrome";

type Preset = "day" | "week" | "month" | "quarter" | "year" | "all" | "custom";
type WalletFilter = "all" | "basic" | "goal" | "credit" | string;

const PIE = ["var(--color-expense)", "var(--color-warn)", "var(--color-transfer)", "var(--color-accent)", "var(--color-bar-orange)"];

function presetRange(preset: Preset, today: string, firstDay: number, custom: DateRange): DateRange {
  const cycle = cycleContaining(today, firstDay);
  if (preset === "month") return cycle;
  if (preset === "day") return { start: today, end: today };
  if (preset === "week") {
    const date = parseISODate(today);
    const offset = (date.getDay() + 6) % 7;
    const start = addDays(today, -offset);
    return { start, end: addDays(start, 6) };
  }
  if (preset === "quarter") return { start: shiftCycle(cycle.start, firstDay, -2).start, end: cycle.end };
  if (preset === "year") {
    const year = parseISODate(today).getFullYear();
    return { start: `${year}-01-01`, end: `${year}-12-31` };
  }
  if (preset === "all") return { start: "2000-01-01", end: today };
  return custom;
}

function walletsFor(filter: WalletFilter, wallets: Wallet[]): Wallet[] {
  const active = wallets.filter((wallet) => !wallet.archived);
  if (filter === "all") return active.filter((wallet) => wallet.includeInTotal);
  if (filter === "basic") return active.filter((wallet) => ["cash", "bank", "ewallet", "other"].includes(wallet.type));
  if (filter === "goal") return active.filter((wallet) => wallet.type === "goal");
  if (filter === "credit") return active.filter((wallet) => wallet.type === "credit");
  return active.filter((wallet) => wallet.id === filter);
}

function rollupId(categoryId: string, parentOf: Map<string, string | null>, rollup: boolean): string {
  if (!rollup) return categoryId;
  let current = categoryId;
  let parent = parentOf.get(current) ?? null;
  while (parent) {
    current = parent;
    parent = parentOf.get(current) ?? null;
  }
  return current;
}

export function ReportsScreen() {
  const L = useLang();
  const text = useMoneyText();
  const ledger = useMoney();
  const today = todayISO();
  const [preset, setPreset] = useState<Preset>("month");
  const [filter, setFilter] = useState<WalletFilter>("all");
  const [customStart, setCustomStart] = useState(addDays(today, -30));
  const [customEnd, setCustomEnd] = useState(today);
  const [rollup, setRollup] = useState(true);
  const [focus, setFocus] = useState<string | null>(null);
  const range = presetRange(preset, today, ledger.profile.firstDayOfMonth, { start: customStart, end: customEnd });
  const wallets = walletsFor(filter, ledger.wallets);
  const ids = wallets.map((wallet) => wallet.id);
  const idSet = new Set(ids);

  const summary = useMemo(() => {
    const flow = openingEndingBalance(ledger.wallets, ledger.transactions, range, ids);
    return {
      ...flow,
      income: sumDirection(ledger.transactions, range, ids, "in"),
      expense: sumDirection(ledger.transactions, range, ids, "out"),
      net: netIncome(ledger.transactions, range, ids),
      other: sumExcluded(ledger.transactions, range, ids),
      loan: ledger.transactions
        .filter((tx) => tx.deletedAt == null && !tx.excludeFromReport && tx.categoryId === CAT.loan && tx.date >= range.start && tx.date <= range.end && idSet.has(tx.walletId))
        .reduce((sum, tx) => sum + tx.amount, 0),
      debt: ledger.transactions
        .filter((tx) => tx.deletedAt == null && !tx.excludeFromReport && tx.categoryId === CAT.debt && tx.date >= range.start && tx.date <= range.end && idSet.has(tx.walletId))
        .reduce((sum, tx) => sum + tx.amount, 0),
    };
  }, [ledger, range, ids, idSet]);

  const parentOf = useMemo(() => new Map(ledger.categories.map((category) => [category.id, category.parentId])), [ledger.categories]);
  const slices = useMemo(() => {
    const map = new Map<string, number>();
    for (const tx of ledger.transactions) {
      if (tx.deletedAt || tx.excludeFromReport || tx.splitContainer || tx.direction !== "out" || tx.direction === "out" && tx.transferGroupId) continue;
      if (tx.date < range.start || tx.date > range.end || !idSet.has(tx.walletId)) continue;
      if (tx.direction !== "out") continue;
      const key = rollupId(tx.categoryId, parentOf, rollup);
      map.set(key, (map.get(key) ?? 0) + tx.amount);
    }
    return [...map.entries()]
      .map(([id, value]) => ({ id, name: categoryName(ledger, id), value }))
      .sort((a, b) => b.value - a.value);
  }, [ledger, range, idSet, parentOf, rollup]);

  const days = eachDate(range.start, range.end);
  const bucketed = useMemo(() => {
    const monthly = days.length > 45;
    const buckets = new Map<string, { label: string; start: string; end: string; income: number; expense: number }>();
    const ensure = (key: string, label: string, start: string, end: string) => {
      if (!buckets.has(key)) buckets.set(key, { label, start, end, income: 0, expense: 0 });
      return buckets.get(key)!;
    };
    if (monthly) {
      let cursor = range.start;
      while (cursor <= range.end) {
        const date = parseISODate(cursor);
        const key = `${date.getFullYear()}-${date.getMonth()}`;
        const start = cursor;
        const monthEnd = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()).padStart(2, "0")}`;
        const end = monthEnd < range.end ? monthEnd : range.end;
        ensure(key, formatDayMonth(start, ledger.profile.locale), start, end);
        cursor = addDays(end, 1);
      }
    }
    for (const tx of ledger.transactions) {
      if (tx.deletedAt || tx.excludeFromReport || tx.splitContainer || tx.transferGroupId) continue;
      if (tx.date < range.start || tx.date > range.end || !idSet.has(tx.walletId)) continue;
      const key = monthly ? `${parseISODate(tx.date).getFullYear()}-${parseISODate(tx.date).getMonth()}` : tx.date;
      const bucket = monthly
        ? buckets.get(key)
        : ensure(tx.date, formatDayMonth(tx.date, ledger.profile.locale), tx.date, tx.date);
      if (!bucket) continue;
      if (tx.direction === "in") bucket.income += tx.amount;
      if (tx.direction === "out") bucket.expense += tx.amount;
    }
    return [...buckets.values()].sort((a, b) => a.start.localeCompare(b.start));
  }, [ledger, range, idSet, days.length]);

  const curve = useMemo(() => {
    if (days.length > 62) {
      let total = 0;
      return bucketed.map((bucket) => {
        total += bucket.expense;
        return { label: bucket.label, total };
      });
    }
    const byDay = new Map<string, number>();
    for (const bucket of bucketed) byDay.set(bucket.start, (byDay.get(bucket.start) ?? 0) + bucket.expense);
    let total = 0;
    return days.map((day) => {
      total += byDay.get(day) ?? 0;
      return { label: formatDayMonth(day, ledger.profile.locale), total };
    });
  }, [bucketed, days, ledger.profile.locale]);

  const trends = useMemo(() => {
    const current = cycleContaining(today, ledger.profile.firstDayOfMonth);
    return [5, 4, 3, 2, 1, 0].map((back) => {
      const cycle = shiftCycle(current.start, ledger.profile.firstDayOfMonth, -back);
      return {
        label: formatDayMonth(cycle.start, ledger.profile.locale),
        expense: sumDirection(ledger.transactions, cycle, ids, "out"),
        income: sumDirection(ledger.transactions, cycle, ids, "in"),
      };
    });
  }, [ledger, today, ids]);

  const focusTx: Transaction[] = focus
    ? ledger.transactions.filter((tx) => {
        if (tx.deletedAt || tx.excludeFromReport || tx.splitContainer || tx.direction !== "out") return false;
        if (tx.date < range.start || tx.date > range.end || !idSet.has(tx.walletId)) return false;
        return rollupId(tx.categoryId, parentOf, rollup) === focus;
      })
    : [];

  const single = wallets.length === 1 ? wallets[0] : null;
  const presets: { id: Preset; label: string }[] = [
    { id: "day", label: L("Hari", "Day") },
    { id: "week", label: L("Mgg", "Wk") },
    { id: "month", label: L("Bln", "Mo") },
    { id: "quarter", label: L("3Bln", "3Mo") },
    { id: "year", label: L("Thn", "Yr") },
    { id: "all", label: L("Semua", "All") },
    { id: "custom", label: L("Atur", "Set") },
  ];

  return (
    <div className="px-4 pt-5 pb-8">
      <PageHead title={L("Laporan", "Report")} />
      <div className="flex gap-1 overflow-x-auto rounded-full bg-surface p-1 shadow-sm">
        {presets.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`min-h-11 shrink-0 rounded-full px-3 text-xs font-medium ${preset === item.id ? "bg-ink text-bg" : "text-muted"}`}
            onClick={() => setPreset(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      {preset === "custom" ? (
        <div className="mt-2 grid grid-cols-2 gap-2">
          <TextInput type="date" value={customStart} onChange={(event) => setCustomStart(event.target.value)} />
          <TextInput type="date" value={customEnd} onChange={(event) => setCustomEnd(event.target.value)} />
        </div>
      ) : null}

      <div className="mt-4 h-44">
        {curve.length > 0 ? (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={curve} margin={{ top: 12, right: 4, left: 4, bottom: 0 }}>
              <defs>
                <linearGradient id="spendFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-accent)" stopOpacity={0.28} />
                  <stop offset="100%" stopColor="var(--color-accent)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <XAxis dataKey="label" tick={{ fill: "var(--color-muted)", fontSize: 11 }} axisLine={false} tickLine={false} interval={Math.max(0, Math.ceil(curve.length / 5) - 1)} padding={{ left: 8, right: 8 }} />
              <Tooltip formatter={(value) => text(Number(value ?? 0))} />
              <Area type="linear" dataKey="total" name={L("Keluar kumulatif", "Cumulative spend")} stroke="var(--color-accent)" strokeWidth={2.5} fill="url(#spendFill)" isAnimationActive={false} dot={false} />
            </AreaChart>
          </ResponsiveContainer>
        ) : (
          <p className="pt-16 text-center text-sm text-muted">{L("Belum ada data pada rentang ini.", "Nothing in this range.")}</p>
        )}
      </div>

      <div className="mt-2 flex items-center gap-3 rounded-[1.6rem] bg-ink px-4 py-4 text-bg">
        <div className="min-w-0 flex-1">
          <p className="text-xs text-bg/70">{L("Total keluar", "Total spent")}</p>
          <p className="mt-1 font-sans text-3xl font-semibold tracking-tight tabular-nums">{text(summary.expense)}</p>
        </div>
        <Link to="/tx" className="shrink-0 rounded-full bg-accent px-4 py-3 text-sm font-medium text-accent-fg">
          {L("Rincian", "Details")}
        </Link>
      </div>

      <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
        {(
          [
            ["all", L("Semua", "All")],
            ["basic", L("Harian", "Everyday")],
            ["goal", L("Target", "Goals")],
            ["credit", L("Kredit", "Credit")],
            ...activeWallets(ledger).map((wallet) => [wallet.id, wallet.name] as const),
          ] as const
        ).map(([id, label]) => (
          <button key={id} type="button" className={`min-h-11 shrink-0 rounded-full px-3 text-xs ${filter === id ? "bg-accent text-accent-fg" : "bg-surface text-muted"}`} onClick={() => setFilter(id)}>
            {label}
          </button>
        ))}
      </div>

      {single?.type === "goal" ? (
        <Panel className="mt-4">
          <p className="text-sm text-muted">{single.name}</p>
          <Money amount={balanceOf(ledger, single)} className="mt-1 block text-3xl" />
          <p className="mt-2 text-sm text-muted">
            {L("Target", "Target")} {text(single.goalAmount ?? 0)}
            {single.goalDeadline ? ` · ${single.goalDeadline}` : ""}
          </p>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-soft">
            <div className="h-full bg-accent" style={{ width: `${Math.min(100, Math.round((balanceOf(ledger, single) / Math.max(1, single.goalAmount ?? 1)) * 100))}%` }} />
          </div>
        </Panel>
      ) : null}

      {single?.type === "credit" ? (
        <Panel className="mt-4">
          <p className="text-sm text-muted">{single.name}</p>
          <Money amount={balanceOf(ledger, single)} tone="expense" className="mt-1 block text-3xl" />
          <p className="mt-2 text-sm">
            {L("Limit", "Limit")} {text(single.creditLimit ?? 0)} · {L("sisa", "left")} {text((single.creditLimit ?? 0) + balanceOf(ledger, single))}
          </p>
          {single.dueDay ? <p className="text-sm text-muted">{L("Jatuh tempo tiap tanggal", "Due on day")} {single.dueDay}</p> : null}
        </Panel>
      ) : null}

      <div className="mt-4 grid grid-cols-2 gap-2">
        <Panel>
          <p className="text-xs text-muted">{L("Saldo awal", "Opening")}</p>
          <Money amount={summary.opening} className="mt-1 block text-xl" />
        </Panel>
        <Panel>
          <p className="text-xs text-muted">{L("Saldo akhir", "Ending")}</p>
          <Money amount={summary.ending} className="mt-1 block text-xl" />
        </Panel>
        <Panel>
          <p className="text-xs text-muted">{L("Net", "Net")}</p>
          <Money amount={summary.net} tone={summary.net >= 0 ? "income" : "expense"} className="mt-1 block text-xl" />
        </Panel>
        <Panel>
          <p className="text-xs text-muted">{L("Di luar laporan", "Excluded")}</p>
          <Money amount={summary.other} tone="muted" className="mt-1 block text-xl" />
        </Panel>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
        <p className="rounded-2xl bg-soft px-3 py-3">{L("Masuk", "In")} <Money amount={summary.income} tone="income" className="text-sm" /></p>
        <p className="rounded-2xl bg-soft px-3 py-3">{L("Keluar", "Out")} <Money amount={summary.expense} tone="expense" className="text-sm" /></p>
        <p className="rounded-2xl bg-soft px-3 py-3">{L("Piutang", "Lent")} <Money amount={summary.loan} className="text-sm" /></p>
        <p className="rounded-2xl bg-soft px-3 py-3">{L("Utang baru", "Borrowed")} <Money amount={summary.debt} className="text-sm" /></p>
      </div>

      <Panel className="mt-8">
        <h2 className="text-sm font-medium">{L("Masuk lawan keluar", "Income vs expense")}</h2>
        <div className="mt-2 h-48">
          {bucketed.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={bucketed}>
                <XAxis dataKey="label" tick={{ fill: "var(--color-muted)", fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip formatter={(value) => text(Number(value ?? 0))} />
                <Bar dataKey="income" name={L("Masuk", "In")} fill="var(--color-income)" radius={4} />
                <Bar dataKey="expense" name={L("Keluar", "Out")} fill="var(--color-expense)" radius={4} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <p className="pt-8 text-center text-sm text-muted">{L("Belum ada data pada rentang ini.", "Nothing in this range.")}</p>
          )}
        </div>
      </Panel>

      <Panel className="mt-4">
        <div className="flex items-center gap-2">
          <h2 className="flex-1 text-sm font-medium">{L("Komposisi keluar", "Spending mix")}</h2>
          <button type="button" className="min-h-12 text-sm text-accent" onClick={() => setRollup((value) => !value)}>
            {rollup ? L("Gabung ke induk", "Rolled to parent") : L("Tiap kategori", "Every category")}
          </button>
        </div>
        <div className="mt-2 h-52">
          {slices.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={slices} dataKey="value" nameKey="name" innerRadius={48} outerRadius={76} onClick={(slice) => setFocus(String(slice.id))}>
                  {slices.map((slice, index) => (
                    <Cell key={slice.id} fill={PIE[index % PIE.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(value) => text(Number(value ?? 0))} />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <p className="pt-8 text-center text-sm text-muted">{L("Belum ada pengeluaran.", "No spending yet.")}</p>
          )}
        </div>
        <ul className="mt-2 flex flex-col">
          {slices.slice(0, 6).map((slice) => (
            <li key={slice.id}>
              <button type="button" className="flex min-h-12 w-full items-center gap-2 text-left text-sm" onClick={() => setFocus(slice.id)}>
                <span className="flex-1">{slice.name}</span>
                <Money amount={slice.value} tone="expense" className="text-sm" />
              </button>
            </li>
          ))}
        </ul>
        {focus ? (
          <div className="mt-2 border-t border-line pt-2">
            <p className="text-sm font-medium">{categoryById(ledger, focus)?.name}</p>
            <ul className="mt-1">
              {focusTx.slice(0, 8).map((tx) => (
                <li key={tx.id} className="flex min-h-11 items-center gap-2 text-sm">
                  <span className="flex-1 truncate">{tx.note || categoryName(ledger, tx.categoryId)}</span>
                  <Money amount={tx.amount} tone="expense" className="text-sm" />
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </Panel>

      <Panel className="mt-4">
        <h2 className="text-sm font-medium">{L("Tren 6 siklus", "Last 6 cycles")}</h2>
        <div className="mt-2 h-48">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={trends}>
              <XAxis dataKey="label" tick={{ fill: "var(--color-muted)", fontSize: 11 }} axisLine={false} tickLine={false} />
              <Tooltip formatter={(value) => text(Number(value ?? 0))} />
              <Bar dataKey="expense" name={L("Keluar", "Out")} fill="var(--color-expense)" radius={4} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Panel>
    </div>
  );
}
