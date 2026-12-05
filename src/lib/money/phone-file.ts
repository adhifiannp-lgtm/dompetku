import { cleanReceiptIds } from "./receipt.ts";
import type { AlertLog, Budget, Category, Ledger, Profile, RecurringRule, Transaction, Wallet, WalletType } from "./types.ts";

const DEFAULT_FILE = "Dompetku.json";
const DB_NAME = "dompetku-phone";
const STORE = "handles";
const STAMP_KEY = "dompetku.phoneStamp";
const FILE_KEY = "dompetku.bookFile";

export type PhoneBook = { savedAt: string; ledger: Ledger };

export type PhoneStatus = {
  supported: boolean;
  /** Parent folder name when the book lives in a chosen directory. */
  folderName: string | null;
  /** Json file name, such as Keluarga.json. */
  fileName: string | null;
  permission: "granted" | "prompt" | "denied" | "unknown";
  savedAt: string | null;
  error: string | null;
};

type Picker = (options?: {
  mode?: "read" | "readwrite";
  id?: string;
  startIn?: "documents" | "downloads" | "desktop";
}) => Promise<FileSystemDirectoryHandle>;

const listeners = new Set<() => void>();
let status: PhoneStatus = {
  supported: false,
  folderName: null,
  fileName: null,
  permission: "unknown",
  savedAt: null,
  error: null,
};
let directory: FileSystemDirectoryHandle | null = null;
let linkedFile: FileSystemFileHandle | null = null;
let bookFile = DEFAULT_FILE;
let generation = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let writing = false;
let pending: Ledger | null = null;

function emit(patch: Partial<PhoneStatus>) {
  status = { ...status, ...patch };
  for (const listener of listeners) listener();
}

export function getPhoneStatus(): PhoneStatus {
  return status;
}

