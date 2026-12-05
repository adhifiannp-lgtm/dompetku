import { Link, useRouterState } from "@tanstack/react-router";
import { ChartColumn, House, Plus, ReceiptText, WalletCards } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { importLedgerFile, canUseOpenFilePicker, parsePhoneBook, queuePhoneSave, resumePhoneFile, ledgerFromUnknown } from "@/lib/money/phone-file";
import { decryptLedger, isEncryptedBackup } from "@/lib/money/io";
import { snapshotLedger, useMoney } from "@/lib/money/store";
import { BootScreen, Button, TextInput, useLang, useReady } from "./chrome";

let rememberedGate: "app" | "lock" | null = null;

function TabBar() {
  const path = useRouterState({ select: (state) => state.location.pathname });
  const L = useLang();
  const items = [
    { to: "/", label: L("Beranda", "Home"), icon: House },
    { to: "/tx", label: L("Transaksi", "Activity"), icon: ReceiptText },
    { to: "/add", label: L("Catat", "Add"), icon: Plus, fab: true },
    { to: "/budget", label: L("Anggaran", "Budget"), icon: WalletCards },
    { to: "/report", label: L("Laporan", "Report"), icon: ChartColumn },
  ] as const;
  return (
    <nav className="fixed inset-x-0 bottom-0 z-20 mx-auto w-full max-w-md px-4 pb-4">
      <ul className="dock grid grid-cols-5 rounded-[1.75rem] border border-white/50 px-1.5 py-1.5">
        {items.map((item) => {
          const active = item.to === "/" ? path === "/" : path.startsWith(item.to);
          const Icon = item.icon;
          if ("fab" in item && item.fab) {
            return (
              <li key={item.to} className="flex items-center justify-center">
                <Link
                  to="/add"
                  search={{ edit: "" }}
                  aria-label={item.label}
                  className="flex size-12 items-center justify-center rounded-full bg-accent text-accent-fg"
                >
                  <Icon className="size-5" strokeWidth={1.75} />
                </Link>
              </li>
            );
          }
          return (
            <li key={item.to}>
              <Link
                to={item.to}
                className={cn(
                  "flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-2xl text-[11px]",
                  active ? "bg-soft text-accent" : "text-muted",
                )}
              >
                <Icon className="size-5" strokeWidth={1.75} />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function Onboarding() {
  const L = useLang();
  const complete = useMoney((state) => state.completeOnboarding);
  const loadDemo = useMoney((state) => state.loadDemo);
  const replaceLedger = useMoney((state) => state.replaceLedger);
  const fileRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<"choose" | "fresh" | "unlock">("choose");
  const [name, setName] = useState("");
  const [day, setDay] = useState(1);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [cipher, setCipher] = useState("");
  const [password, setPassword] = useState("");

  const acceptRaw = (raw: string) => {
    const book = parsePhoneBook(raw);
    if (book) {
      replaceLedger(book.ledger);
      return;
    }
    if (isEncryptedBackup(raw)) {
      setCipher(raw);
      setPassword("");
      setError("");
      setStep("unlock");
      return;
    }
    setError(L("Berkas ini bukan buku Dompetku. Pilih Dompetku.json.", "This is not a Dompetku book. Choose Dompetku.json."));
  };

  const readChosenFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      acceptRaw(await file.text());
    } catch {
      setError(L("Berkas tidak bisa dibaca.", "Could not read the file."));
    } finally {
      setBusy(false);
    }
  };

  const importBook = () => {
    setError("");
    if (!canUseOpenFilePicker()) {
      fileRef.current?.click();
      return;
    }
    setBusy(true);
    void importLedgerFile()
      .then((result) => {
        if (result === "cancel") return;
        if (result === "unsupported") {
          fileRef.current?.click();
          return;
        }
        if ("error" in result) {
          setError(result.error);
          return;
        }
        replaceLedger(result.book.ledger);
      })
      .finally(() => setBusy(false));
  };

  const unlockBook = async () => {
    if (password.length < 4) {
      setError(L("Kata sandi minimal 4 karakter.", "Use at least 4 characters."));
      return;
    }
    setBusy(true);
    setError("");
    try {
      const opened = ledgerFromUnknown(await decryptLedger(password, cipher));
      if (!opened) {
        setError(L("Isi cadangan tidak lengkap.", "The backup is incomplete."));
        return;
      }
      replaceLedger(opened);
    } catch {
      setError(L("Kata sandi salah, atau berkas rusak.", "Wrong password, or the file is damaged."));
    } finally {
      setBusy(false);
    }
  };

  if (step === "unlock") {
    return (
      <main className="page-enter mx-auto flex min-h-dvh w-full max-w-md flex-col bg-bg px-5 py-10 text-ink">
        <p className="text-sm font-medium text-accent">Dompetku</p>
        <h1 className="mt-3 font-display text-4xl tracking-tight">{L("Buku terkunci", "Locked book")}</h1>
        <p className="mt-3 text-sm text-muted">
          {L("Ini cadangan terenkripsi. Masukkan kata sandi yang dipakai saat mengunduhnya.", "This is an encrypted backup. Enter the password used when it was downloaded.")}
        </p>
        <label className="mt-8 text-sm">
          <span className="mb-1 block text-xs font-medium text-muted">{L("Kata sandi", "Password")}</span>
          <TextInput type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" />
        </label>
        {error ? <p className="mt-4 text-sm text-expense">{error}</p> : null}
        <Button className="mt-6 w-full" disabled={busy} onClick={() => void unlockBook()}>
          {L("Buka buku", "Open book")}
        </Button>
        <button type="button" className="mt-4 min-h-12 text-sm text-muted" onClick={() => { setStep("choose"); setError(""); }}>
          {L("Kembali", "Back")}
        </button>
      </main>
    );
  }

  if (step === "fresh") {
    return (
      <main className="page-enter mx-auto flex min-h-dvh w-full max-w-md flex-col bg-bg px-5 py-10 text-ink">
        <p className="text-sm font-medium text-accent">Dompetku</p>
        <h1 className="mt-3 font-display text-4xl tracking-tight">{L("Mulai dari awal", "Start fresh")}</h1>
        <p className="mt-3 text-sm text-muted">
          {L("Satu dompet tunai dibuat. Catatan tersimpan di HP ini, tanpa akun.", "A cash wallet is created. Records stay on this phone, with no account.")}
        </p>
        <label className="mt-8 text-sm">
          <span className="mb-1 block text-xs font-medium text-muted">{L("Nama kamu", "Your name")}</span>
          <TextInput value={name} onChange={(event) => setName(event.target.value)} placeholder="Alya" autoComplete="name" />
        </label>
        <label className="mt-4 text-sm">
          <span className="mb-1 block text-xs font-medium text-muted">{L("Hari pertama bulan anggaran", "First day of the budget month")}</span>
          <TextInput type="number" min={1} max={28} value={day} onChange={(event) => setDay(Number(event.target.value))} />
        </label>
        <Button className="mt-6 w-full" onClick={() => complete(name, day)}>
          {L("Mulai mencatat", "Start tracking")}
        </Button>
        <button type="button" className="mt-4 min-h-12 text-sm text-muted" onClick={() => setStep("choose")}>
          {L("Kembali", "Back")}
        </button>
      </main>
    );
  }

  return (
    <main className="page-enter mx-auto flex min-h-dvh w-full max-w-md flex-col bg-bg px-5 py-10 text-ink">
      <p className="text-sm font-medium text-accent">Dompetku</p>
      <h1 className="mt-3 font-display text-4xl tracking-tight">{L("Mulai dari mana?", "Where do you want to start?")}</h1>
      <p className="mt-3 text-sm text-muted">
        {L("Pilih buku kosong, data contoh, atau berkas Dompetku.json dari HP lama.", "Start empty, use the sample, or open a Dompetku.json from your old phone.")}
      </p>
      <div className="mt-8 flex flex-col gap-3">
        <Button className="w-full" onClick={() => setStep("fresh")}>{L("Mulai dari awal", "Start fresh")}</Button>
        <Button className="w-full" variant="surface" onClick={() => loadDemo()}>{L("Pakai data contoh", "Use sample data")}</Button>
        <Button className="w-full" variant="surface" disabled={busy} onClick={() => void importBook()}>
          {L("Lanjutkan dari berkas", "Continue from a file")}
        </Button>
      </div>
      <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(event) => void readChosenFile(event)} />
      {error ? <p className="mt-4 text-sm text-expense">{error}</p> : null}
    </main>
  );
}

function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const L = useLang();
  const checkPin = useMoney((state) => state.checkPin);
  const [digits, setDigits] = useState("");
  const [error, setError] = useState("");
  const submit = async (next: string) => {
    if (next.length < 6) return;
    const ok = await checkPin(next);
    if (ok) onUnlock();
    else {
      setError(L("PIN salah.", "Wrong PIN."));
      setDigits("");
    }
  };
  const push = (key: string) => {
    setError("");
    setDigits((prev) => {
      const next = (prev + key).slice(0, 6);
      if (next.length === 6) void submit(next);
      return next;
    });
  };
  return (
    <main className="page-enter mx-auto flex min-h-dvh w-full max-w-md flex-col bg-bg px-5 py-12 text-ink">
      <h1 className="text-center font-display text-3xl">{L("Dompet terkunci", "Wallet locked")}</h1>
      <p className="mt-2 text-center text-sm text-muted">{L("Masukkan 6 digit PIN.", "Enter your 6-digit PIN.")}</p>
      <div className="mt-8 flex justify-center gap-2" aria-hidden="true">
        {Array.from({ length: 6 }, (_, index) => (
          <span key={index} className={cn("size-3 rounded-full", index < digits.length ? "bg-accent" : "bg-soft")} />
        ))}
      </div>
      {error ? <p className="mt-4 text-center text-sm text-expense">{error}</p> : null}
      <div className="mt-auto grid grid-cols-3 gap-3 pb-6">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"].map((key) =>
          key === "" ? (
            <span key="gap" />
          ) : (
            <button
              key={key}
              type="button"
              className="min-h-14 rounded-2xl bg-surface text-xl font-medium"
              onClick={() => {
                if (key === "⌫") setDigits((prev) => prev.slice(0, -1));
                else push(key);
              }}
            >
              {key}
            </button>
          ),
        )}
      </div>
    </main>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const ready = useReady();
  const path = useRouterState({ select: (state) => state.location.pathname });
  const profile = useMoney((state) => state.profile);
  const [gate, setGate] = useState<"boot" | "app" | "lock">(rememberedGate ?? "boot");
  const booted = useRef(rememberedGate != null);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    if (!ready || booted.current) return;
    booted.current = true;
    const next = useMoney.getState().profile.pinEnabled ? "lock" : "app";
    rememberedGate = next;
    setGate(next);
  }, [ready]);

  const remember = (next: "app" | "lock") => {
    rememberedGate = next;
    setGate(next);
  };

  useEffect(() => {
    if (!ready) return;
    void resumePhoneFile((ledger) => useMoney.getState().replaceLedger(ledger));
    return useMoney.subscribe((state) => {
      queuePhoneSave(snapshotLedger(state));
    });
  }, [ready]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", profile.dark);
    document.documentElement.lang = profile.locale === "en" ? "en" : "id";
  }, [profile.dark, profile.locale]);

  useEffect(() => {
    if (!profile.pinEnabled || gate !== "app") return;
    const onHide = () => {
      if (document.visibilityState !== "hidden") {
        if (timer.current) window.clearTimeout(timer.current);
        return;
      }
      const wait = profile.autoLock === "immediate" ? 0 : 60_000;
      timer.current = window.setTimeout(() => remember("lock"), wait);
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [profile.pinEnabled, profile.autoLock, gate]);

  if (!ready || gate === "boot") return <BootScreen />;
  if (!profile.onboarded) return <Onboarding />;
  if (gate === "lock") return <LockScreen onUnlock={() => remember("app")} />;

  return (
    <div className="min-h-dvh bg-desk text-ink">
      <div key={path} className="page-enter mx-auto min-h-dvh w-full max-w-md bg-bg pb-36">{children}</div>
      <TabBar />
    </div>
  );
}
