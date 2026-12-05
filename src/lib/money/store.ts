import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { CAT } from "./catalog.ts";
import { uid } from "./format.ts";
import { addDays, addMonthsClamped, daysUntil, nextDueDate, todayISO } from "./period.ts";
import { cleanReceiptIds } from "./receipt.ts";
import { budgetPace } from "./rules.ts";
import { buildDemo, freshLedger, seedCategories } from "./seed.ts";
import { isCategoryActive, linkKey } from "./select.ts";
import type {
  AlertLog,
  Budget,
  Category,
  CategoryType,
  Direction,
  Frequency,
  Ledger,
  RecurringRule,
  Transaction,
  Wallet,
  WalletType,
} from "./types.ts";

export type EntryKind = "expense" | "income" | "transfer" | "debt";

export type EntryInput = {
  amount: number;
  kind: EntryKind;
  walletId: string;
  destinationWalletId?: string;
  categoryId?: string;
  date: string;
  note: string;
  excludeFromReport: boolean;
  parts?: { categoryId: string; amount: number }[];
  receiptIds?: string[];
};

type Result = { ok: true; id?: string } | { ok: false; message: string };

export type MoneyState = Ledger & {
  hydrated: boolean;
  markHydrated: () => void;
  evaluateAlerts: () => void;
  setProfile: (patch: Partial<Ledger["profile"]>) => void;
  completeOnboarding: (name: string, firstDay: number) => void;
  loadDemo: () => void;
  startFresh: () => void;
  addWallet: (input: Omit<Wallet, "id" | "sortOrder" | "archived" | "createdAt">) => void;
  updateWallet: (id: string, patch: Partial<Wallet>) => void;
  moveWallet: (id: string, direction: -1 | 1) => void;
  addCategory: (input: { name: string; icon: string; type: CategoryType; parentId: string | null }) => Result;
  updateCategory: (id: string, patch: { name?: string; icon?: string; parentId?: string | null }) => Result;
  setCategoryActive: (walletId: string, categoryId: string, active: boolean) => void;
  mergeCategories: (sourceId: string, targetId: string) => Result;
  saveEntry: (input: EntryInput, editingId?: string | null) => Result;
  deleteTransaction: (id: string) => void;
  addBudget: (input: Omit<Budget, "id" | "isFinished" | "createdAt" | "name"> & { name?: string }) => void;
  updateBudget: (id: string, patch: Partial<Budget>) => Result;
  finishBudget: (id: string) => void;
  deleteBudget: (id: string) => void;
  raiseAllCategories: (id: string, amount: number) => void;
  addRule: (input: Omit<RecurringRule, "id" | "isActive">) => void;
  setRuleActive: (id: string, active: boolean) => void;
  confirmRule: (id: string) => void;
  skipRule: (id: string) => void;
  deleteRule: (id: string) => void;
  dismissAlert: (id: string) => void;
  setPin: (pin: string) => Promise<void>;
  clearPin: () => void;
  checkPin: (pin: string) => Promise<boolean>;
  importTransactions: (rows: Transaction[]) => number;
  replaceLedger: (ledger: Ledger) => void;
};

function nowIso(): string {
  return new Date().toISOString();
}

function blankTx(partial: Transaction): Transaction {
  return partial;
}

function withReceipts(tx: Transaction, ids: string[] | undefined, attach: boolean): Transaction {
  if (!attach) return tx;
  const receiptIds = cleanReceiptIds(ids);
  if (!receiptIds.length) {
    if (!tx.receiptIds?.length) return tx;
    const next = { ...tx };
    delete next.receiptIds;
    return next;
  }
  return { ...tx, receiptIds };
}

function advanceDate(date: string, frequency: Frequency, interval: number): string {
  const step = Math.max(1, interval);
  if (frequency === "daily") return addDays(date, step);
  if (frequency === "weekly") return addDays(date, 7 * step);
  if (frequency === "yearly") return addMonthsClamped(date, 12 * step);
  return addMonthsClamped(date, step);
}

function debtDirection(categoryId: string): Direction {
  if (categoryId === CAT.debt || categoryId === CAT.collection) return "in";
  return "out";
}

