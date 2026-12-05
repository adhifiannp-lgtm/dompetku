import { Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
} from "recharts";
import { formatPlain } from "@/lib/money/format";
import { addDays, cycleContaining, eachDate, formatDayMonth, shiftCycle, todayISO } from "@/lib/money/period";
import { allCategoriesShortfall, budgetPace, categoryDescendants, countsInReport, totalDisplayedBudgets } from "@/lib/money/rules";
import { categoryName, otherCategoriesBudget, runningBudgets, walletById } from "@/lib/money/select";
import { useMoney } from "@/lib/money/store";
import type { Budget, BudgetMode, PeriodType } from "@/lib/money/types";
import { Button, Empty, FieldLabel, Meter, Money, PageHead, Panel, TextInput, useLang, useMoneyText } from "./chrome";

function rangeFor(type: PeriodType, today: string, firstDay: number, start: string, end: string) {
  const cycle = cycleContaining(today, firstDay);
  if (type === "month") return cycle;
  if (type === "week") return { start: today, end: addDays(today, 6) };
  if (type === "quarter") return { start: shiftCycle(cycle.start, firstDay, -2).start, end: cycle.end };
  return { start, end };
}

export function BudgetsScreen() {
  const L = useLang();
  const ledger = useMoney();
  const addBudget = useMoney((state) => state.addBudget);
  const finishBudget = useMoney((state) => state.finishBudget);
  const deleteBudget = useMoney((state) => state.deleteBudget);
  const raiseAllCategories = useMoney((state) => state.raiseAllCategories);
  const today = todayISO();
  const active = runningBudgets(ledger);
  const other = otherCategoriesBudget(ledger, active);
  const shown = other ? [...active, other] : active;
  const total = totalDisplayedBudgets(active, ledger.categories);
  const shortfall = allCategoriesShortfall(active, ledger.categories);
  const allBudget = active.find((budget) => budget.mode === "all_categories");
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("2000000");
  const [scope, setScope] = useState<"all" | "single">("all");
  const [walletId, setWalletId] = useState(ledger.wallets[0]?.id ?? "");
  const [mode, setMode] = useState<BudgetMode>("single_category");
  const [period, setPeriod] = useState<PeriodType>("month");
  const [categoryId, setCategoryId] = useState("cat_food");
  const [multi, setMulti] = useState<string[]>(["cat_food"]);
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(addDays(today, 30));
  const [error, setError] = useState("");
  const expenseCats = ledger.categories.filter((category) => category.type === "expense" && !category.isSystem);

  const save = () => {
    const value = Math.round(Number(amount));
    if (!Number.isFinite(value) || value <= 0) {
      setError(L("Nominal anggaran harus lebih dari nol.", "Budget amount must be above zero."));
      return;
    }
    const dates = rangeFor(period, today, ledger.profile.firstDayOfMonth, start, end);
    if (dates.end < dates.start) {
      setError(L("Tanggal akhir harus setelah awal.", "End date must follow the start."));
      return;
    }
    const categoryIds = mode === "all_categories" ? [] : mode === "single_category" ? [categoryId] : multi;
    if (mode !== "all_categories" && categoryIds.length === 0) {
      setError(L("Pilih kategori.", "Pick a category."));
      return;
    }
    const label =
      name.trim() ||
      (mode === "all_categories" ? L("Semua kategori", "All categories") : mode === "multi_category" ? L("Multi", "Multi") : categoryName(ledger, categoryId));
    addBudget({
      name: label,
      walletScope: scope,
      walletId: scope === "single" ? walletId : null,
      periodType: period,
      startDate: dates.start,
      endDate: dates.end,
      amount: value,
      mode,
      categoryIds,
    });
    setOpen(false);
    setError("");
  };

  const finished = ledger.budgets.filter((budget) => budget.isFinished);

  return (
    <div className="px-4 pt-5 pb-8">
      <PageHead
        title={L("Anggaran", "Budgets")}
        action={
          <button type="button" className="min-h-12 text-sm font-medium text-accent" onClick={() => setOpen((value) => !value)}>
            {open ? L("Tutup", "Close") : L("Buat", "New")}
          </button>
        }
      />
      <Panel>
        <p className="text-xs text-muted">{L("Total anggaran berjalan", "Running budget total")}</p>
        <Money amount={total} className="mt-1 block text-3xl" />
        <p className="mt-2 text-xs text-muted">
          {L(
            "Kalau ada anggaran semua kategori, total mengikuti angka itu. Anggaran anak tidak dijumlah lagi bila induknya sudah dianggarkan.",
            "An all-categories budget replaces the sum. A child budget is not added when its parent is already budgeted.",
          )}
        </p>
      </Panel>
      {shortfall > 0 && allBudget ? (
        <button
          type="button"
          className="mt-3 w-full rounded-2xl bg-soft px-3 py-3 text-left text-sm"
          onClick={() => raiseAllCategories(allBudget.id, allBudget.amount + shortfall)}
        >
          {L("Anggaran semua kategori lebih kecil dari pos spesifik. Naikkan sekarang.", "All-categories is below the specific budgets. Raise it.")}
        </button>
      ) : null}

      {open ? (
        <div className="mt-3 flex flex-col gap-3 rounded-3xl bg-surface p-4">
          <label>
            <FieldLabel>{L("Nama", "Name")}</FieldLabel>
            <TextInput value={name} onChange={(event) => setName(event.target.value)} placeholder={L("Opsional", "Optional")} />
          </label>
          <label>
            <FieldLabel>{L("Nominal", "Amount")}</FieldLabel>
            <TextInput inputMode="numeric" value={amount} onChange={(event) => setAmount(event.target.value.replace(/\D/g, ""))} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className={`min-h-12 rounded-full text-sm ${scope === "all" ? "bg-accent text-accent-fg" : "bg-soft"}`} onClick={() => setScope("all")}>
              {L("Semua dompet", "All wallets")}
            </button>
            <button type="button" className={`min-h-12 rounded-full text-sm ${scope === "single" ? "bg-accent text-accent-fg" : "bg-soft"}`} onClick={() => setScope("single")}>
              {L("Satu dompet", "One wallet")}
            </button>
          </div>
          {scope === "single" ? (
            <select className="min-h-12 rounded-2xl border border-line bg-bg px-3" value={walletId} onChange={(event) => setWalletId(event.target.value)}>
              {ledger.wallets.filter((wallet) => !wallet.archived).map((wallet) => (
                <option key={wallet.id} value={wallet.id}>{wallet.name}</option>
              ))}
            </select>
          ) : null}
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ["single_category", L("1 kategori", "1 category")],
                ["multi_category", L("Multi", "Multi")],
                ["all_categories", L("Semua", "All")],
              ] as const
            ).map(([value, label]) => (
              <button key={value} type="button" className={`min-h-12 rounded-full px-2 text-sm ${mode === value ? "bg-accent text-accent-fg" : "bg-soft"}`} onClick={() => setMode(value)}>
                {label}
              </button>
            ))}
          </div>
          {mode === "single_category" ? (
            <select className="min-h-12 rounded-2xl border border-line bg-bg px-3" value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
              {expenseCats.map((category) => (
                <option key={category.id} value={category.id}>{category.name}</option>
              ))}
            </select>
          ) : null}
          {mode === "multi_category" ? (
            <div className="flex flex-col gap-1">
              {expenseCats.map((category) => (
                <label key={category.id} className="flex min-h-12 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={multi.includes(category.id)}
                    onChange={(event) =>
                      setMulti((prev) => (event.target.checked ? [...prev, category.id] : prev.filter((id) => id !== category.id)))
                    }
                  />
                  {category.name}
                </label>
              ))}
            </div>
          ) : null}
          <div className="grid grid-cols-4 gap-2">
            {(["week", "month", "quarter", "custom"] as const).map((value) => (
              <button key={value} type="button" className={`min-h-12 rounded-full text-xs ${period === value ? "bg-accent text-accent-fg" : "bg-soft"}`} onClick={() => setPeriod(value)}>
                {value === "week" ? L("Minggu", "Week") : value === "month" ? L("Bulan", "Month") : value === "quarter" ? L("Kuartal", "Quarter") : L("Custom", "Custom")}
              </button>
            ))}
          </div>
          {period === "custom" ? (
            <div className="grid grid-cols-2 gap-2">
              <TextInput type="date" value={start} onChange={(event) => setStart(event.target.value)} />
              <TextInput type="date" value={end} onChange={(event) => setEnd(event.target.value)} />
            </div>
          ) : null}
          {error ? <p className="text-sm text-expense">{error}</p> : null}
          <Button onClick={save}>{L("Simpan anggaran", "Save budget")}</Button>
        </div>
      ) : null}

      <ul className="mt-4 flex flex-col gap-3">
        {shown.length === 0 ? (
          <Empty title={L("Belum ada anggaran", "No budgets yet")} body={L("Buat anggaran makanan supaya batasnya kelihatan.", "Add a food budget to see the limit.")} />
        ) : (
          shown.map((budget) => {
            const pace = budgetPace({ budget, transactions: ledger.transactions, categories: ledger.categories, today });
            const virtual = budget.id.startsWith("other:");
            return (
              <li key={budget.id} className="rounded-3xl bg-surface p-4">
                <Link to="/budget/$budgetId" params={{ budgetId: budget.id }} className="block">
                  <div className="flex items-baseline gap-2">
                    <p className="flex-1 font-medium">{budget.name}</p>
                    <span className="text-xs text-muted">{Math.round(pace.ratio * 100)}%</span>
                  </div>
                  <Meter value={pace.ratio} color={pace.color} />
                  <div className="mt-2 flex justify-between text-sm">
                    <span className="text-muted">{L("Terpakai", "Spent")} <Money amount={pace.spent} tone="expense" className="text-sm" /></span>
                    <span className="text-muted">
                      {pace.overspent > 0 ? L("Lebih", "Over") : L("Sisa", "Left")}{" "}
                      <Money amount={pace.overspent > 0 ? pace.overspent : Math.max(0, pace.left)} className="text-sm" />
                    </span>
                  </div>
                </Link>
                {!virtual ? (
                  <div className="mt-2 flex justify-end">
                    <button type="button" className="min-h-12 px-2 text-sm text-muted" onClick={() => finishBudget(budget.id)}>
                      {L("Selesaikan", "Finish")}
                    </button>
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-muted">{L("Otomatis untuk kategori yang belum punya anggaran sendiri.", "Automatic for categories without their own budget.")}</p>
                )}
              </li>
            );
          })
        )}
      </ul>

      {finished.length > 0 ? (
        <section className="mt-6">
          <h2 className="text-sm font-medium">{L("Selesai", "Finished")}</h2>
          <ul className="mt-2 flex flex-col gap-2">
            {finished.map((budget) => (
              <li key={budget.id} className="flex items-center gap-2 rounded-2xl bg-surface px-3 py-2">
                <span className="flex-1 text-sm">{budget.name}</span>
                <button type="button" className="min-h-12 text-sm text-expense" onClick={() => deleteBudget(budget.id)}>
                  {L("Hapus", "Delete")}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

export function BudgetDetail({ budgetId }: { budgetId: string }) {
  const L = useLang();
  const text = useMoneyText();
  const ledger = useMoney();
  const today = todayISO();
  const stored = ledger.budgets.find((budget) => budget.id === budgetId);
  const other = otherCategoriesBudget(ledger, runningBudgets(ledger));
  const budget: Budget | undefined = stored ?? (other?.id === budgetId ? other : undefined);
  const pace = useMemo(
    () =>
      budget
        ? budgetPace({ budget, transactions: ledger.transactions, categories: ledger.categories, today })
        : null,
    [budget, ledger.transactions, ledger.categories, today],
  );

  if (!budget || !pace) {
    return (
      <div className="px-4 pt-5">
        <PageHead title={L("Anggaran", "Budget")} back={<Link to="/budget" className="min-h-12 text-sm text-accent">{L("Kembali", "Back")}</Link>} />
        <Empty title={L("Tidak ditemukan", "Not found")} body={L("Anggaran ini sudah tidak ada.", "This budget is gone.")} />
      </div>
    );
  }

  const covered = new Set(
    budget.mode === "all_categories"
      ? ledger.categories.map((category) => category.id)
      : budget.categoryIds.flatMap((id) => categoryDescendants(ledger.categories, id)),
  );
  const matches = (tx: (typeof ledger.transactions)[number]) =>
    countsInReport(tx) &&
    tx.direction === "out" &&
    tx.date >= budget.startDate &&
    tx.date <= budget.endDate &&
    (budget.walletScope !== "single" || !budget.walletId || tx.walletId === budget.walletId) &&
    (budget.mode === "all_categories" || covered.has(tx.categoryId));
  const days = eachDate(budget.startDate, budget.endDate).filter((date) => date <= today);
  let running = 0;
  const chart = days.map((date, index) => {
    const daySpent = ledger.transactions.filter((tx) => matches(tx) && tx.date === date).reduce((sum, tx) => sum + tx.amount, 0);
    running += daySpent;
    return {
      label: formatDayMonth(date, ledger.profile.locale),
      anjuran: Math.round((budget.amount / Math.max(1, pace.daysInPeriod)) * (index + 1)),
      aktual: running,
      ekspektasi: Math.round(pace.actual * (index + 1)),
    };
  });
  const txns = ledger.transactions.filter(matches);
  const wallet = budget.walletId ? walletById(ledger, budget.walletId) : null;

  return (
    <div className="px-4 pt-5 pb-8">
      <PageHead title={budget.name} back={<Link to="/budget" className="text-sm text-accent">{L("Kembali", "Back")}</Link>} />
      <Panel>
        <Money amount={budget.amount} className="block text-3xl" />
        <p className="mt-1 text-sm text-muted">
          {formatDayMonth(budget.startDate, ledger.profile.locale)} – {formatDayMonth(budget.endDate, ledger.profile.locale)}
          {" · "}
          {wallet ? wallet.name : L("Semua dompet", "All wallets")}
        </p>
        <div className="mt-4">
          <Meter value={pace.ratio} color={pace.color} />
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-muted">{L("Terpakai", "Spent")}</dt>
            <dd><Money amount={pace.spent} tone="expense" className="text-lg" /></dd>
          </div>
          <div>
            <dt className="text-muted">{pace.overspent > 0 ? L("Lebih", "Over") : L("Sisa", "Left")}</dt>
            <dd><Money amount={pace.overspent || Math.max(0, pace.left)} className="text-lg" /></dd>
          </div>
          <div>
            <dt className="text-muted">{L("Anjuran harian", "Daily allowance")}</dt>
            <dd className="font-display tabular-nums">{text(pace.recommended)}</dd>
          </div>
          <div>
            <dt className="text-muted">{L("Aktual harian", "Actual daily")}</dt>
            <dd className="font-display tabular-nums">{text(Math.round(pace.actual))}</dd>
          </div>
          <div className="col-span-2">
            <dt className="text-muted">{L("Proyeksi akhir periode", "Projected by period end")}</dt>
            <dd className="font-display tabular-nums">{text(pace.projected)}</dd>
          </div>
        </dl>
      </Panel>
      <div className="mt-4 h-52 rounded-3xl bg-surface p-3">
        {chart.length > 1 ? (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chart}>
              <CartesianGrid stroke="var(--color-line)" vertical={false} />
              <XAxis dataKey="label" tick={{ fill: "var(--color-muted)", fontSize: 11 }} axisLine={false} tickLine={false} interval={4} />
              <Tooltip formatter={(value) => text(Number(value ?? 0))} />
              <Line type="monotone" dataKey="anjuran" name={L("Anjuran", "Recommended")} stroke="var(--color-muted)" dot={false} />
              <Line type="monotone" dataKey="ekspektasi" name={L("Ekspektasi", "Expected")} stroke="var(--color-transfer)" dot={false} />
              <Line type="monotone" dataKey="aktual" name={L("Aktual", "Actual")} stroke="var(--color-expense)" dot={false} strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <p className="pt-8 text-center text-sm text-muted">{formatPlain(0, ledger.profile.locale)}</p>
        )}
      </div>
      <h2 className="mt-5 text-sm font-medium">{L("Transaksi", "Transactions")}</h2>
      <ul className="mt-2 flex flex-col gap-2">
        {txns.length === 0 ? (
          <Empty title={L("Belum terpakai", "Nothing spent")} body={L("Transaksi yang dikecualikan tidak masuk ke sini.", "Excluded transactions stay out.")} />
        ) : (
          txns.slice(0, 30).map((tx) => (
            <li key={tx.id} className="flex items-center gap-2 rounded-2xl bg-surface px-3 py-3 text-sm">
              <span className="flex-1 truncate">{tx.note || categoryName(ledger, tx.categoryId)}</span>
              <Money amount={tx.amount} tone="expense" className="text-sm" />
            </li>
          ))
        )}
      </ul>
    </div>
  );
}
