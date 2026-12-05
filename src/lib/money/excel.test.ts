import assert from "node:assert/strict";
import { test } from "node:test";
import { buildDompetkuWorkbook } from "./workbook.ts";

test("dompetku workbook opens on the entry sheets", () => {
  const bytes = buildDompetkuWorkbook();
  assert.equal(bytes[0], 0x50);
  assert.equal(bytes[1], 0x4b);
  const text = new TextDecoder().decode(bytes);
  for (const name of ["Catat", "Anggaran", "Dompet", "Kategori", "Ringkasan"]) {
    assert.match(text, new RegExp(`name="${name}"`));
  }
  assert.match(text, /Catat pemasukan atau pengeluaran/);
  assert.match(text, /Atur anggaran/);
  assert.match(text, /ISI DI SINI/);
  assert.match(text, /ISI PLAFON DI SINI/);
  assert.match(text, /Pemasukan/);
  assert.match(text, /Pengeluaran/);
  assert.match(text, /Plafon \(Rp\)/);
  assert.match(text, /Makanan \u0026amp; Minuman/);
  assert.match(text, /SUMIFS/);
  assert.match(text, /SUMPRODUCT/);
  assert.match(text, /activeTab="0"/);
  assert.match(text, /state="hidden"/);
  for (const part of text.split("<?xml").slice(1)) {
    const xml = part.split("PK")[0] ?? "";
    const bare = xml.replace(/&(?:amp|lt|gt|quot|apos);/g, "");
    assert.equal(bare.includes("&"), false);
  }
});
