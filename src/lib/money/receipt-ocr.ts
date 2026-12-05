import { parseReceiptText, type ReceiptGuess } from "./receipt.ts";

type OcrWorker = {
  recognize: (image: Blob) => Promise<{ data: { text: string } }>;
};

type CreateWorker = (
  lang: string,
  oem?: number,
  options?: { logger?: (message: { status?: string; progress?: number }) => void },
) => Promise<OcrWorker>;

let workerPromise: Promise<OcrWorker> | null = null;
let onProgress: ((progress: number) => void) | null = null;

async function worker(): Promise<OcrWorker> {
  if (!workerPromise) {
    workerPromise = (async () => {
      const mod = (await import("tesseract.js")) as { createWorker?: CreateWorker; default?: { createWorker?: CreateWorker } };
      const createWorker = mod.createWorker ?? mod.default?.createWorker;
      if (!createWorker) throw new Error("ocr");
      return createWorker("eng", 1, {
        logger: (message) => {
          if (message.status === "recognizing text" && typeof message.progress === "number") onProgress?.(message.progress);
        },
      });
    })().catch((error: unknown) => {
      workerPromise = null;
      throw error;
    });
  }
  return workerPromise;
}

/** Reads a receipt on this phone. The first run downloads the reader. */
export async function recognizeReceipt(blob: Blob, progress?: (value: number) => void): Promise<ReceiptGuess> {
  onProgress = progress ?? null;
  try {
    progress?.(0.02);
    const engine = await worker();
    const result = await engine.recognize(blob);
    return parseReceiptText(result.data.text ?? "");
  } finally {
    onProgress = null;
  }
}
