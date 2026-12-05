const DB_NAME = "dompetku-receipts";
const STORE = "photos";
const MAX_EDGE = 1280;

export type StoredPhoto = { id: string; blob: Blob };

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

export async function readReceiptBlobs(ids: string[]): Promise<StoredPhoto[]> {
  if (!ids.length || typeof indexedDB === "undefined") return [];
  const db = await openDb();
  try {
    const found = new Map<string, Blob>();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      for (const id of ids) {
        const request = tx.objectStore(STORE).get(id);
        request.onsuccess = () => {
          if (request.result instanceof Blob) found.set(id, request.result);
        };
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return ids.flatMap((id) => {
      const blob = found.get(id);
      return blob ? [{ id, blob }] : [];
    });
  } finally {
    db.close();
  }
}

export async function writeReceiptBlobs(photos: StoredPhoto[]): Promise<void> {
  if (!photos.length || typeof indexedDB === "undefined") return;
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      for (const photo of photos) tx.objectStore(STORE).put(photo.blob, photo.id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function deleteReceiptBlobs(ids: string[]): Promise<void> {
  if (!ids.length || typeof indexedDB === "undefined") return;
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      for (const id of ids) tx.objectStore(STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** Shrinks a phone photo so a receipt stays small on the device. */
export async function shrinkReceipt(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new Error("type");
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("canvas");
    context.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.72));
    if (!blob) throw new Error("blob");
    return blob;
  } finally {
    bitmap.close();
  }
}
