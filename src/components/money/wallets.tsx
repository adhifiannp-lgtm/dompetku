import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { balanceOf } from "@/lib/money/select";
import { useMoney } from "@/lib/money/store";
import type { WalletType } from "@/lib/money/types";
import { Button, FieldLabel, Glyph, Money, PageHead, TextInput, useLang } from "./chrome";

const TYPES: WalletType[] = ["cash", "bank", "ewallet", "goal", "credit", "other"];
const ICONS = ["wallet", "landmark", "smartphone", "target", "credit-card", "banknote"];

export function WalletsScreen() {
  const L = useLang();
  const ledger = useMoney();
  const moveWallet = useMoney((state) => state.moveWallet);
  const wallets = ledger.wallets.filter((wallet) => !wallet.archived).sort((a, b) => a.sortOrder - b.sortOrder);
  const label = (type: WalletType) =>
    ({
      cash: L("Tunai", "Cash"),
      bank: L("Bank", "Bank"),
      ewallet: L("Dompet digital", "E-wallet"),
      goal: L("Target", "Goal"),
      credit: L("Kredit", "Credit"),
      other: L("Lainnya", "Other"),
    })[type];
  return (
    <div className="px-4 pt-5 pb-8">
      <PageHead
        title={L("Dompet", "Wallets")}
        back={<Link to="/" className="text-sm text-accent">{L("Beranda", "Home")}</Link>}
        action={<Link to="/wallets/$walletId" params={{ walletId: "new" }} className="text-sm font-medium text-accent">{L("Tambah", "Add")}</Link>}
      />
      <ul className="flex flex-col gap-2">
        {wallets.map((wallet, index) => (
          <li key={wallet.id} className="flex items-center gap-2 rounded-3xl bg-surface p-3">
            <Link to="/wallets/$walletId" params={{ walletId: wallet.id }} className="flex min-w-0 flex-1 items-center gap-3">
              <span className="flex size-11 items-center justify-center rounded-full bg-soft">
                <Glyph name={wallet.icon} className="size-5" />
              </span>
              <span className="min-w-0">
                <span className="block truncate font-medium">{wallet.name}</span>
                <span className="text-xs text-muted">{label(wallet.type)}{wallet.includeInTotal ? "" : ` · ${L("di luar total", "outside total")}`}</span>
              </span>
            </Link>
            <Money amount={balanceOf(ledger, wallet)} className="text-base" />
            <div className="flex flex-col">
              <button type="button" className="min-h-8 px-2 text-xs text-muted" disabled={index === 0} onClick={() => moveWallet(wallet.id, -1)}>{L("Naik", "Up")}</button>
              <button type="button" className="min-h-8 px-2 text-xs text-muted" disabled={index === wallets.length - 1} onClick={() => moveWallet(wallet.id, 1)}>{L("Turun", "Down")}</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function WalletForm({ walletId }: { walletId: string }) {
  const L = useLang();
  const ledger = useMoney();
  const addWallet = useMoney((state) => state.addWallet);
  const updateWallet = useMoney((state) => state.updateWallet);
  const existing = ledger.wallets.find((wallet) => wallet.id === walletId);
  const [name, setName] = useState(existing?.name ?? "");
  const [type, setType] = useState<WalletType>(existing?.type ?? "cash");
  const [icon, setIcon] = useState(existing?.icon ?? "wallet");
  const [opening, setOpening] = useState(String(existing?.openingBalance ?? 0));
  const [include, setInclude] = useState(existing?.includeInTotal ?? true);
  const [limit, setLimit] = useState(String(existing?.creditLimit ?? ""));
  const [due, setDue] = useState(String(existing?.dueDay ?? ""));
  const [goal, setGoal] = useState(String(existing?.goalAmount ?? ""));
  const [deadline, setDeadline] = useState(existing?.goalDeadline ?? "");
  const [message, setMessage] = useState("");
  const navigate = useNavigate();
  const typeLabel = (item: WalletType) =>
    ({
      cash: L("Tunai", "Cash"),
      bank: L("Bank", "Bank"),
      ewallet: L("Dompet digital", "E-wallet"),
      goal: L("Target", "Goal"),
      credit: L("Kredit", "Credit"),
      other: L("Lainnya", "Other"),
    })[item];

  const save = () => {
    if (!name.trim()) {
      setMessage(L("Nama dompet wajib diisi.", "Wallet name is required."));
      return;
    }
    const patch = {
      name: name.trim(),
      icon,
      type,
      includeInTotal: include,
      openingBalance: Math.round(Number(opening) || 0),
      creditLimit: type === "credit" ? Math.round(Number(limit) || 0) : null,
      dueDay: type === "credit" && due ? Math.min(28, Math.max(1, Number(due))) : null,
      goalAmount: type === "goal" ? Math.round(Number(goal) || 0) : null,
      goalDeadline: type === "goal" ? deadline || null : null,
    };
    if (existing) updateWallet(existing.id, patch);
    else addWallet(patch);
    void navigate({ to: "/wallets" });
  };

  return (
    <div className="px-4 pt-5 pb-8">
      <PageHead title={existing ? existing.name : L("Dompet baru", "New wallet")} back={<Link to="/wallets" className="text-sm text-accent">{L("Kembali", "Back")}</Link>} />
      <div className="flex flex-col gap-3">
        <label>
          <FieldLabel>{L("Nama", "Name")}</FieldLabel>
          <TextInput value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <label>
          <FieldLabel>{L("Jenis", "Type")}</FieldLabel>
          <select className="min-h-12 w-full rounded-2xl border border-line bg-surface px-3" value={type} onChange={(event) => setType(event.target.value as WalletType)}>
            {TYPES.map((item) => (
              <option key={item} value={item}>{typeLabel(item)}</option>
            ))}
          </select>
        </label>
        <div className="flex gap-2">
          {ICONS.map((item) => (
            <button key={item} type="button" className={`flex size-12 items-center justify-center rounded-2xl ${icon === item ? "bg-accent text-accent-fg" : "bg-surface"}`} onClick={() => setIcon(item)}>
              <Glyph name={item} className="size-5" />
            </button>
          ))}
        </div>
        <label>
          <FieldLabel>{L("Saldo awal", "Opening balance")}</FieldLabel>
          <TextInput inputMode="numeric" value={opening} onChange={(event) => setOpening(event.target.value.replace(/[^\d-]/g, ""))} />
        </label>
        <label className="flex min-h-12 items-center gap-3 text-sm">
          <input type="checkbox" checked={include} onChange={(event) => setInclude(event.target.checked)} />
          {L("Masukkan ke total", "Include in total")}
        </label>
        {type === "credit" ? (
          <>
            <label>
              <FieldLabel>{L("Limit kredit", "Credit limit")}</FieldLabel>
              <TextInput inputMode="numeric" value={limit} onChange={(event) => setLimit(event.target.value.replace(/\D/g, ""))} />
            </label>
            <label>
              <FieldLabel>{L("Tanggal jatuh tempo (1–28)", "Due day (1–28)")}</FieldLabel>
              <TextInput inputMode="numeric" value={due} onChange={(event) => setDue(event.target.value.replace(/\D/g, ""))} />
            </label>
          </>
        ) : null}
        {type === "goal" ? (
          <>
            <label>
              <FieldLabel>{L("Target", "Goal amount")}</FieldLabel>
              <TextInput inputMode="numeric" value={goal} onChange={(event) => setGoal(event.target.value.replace(/\D/g, ""))} />
            </label>
            <label>
              <FieldLabel>{L("Tenggat", "Deadline")}</FieldLabel>
              <TextInput type="date" value={deadline} onChange={(event) => setDeadline(event.target.value)} />
            </label>
          </>
        ) : null}
        {existing ? (
          <label className="flex min-h-12 items-center gap-3 text-sm">
            <input type="checkbox" checked={existing.archived} onChange={(event) => updateWallet(existing.id, { archived: event.target.checked })} />
            {L("Arsipkan", "Archive")}
          </label>
        ) : null}
        {message ? <p className="text-sm text-muted">{message}</p> : null}
        <Button onClick={save}>{L("Simpan", "Save")}</Button>
      </div>
      {existing ? (
        <div className="mt-4 rounded-3xl bg-surface p-4 text-sm text-muted">
          <p>{L("Saldo sekarang", "Current balance")}</p>
          <Money amount={balanceOf(ledger, existing)} className="mt-1 block text-2xl" />
          {existing.type === "credit" && existing.creditLimit != null ? (
            <p className="mt-2">{L("Sisa limit", "Available credit")}: {existing.creditLimit + balanceOf(ledger, existing)}</p>
          ) : null}
          {existing.type === "goal" && existing.goalAmount ? (
            <p className="mt-2">
              {L("Terkumpul", "Saved")} {Math.round((balanceOf(ledger, existing) / existing.goalAmount) * 100)}% · {L("sisa", "left")} {Math.max(0, existing.goalAmount - balanceOf(ledger, existing))}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
