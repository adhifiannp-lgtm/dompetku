import { Camera, ImagePlus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { uid, formatPlain } from "@/lib/money/format";
import { recognizeReceipt } from "@/lib/money/receipt-ocr";
import { readReceiptBlobs, shrinkReceipt, type StoredPhoto } from "@/lib/money/receipt-store";
import type { ReceiptGuess } from "@/lib/money/receipt";
import { useMoney } from "@/lib/money/store";
import { Button, FieldLabel, useLang } from "./chrome";

const EMPTY: string[] = [];

type Draft = StoredPhoto & { url: string };

export function ReceiptField({
  savedIds = EMPTY,
  onDrafts,
  onApply,
}: {
  savedIds?: string[];
  onDrafts: (photos: StoredPhoto[]) => void;
  onApply: (guess: ReceiptGuess) => void;
}) {
  const L = useLang();
  const locale = useMoney((state) => state.profile.locale);
  const [photos, setPhotos] = useState<Draft[]>([]);
  const [reading, setReading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [guess, setGuess] = useState<ReceiptGuess | null>(null);
  const [message, setMessage] = useState("");
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const photosRef = useRef<Draft[]>([]);
  const idsKey = savedIds.join("|");
  photosRef.current = photos;

  useEffect(() => {
    return () => {
      for (const photo of photosRef.current) URL.revokeObjectURL(photo.url);
    };
  }, []);

  useEffect(() => {
    let cancel = false;
    void readReceiptBlobs(savedIds).then((rows) => {
      if (cancel || photosRef.current.length > 0) return;
      const next = rows.map((row) => ({ ...row, url: URL.createObjectURL(row.blob) }));
      setPhotos(next);
      onDrafts(next.map(({ id, blob }) => ({ id, blob })));
    });
    return () => {
      cancel = true;
    };
    // The book ids are the load key. onDrafts is only a notification.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey]);

  const publish = (next: Draft[]) => {
    setPhotos(next);
    onDrafts(next.map(({ id, blob }) => ({ id, blob })));
  };

  const addFiles = async (list: FileList | null) => {
    if (!list?.length) return;
    setMessage("");
    setGuess(null);
    const room = 3 - photos.length;
    if (room <= 0) {
      setMessage(L("Maksimal 3 foto.", "Up to 3 photos."));
      return;
    }
    const next = [...photos];
    for (const file of [...list].slice(0, room)) {
      try {
        const blob = await shrinkReceipt(file);
        next.push({ id: uid("rc"), blob, url: URL.createObjectURL(blob) });
      } catch {
        setMessage(L("Foto ini tidak bisa dipakai. Pilih JPG atau PNG.", "This photo could not be used. Choose a JPG or PNG."));
      }
    }
    publish(next.slice(0, 3));
  };

  const remove = (id: string) => {
    const photo = photos.find((item) => item.id === id);
    if (photo) URL.revokeObjectURL(photo.url);
    publish(photos.filter((item) => item.id !== id));
    setGuess(null);
  };

  const read = async () => {
    const photo = photos[photos.length - 1];
    if (!photo || reading) return;
    setReading(true);
    setProgress(0.05);
    setMessage("");
    setGuess(null);
    try {
      const found = await recognizeReceipt(photo.blob, setProgress);
      setGuess(found);
      if (!found.amount && !found.date && !found.merchant) {
        setMessage(L("Teks tidak ketemu. Isi nominal sendiri.", "No text found. Enter the amount yourself."));
      }
    } catch {
      setMessage(L("Pembaca struk belum siap. Nyalakan internet sekali, lalu coba lagi.", "The reader is not ready. Turn on the internet once, then try again."));
    } finally {
      setReading(false);
    }
  };

  return (
    <div>
      <FieldLabel>{L("Nota", "Receipt")}</FieldLabel>
      <div className="flex gap-2">
        <Button variant="surface" className="flex-1" onClick={() => cameraRef.current?.click()}>
          <Camera className="size-4" strokeWidth={1.75} />
          {L("Kamera", "Camera")}
        </Button>
        <Button variant="surface" className="flex-1" onClick={() => galleryRef.current?.click()}>
          <ImagePlus className="size-4" strokeWidth={1.75} />
          {L("Galeri", "Gallery")}
        </Button>
      </div>
      <input ref={cameraRef} className="hidden" type="file" accept="image/*" capture="environment" onChange={(event) => { void addFiles(event.target.files); event.target.value = ""; }} />
      <input ref={galleryRef} className="hidden" type="file" accept="image/*" multiple onChange={(event) => { void addFiles(event.target.files); event.target.value = ""; }} />
      {photos.length > 0 ? (
        <ul className="mt-3 flex gap-2">
          {photos.map((photo) => (
            <li key={photo.id} className="relative">
              <img src={photo.url} alt={L("Foto nota", "Receipt photo")} className="size-20 rounded-2xl object-cover" />
              <button
                type="button"
                className="absolute -top-1 -right-1 flex size-8 items-center justify-center rounded-full bg-ink text-bg"
                aria-label={L("Hapus foto", "Remove photo")}
                onClick={() => remove(photo.id)}
              >
                <Trash2 className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <Button variant="ghost" className="mt-2 w-full border border-line" disabled={!photos.length || reading} onClick={() => void read()}>
        {reading ? L(`Membaca struk… ${Math.round(progress * 100)}%`, `Reading… ${Math.round(progress * 100)}%`) : L("Baca struk", "Read receipt")}
      </Button>
      {guess && (guess.amount || guess.date || guess.merchant) ? (
        <div className="mt-3 rounded-3xl bg-soft px-4 py-3 text-sm">
          <p className="font-medium">{L("Usulan — belum disimpan", "Suggestion — not saved")}</p>
          {!guess.confident ? (
            <p className="mt-1 text-expense">{L("Total tidak pasti. Cek angkanya.", "The total is uncertain. Check the number.")}</p>
          ) : null}
          <ul className="mt-2 space-y-1 text-muted">
            <li>{L("Nominal", "Amount")}: {guess.amount ? `Rp ${formatPlain(guess.amount, locale)}` : L("tidak ketemu", "not found")}</li>
            <li>{L("Tanggal", "Date")}: {guess.date ?? L("tidak ketemu", "not found")}</li>
            <li>{L("Toko", "Shop")}: {guess.merchant ?? L("tidak ketemu", "not found")}</li>
          </ul>
          <div className="mt-3 flex gap-2">
            <Button className="flex-1" onClick={() => onApply(guess)}>
              {L("Pakai di form", "Use in form")}
            </Button>
            <Button variant="surface" className="flex-1" onClick={() => setGuess(null)}>
              {L("Abaikan", "Dismiss")}
            </Button>
          </div>
        </div>
      ) : null}
      {message ? <p className="mt-2 text-sm text-muted">{message}</p> : null}
      <p className="mt-2 text-xs text-muted">
        {L("Foto tetap di HP ini dan tidak ikut berkas buku. Ganti HP berarti foto tidak ikut pindah.", "Photos stay on this phone and are not inside the book file. A new phone will not have them.")}
      </p>
    </div>
  );
}