export function syncAlerts(ledger: Ledger, today: string): AlertLog[] {
  const alerts = [...ledger.alerts];
  const has = (refKey: string) => alerts.some((alert) => alert.refKey === refKey);
  const push = (type: AlertLog["type"], refKey: string, payload: string) => {
    if (has(refKey)) return;
    alerts.unshift({
      id: uid("al"),
      type,
      sentAt: nowIso(),
      payload,
      refKey,
      read: false,
    });
  };

  for (const budget of ledger.budgets) {
    if (budget.isFinished || budget.id.startsWith("other:")) continue;
    const pace = budgetPace({
      budget,
      transactions: ledger.transactions,
      categories: ledger.categories,
      today,
    });
    if (budget.amount > 0 && pace.spent >= budget.amount) {
      push("budget_100", `b100:${budget.id}:${budget.startDate}`, `${budget.name} sudah melewati anggaran.`);
    } else if (budget.amount > 0 && pace.spent * 100 >= budget.amount * 75) {
      push("budget_75", `b75:${budget.id}:${budget.startDate}`, `${budget.name} sudah terpakai 75% atau lebih.`);
    }
  }

  for (const wallet of ledger.wallets) {
    if (wallet.archived || wallet.type !== "credit" || wallet.dueDay == null) continue;
    const due = nextDueDate(today, wallet.dueDay);
    const left = daysUntil(today, due);
    if (left >= 0 && left <= 5) {
      push("credit_due", `credit:${wallet.id}:${due}`, `${wallet.name} jatuh tempo ${due}.`);
    }
  }

  for (const rule of ledger.rules) {
    if (!rule.isActive) continue;
    const remindFrom = addDays(rule.nextRunAt, -Math.max(0, rule.remindDaysBefore));
    if (today >= remindFrom && today <= rule.nextRunAt) {
      push("bill_due", `bill:${rule.id}:${rule.nextRunAt}`, `${rule.note || "Tagihan"} jatuh tempo ${rule.nextRunAt}.`);
    }
  }
  return alerts;
}

function descendentsOf(categories: Category[], id: string): string[] {
  const ids = [id];
  for (const category of categories) {
    if (category.parentId === id) ids.push(...descendentsOf(categories, category.id));
  }
  return ids;
}

