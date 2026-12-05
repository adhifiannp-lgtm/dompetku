import { useEffect, useState } from "react";
import {
  choosePhoneFolder,
  getPhoneStatus,
  allowPhoneFolder,
  phonePlace,
  relocatePhoneBook,
  subscribePhone,
  type PhoneStatus,
} from "@/lib/money/phone-file";
import { snapshotLedger, useMoney } from "@/lib/money/store";
import { Button, useLang } from "./chrome";

export function usePhoneStatus(): PhoneStatus {
  const [status, setStatus] = useState(getPhoneStatus);
  useEffect(() => subscribePhone(() => setStatus(getPhoneStatus())), []);
  return status;
}

export function PhoneFolderCard() {
  const L = useLang();
  const status = usePhoneStatus();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const place = phonePlace(status);
  const linked = status.permission === "granted" && Boolean(place);

  const choose = () => {
    setBusy(true);
    setNote("");
    const ledger = snapshotLedger(useMoney.getState());
    void choosePhoneFolder(ledger, (next) => useMoney.getState().replaceLedger(next)).finally(() => setBusy(false));
  };

  const relocate = () => {
    setBusy(true);
    setNote("");
    const ledger = snapshotLedger(useMoney.getState());
    void relocatePhoneBook(ledger, ledger.profile.name || "Dompetku")
      .then((result) => {
        if (result === "cancel") return;
        if (result === "unsupported") {
          setNote(
            L(
              "Pemilih folder tidak bisa dibuka di tampilan ini. Di HP, buka Dompetku lewat Chrome.",
              "This view cannot open a folder picker. On your phone, open Dompetku in Chrome.",
            ),
          );
          return;
        }
        if ("error" in result) {
          setNote(result.error);
          return;
        }
        setNote(
          L(
            `Sekarang disimpan sebagai ${result.fileName}. Berkas lama tidak dihapus.`,
            `Now saved as ${result.fileName}. The old file is left in place.`,
          ),
        );
      })
      .finally(() => setBusy(false));
  };

  const allow = () => {
    setBusy(true);
    void allowPhoneFolder().finally(() => setBusy(false));
  };

  return (
    <section className="rounded-3xl border border-line bg-surface px-4 py-3 text-sm">
      <p className="font-medium">
        {linked ? L("Tersimpan di HP", "Saved on this phone") : L("Simpan buku di folder HP", "Save the book in a phone folder")}
      </p>
      <p className="mt-1 text-muted">
        {linked
          ? `${place}. ${L("Membersihkan data browser tidak menghapus berkas ini.", "Clearing browser data does not delete this file.")}`
          : status.supported
            ? L(
                "Penyimpanan browser bisa terhapus. Pilih folder, lalu beri nama berkasnya. Satu berkas adalah satu akun.",
                "Browser storage can disappear. Pick a folder, then name the file. One file is one account.",
              )
            : L(
                "Pemilih folder belum ada di tampilan ini. Di HP, buka Dompetku lewat Chrome, lalu pilih folder.",
                "This view cannot open a folder picker. On your phone, open Dompetku in Chrome, then pick a folder.",
              )}
      </p>
      {status.error ? <p className="mt-2 text-expense">{status.error}</p> : null}
      {note ? <p className="mt-2 text-muted">{note}</p> : null}
      {status.supported ? (
        <div className="mt-3 flex flex-col gap-2">
          {status.permission === "prompt" && place ? (
            <Button className="w-full" disabled={busy} onClick={allow}>
              {L("Izinkan folder lagi", "Allow the folder again")}
            </Button>
          ) : null}
          {linked ? (
            <Button className="w-full" variant="surface" disabled={busy} onClick={relocate}>
              {L("Ganti folder", "Change folder")}
            </Button>
          ) : (
            <Button className="w-full" disabled={busy} onClick={choose}>
              {L("Pilih folder", "Choose folder")}
            </Button>
          )}
        </div>
      ) : null}
    </section>
  );
}
