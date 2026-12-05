import type { Ledger } from "./types.ts";
import { buildDompetkuWorkbook, WORKBOOK_MIME, workbookBlob } from "./workbook.ts";

export { buildDompetkuWorkbook, WORKBOOK_MIME, workbookBlob };

/** The workbook is the account. The ledger argument is ignored. */
export function ledgerToXlsx(_ledger?: Ledger): Blob {
  return workbookBlob();
}

export function saveBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  window.setTimeout(() => anchor.remove(), 2_000);
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