export function subscribePhone(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function phoneFileSupported(): boolean {
  return typeof window !== "undefined" && typeof (window as Window & { showDirectoryPicker?: Picker }).showDirectoryPicker === "function";
}

/** Native file-picker handles only work in a top-level window. An embedded preview must use a plain file input. */
export function canUseOpenFilePicker(): boolean {
  if (typeof window === "undefined") return false;
  const open = (window as Window & { showOpenFilePicker?: unknown }).showOpenFilePicker;
  if (typeof open !== "function") return false;
  try {
    return window.self === window.top;
  } catch {
    return false;
  }
}

function picker(): Picker | null {
  if (!phoneFileSupported()) return null;
  const fn = (window as Window & { showDirectoryPicker?: Picker }).showDirectoryPicker;
  return fn ? fn.bind(window) : null;
}

/** Turns an account name into a single json file name. Never a path. */
export function bookFileNameFrom(label: string): string {
  const cleaned = label
    .replace(/\.json$/i, "")
    .replace(/[\\/:*?"<>|]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "");
  const base = (cleaned || "Dompetku").slice(0, 80).trim() || "Dompetku";
  return `${base}.json`;
}

export function phonePlace(state: PhoneStatus = status): string | null {
  if (state.folderName && state.fileName) return `${state.folderName}/${state.fileName}`;
  return state.fileName || state.folderName;
}

export function serializePhoneBook(ledger: Ledger, savedAt = new Date().toISOString()): string {
  return JSON.stringify({ app: "dompetku", savedAt, ledger });
}

function currentBookFile(): string {
  if (bookFile !== DEFAULT_FILE) return bookFile;
  try {
    const stored = localStorage.getItem(FILE_KEY);
    if (stored && /^[^\\/:*?"<>|]+\.json$/i.test(stored)) bookFile = stored;
  } catch {
    /* Ignore. The default name still works. */
  }
  return bookFile;
}

function rememberBookFile(name: string) {
  bookFile = name;
  try {
    localStorage.setItem(FILE_KEY, name);
  } catch {
    /* The handle is the durable link. The name is a hint for the next folder write. */
  }
}

/** Remembers the json name to use the next time a folder is chosen. */
export function preferBookFile(label: string) {
  rememberBookFile(bookFileNameFrom(label));
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function saveKeyed(key: string, handle: FileSystemHandle): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(handle, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

async function deleteKeyed(key: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

async function loadKeyed(key: string): Promise<FileSystemHandle | null> {
  const db = await openDb();
  const handle = await new Promise<FileSystemHandle | null>((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const request = tx.objectStore(STORE).get(key);
    request.onsuccess = () => resolve((request.result as FileSystemHandle | undefined) ?? null);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return handle;
}

const WALLET_TYPES: WalletType[] = ["cash", "bank", "ewallet", "goal", "credit", "other"];

function walletType(value: unknown): WalletType {
  return WALLET_TYPES.includes(value as WalletType) ? (value as WalletType) : "other";
}

function asProfile(value: unknown): Profile | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Partial<Profile>;
  const day = typeof row.firstDayOfMonth === "number" ? row.firstDayOfMonth : 1;
  return {
    name: typeof row.name === "string" ? row.name : "",
    firstDayOfMonth: Math.min(28, Math.max(1, Math.round(day) || 1)),
    locale: row.locale === "en" ? "en" : "id",
    baseCurrency: "IDR",
    pinEnabled: row.pinEnabled === true && typeof row.pinHash === "string" && typeof row.pinSalt === "string",
    pinHash: typeof row.pinHash === "string" ? row.pinHash : null,
    pinSalt: typeof row.pinSalt === "string" ? row.pinSalt : null,
    hideAmounts: row.hideAmounts === true,
    autoLock: row.autoLock === "immediate" ? "immediate" : "1m",
    dark: row.dark === true,
    insiderOnTop: row.insiderOnTop === true,
    onboarded: true,
  };
}

function asWallet(value: unknown, index: number): Wallet | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Partial<Wallet>;
  if (typeof row.id !== "string" || typeof row.name !== "string" || !row.name.trim()) return null;
  const opening = typeof row.openingBalance === "number" ? row.openingBalance : Number(row.openingBalance);
  return {
    id: row.id,
    name: row.name,
    icon: typeof row.icon === "string" ? row.icon : "wallet",
    type: walletType(row.type),
    includeInTotal: row.includeInTotal !== false,
    openingBalance: Number.isFinite(opening) ? opening : 0,
    creditLimit: typeof row.creditLimit === "number" ? row.creditLimit : null,
    dueDay: typeof row.dueDay === "number" ? row.dueDay : null,
    goalAmount: typeof row.goalAmount === "number" ? row.goalAmount : null,
    goalDeadline: typeof row.goalDeadline === "string" ? row.goalDeadline : null,
    sortOrder: typeof row.sortOrder === "number" ? row.sortOrder : index,
    archived: row.archived === true,
    createdAt: typeof row.createdAt === "string" ? row.createdAt : new Date(0).toISOString(),
  };
}

function asCategory(value: unknown): Category | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Partial<Category>;
  if (typeof row.id !== "string" || typeof row.name !== "string") return null;
  const type = row.type === "income" || row.type === "debt_loan" ? row.type : "expense";
  return {
    id: row.id,
    name: row.name,
    icon: typeof row.icon === "string" ? row.icon : "circle",
    type,
    parentId: typeof row.parentId === "string" ? row.parentId : null,
    isSystem: row.isSystem === true,
    createdAt: typeof row.createdAt === "string" ? row.createdAt : new Date(0).toISOString(),
  };
}

function asTransaction(value: unknown): Transaction | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Partial<Transaction>;
  if (typeof row.id !== "string" || typeof row.walletId !== "string" || typeof row.date !== "string") return null;
  if (!/^\d{4}-\d{2}-\d{2}/.test(row.date)) return null;
  const amount = typeof row.amount === "number" ? row.amount : Number(row.amount);
  if (!Number.isFinite(amount)) return null;
  const direction = row.direction === "in" || row.direction === "transfer" ? row.direction : "out";
  const date = row.date.slice(0, 10);
  return {
    id: row.id,
    walletId: row.walletId,
    categoryId: typeof row.categoryId === "string" ? row.categoryId : "",
    amount: Math.round(amount),
    direction,
    date,
    note: typeof row.note === "string" ? row.note : "",
    excludeFromReport: row.excludeFromReport === true,
    transferGroupId: typeof row.transferGroupId === "string" ? row.transferGroupId : null,
    destinationWalletId: typeof row.destinationWalletId === "string" ? row.destinationWalletId : null,
    transferLeg: row.transferLeg === "source" || row.transferLeg === "dest" ? row.transferLeg : null,
    recurringRuleId: typeof row.recurringRuleId === "string" ? row.recurringRuleId : null,
    splitParentId: typeof row.splitParentId === "string" ? row.splitParentId : null,
    splitContainer: row.splitContainer === true,
    ...(cleanReceiptIds(row.receiptIds).length ? { receiptIds: cleanReceiptIds(row.receiptIds) } : {}),
    createdAt: typeof row.createdAt === "string" ? row.createdAt : date,
    updatedAt: typeof row.updatedAt === "string" ? row.updatedAt : date,
    deletedAt: typeof row.deletedAt === "string" ? row.deletedAt : null,
  };
}

function asBudget(value: unknown): Budget | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Partial<Budget>;
  if (typeof row.id !== "string" || typeof row.name !== "string") return null;
  if (typeof row.startDate !== "string" || typeof row.endDate !== "string") return null;
  const amount = typeof row.amount === "number" ? row.amount : Number(row.amount);
  if (!Number.isFinite(amount)) return null;
  const mode = row.mode === "all_categories" || row.mode === "multi_category" ? row.mode : "single_category";
  return {
    id: row.id,
    name: row.name,
    walletScope: row.walletScope === "single" ? "single" : "all",
    walletId: typeof row.walletId === "string" ? row.walletId : null,
    periodType: row.periodType === "week" || row.periodType === "quarter" || row.periodType === "custom" ? row.periodType : "month",
    startDate: row.startDate,
    endDate: row.endDate,
    amount,
    mode,
    categoryIds: Array.isArray(row.categoryIds) ? row.categoryIds.filter((id): id is string => typeof id === "string") : [],
    isFinished: row.isFinished === true,
    createdAt: typeof row.createdAt === "string" ? row.createdAt : row.startDate,
  };
}

function asRule(value: unknown): RecurringRule | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Partial<RecurringRule>;
  if (typeof row.id !== "string" || typeof row.nextRunAt !== "string" || typeof row.walletId !== "string") return null;
  const amount = typeof row.amount === "number" ? row.amount : Number(row.amount);
  return {
    id: row.id,
    walletId: row.walletId,
    categoryId: typeof row.categoryId === "string" ? row.categoryId : "",
    amount: Number.isFinite(amount) ? amount : 0,
    note: typeof row.note === "string" ? row.note : "",
    direction: row.direction === "in" ? "in" : "out",
    frequency: row.frequency === "daily" || row.frequency === "weekly" || row.frequency === "yearly" ? row.frequency : "monthly",
    interval: typeof row.interval === "number" && row.interval > 0 ? row.interval : 1,
    startDate: typeof row.startDate === "string" ? row.startDate : row.nextRunAt,
    endDate: typeof row.endDate === "string" ? row.endDate : null,
    remindDaysBefore: typeof row.remindDaysBefore === "number" ? row.remindDaysBefore : 0,
    nextRunAt: row.nextRunAt,
    isActive: row.isActive !== false,
  };
}

function coerceLedger(value: unknown): Ledger | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Partial<Ledger>;
  const profile = asProfile(row.profile);
  if (!profile || !Array.isArray(row.wallets) || !Array.isArray(row.transactions)) return null;
  const wallets = row.wallets.map(asWallet).filter((wallet): wallet is Wallet => wallet != null);
  if (wallets.length === 0) return null;
  return {
    profile,
    wallets,
    categories: Array.isArray(row.categories) ? row.categories.map(asCategory).filter((item): item is Category => item != null) : [],
    inactiveLinks: Array.isArray(row.inactiveLinks) ? row.inactiveLinks.filter((item): item is string => typeof item === "string") : [],
    transactions: row.transactions.map(asTransaction).filter((item): item is Transaction => item != null),
    budgets: Array.isArray(row.budgets) ? row.budgets.map(asBudget).filter((item): item is Budget => item != null) : [],
    rules: Array.isArray(row.rules) ? row.rules.map(asRule).filter((item): item is RecurringRule => item != null) : [],
    alerts: Array.isArray(row.alerts)
      ? row.alerts.filter((item): item is AlertLog => {
          if (!item || typeof item !== "object") return false;
          const alert = item as Partial<AlertLog>;
          return typeof alert.id === "string" && typeof alert.type === "string" && typeof alert.refKey === "string";
        })
      : [],
    meta: {
      demo: Boolean(row.meta && typeof row.meta === "object" && row.meta.demo),
      lastWalletId: row.meta && typeof row.meta === "object" && typeof row.meta.lastWalletId === "string" ? row.meta.lastWalletId : (wallets[0]?.id ?? null),
      lastCategoryId: row.meta && typeof row.meta === "object" && typeof row.meta.lastCategoryId === "string" ? row.meta.lastCategoryId : null,
    },
  };
}

export function ledgerFromUnknown(value: unknown): Ledger | null {
  return coerceLedger(value);
}

/** Accepts the current envelope, a raw ledger, or an older Zustand backup. */
export function parsePhoneBook(raw: string): PhoneBook | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const obj = parsed as { app?: unknown; savedAt?: unknown; ledger?: unknown; state?: unknown };
  if (obj.app === "dompetku") {
    const ledger = coerceLedger(obj.ledger);
    if (!ledger) return null;
    return { savedAt: typeof obj.savedAt === "string" ? obj.savedAt : new Date(0).toISOString(), ledger };
  }
  const wrapped = coerceLedger(obj.state);
  if (wrapped) return { savedAt: new Date(0).toISOString(), ledger: wrapped };
  const bare = coerceLedger(obj);
  if (!bare) return null;
  return { savedAt: new Date(0).toISOString(), ledger: bare };
}

function stamp(): string | null {
  try {
    return localStorage.getItem(STAMP_KEY);
  } catch {
    return null;
  }
}

function rememberStamp(savedAt: string) {
  try {
    localStorage.setItem(STAMP_KEY, savedAt);
  } catch {
    /* The phone file is the durable copy. The stamp is only a hint. */
  }
}

type AccessHandle = FileSystemHandle & {
  queryPermission?: (descriptor: { mode: "readwrite" }) => Promise<PermissionState>;
  requestPermission?: (descriptor: { mode: "readwrite" }) => Promise<PermissionState>;
};

async function permissionOf(handle: FileSystemHandle): Promise<PhoneStatus["permission"]> {
  const access = handle as AccessHandle;
  if (!access.queryPermission) return "granted";
  try {
    const state = await access.queryPermission({ mode: "readwrite" });
    if (state === "granted" || state === "denied" || state === "prompt") return state;
  } catch {
    return "unknown";
  }
  return "unknown";
}

async function readNamed(
  handle: FileSystemDirectoryHandle,
  fileName: string,
): Promise<{ status: "missing" | "bad" | "ok"; book: PhoneBook | null }> {
  try {
    const fileHandle = await handle.getFileHandle(fileName);
    return peekFile(fileHandle);
  } catch (error) {
    if (error instanceof DOMException && (error.name === "NotFoundError" || error.name === "NotFound")) {
      return { status: "missing", book: null };
    }
    return { status: "bad", book: null };
  }
}

async function peekFile(handle: FileSystemFileHandle): Promise<{ status: "missing" | "bad" | "ok"; book: PhoneBook | null }> {
  try {
    const file = await handle.getFile();
    if (file.size === 0) return { status: "missing", book: null };
    const book = parsePhoneBook(await file.text());
    return book ? { status: "ok", book } : { status: "bad", book: null };
  } catch (error) {
    if (error instanceof DOMException && (error.name === "NotFoundError" || error.name === "NotFound")) {
      return { status: "missing", book: null };
    }
    return { status: "bad", book: null };
  }
}

async function writeHandle(handle: FileSystemFileHandle, ledger: Ledger): Promise<string> {
  const savedAt = new Date().toISOString();
  const writable = await handle.createWritable();
  await writable.write(serializePhoneBook(ledger, savedAt));
  await writable.close();
  rememberStamp(savedAt);
  return savedAt;
}

async function writeBook(handle: FileSystemDirectoryHandle, ledger: Ledger, fileName: string): Promise<string> {
  const fileHandle = await handle.getFileHandle(fileName, { create: true });
  return writeHandle(fileHandle, ledger);
}

function cancelPending() {
  generation += 1;
  if (timer) clearTimeout(timer);
  timer = null;
  pending = null;
}

function rememberDirectory(handle: FileSystemDirectoryHandle, permission: PhoneStatus["permission"], fileName: string) {
  directory = handle;
  linkedFile = null;
  rememberBookFile(fileName);
  emit({
    supported: phoneFileSupported(),
    folderName: handle.name,
    fileName,
    permission,
    error: null,
  });
}

function rememberFile(handle: FileSystemFileHandle, permission: PhoneStatus["permission"], savedAt: string | null) {
  linkedFile = handle;
  directory = null;
  rememberBookFile(handle.name || currentBookFile());
  emit({
    supported: true,
    folderName: null,
    fileName: handle.name || currentBookFile(),
    permission,
    savedAt,
    error: null,
  });
}

async function dropOther(keep: "file" | "dir") {
  try {
    await deleteKeyed(keep === "file" ? "dir" : "file");
  } catch {
    /* The new handle is what the next save uses. */
  }
}

export async function resumePhoneFile(apply: (ledger: Ledger) => void): Promise<void> {
  emit({ supported: phoneFileSupported(), fileName: currentBookFile() });
  if (!phoneFileSupported()) return;
  try {
    const file = await loadKeyed("file");
    const folder = await loadKeyed("dir");
    if (file && "getFile" in file) {
      const handle = file as FileSystemFileHandle;
      const permission = await permissionOf(handle);
      rememberFile(handle, permission, null);
      if (permission !== "granted") return;
      const found = await peekFile(handle);
      if (!found.book) return;
      const local = stamp();
      emit({ savedAt: found.book.savedAt });
      if (!local || found.book.savedAt > local) apply(found.book.ledger);
      return;
    }
    if (!folder || !("getFileHandle" in folder)) return;
    const handle = folder as FileSystemDirectoryHandle;
    const permission = await permissionOf(handle);
    const fileName = currentBookFile();
    rememberDirectory(handle, permission, fileName);
    if (permission !== "granted") return;
    const book = await readNamed(handle, fileName);
    if (!book.book) return;
    const local = stamp();
    emit({ savedAt: book.book.savedAt });
    if (!local || book.book.savedAt > local) apply(book.book.ledger);
  } catch (error) {
    emit({ error: error instanceof Error ? error.message : "Folder HP tidak bisa dibuka." });
  }
}

export async function allowPhoneFolder(): Promise<void> {
  const handle = linkedFile ?? directory;
  if (!handle) return;
  const access = handle as AccessHandle;
  if (!access.requestPermission) {
    emit({ permission: "granted" });
    return;
  }
  const permission = await access.requestPermission({ mode: "readwrite" });
  emit({ permission: permission === "granted" || permission === "denied" || permission === "prompt" ? permission : "unknown" });
}

/** Stops writing to the previous book. The file on disk is left as it is. */
export async function unlinkPhoneBook(): Promise<void> {
  cancelPending();
  directory = null;
  linkedFile = null;
  bookFile = DEFAULT_FILE;
  try {
    localStorage.removeItem(FILE_KEY);
    await deleteKeyed("file");
    await deleteKeyed("dir");
  } catch {
    /* In-app data remains. The old file is not touched. */
  }
  emit({ folderName: null, fileName: null, permission: "unknown", savedAt: null, error: null });
}

function isPickerBlock(error: unknown): boolean {
  return error instanceof DOMException && (error.name === "SecurityError" || error.name === "NotAllowedError");
}

type SavePicker = (options?: {
  suggestedName?: string;
  startIn?: "documents" | "downloads" | "desktop";
  types?: { description: string; accept: Record<string, string[]> }[];
}) => Promise<FileSystemFileHandle>;

function savePicker(): SavePicker | null {
  const fn = (window as Window & { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
  return typeof fn === "function" ? fn.bind(window) : null;
}

const JSON_TYPE = [{ description: "Buku Dompetku", accept: { "application/json": [".json"] } }];

async function adoptFile(handle: FileSystemFileHandle, ledger: Ledger | null): Promise<string | null> {
  cancelPending();
  await dropOther("file");
  await saveKeyed("file", handle);
  if (!ledger) {
    rememberFile(handle, "granted", null);
    return null;
  }
  const savedAt = await writeHandle(handle, ledger);
  rememberFile(handle, "granted", savedAt);
  return savedAt;
}

async function adoptDirectory(handle: FileSystemDirectoryHandle, fileName: string, ledger: Ledger): Promise<string> {
  cancelPending();
  await dropOther("dir");
  await saveKeyed("dir", handle);
  rememberDirectory(handle, "granted", fileName);
  const savedAt = await writeBook(handle, ledger, fileName);
  emit({ savedAt, error: null });
  return savedAt;
}

/**
 * First link: open the named book in the folder if it is already there,
 * otherwise write the current book. Does not replace a file it cannot read.
 */
export async function choosePhoneFolder(ledger: Ledger, apply: (ledger: Ledger) => void): Promise<void> {
  const open = picker();
  if (!open) {
    emit({ supported: false, error: "Browser ini belum bisa menulis folder HP. Buka Dompetku di Chrome." });
    return;
  }
  const fileName = currentBookFile();
  try {
    const handle = await open({ mode: "readwrite", startIn: "documents" });
    const found = await readNamed(handle, fileName);
    if (found.status === "bad") {
      emit({ error: `${fileName} ada, tetapi isinya tidak dikenali. Berkas tidak ditimpa.` });
      return;
    }
    if (found.book) {
      cancelPending();
      await dropOther("dir");
      await saveKeyed("dir", handle);
      rememberDirectory(handle, "granted", fileName);
      rememberStamp(found.book.savedAt);
      emit({ savedAt: found.book.savedAt, error: null });
      apply(found.book.ledger);
      return;
    }
    await adoptDirectory(handle, fileName, ledger);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return;
    if (isPickerBlock(error)) {
      emit({ error: "Pemilih folder tidak bisa dibuka di tampilan ini. Di HP, buka Dompetku lewat Chrome." });
      return;
    }
    emit({ error: error instanceof Error ? error.message : "Folder tidak bisa dipilih." });
  }
}

/**
 * Saves the current book to a different folder or file name.
 * An existing Dompetku book is not overwritten.
 */
export async function relocatePhoneBook(
  ledger: Ledger,
  label: string,
): Promise<"cancel" | "unsupported" | { error: string } | { fileName: string }> {
  const suggested = bookFileNameFrom(label);
  const save = savePicker();
  if (save) {
    try {
      const handle = await save({ suggestedName: suggested, startIn: "documents", types: JSON_TYPE });
      const found = await peekFile(handle);
      if (found.status === "bad") return { error: "Berkas itu ada, tetapi bukan buku Dompetku. Tidak ditimpa." };
      if (found.book) return { error: "Di situ sudah ada buku Dompetku. Pilih nama atau folder lain." };
      await adoptFile(handle, ledger);
      return { fileName: handle.name || suggested };
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "cancel";
      if (!isPickerBlock(error)) return { error: error instanceof Error ? error.message : "Folder tidak bisa dipilih." };
    }
  }
  const open = picker();
  if (!open) return "unsupported";
  try {
    const handle = await open({ mode: "readwrite", startIn: "documents" });
    const found = await readNamed(handle, suggested);
    if (found.status === "bad") return { error: `${suggested} ada, tetapi isinya tidak dikenali. Berkas tidak ditimpa.` };
    if (found.book) return { error: `${suggested} sudah ada di folder itu. Pilih nama atau folder lain.` };
    await adoptDirectory(handle, suggested, ledger);
    return { fileName: suggested };
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return "cancel";
    if (isPickerBlock(error)) return "unsupported";
    return { error: error instanceof Error ? error.message : "Folder tidak bisa dipilih." };
  }
}

/** Creates a new empty book at a folder and file name the user chooses. */
export async function saveNewAccount(
  ledger: Ledger,
  label: string,
): Promise<"cancel" | "unsupported" | { error: string } | { fileName: string }> {
  return relocatePhoneBook(ledger, label);
}

export function queuePhoneSave(ledger: Ledger) {
  if ((!directory && !linkedFile) || status.permission !== "granted") return;
  pending = ledger;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void flushPhoneSave();
  }, 400);
}

async function writeLinked(
  ledger: Ledger,
  file: FileSystemFileHandle | null,
  folder: FileSystemDirectoryHandle | null,
  fileName: string,
): Promise<string> {
  if (file) return writeHandle(file, ledger);
  if (!folder) throw new Error("Folder belum dipilih.");
  return writeBook(folder, ledger, fileName);
}

async function flushPhoneSave() {
  const file = linkedFile;
  const folder = directory;
  const fileName = currentBookFile();
  const gen = generation;
  if ((!file && !folder) || !pending || writing) return;
  const ledger = pending;
  pending = null;
  writing = true;
  try {
    const savedAt = await writeLinked(ledger, file, folder, fileName);
    if (gen === generation) emit({ savedAt, error: null, permission: "granted" });
  } catch (error) {
    if (gen === generation) {
      emit({
        permission: "prompt",
        error: error instanceof Error ? error.message : "Gagal menulis berkas di HP.",
      });
    }
  } finally {
    writing = false;
    if (pending && gen === generation) void flushPhoneSave();
  }
}

type OpenPicker = (options?: {
  multiple?: boolean;
  types?: { description: string; accept: Record<string, string[]> }[];
}) => Promise<FileSystemFileHandle[]>;

/** Opens a book the user already has. "unsupported" means use a plain file input. */
export async function importLedgerFile(): Promise<"cancel" | "unsupported" | { error: string } | { book: PhoneBook; fileName: string }> {
  const open = (window as Window & { showOpenFilePicker?: OpenPicker }).showOpenFilePicker;
  if (typeof open !== "function") return "unsupported";
  try {
    const [handle] = await open.call(window, {
      multiple: false,
      types: JSON_TYPE,
    });
    if (!handle) return "cancel";
    const found = await peekFile(handle);
    if (!found.book) return { error: "Berkas ini bukan buku Dompetku." };
    await adoptFile(handle, null);
    emit({ savedAt: found.book.savedAt });
    return { book: found.book, fileName: handle.name || currentBookFile() };
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return "cancel";
    if (isPickerBlock(error)) return "unsupported";
    return { error: error instanceof Error ? error.message : "Berkas tidak bisa dibuka." };
  }
}

