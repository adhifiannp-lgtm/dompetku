import { Link } from "@tanstack/react-router";
import { useRef, useState, type ChangeEvent } from "react";
import { decryptLedger, encryptLedger, isEncryptedBackup, csvToTransactions, ledgerToCsv } from "@/lib/money/io";
import {
  bookFileNameFrom,
  canUseOpenFilePicker,
  importLedgerFile,
  ledgerFromUnknown,
  parsePhoneBook,
  phonePlace,
  preferBookFile,
  saveNewAccount,
  serializePhoneBook,
  unlinkPhoneBook,
} from "@/lib/money/phone-file";
import { freshLedger } from "@/lib/money/seed";
import { useMoney } from "@/lib/money/store";
import type { Ledger } from "@/lib/money/types";
import { Button, FieldLabel, PageHead, Panel, TextInput, useLang } from "./chrome";
import { PhoneFolderCard, usePhoneStatus } from "./phone-folder";

function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  window.setTimeout(() => {
    anchor.remove();
    URL.revokeObjectURL(url);
  }, 60_000);
}

function download(filename: string, contents: string, type: string) {
  downloadBlob(filename, new Blob([contents], { type }));
}

function snapshot(ledger: Ledger): Ledger {
  return {
    profile: ledger.profile,
    wallets: ledger.wallets,
    categories: ledger.categories,
    inactiveLinks: ledger.inactiveLinks,
    transactions: ledger.transactions,
    budgets: ledger.budgets,
    rules: ledger.rules,
    alerts: ledger.alerts,
    meta: { ...ledger.meta, demo: false },
  };
}

