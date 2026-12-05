import { Link } from "@tanstack/react-router";
import { Bell, ChartColumn, PieChart, Plus, Search, Wallet } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { cycleContaining, formatDayMonth, todayISO } from "@/lib/money/period";
import { budgetPace, sumDirection, totalDisplayedBudgets } from "@/lib/money/rules";
import {
  activeWallets,
  balanceOf,
  categoryName,
  dueSoon,
  includedWalletIds,
  monthNet,
  runningBudgets,
  totalBalance,
  walletById,
} from "@/lib/money/select";
import { useMoney } from "@/lib/money/store";
import type { Wallet as WalletAccount, WalletType } from "@/lib/money/types";
import { cn } from "@/lib/cn";
import { Glyph, Meter, Money, useLang, useMoneyText } from "./chrome";
import { PhoneFolderCard } from "./phone-folder";

type Card = {
  key: string;
  title: string;
  kicker: string;
  amount: number;
  note: string;
} & ({ kind: "all" } | { kind: "wallet"; walletId: string });

export function HomeScreen() {
  const L = useLang();
  const text = useMoneyText();
  const ledger = useMoney();
  const dismiss = useMoney((state) => state.dismissAlert);
  const today = todayISO();
  const cycle = cycleContaining(today, ledger.profile.firstDayOfMonth);
  const wallets = activeWallets(ledger);
  const ids = includedWalletIds(ledger);
  const expense = sumDirection(ledger.transactions, cycle, ids, "out");
  const recent = ledger.transactions
    .filter((tx) => tx.deletedAt == null && tx.splitParentId == null)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 4);
  const alerts = ledger.alerts.filter((alert) => !alert.read).slice(0, 2);
  const dues = dueSoon(ledger, today);
  const locale = ledger.profile.locale;
  const budgets = runningBudgets(ledger)
    .map((budget) => ({ budget, pace: budgetPace({ budget, transactions: ledger.transactions, categories: ledger.categories, today }) }))
    .slice(0, 2);
  const typeLabel = (type: WalletType) =>
    ({
      cash: L("Tunai", "Cash"),
      bank: L("Bank", "Bank"),
      ewallet: L("Dompet digital", "E-wallet"),
      goal: L("Target", "Goal"),
      credit: L("Kredit", "Credit"),
      other: L("Lainnya", "Other"),
    })[type];
  const cards: Card[] = [
    {
      key: "all",
      kind: "all",
      title: L("Semua", "All"),
      kicker: L("Saldo", "Balance"),
      amount: totalBalance(ledger),
      note: `${L("Net bulan ini", "Net this month")} ${text(monthNet(ledger, cycle))}`,
    },
    ...wallets.map((wallet: WalletAccount) => ({
      key: wallet.id,
      kind: "wallet" as const,
      walletId: wallet.id,
      title: wallet.name,
      kicker: typeLabel(wallet.type),
      amount: balanceOf(ledger, wallet),
      note:
        wallet.type === "credit" && wallet.dueDay
          ? `${L("Jatuh tempo tgl", "Due day")} ${wallet.dueDay}`
          : wallet.type === "goal" && wallet.goalAmount
            ? `${L("Target", "Goal")} ${text(wallet.goalAmount)}`
            : L("Saldo saat ini", "Current balance"),
    })),
  ];
  const row = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState(0);
  const onScroll = () => {
    const el = row.current;
    const card = el?.firstElementChild;
    if (!el || !(card instanceof HTMLElement)) return;
    const step = card.offsetWidth + 12;
    if (step <= 0) return;
    setSpot(Math.min(cards.length - 1, Math.max(0, Math.round(el.scrollLeft / step))));
  };

  return (
    <div className="flex flex-col gap-6 px-5 pt-6 pb-8">
      <header className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm text-muted">{L("Halo", "Hello")}</p>
          <h1 className="truncate font-display text-[2rem] leading-none tracking-tight">{ledger.profile.name || "Dompetku"}</h1>
        </div>
        <Link to="/tx" aria-label={L("Cari transaksi", "Search transactions")} className="flex size-11 items-center justify-center rounded-full bg-surface text-ink shadow-sm">
          <Search className="size-5" strokeWidth={1.75} />
        </Link>
        <Link to="/settings" aria-label={L("Pengaturan", "Settings")} className="relative flex size-11 items-center justify-center rounded-full bg-surface text-ink shadow-sm">
          <Bell className="size-5" strokeWidth={1.75} />
          {alerts.length > 0 ? <span className="absolute top-2.5 right-2.5 size-2 rounded-full bg-accent" /> : null}
        </Link>
      </header>

      <div className="-mx-5">
        <div ref={row} onScroll={onScroll} className="snap-row px-5">
          {cards.map((card, index) => (
            <CardFace key={card.key} card={card} dark={index % 2 === 0}>
              <p className="text-[11px] font-medium tracking-[0.16em] uppercase opacity-70">{card.kicker}</p>
              <p className="mt-1 truncate text-sm font-medium">{card.title}</p>
              <div className="mt-auto pt-6">
                <p className="font-sans text-[1.85rem] font-semibold leading-none tracking-tight tabular-nums">{text(card.amount)}</p>
                <p className="mt-2 truncate text-xs opacity-70">{card.note}</p>
              </div>
            </CardFace>
          ))}
        </div>
        <div className="mt-3 flex justify-center gap-1.5">
          {cards.map((card, index) => (
            <span key={card.key} className={index === spot ? "h-1.5 w-4 rounded-full bg-ink" : "size-1.5 rounded-full bg-bar-gray"} />
          ))}
        </div>
      </div>

      <section className="grid grid-cols-4 gap-2">
        <Link to="/add" search={{ edit: "" }} className="flex flex-col items-center gap-2">
          <span className="flex size-14 items-center justify-center rounded-2xl bg-surface text-ink shadow-sm">
            <Plus className="size-5" strokeWidth={1.75} />
          </span>
          <span className="text-center text-[11px] leading-tight text-muted">{L("Catat", "Add")}</span>
        </Link>
        <Shortcut to="/wallets" icon={Wallet} label={L("Dompet", "Wallets")} />
        <Shortcut to="/budget" icon={PieChart} label={L("Anggaran", "Budget")} />
        <Shortcut to="/report" icon={ChartColumn} label={L("Laporan", "Report")} />
      </section>

      {budgets.length > 0 ? (
        <section>
          <div className="mb-3 flex items-center">
            <h2 className="flex-1 text-lg font-medium tracking-tight">{L("Anggaran berjalan", "Active budgets")}</h2>
            <Link to="/budget" className="text-sm text-muted">{L("Lihat semua", "See all")}</Link>
          </div>
          <div className="-mx-5 flex gap-3 overflow-x-auto px-5 pb-1">
            {budgets.map(({ budget, pace }) => (
              <Link key={budget.id} to="/budget/$budgetId" params={{ budgetId: budget.id }} className="w-[78%] shrink-0 rounded-[1.4rem] bg-surface p-4 shadow-sm">
                <div className="flex items-baseline gap-2">
                  <p className="flex-1 truncate text-sm font-medium">{budget.name}</p>
                  <span className="text-xs text-muted">{Math.round(pace.ratio * 100)}%</span>
                </div>
                <p className="mt-1 text-xs text-muted">{text(pace.spent)} / {text(budget.amount)}</p>
                <div className="mt-3">
                  <Meter value={pace.ratio} color={pace.color} />
                </div>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <section className="flex items-center gap-3 rounded-[1.6rem] bg-ink px-4 py-4 text-bg shadow-[0_16px_40px_-28px_rgba(54,56,76,0.85)]">
        <div className="min-w-0 flex-1">
          <p className="text-xs text-bg/70">{L("Keluar bulan ini", "Spent this month")}</p>
          <p className="mt-1 font-sans text-[1.7rem] font-semibold leading-none tracking-tight tabular-nums">{text(expense)}</p>
          <p className="mt-2 text-xs text-bg/70">
            {L("Anggaran", "Budget")} {text(totalDisplayedBudgets(runningBudgets(ledger), ledger.categories))}
          </p>
        </div>
        <Link to="/add" search={{ edit: "" }} className="shrink-0 rounded-full bg-accent px-4 py-3 text-sm font-medium text-accent-fg">
          {L("Catat", "Add")}
        </Link>
      </section>

      <section>
        <div className="mb-3 flex items-center">
          <h2 className="flex-1 text-lg font-medium tracking-tight">{L("Transaksi terbaru", "Recent transactions")}</h2>
          <Link to="/tx" className="text-sm text-muted">{L("Semua", "All")}</Link>
        </div>
        {recent.length === 0 ? (
          <p className="text-sm text-muted">{L("Belum ada catatan.", "Nothing recorded yet.")}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {recent.map((tx) => {
              const wallet = walletById(ledger, tx.walletId);
              const tone = tx.direction === "in" ? "income" : tx.direction === "transfer" ? "transfer" : "expense";
              return (
                <li key={tx.id}>
                  <Link to="/add" search={{ edit: tx.id }} className="flex items-center gap-3 rounded-[1.4rem] bg-surface px-3 py-3 shadow-sm">
                    <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-ink text-bg">
                      <Glyph name={ledger.categories.find((category) => category.id === tx.categoryId)?.icon ?? "circle"} className="size-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{tx.note || categoryName(ledger, tx.categoryId)}</span>
                      <span className="text-xs text-muted">
                        {wallet?.name} · {formatDayMonth(tx.date, locale)}
                        {tx.receiptIds?.length ? ` · ${L("nota", "receipt")}` : ""}
                      </span>
                    </span>
                    <Money amount={tx.direction === "in" || tx.transferLeg === "dest" ? tx.amount : -tx.amount} tone={tone} className="text-base" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {alerts.map((alert) => (
        <button key={alert.id} type="button" className="rounded-[1.4rem] bg-surface px-4 py-3 text-left text-sm shadow-sm" onClick={() => dismiss(alert.id)}>
          <span className="font-medium">{L("Pengingat", "Reminder")}</span>
          <span className="mt-1 block text-muted">{alert.payload}</span>
        </button>
      ))}
      {dues.map((item) => (
        <p key={item.wallet.id} className="rounded-[1.4rem] bg-surface px-4 py-3 text-sm shadow-sm">
          {item.wallet.name} · {L("jatuh tempo", "due")} {formatDayMonth(item.due, locale)}
        </p>
      ))}
      {ledger.meta.demo ? (
        <p className="text-sm text-muted">
          {L("Ini data contoh. ", "This is sample data. ")}
          <Link to="/settings" className="font-medium text-accent">{L("Mulai dari nol", "Start fresh")}</Link>
        </p>
      ) : null}

      <PhoneFolderCard />
    </div>
  );
}

function CardFace({ card, dark, children }: { card: Card; dark: boolean; children: ReactNode }) {
  const className = cn(
    "snap-card flex h-44 flex-col rounded-[1.6rem] p-5 shadow-[0_18px_36px_-24px_rgba(54,56,76,0.8)]",
    dark ? "bg-ink text-bg" : "bg-accent text-accent-fg",
  );
  if (card.kind === "all") {
    return (
      <Link to="/wallets" className={className}>
        {children}
      </Link>
    );
  }
  return (
    <Link to="/wallets/$walletId" params={{ walletId: card.walletId }} className={className}>
      {children}
    </Link>
  );
}

function Shortcut({
  to,
  icon: Icon,
  label,
}: {
  to: "/wallets" | "/budget" | "/report";
  icon: typeof Plus;
  label: string;
}) {
  return (
    <Link to={to} className="flex flex-col items-center gap-2">
      <span className="flex size-14 items-center justify-center rounded-2xl bg-surface text-ink shadow-sm">
        <Icon className="size-5" strokeWidth={1.75} />
      </span>
      <span className="text-center text-[11px] leading-tight text-muted">{label}</span>
    </Link>
  );
}
