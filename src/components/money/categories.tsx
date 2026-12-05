import { Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { isCategoryActive } from "@/lib/money/select";
import { useMoney } from "@/lib/money/store";
import type { CategoryType } from "@/lib/money/types";
import { Button, FieldLabel, Glyph, IconPicker, PageHead, TextInput, useLang } from "./chrome";

export function CategoriesScreen() {
  const L = useLang();
  const ledger = useMoney();
  const addCategory = useMoney((state) => state.addCategory);
  const updateCategory = useMoney((state) => state.updateCategory);
  const setCategoryActive = useMoney((state) => state.setCategoryActive);
  const mergeCategories = useMoney((state) => state.mergeCategories);
  const [tab, setTab] = useState<CategoryType>("expense");
  const [query, setQuery] = useState("");
  const [name, setName] = useState("");
  const [icon, setIcon] = useState("utensils");
  const [parentId, setParentId] = useState<string>("");
  const [editing, setEditing] = useState<string | null>(null);
  const [sourceId, setSourceId] = useState("");
  const [targetId, setTargetId] = useState("");
  const [message, setMessage] = useState("");
  const [walletId, setWalletId] = useState(ledger.wallets.find((wallet) => !wallet.archived)?.id ?? "");

  const rows = useMemo(() => {
    const list = ledger.categories.filter((category) => category.type === tab);
    const q = query.trim().toLowerCase();
    return list.filter((category) => !q || category.name.toLowerCase().includes(q));
  }, [ledger.categories, tab, query]);

  const parents = rows.filter((category) => !category.parentId && !category.isSystem);

  const save = () => {
    if (editing) {
      const result = updateCategory(editing, { name, icon, parentId: parentId || null });
      setMessage(result.ok ? L("Kategori diperbarui.", "Category updated.") : result.message);
      if (result.ok) setEditing(null);
      return;
    }
    const result = addCategory({ name, icon, type: tab, parentId: parentId || null });
    setMessage(result.ok ? L("Kategori dibuat dan aktif di semua dompet.", "Category created and active on every wallet.") : result.message);
    if (result.ok) setName("");
  };

  const source = ledger.categories.find((category) => category.id === sourceId);
  const affected = source
    ? ledger.transactions.filter((tx) => tx.deletedAt == null && tx.categoryId === source.id)
    : [];
  const walletHits = new Set(affected.map((tx) => tx.walletId)).size;

  return (
    <div className="px-4 pt-5 pb-8">
      <PageHead title={L("Kategori", "Categories")} back={<Link to="/" className="text-sm text-accent">{L("Beranda", "Home")}</Link>} />
      <div className="grid grid-cols-3 gap-2">
        {(
          [
            ["expense", L("Keluar", "Out")],
            ["income", L("Masuk", "In")],
            ["debt_loan", L("Utang", "Debt")],
          ] as const
        ).map(([value, label]) => (
          <button key={value} type="button" className={`min-h-12 rounded-full text-sm ${tab === value ? "bg-accent text-accent-fg" : "bg-soft"}`} onClick={() => setTab(value)}>
            {label}
          </button>
        ))}
      </div>
      <TextInput className="mt-3" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={L("Cari nama", "Search name")} />

      <div className="mt-4 rounded-3xl bg-surface p-4">
        <p className="text-sm font-medium">{editing ? L("Ubah kategori", "Edit category") : L("Tambah kategori lain", "Add another category")}</p>
        <p className="mt-1 text-sm text-muted">
          {L("Nama bebas, di luar daftar bawaan. Aktif di semua dompet.", "Any name, outside the built-in list. Active on every wallet.")}
        </p>
        <label className="mt-3 block">
          <FieldLabel>{L("Nama", "Name")}</FieldLabel>
          <TextInput value={name} onChange={(event) => setName(event.target.value)} placeholder={L("Misalnya Kos, Hewan, Hobi", "For example Rent, Pets, Hobby")} />
        </label>
        <div className="mt-3">
          <IconPicker value={icon} onChange={setIcon} />
        </div>
        <label className="mt-3 block">
          <FieldLabel>{L("Induk (opsional)", "Parent (optional)")}</FieldLabel>
          <select className="min-h-12 w-full rounded-2xl border border-line bg-bg px-3" value={parentId} onChange={(event) => setParentId(event.target.value)}>
            <option value="">{L("Tanpa induk", "No parent")}</option>
            {parents.filter((category) => category.id !== editing).map((category) => (
              <option key={category.id} value={category.id}>{category.name}</option>
            ))}
          </select>
        </label>
        <Button className="mt-3" onClick={save}>{L("Simpan", "Save")}</Button>
      </div>

      <label className="mt-4 block">
        <FieldLabel>{L("Aktif per dompet", "Active per wallet")}</FieldLabel>
        <select className="min-h-12 w-full rounded-2xl border border-line bg-surface px-3" value={walletId} onChange={(event) => setWalletId(event.target.value)}>
          {ledger.wallets.filter((wallet) => !wallet.archived).map((wallet) => (
            <option key={wallet.id} value={wallet.id}>{wallet.name}</option>
          ))}
        </select>
      </label>

      <ul className="mt-3 flex flex-col gap-2">
        {rows.map((category) => (
          <li key={category.id} className="rounded-2xl bg-surface px-3 py-3">
            <div className="flex items-center gap-3">
              <span className="flex size-10 items-center justify-center rounded-full bg-soft">
                <Glyph name={category.icon} className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{category.parentId ? `– ${category.name}` : category.name}</span>
                {category.isSystem ? <span className="text-xs text-muted">{L("Sistem", "System")}</span> : null}
              </span>
              {!category.isSystem ? (
                <button
                  type="button"
                  className="min-h-12 text-sm text-accent"
                  onClick={() => {
                    setEditing(category.id);
                    setName(category.name);
                    setIcon(category.icon);
                    setParentId(category.parentId ?? "");
                  }}
                >
                  {L("Ubah", "Edit")}
                </button>
              ) : null}
            </div>
            <label className="mt-2 flex min-h-11 items-center gap-2 text-sm text-muted">
              <input
                type="checkbox"
                checked={isCategoryActive(ledger, walletId, category.id)}
                onChange={(event) => setCategoryActive(walletId, category.id, event.target.checked)}
              />
              {L("Aktif di dompet ini", "Active on this wallet")}
            </label>
          </li>
        ))}
      </ul>

      <div className="mt-6 rounded-3xl border border-line p-4">
        <h2 className="font-medium">{L("Gabung kategori", "Merge categories")}</h2>
        <p className="mt-1 text-sm text-muted">
          {L("Tidak bisa dibatalkan. Transaksi dan anak pindah ke target. Aturan berulang sumber dimatikan.", "This cannot be undone. Transactions and children move. Recurring rules on the source are turned off.")}
        </p>
        <label className="mt-3 block">
          <FieldLabel>{L("Sumber", "Source")}</FieldLabel>
          <select className="min-h-12 w-full rounded-2xl border border-line bg-surface px-3" value={sourceId} onChange={(event) => setSourceId(event.target.value)}>
            <option value="">{L("Pilih", "Choose")}</option>
            {ledger.categories.filter((category) => !category.isSystem && category.type === tab).map((category) => (
              <option key={category.id} value={category.id}>{category.name}</option>
            ))}
          </select>
        </label>
        <label className="mt-3 block">
          <FieldLabel>{L("Target", "Target")}</FieldLabel>
          <select className="min-h-12 w-full rounded-2xl border border-line bg-surface px-3" value={targetId} onChange={(event) => setTargetId(event.target.value)}>
            <option value="">{L("Pilih", "Choose")}</option>
            {ledger.categories.filter((category) => !category.isSystem && category.type === tab && category.id !== sourceId).map((category) => (
              <option key={category.id} value={category.id}>{category.name}</option>
            ))}
          </select>
        </label>
        {sourceId && targetId ? (
          <p className="mt-3 text-sm">
            {affected.length} {L("transaksi", "transactions")} · {walletHits} {L("dompet", "wallets")}
          </p>
        ) : null}
        <Button
          className="mt-3"
          variant="danger"
          onClick={() => {
            if (!sourceId || !targetId) return;
            const ok = window.confirm(L("Gabung sekarang? Ini tidak bisa dibatalkan.", "Merge now? This cannot be undone."));
            if (!ok) return;
            const result = mergeCategories(sourceId, targetId);
            setMessage(result.ok ? L("Kategori digabung.", "Categories merged.") : result.message);
            if (result.ok) {
              setSourceId("");
              setTargetId("");
            }
          }}
        >
          {L("Gabung, tidak bisa batal", "Merge, no undo")}
        </Button>
        {message ? <p className="mt-2 text-sm text-muted">{message}</p> : null}
      </div>
    </div>
  );
}