async function hashPin(pin: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${pin}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

const memoryStorage = {
  getItem: () => null,
  setItem: () => undefined,
  removeItem: () => undefined,
};

function ledgerOf(state: MoneyState): Ledger {
  return {
    profile: state.profile,
    wallets: state.wallets,
    categories: state.categories,
    inactiveLinks: state.inactiveLinks,
    transactions: state.transactions,
    budgets: state.budgets,
    rules: state.rules,
    alerts: state.alerts,
    meta: state.meta,
  };
}

export function snapshotLedger(state: MoneyState): Ledger {
  return ledgerOf(state);
}

export const useMoney = create<MoneyState>()(
  persist(
    (set, get) => ({
      ...(() => {
        const opening = freshLedger("Dompetku", 1);
        opening.profile.onboarded = false;
        opening.profile.name = "";
        return opening;
      })(),
      hydrated: false,
      markHydrated: () => {
        const today = todayISO();
        set((state) => ({ hydrated: true, alerts: syncAlerts(ledgerOf(state), today) }));
      },
      evaluateAlerts: () => {
        const today = todayISO();
        set((state) => ({ alerts: syncAlerts(ledgerOf(state), today) }));
      },
      setProfile: (patch) => set((state) => ({ profile: { ...state.profile, ...patch } })),
      completeOnboarding: (name, firstDay) => {
        const ledger = freshLedger(name.trim() || "Dompetku", Math.min(28, Math.max(1, firstDay)));
        set({ ...ledger, hydrated: true });
      },
      loadDemo: () => set({ ...buildDemo(todayISO()), hydrated: true }),
      startFresh: () => {
        const ledger = freshLedger(get().profile.name || "Dompetku", get().profile.firstDayOfMonth);
        ledger.profile = {
          ...get().profile,
          pinEnabled: false,
          pinHash: null,
          pinSalt: null,
          onboarded: false,
        };
        ledger.categories = seedCategories();
        set({ ...ledger, hydrated: true });
      },
      addWallet: (input) =>
        set((state) => {
          const sortOrder = state.wallets.reduce((max, wallet) => Math.max(max, wallet.sortOrder), -1) + 1;
          const wallet: Wallet = {
            ...input,
            id: uid("wal"),
            sortOrder,
            archived: false,
            createdAt: nowIso(),
          };
          return { wallets: [...state.wallets, wallet], meta: { ...state.meta, lastWalletId: wallet.id } };
        }),
      updateWallet: (id, patch) =>
        set((state) => ({
          wallets: state.wallets.map((wallet) => (wallet.id === id ? { ...wallet, ...patch, id } : wallet)),
        })),
      moveWallet: (id, direction) =>
        set((state) => {
          const ordered = state.wallets.filter((wallet) => !wallet.archived).sort((a, b) => a.sortOrder - b.sortOrder);
          const index = ordered.findIndex((wallet) => wallet.id === id);
          const swap = ordered[index + direction];
          if (index < 0 || !swap) return state;
          const order = new Map(ordered.map((wallet, position) => [wallet.id, position]));
          order.set(id, index + direction);
          order.set(swap.id, index);
          return {
            wallets: state.wallets.map((wallet) =>
              order.has(wallet.id) ? { ...wallet, sortOrder: order.get(wallet.id) ?? wallet.sortOrder } : wallet,
            ),
          };
        }),
      addCategory: (input) => {
        const name = input.name.trim();
        const en = get().profile.locale === "en";
        if (!name) return { ok: false, message: en ? "Category name is required." : "Nama kategori wajib diisi." };
        const duplicate = get().categories.find(
          (category) => category.type === input.type && category.name.trim().toLowerCase() === name.toLowerCase(),
        );
        if (duplicate) return { ok: false, message: en ? "That category name already exists." : "Nama kategori sudah ada." };
        const category: Category = {
          id: uid("cat"),
          name,
          icon: input.icon,
          type: input.type,
          parentId: input.parentId,
          isSystem: false,
          createdAt: nowIso(),
        };
        set((state) => ({ categories: [...state.categories, category] }));
        return { ok: true, id: category.id };
      },
      updateCategory: (id, patch) => {
        const current = get().categories.find((category) => category.id === id);
        if (!current) return { ok: false, message: "Kategori tidak ditemukan." };
        if (current.isSystem) return { ok: false, message: "Kategori sistem tidak bisa diubah." };
        if (patch.parentId) {
          const blocked = new Set(descendentsOf(get().categories, id));
          if (blocked.has(patch.parentId)) return { ok: false, message: "Induk tidak boleh anaknya sendiri." };
        }
        set((state) => ({
          categories: state.categories.map((category) =>
            category.id === id
              ? {
                  ...category,
                  name: patch.name?.trim() || category.name,
                  icon: patch.icon ?? category.icon,
                  parentId: patch.parentId === undefined ? category.parentId : patch.parentId,
                }
              : category,
          ),
        }));
        return { ok: true };
      },
      setCategoryActive: (walletId, categoryId, active) =>
        set((state) => {
          const key = linkKey(walletId, categoryId);
          const inactiveLinks = active
            ? state.inactiveLinks.filter((item) => item !== key)
            : state.inactiveLinks.includes(key)
              ? state.inactiveLinks
              : [...state.inactiveLinks, key];
          return { inactiveLinks };
        }),
      mergeCategories: (sourceId, targetId) => {
        const state = get();
        const source = state.categories.find((category) => category.id === sourceId);
        const target = state.categories.find((category) => category.id === targetId);
        if (!source || !target) return { ok: false, message: "Kategori tidak ditemukan." };
        if (source.isSystem || target.isSystem) return { ok: false, message: "Kategori sistem tidak bisa digabung." };
        if (source.id === target.id) return { ok: false, message: "Pilih dua kategori yang berbeda." };
        if (source.type !== target.type) return { ok: false, message: "Tipe kategori harus sama." };
        const childIds = new Set(descendentsOf(state.categories, source.id));
        if (childIds.has(target.id)) return { ok: false, message: "Tidak bisa menggabung ke anaknya sendiri." };
        set((current) => {
          const activeSomewhere = (categoryId: string, walletId: string) =>
            isCategoryActive(current, walletId, categoryId);
          const inactiveLinks = current.inactiveLinks.filter((key) => !key.endsWith(`:${source.id}`));
          for (const wallet of current.wallets) {
            const keep = activeSomewhere(source.id, wallet.id) || activeSomewhere(target.id, wallet.id);
            const key = linkKey(wallet.id, target.id);
            const next = keep ? inactiveLinks.filter((item) => item !== key) : inactiveLinks.includes(key) ? inactiveLinks : [...inactiveLinks, key];
            inactiveLinks.splice(0, inactiveLinks.length, ...next);
          }
          return {
            categories: current.categories
              .filter((category) => category.id !== source.id)
              .map((category) => (category.parentId === source.id ? { ...category, parentId: target.id } : category)),
            transactions: current.transactions.map((tx) =>
              tx.categoryId === source.id ? { ...tx, categoryId: target.id, updatedAt: nowIso() } : tx,
            ),
            budgets: current.budgets.map((budget) => ({
              ...budget,
              categoryIds: [...new Set(budget.categoryIds.map((id) => (id === source.id ? target.id : id)))],
            })),
            rules: current.rules.map((rule) =>
              rule.categoryId === source.id ? { ...rule, isActive: false, categoryId: target.id } : rule,
            ),
            inactiveLinks,
          };
        });
        return { ok: true };
      },
      saveEntry: (input, editingId) => {
        const amount = Math.round(input.amount);
        if (!Number.isFinite(amount) || amount <= 0) return { ok: false, message: "Nominal harus lebih dari nol." };
        const state = get();
        const wallet = state.wallets.find((item) => item.id === input.walletId && !item.archived);
        if (!wallet) return { ok: false, message: "Pilih dompet." };
        const stamp = nowIso();

        if (input.kind === "transfer") {
          const destId = input.destinationWalletId;
          const dest = state.wallets.find((item) => item.id === destId && !item.archived);
          if (!dest || dest.id === wallet.id) return { ok: false, message: "Pilih dompet tujuan yang berbeda." };
          if (editingId) {
            const current = state.transactions.find((tx) => tx.id === editingId);
            const group = current?.transferGroupId;
            if (!group) return { ok: false, message: "Transfer tidak ditemukan." };
            set((prev) => ({
              transactions: prev.transactions.map((tx) => {
                if (tx.transferGroupId !== group || tx.deletedAt) return tx;
                const source = tx.transferLeg === "source";
                const next: Transaction = {
                  ...tx,
                  amount,
                  date: input.date,
                  note: input.note.trim(),
                  excludeFromReport: input.excludeFromReport,
                  walletId: source ? wallet.id : dest.id,
                  destinationWalletId: source ? dest.id : null,
                  updatedAt: stamp,
                };
                return withReceipts(next, input.receiptIds, tx.id === editingId);
              }),
            }));
            return { ok: true, id: editingId };
          }
          const group = uid("tg");
          const sourceId = uid("tx");
          const pair: Transaction[] = [
            blankTx({
              id: sourceId,
              walletId: wallet.id,
              categoryId: CAT.expTransfer,
              amount,
              direction: "transfer",
              date: input.date,
              note: input.note.trim(),
              excludeFromReport: input.excludeFromReport,
              transferGroupId: group,
              destinationWalletId: dest.id,
              transferLeg: "source",
              recurringRuleId: null,
              splitParentId: null,
              splitContainer: false,
              createdAt: stamp,
              updatedAt: stamp,
              deletedAt: null,
            }),
            blankTx({
              id: uid("tx"),
              walletId: dest.id,
              categoryId: CAT.incTransfer,
              amount,
              direction: "transfer",
              date: input.date,
              note: input.note.trim(),
              excludeFromReport: input.excludeFromReport,
              transferGroupId: group,
              destinationWalletId: null,
              transferLeg: "dest",
              recurringRuleId: null,
              splitParentId: null,
              splitContainer: false,
              createdAt: stamp,
              updatedAt: stamp,
              deletedAt: null,
            }),
          ];
          set((prev) => ({
            transactions: [...pair.map((tx) => withReceipts(tx, input.receiptIds, tx.id === sourceId)), ...prev.transactions],
            meta: { ...prev.meta, lastWalletId: wallet.id },
          }));
          get().evaluateAlerts();
          return { ok: true, id: sourceId };
        }

        const parts = (input.parts ?? []).filter((part) => part.amount > 0 && part.categoryId);
        const split = input.kind === "expense" && parts.length > 1;
        if (split) {
          const sum = parts.reduce((total, part) => total + Math.round(part.amount), 0);
          if (sum !== amount) return { ok: false, message: "Jumlah pecahan harus sama dengan nominal." };
        }
        const categoryId =
          input.kind === "debt" ? input.categoryId || CAT.loan : input.categoryId || (input.kind === "income" ? CAT.incUncat : CAT.expUncat);
        const category = state.categories.find((item) => item.id === categoryId);
        if (!category) return { ok: false, message: "Pilih kategori." };
        if (!split && !isCategoryActive(state, wallet.id, category.id) && !category.isSystem) {
          return { ok: false, message: "Kategori tidak aktif di dompet ini." };
        }
        const direction: Direction = input.kind === "income" ? "in" : input.kind === "debt" ? debtDirection(category.id) : "out";

        if (editingId && !split) {
          const current = state.transactions.find((tx) => tx.id === editingId && !tx.deletedAt);
          if (!current) return { ok: false, message: "Transaksi tidak ditemukan." };
          if (current.splitContainer || current.transferGroupId) {
            return { ok: false, message: "Ubah pecahan lewat hapus lalu catat ulang." };
          }
          set((prev) => ({
            transactions: prev.transactions.map((tx) =>
              tx.id === editingId
                ? withReceipts(
                    {
                      ...tx,
                      walletId: wallet.id,
                      categoryId: category.id,
                      amount,
                      direction,
                      date: input.date,
                      note: input.note.trim(),
                      excludeFromReport: input.excludeFromReport,
                      updatedAt: stamp,
                    },
                    input.receiptIds,
                    true,
                  )
                : tx,
            ),
            meta: { ...prev.meta, lastWalletId: wallet.id, lastCategoryId: category.id },
          }));
          get().evaluateAlerts();
          return { ok: true, id: editingId };
        }

        const rows: Transaction[] = [];
        const ownerId = uid("tx");
        if (split) {
          rows.push(
            blankTx({
              id: ownerId,
              walletId: wallet.id,
              categoryId: parts[0]?.categoryId ?? category.id,
              amount,
              direction: "out",
              date: input.date,
              note: input.note.trim(),
              excludeFromReport: input.excludeFromReport,
              transferGroupId: null,
              destinationWalletId: null,
              transferLeg: null,
              recurringRuleId: null,
              splitParentId: null,
              splitContainer: true,
              createdAt: stamp,
              updatedAt: stamp,
              deletedAt: null,
            }),
          );
          for (const part of parts) {
            rows.push(
              blankTx({
                id: uid("tx"),
                walletId: wallet.id,
                categoryId: part.categoryId,
                amount: Math.round(part.amount),
                direction: "out",
                date: input.date,
                note: input.note.trim(),
                excludeFromReport: input.excludeFromReport,
                transferGroupId: null,
                destinationWalletId: null,
                transferLeg: null,
                recurringRuleId: null,
                splitParentId: ownerId,
                splitContainer: false,
                createdAt: stamp,
                updatedAt: stamp,
                deletedAt: null,
              }),
            );
          }
        } else {
          rows.push(
            blankTx({
              id: ownerId,
              walletId: wallet.id,
              categoryId: category.id,
              amount,
              direction,
              date: input.date,
              note: input.note.trim(),
              excludeFromReport: input.excludeFromReport,
              transferGroupId: null,
              destinationWalletId: null,
              transferLeg: null,
              recurringRuleId: null,
              splitParentId: null,
              splitContainer: false,
              createdAt: stamp,
              updatedAt: stamp,
              deletedAt: null,
            }),
          );
        }
        set((prev) => ({
          transactions: [...rows.map((tx) => withReceipts(tx, input.receiptIds, tx.id === ownerId)), ...prev.transactions],
          meta: { ...prev.meta, lastWalletId: wallet.id, lastCategoryId: category.id },
        }));
        get().evaluateAlerts();
        return { ok: true, id: ownerId };
      },
      deleteTransaction: (id) =>
        set((state) => {
          const current = state.transactions.find((tx) => tx.id === id);
          const stamp = nowIso();
          const group = current?.transferGroupId;
          return {
            transactions: state.transactions.map((tx) => {
              const hit =
                tx.id === id ||
                (group && tx.transferGroupId === group) ||
                tx.splitParentId === id ||
                (current?.splitParentId && tx.id === current.splitParentId) ||
                (current?.splitParentId && tx.splitParentId === current.splitParentId);
              return hit ? { ...tx, deletedAt: stamp, updatedAt: stamp } : tx;
            }),
          };
        }),
      addBudget: (input) =>
        set((state) => {
          const budget: Budget = {
            ...input,
            id: uid("bdg"),
            name: input.name?.trim() || "Anggaran",
            isFinished: false,
            createdAt: nowIso(),
          };
          return { budgets: [budget, ...state.budgets] };
        }),
      updateBudget: (id, patch) => {
        const current = get().budgets.find((budget) => budget.id === id);
        if (!current) return { ok: false, message: "Anggaran tidak ditemukan." };
        if (current.isFinished) return { ok: false, message: "Anggaran selesai hanya bisa dihapus." };
        set((state) => ({
          budgets: state.budgets.map((budget) => (budget.id === id ? { ...budget, ...patch, id } : budget)),
        }));
        get().evaluateAlerts();
        return { ok: true };
      },
      finishBudget: (id) =>
        set((state) => ({
          budgets: state.budgets.map((budget) => (budget.id === id ? { ...budget, isFinished: true } : budget)),
        })),
      deleteBudget: (id) => set((state) => ({ budgets: state.budgets.filter((budget) => budget.id !== id) })),
      raiseAllCategories: (id, amount) =>
        set((state) => ({
          budgets: state.budgets.map((budget) => (budget.id === id ? { ...budget, amount } : budget)),
        })),
      addRule: (input) =>
        set((state) => ({
          rules: [{ ...input, id: uid("rule"), isActive: true }, ...state.rules],
        })),
      setRuleActive: (id, active) =>
        set((state) => ({
          rules: state.rules.map((rule) => (rule.id === id ? { ...rule, isActive: active } : rule)),
        })),
      confirmRule: (id) => {
        const rule = get().rules.find((item) => item.id === id && item.isActive);
        if (!rule) return;
        const stamp = nowIso();
        const tx: Transaction = {
          id: uid("tx"),
          walletId: rule.walletId,
          categoryId: rule.categoryId,
          amount: rule.amount,
          direction: rule.direction,
          date: rule.nextRunAt,
          note: rule.note,
          excludeFromReport: false,
          transferGroupId: null,
          destinationWalletId: null,
          transferLeg: null,
          recurringRuleId: rule.id,
          splitParentId: null,
          splitContainer: false,
          createdAt: stamp,
          updatedAt: stamp,
          deletedAt: null,
        };
        const next = advanceDate(rule.nextRunAt, rule.frequency, rule.interval);
        const ended = rule.endDate != null && next > rule.endDate;
        set((state) => ({
          transactions: [tx, ...state.transactions],
          rules: state.rules.map((item) =>
            item.id === id ? { ...item, nextRunAt: next, isActive: ended ? false : item.isActive } : item,
          ),
        }));
        get().evaluateAlerts();
      },
      skipRule: (id) =>
        set((state) => ({
          rules: state.rules.map((rule) => {
            if (rule.id !== id) return rule;
            const next = advanceDate(rule.nextRunAt, rule.frequency, rule.interval);
            const ended = rule.endDate != null && next > rule.endDate;
            return { ...rule, nextRunAt: next, isActive: ended ? false : rule.isActive };
          }),
        })),
      deleteRule: (id) => set((state) => ({ rules: state.rules.filter((rule) => rule.id !== id) })),
      dismissAlert: (id) =>
        set((state) => ({
          alerts: state.alerts.map((alert) => (alert.id === id ? { ...alert, read: true } : alert)),
        })),
      setPin: async (pin) => {
        const salt = uid("salt");
        const pinHash = await hashPin(pin, salt);
        set((state) => ({ profile: { ...state.profile, pinEnabled: true, pinHash, pinSalt: salt } }));
      },
      clearPin: () =>
        set((state) => ({ profile: { ...state.profile, pinEnabled: false, pinHash: null, pinSalt: null } })),
      checkPin: async (pin) => {
        const { pinHash, pinSalt } = get().profile;
        if (!pinHash || !pinSalt) return false;
        return (await hashPin(pin, pinSalt)) === pinHash;
      },
      importTransactions: (rows) => {
        set((state) => ({ transactions: [...rows, ...state.transactions] }));
        get().evaluateAlerts();
        return rows.length;
      },
      replaceLedger: (ledger) => set({ ...ledger, hydrated: true, alerts: syncAlerts(ledger, todayISO()) }),
    }),
    {
      name: "dompetku.v2",
      skipHydration: true,
      storage: createJSONStorage(() => (typeof window === "undefined" ? memoryStorage : localStorage)),
      partialize: (state) => ({
        profile: state.profile,
        wallets: state.wallets,
        categories: state.categories,
        inactiveLinks: state.inactiveLinks,
        transactions: state.transactions,
        budgets: state.budgets,
        rules: state.rules,
        alerts: state.alerts,
        meta: state.meta,
      }),
      onRehydrateStorage: () => (state) => {
        state?.markHydrated();
      },
    },
  ),
);

export function useLedger(): Ledger {
  return useMoney((state) => ({
    profile: state.profile,
    wallets: state.wallets,
    categories: state.categories,
    inactiveLinks: state.inactiveLinks,
    transactions: state.transactions,
    budgets: state.budgets,
    rules: state.rules,
    alerts: state.alerts,
    meta: state.meta,
  }));
}
