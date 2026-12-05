import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { CAT } from "@/lib/money/catalog";
import { formatPlain } from "@/lib/money/format";
import { todayISO } from "@/lib/money/period";
import { deleteReceiptBlobs, writeReceiptBlobs, type StoredPhoto } from "@/lib/money/receipt-store";
import type { ReceiptGuess } from "@/lib/money/receipt";
import { isCategoryActive } from "@/lib/money/select";
import { useMoney, type EntryKind } from "@/lib/money/store";
import type { Category } from "@/lib/money/types";
import { Button, FieldLabel, Glyph, IconPicker, PageHead, TextInput, useLang } from "./chrome";
import { ReceiptField } from "./receipt-field";

const HIDDEN = new Set<string>([CAT.expTransfer, CAT.incTransfer]);

function kindOf(direction: string, categoryType?: string): EntryKind {
  if (direction === "transfer") return "transfer";
  if (categoryType === "debt_loan") return "debt";
  if (direction === "in") return "income";
  return "expense";
}

export function ComposerScreen() {
  const L = useLang();
  const navigate = useNavigate();
  const searchStr = useRouterState({ select: (state) => state.location.searchStr });
  const editId = new URLSearchParams(searchStr).get("edit");
  const ledger = useMoney();
  const saveEntry = useMoney((state) => state.saveEntry);
  const addCategory = useMoney((state) => state.addCategory);
  const deleteTransaction = useMoney((state) => state.deleteTransaction);
  const existing = ledger.transactions.find((tx) => tx.id === editId && !tx.deletedAt) ?? null;
  const wallets = ledger.wallets.filter((wallet) => !wallet.archived);

  const [raw, setRaw] = useState(existing ? String(existing.amount) : "");
  const [kind, setKind] = useState<EntryKind>(
    existing ? kindOf(existing.direction, ledger.categories.find((category) => category.id === existing.categoryId)?.type) : "expense",
  );
  const [walletId, setWalletId] = useState(existing?.walletId || ledger.meta.lastWalletId || wallets[0]?.id || "");
  const [destId, setDestId] = useState(existing?.destinationWalletId || wallets.find((wallet) => wallet.id !== walletId)?.id || "");
  const [categoryId, setCategoryId] = useState(existing?.categoryId || ledger.meta.lastCategoryId || CAT.food);
  const [date, setDate] = useState(existing?.date || todayISO());
  const [note, setNote] = useState(existing?.note || "");
  const [exclude, setExclude] = useState(existing?.excludeFromReport || false);
  const [split, setSplit] = useState(false);
  const [parts, setParts] = useState<{ categoryId: string; amount: string }[]>([
    { categoryId: CAT.food, amount: "" },
    { categoryId: CAT.transport, amount: "" },
  ]);
  const [error, setError] = useState("");
  const [draftOpen, setDraftOpen] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [draftIcon, setDraftIcon] = useState("circle-ellipsis");
  const [drafts, setDrafts] = useState<StoredPhoto[]>([]);
  const [busy, setBusy] = useState(false);

  const amount = Number(raw || "0");
  const typeFilter = kind === "income" ? "income" : kind === "debt" ? "debt_loan" : "expense";
  const categories = useMemo(() => {
    return ledger.categories.filter((category) => {
      if (category.type !== typeFilter || HIDDEN.has(category.id)) return false;
      if (category.isSystem && category.id.endsWith("interest")) return true;
      return isCategoryActive(ledger, walletId, category.id) || category.isSystem;
    });
  }, [ledger, typeFilter, walletId]);

  const grouped = useMemo(() => {
    const parents = categories.filter((category) => !category.parentId);
    const rows: Category[] = [];
    for (const parent of parents) {
      rows.push(parent);
      rows.push(...categories.filter((category) => category.parentId === parent.id));
    }
    for (const category of categories) {
      if (!rows.includes(category)) rows.push(category);
    }
    return rows;
  }, [categories]);

  const push = (key: string) => {
    setRaw((prev) => {
      if (key === "⌫") return prev.slice(0, -1);
      const extra = key === "000" ? "000" : key;
      const next = `${prev}${extra}`.replace(/^0+(?=\d)/, "");
      return next.length > 12 ? prev : next;
    });
  };

  const createCategory = () => {
    const type = kind === "income" ? "income" : kind === "debt" ? "debt_loan" : "expense";
    const result = addCategory({ name: draftName, icon: draftIcon, type, parentId: null });
    if (!result.ok) {
      setError(result.message);
      return;
    }
    if (result.id) setCategoryId(result.id);
    setDraftName("");
    setDraftOpen(false);
    setError("");
  };

  const applyGuess = (guess: ReceiptGuess) => {
    if (guess.amount) setRaw(String(guess.amount));
    if (guess.date) setDate(guess.date);
    if (guess.merchant) setNote((prev) => (prev.trim() ? prev : guess.merchant ?? prev));
    setError("");
  };

  const save = () => {
    if (busy) return;
    const receiptIds = drafts.map((photo) => photo.id);
    const result = saveEntry(
      {
        amount,
        kind,
        walletId,
        destinationWalletId: destId,
        categoryId: grouped.some((category) => category.id === categoryId) ? categoryId : grouped[0]?.id,
        date,
        note,
        excludeFromReport: exclude,
        receiptIds,
        parts: split
          ? parts.map((part) => ({ categoryId: part.categoryId, amount: Number(part.amount || "0") }))
          : undefined,
      },
      existing?.id,
    );
    if (!result.ok) {
      setError(result.message);
      return;
    }
    const previous = existing?.receiptIds ?? [];
    const removed = previous.filter((id) => !receiptIds.includes(id));
    setBusy(true);
    void writeReceiptBlobs(drafts)
      .then(() => deleteReceiptBlobs(removed))
      .then(() => navigate({ to: "/" }))
      .catch(() => {
        setBusy(false);
        setError(L("Catatan tersimpan, tetapi fotonya gagal. Tekan simpan lagi.", "The entry was saved, but the photo was not. Tap save again."));
      });
  };

  return (
    <div className="px-4 pt-5 pb-8">
      <PageHead title={existing ? L("Ubah catatan", "Edit entry") : L("Catat", "Add")} />
      <p className="text-center text-xs font-medium text-muted">{L("Nominal", "Amount")}</p>
      <p className="text-center font-display text-5xl tabular-nums tracking-tight">
        Rp {formatPlain(amount, ledger.profile.locale)}
      </p>
      <div className="mt-4 grid grid-cols-4 gap-2">
        {(
          [
            ["expense", L("Pengeluaran", "Expense")],
            ["income", L("Pemasukan", "Income")],
            ["transfer", L("Pindah", "Move")],
            ["debt", L("Utang", "Debt")],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={`min-h-12 rounded-full text-sm ${kind === value ? "bg-accent text-accent-fg" : "bg-soft text-ink"}`}
            onClick={() => setKind(value)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "000", "0", "⌫"].map((key) => (
          <button key={key} type="button" className="min-h-14 rounded-2xl bg-surface text-xl font-medium" onClick={() => push(key)}>
            {key}
          </button>
        ))}
      </div>

      <div className="mt-4 flex flex-col gap-3">
        <label>
          <FieldLabel>{L("Dompet", "Wallet")}</FieldLabel>
          <select className="min-h-12 w-full rounded-2xl border border-line bg-surface px-3" value={walletId} onChange={(event) => setWalletId(event.target.value)}>
            {wallets.map((wallet) => (
              <option key={wallet.id} value={wallet.id}>{wallet.name}</option>
            ))}
          </select>
        </label>
        {kind === "transfer" ? (
          <label>
            <FieldLabel>{L("Ke dompet", "To wallet")}</FieldLabel>
            <select className="min-h-12 w-full rounded-2xl border border-line bg-surface px-3" value={destId} onChange={(event) => setDestId(event.target.value)}>
              {wallets.filter((wallet) => wallet.id !== walletId).map((wallet) => (
                <option key={wallet.id} value={wallet.id}>{wallet.name}</option>
              ))}
            </select>
          </label>
        ) : (
          <div>
            <FieldLabel>{L("Kategori", "Category")}</FieldLabel>
            <select className="min-h-12 w-full rounded-2xl border border-line bg-surface px-3" value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
              {grouped.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.parentId ? `– ${category.name}` : category.name}
                </option>
              ))}
            </select>
            <button type="button" className="mt-2 min-h-11 text-sm text-accent" onClick={() => setDraftOpen((open) => !open)}>
              {draftOpen ? L("Tutup formulir kategori", "Close category form") : L("Tambah kategori lain", "Add another category")}
            </button>
            {draftOpen ? (
              <div className="mt-2 rounded-3xl border border-line bg-bg p-3">
                <TextInput
                  value={draftName}
                  onChange={(event) => setDraftName(event.target.value)}
                  placeholder={L("Nama kategori, misalnya Kos", "Category name, for example Rent")}
                />
                <div className="mt-3">
                  <IconPicker value={draftIcon} onChange={setDraftIcon} />
                </div>
                <Button className="mt-3" onClick={createCategory}>
                  {L("Simpan kategori", "Save category")}
                </Button>
              </div>
            ) : null}
          </div>
        )}
        <label>
          <FieldLabel>{L("Tanggal", "Date")}</FieldLabel>
          <TextInput type="date" value={date} onChange={(event) => setDate(event.target.value)} />
        </label>
        <label>
          <FieldLabel>{L("Catatan", "Note")}</FieldLabel>
          <TextInput value={note} onChange={(event) => setNote(event.target.value)} placeholder={L("Opsional", "Optional")} />
        </label>
        <ReceiptField savedIds={existing?.receiptIds} onDrafts={setDrafts} onApply={applyGuess} />
        <label className="flex min-h-12 items-center gap-3 text-sm">
          <input type="checkbox" checked={exclude} onChange={(event) => setExclude(event.target.checked)} />
          {L("Kecualikan dari laporan", "Exclude from reports")}
        </label>
        {kind === "expense" && !existing ? (
          <label className="flex min-h-12 items-center gap-3 text-sm">
            <input type="checkbox" checked={split} onChange={(event) => setSplit(event.target.checked)} />
            {L("Pecah ke beberapa kategori", "Split across categories")}
          </label>
        ) : null}
        {split ? (
          <div className="flex flex-col gap-2">
            {parts.map((part, index) => (
              <div key={index} className="grid grid-cols-2 gap-2">
                <select
                  className="min-h-12 rounded-2xl border border-line bg-surface px-3 text-sm"
                  value={part.categoryId}
                  onChange={(event) =>
                    setParts((prev) => prev.map((item, itemIndex) => (itemIndex === index ? { ...item, categoryId: event.target.value } : item)))
                  }
                >
                  {grouped.map((category) => (
                    <option key={category.id} value={category.id}>{category.name}</option>
                  ))}
                </select>
                <TextInput
                  inputMode="numeric"
                  value={part.amount}
                  placeholder="0"
                  onChange={(event) =>
                    setParts((prev) => prev.map((item, itemIndex) => (itemIndex === index ? { ...item, amount: event.target.value.replace(/\D/g, "") } : item)))
                  }
                />
              </div>
            ))}
            <button
              type="button"
              className="min-h-12 text-sm text-accent"
              onClick={() => setParts((prev) => [...prev, { categoryId: CAT.shop, amount: "" }])}
            >
              {L("Tambah pecahan", "Add part")}
            </button>
          </div>
        ) : null}
      </div>
      {error ? <p className="mt-3 text-sm text-expense">{error}</p> : null}
      <Button className="mt-4 w-full" disabled={busy} onClick={save}>
        {busy ? L("Menyimpan…", "Saving…") : L("Simpan", "Save")}
      </Button>
      {existing ? (
        <Button
          variant="ghost"
          className="mt-2 w-full text-expense"
          onClick={() => {
            void deleteReceiptBlobs(existing.receiptIds ?? []).finally(() => {
              deleteTransaction(existing.id);
              void navigate({ to: "/tx" });
            });
          }}
        >
          {L("Hapus", "Delete")}
        </Button>
      ) : null}
      <p className="mt-3 flex items-center justify-center gap-2 text-xs text-muted">
        <Glyph name="wallet" className="size-3.5" />
        {L("Transfer tidak dihitung sebagai pemasukan atau pengeluaran.", "Transfers are not income or expense.")}
      </p>
    </div>
  );
}