function SwitchAccount() {
  const L = useLang();
  const ledger = useMoney();
  const replaceLedger = useMoney((state) => state.replaceLedger);
  const phone = usePhoneStatus();
  const fileRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<"idle" | "create" | "password">("idle");
  const [accountName, setAccountName] = useState("");
  const [day, setDay] = useState(1);
  const [password, setPassword] = useState("");
  const [cipher, setCipher] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const place = phonePlace(phone);

  const openBook = (next: Ledger, via: string) => {
    replaceLedger(next);
    setMode("idle");
    setCipher("");
    setPassword("");
    setMessage(
      L(
        `Beralih ke akun ${next.profile.name || "baru"}${via}. Berkas lama tidak diubah.`,
        `Switched to ${next.profile.name || "a new account"}${via}. The old file was not changed.`,
      ),
    );
  };

  const acceptRaw = async (raw: string, fileName: string) => {
    const book = parsePhoneBook(raw);
    if (book) {
      await unlinkPhoneBook();
      preferBookFile(fileName || book.ledger.profile.name);
      replaceLedger(book.ledger);
      setMode("idle");
      setMessage(
        L(
          `Beralih ke akun ${book.ledger.profile.name || "baru"} dari ${fileName}. Berkas lama tidak diubah. Pilih folder di atas kalau ingin menyimpan akun ini ke tempat baru.`,
          `Switched to ${book.ledger.profile.name || "a new account"}. The old file was not changed. Choose a folder above if you want this account saved somewhere new.`,
        ),
      );
      return;
    }
    if (isEncryptedBackup(raw)) {
      setCipher(raw);
      setPassword("");
      setMessage("");
      setMode("password");
      return;
    }
    setMessage(L("Berkas ini bukan buku Dompetku.", "This is not a Dompetku book."));
  };

  const onPickedFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBusy(true);
    setMessage("");
    try {
      await acceptRaw(await file.text(), file.name);
    } catch {
      setMessage(L("Berkas tidak bisa dibaca.", "Could not read the file."));
    } finally {
      setBusy(false);
    }
  };

  const useOtherBook = () => {
    setMessage("");
    if (!canUseOpenFilePicker()) {
      fileRef.current?.click();
      return;
    }
    setBusy(true);
    void importLedgerFile()
      .then(async (result) => {
        if (result === "cancel") return;
        if (result === "unsupported") {
          fileRef.current?.click();
          return;
        }
        if ("error" in result) {
          setMessage(result.error);
          return;
        }
        openBook(result.book.ledger, result.fileName ? ` (${result.fileName})` : "");
      })
      .finally(() => setBusy(false));
  };

  const unlock = async () => {
    if (password.length < 4) {
      setMessage(L("Kata sandi minimal 4 karakter.", "Use at least 4 characters."));
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const opened = ledgerFromUnknown(await decryptLedger(password, cipher));
      if (!opened) {
        setMessage(L("Isi cadangan tidak lengkap.", "The backup is incomplete."));
        return;
      }
      await unlinkPhoneBook();
      preferBookFile(opened.profile.name);
      openBook(opened, "");
    } catch {
      setMessage(L("Kata sandi salah, atau berkas rusak.", "Wrong password, or the file is damaged."));
    } finally {
      setBusy(false);
    }
  };

  const createAccount = async () => {
    const name = accountName.trim();
    if (!name) {
      setMessage(L("Isi nama akun dulu.", "Enter an account name first."));
      return;
    }
    const current = useMoney.getState().profile;
    const next = freshLedger(name, Math.min(28, Math.max(1, day || 1)));
    next.profile.locale = current.locale;
    next.profile.dark = current.dark;
    const fileName = bookFileNameFrom(name);
    setBusy(true);
    setMessage("");
    try {
      const result = await saveNewAccount(next, name);
      if (result === "cancel") return;
      if (result === "unsupported") {
        await unlinkPhoneBook();
        preferBookFile(name);
        replaceLedger(next);
        download(fileName, serializePhoneBook(next), "application/json");
        setMode("idle");
        setMessage(
          L(
            `Akun ${name} dipakai di sini. Pemilih folder tidak ada di tampilan ini, jadi ${fileName} diunduh. Di Chrome pada HP, tombol yang sama memilih foldernya. Berkas lama tidak diubah.`,
            `${name} is the account in use here. This view has no folder picker, so ${fileName} was downloaded. In Chrome on your phone, the same button chooses the folder. The old file was not changed.`,
          ),
        );
        return;
      }
      if ("error" in result) {
        setMessage(result.error);
        return;
      }
      replaceLedger(next);
      setMode("idle");
      setAccountName("");
      setMessage(
        L(
          `Akun ${name} dibuat sebagai ${result.fileName}. Berkas lama tetap di tempatnya.`,
          `Account ${name} was created as ${result.fileName}. The old file stays where it was.`,
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel className="mt-4">
      <h2 className="font-medium">{L("Ganti akun", "Switch account")}</h2>
      <p className="mt-1 text-sm text-muted">
        {L(
          "Satu berkas JSON adalah satu akun. Ganti akun membuka buku lain, atau membuat buku kosong dengan nama dan folder sendiri. Akun yang sekarang tidak dihapus.",
          "One JSON file is one account. Switch by opening another book, or create an empty book with its own name and folder. The current account is not deleted.",
        )}
      </p>
      <p className="mt-3 text-sm">
        {L("Akun aktif", "Active account")}: <span className="font-medium">{ledger.profile.name || "Dompetku"}</span>
      </p>
      <p className="text-sm text-muted">{place ? place : L("Belum disimpan ke folder.", "Not saved to a folder yet.")}</p>
      <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(event) => void onPickedFile(event)} />
      {mode === "password" ? (
        <div className="mt-4">
          <FieldLabel>{L("Kata sandi cadangan", "Backup password")}</FieldLabel>
          <TextInput type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" />
          <Button className="mt-3 w-full" disabled={busy} onClick={() => void unlock()}>
            {L("Buka akun ini", "Open this account")}
          </Button>
          <button type="button" className="mt-3 min-h-12 text-sm text-muted" onClick={() => { setMode("idle"); setMessage(""); }}>
            {L("Kembali", "Back")}
          </button>
        </div>
      ) : mode === "create" ? (
        <div className="mt-4 flex flex-col gap-3">
          <label>
            <FieldLabel>{L("Nama akun", "Account name")}</FieldLabel>
            <TextInput value={accountName} onChange={(event) => setAccountName(event.target.value)} placeholder="Keluarga" autoComplete="off" />
          </label>
          <p className="text-xs text-muted">
            {L("Berkas", "File")}: {bookFileNameFrom(accountName || "Dompetku")}
          </p>
          <label>
            <FieldLabel>{L("Hari pertama bulan", "First day of month")}</FieldLabel>
            <TextInput type="number" min={1} max={28} value={day} onChange={(event) => setDay(Number(event.target.value))} />
          </label>
          <Button className="w-full" disabled={busy} onClick={() => void createAccount()}>
            {L("Pilih folder dan buat", "Choose a folder and create")}
          </Button>
          <button type="button" className="min-h-12 text-sm text-muted" onClick={() => { setMode("idle"); setMessage(""); }}>
            {L("Batal", "Cancel")}
          </button>
        </div>
      ) : (
        <div className="mt-4 flex flex-col gap-2">
          <Button className="w-full" variant="surface" disabled={busy} onClick={useOtherBook}>
            {L("Pakai buku lain", "Use another book")}
          </Button>
          <Button className="w-full" variant="surface" disabled={busy} onClick={() => { setMode("create"); setMessage(""); }}>
            {L("Buat akun baru", "Create a new account")}
          </Button>
        </div>
      )}
      {message ? <p className="mt-3 text-sm text-muted">{message}</p> : null}
    </Panel>
  );
}

export function AccountScreen() {
  const L = useLang();
  const ledger = useMoney();
  const setProfile = useMoney((state) => state.setProfile);
  const setPin = useMoney((state) => state.setPin);
  const clearPin = useMoney((state) => state.clearPin);
  const checkPin = useMoney((state) => state.checkPin);
  const loadDemo = useMoney((state) => state.loadDemo);
  const startFresh = useMoney((state) => state.startFresh);
  const importTransactions = useMoney((state) => state.importTransactions);
  const replaceLedger = useMoney((state) => state.replaceLedger);
  const [pin, setPinValue] = useState("");
  const [pinMessage, setPinMessage] = useState("");
  const [password, setPassword] = useState("");
  const [fileMessage, setFileMessage] = useState("");
  const [bioNote, setBioNote] = useState("");

  return (
    <div className="px-4 pt-5 pb-10">
      <PageHead title={L("Pengaturan", "Settings")} back={<Link to="/" className="text-sm text-accent">{L("Beranda", "Home")}</Link>} />
      <PhoneFolderCard />
      <SwitchAccount />
      <Panel className="mt-4 flex flex-col gap-3">
        <label>
          <FieldLabel>{L("Nama", "Name")}</FieldLabel>
          <TextInput value={ledger.profile.name} onChange={(event) => setProfile({ name: event.target.value })} />
        </label>
        <label>
          <FieldLabel>{L("Hari pertama bulan", "First day of month")}</FieldLabel>
          <TextInput
            type="number"
            min={1}
            max={28}
            value={ledger.profile.firstDayOfMonth}
            onChange={(event) => setProfile({ firstDayOfMonth: Math.min(28, Math.max(1, Number(event.target.value) || 1)) })}
          />
        </label>
        <label>
          <FieldLabel>{L("Bahasa", "Language")}</FieldLabel>
          <select
            className="min-h-12 w-full rounded-2xl border border-line bg-bg px-3"
            value={ledger.profile.locale}
            onChange={(event) => setProfile({ locale: event.target.value === "en" ? "en" : "id" })}
          >
            <option value="id">Indonesia</option>
            <option value="en">English</option>
          </select>
        </label>
        <label className="flex min-h-12 items-center justify-between text-sm">
          {L("Mode gelap", "Dark mode")}
          <input type="checkbox" checked={ledger.profile.dark} onChange={(event) => setProfile({ dark: event.target.checked })} />
        </label>
        <label className="flex min-h-12 items-center justify-between text-sm">
          {L("Sembunyikan nominal", "Hide amounts")}
          <input type="checkbox" checked={ledger.profile.hideAmounts} onChange={(event) => setProfile({ hideAmounts: event.target.checked })} />
        </label>
        <label className="flex min-h-12 items-center justify-between text-sm">
          {L("Kartu ringkasan di atas", "Summary card on top")}
          <input type="checkbox" checked={ledger.profile.insiderOnTop} onChange={(event) => setProfile({ insiderOnTop: event.target.checked })} />
        </label>
        <label>
          <FieldLabel>{L("Kunci otomatis", "Auto-lock")}</FieldLabel>
          <select
            className="min-h-12 w-full rounded-2xl border border-line bg-bg px-3"
            value={ledger.profile.autoLock}
            onChange={(event) => setProfile({ autoLock: event.target.value === "immediate" ? "immediate" : "1m" })}
          >
            <option value="immediate">{L("Langsung saat beralih aplikasi", "Immediately in background")}</option>
            <option value="1m">{L("Setelah 1 menit", "After 1 minute")}</option>
          </select>
        </label>
      </Panel>

      <Panel className="mt-4">
        <h2 className="font-medium">{L("PIN 6 digit", "6-digit PIN")}</h2>
        <p className="mt-1 text-sm text-muted">
          {ledger.profile.pinEnabled ? L("PIN aktif.", "PIN is on.") : L("Belum dikunci.", "Not locked yet.")}
        </p>
        <TextInput className="mt-3" inputMode="numeric" maxLength={6} value={pin} onChange={(event) => setPinValue(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="••••••" />
        <div className="mt-3 flex gap-2">
          <Button
            onClick={() => {
              if (pin.length !== 6) {
                setPinMessage(L("PIN harus 6 digit.", "PIN must be 6 digits."));
                return;
              }
              void setPin(pin).then(() => {
                setPinValue("");
                setPinMessage(L("PIN disimpan di perangkat ini.", "PIN saved on this device."));
              });
            }}
          >
            {L("Simpan PIN", "Save PIN")}
          </Button>
          <Button
            variant="surface"
            onClick={() => {
              void checkPin(pin).then((ok) => {
                if (!ok) {
                  setPinMessage(L("PIN lama salah.", "Current PIN is wrong."));
                  return;
                }
                clearPin();
                setPinMessage(L("Kunci dimatikan.", "Lock removed."));
              });
            }}
          >
            {L("Matikan", "Remove")}
          </Button>
        </div>
        {pinMessage ? <p className="mt-2 text-sm text-muted">{pinMessage}</p> : null}
        <button
          type="button"
          className="mt-3 min-h-12 text-sm text-accent"
          onClick={() => {
            const supported = window.PublicKeyCredential !== undefined;
            setBioNote(
              supported
                ? L("Peramban ini punya biometrik, tetapi kunci Dompetku memakai PIN supaya tetap jalan tanpa akun.", "This browser can do biometrics. Dompetku stays on a PIN so it works with no account.")
                : L("Biometrik tidak tersedia di pratinjau ini. Pakai PIN.", "Biometrics are not available in this preview. Use a PIN."),
            );
          }}
        >
          {L("Cek biometrik", "Check biometrics")}
        </button>
        {bioNote ? <p className="text-sm text-muted">{bioNote}</p> : null}
      </Panel>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <Link to="/wallets" className="flex min-h-16 items-center rounded-3xl bg-surface px-4 text-sm font-medium">{L("Dompet", "Wallets")}</Link>
        <Link to="/categories" className="flex min-h-16 items-center rounded-3xl bg-surface px-4 text-sm font-medium">{L("Kategori", "Categories")}</Link>
        <Link to="/recurring" className="col-span-2 flex min-h-16 items-center rounded-3xl bg-surface px-4 text-sm font-medium">{L("Tagihan berulang", "Recurring bills")}</Link>
      </div>

      <Panel className="mt-4">
        <h2 className="font-medium">{L("Cadangan", "Backup")}</h2>
        <p className="mt-1 text-sm text-muted">
          {L(
            "Catatan harian sudah tersimpan di HP ini. Unduh salinan kalau ingin menyimpannya di tempat lain.",
            "Daily records already stay on this phone. Download a copy if you want one somewhere else.",
          )}
        </p>
        <Button className="mt-3 w-full" variant="surface" onClick={() => download("dompetku.csv", ledgerToCsv(ledger), "text/csv")}>
          {L("Unduh CSV", "Download CSV")}
        </Button>
        <label className="mt-3 block">
          <FieldLabel>{L("Kata sandi cadangan", "Backup password")}</FieldLabel>
          <TextInput type="password" value={password} onChange={(event) => setPassword(event.target.value)} />
        </label>
        <Button
          className="mt-3 w-full"
          variant="surface"
          onClick={() => {
            if (password.length < 4) {
              setFileMessage(L("Kata sandi minimal 4 karakter.", "Use at least 4 characters."));
              return;
            }
            void encryptLedger(password, snapshot(ledger)).then((raw) => {
              download("dompetku.dompetku.json", raw, "application/json");
              setFileMessage(L("Cadangan terenkripsi diunduh.", "Encrypted backup downloaded."));
            });
          }}
        >
          {L("Cadangan terenkripsi", "Encrypted backup")}
        </Button>
        <label className="mt-3 block text-sm">
          <FieldLabel>{L("Impor CSV", "Import CSV")}</FieldLabel>
          <input
            type="file"
            accept=".csv,text/csv"
            className="block w-full text-sm"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              void file.text().then((text) => {
                const parsed = csvToTransactions(text, ledger);
                const count = importTransactions(parsed.rows);
                setFileMessage(`${count} ${L("baris masuk", "rows imported")}. ${parsed.skipped} ${L("dilewati", "skipped")}.`);
              });
            }}
          />
        </label>
        <label className="mt-3 block text-sm">
          <FieldLabel>{L("Impor Dompetku.json atau cadangan", "Import Dompetku.json or a backup")}</FieldLabel>
          <input
            type="file"
            accept="application/json,.json"
            className="block w-full text-sm"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              void file.text().then(async (raw) => {
                const book = parsePhoneBook(raw);
                if (book) {
                  replaceLedger(book.ledger);
                  setFileMessage(L("Buku lama dimuat.", "Previous book loaded."));
                  return;
                }
                if (password.length < 4) {
                  setFileMessage(L("Ini bukan Dompetku.json. Untuk cadangan terenkripsi, isi kata sandi dulu.", "This is not Dompetku.json. For an encrypted backup, enter the password first."));
                  return;
                }
                try {
                  const opened = ledgerFromUnknown(await decryptLedger(password, raw));
                  if (!opened) {
                    setFileMessage(L("Isi cadangan tidak lengkap.", "The backup is incomplete."));
                    return;
                  }
                  replaceLedger(opened);
                  setFileMessage(L("Data dipulihkan.", "Data restored."));
                } catch {
                  setFileMessage(L("Gagal membuka berkas.", "Could not open the file."));
                }
              });
            }}
          />
        </label>
        {fileMessage ? <p className="mt-2 text-sm text-muted">{fileMessage}</p> : null}
      </Panel>

      <div className="mt-4 flex flex-col gap-2">
        <Button variant="surface" onClick={() => loadDemo()}>{L("Muat data contoh", "Load sample data")}</Button>
        <Button variant="danger" onClick={() => startFresh()}>{L("Mulai dari awal", "Start fresh")}</Button>
      </div>
      <p className="mt-4 text-xs text-muted">
        {L(
          "Buku harian juga ditulis ke folder HP setelah kamu memilihnya. Mata uang IDR disimpan sebagai rupiah utuh. Transfer antar dompet tidak masuk pemasukan atau pengeluaran.",
          "The daily book is also written to a phone folder after you choose one. IDR is stored as whole rupiah. Transfers between wallets are not income or expense.",
        )}
      </p>
    </div>
  );
}
