const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** Visible input grid. Formulas cover every row, including the blank yellow ones. */
const FIRST = 8;
const CATAT_LAST = 57;
const BUDGET_LAST = 24;
const WALLET_LAST = 22;
const KAT_LAST = 40;

const S = {
  normal: 0,
  header: 1,
  title: 2,
  muted: 3,
  section: 4,
  inText: 5,
  inMoney: 6,
  inDate: 7,
  autoText: 8,
  autoMoney: 9,
  autoOut: 10,
  autoIn: 11,
  big: 12,
  label: 13,
  exText: 14,
  exMoney: 15,
  exDate: 16,
  headerAuto: 17,
  autoDate: 18,
} as const;

type Cell = { v?: string | number | null; f?: string; s?: number };
type Validation = {
  sqref: string;
  formula1: string;
  formula2?: string;
  kind: "list" | "whole";
  title?: string;
  prompt?: string;
};
type SheetSpec = {
  name: string;
  rows: Cell[][];
  widths: number[];
  freeze?: number;
  filter?: string;
  merges?: string[];
  tab: string;
  selected?: boolean;
  heights?: Record<number, number>;
  validations?: Validation[];
  hidden?: boolean;
  zoom?: number;
  active?: string;
  drawing?: { rel: string; file: number };
};

function xmlEscape(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replaceAll("&", "\u0026amp;")
    .replaceAll("<", "\u0026lt;")
    .replaceAll(">", "\u0026gt;");
}

function colName(index: number): string {
  let n = index + 1;
  let name = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    name = String.fromCharCode(65 + rem) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

function cell(v: string | number | null, s = 0): Cell {
  return { v, s };
}

function formula(f: string, s = 0): Cell {
  return { f, s };
}

function excelSerial(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Math.round((Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1) - Date.UTC(1899, 11, 30)) / 86400000);
}

function stylesXml(): string {
  const fonts = [
    `<font><sz val="11"/><color rgb="FF1C1915"/><name val="Calibri"/></font>`,
    `<font><b/><sz val="12"/><color rgb="FFF6F3EC"/><name val="Calibri"/></font>`,
    `<font><b/><sz val="26"/><color rgb="FF145446"/><name val="Georgia"/></font>`,
    `<font><sz val="11"/><color rgb="FF6F685E"/><name val="Calibri"/></font>`,
    `<font><b/><sz val="14"/><color rgb="FF145446"/><name val="Calibri"/></font>`,
    `<font><b/><sz val="11"/><color rgb="FF9C3419"/><name val="Calibri"/></font>`,
    `<font><b/><sz val="11"/><color rgb="FF1C6B43"/><name val="Calibri"/></font>`,
    `<font><b/><sz val="20"/><color rgb="FF145446"/><name val="Georgia"/></font>`,
    `<font><b/><sz val="11"/><color rgb="FF1C1915"/><name val="Calibri"/></font>`,
  ];
  const paints = ["145446", "F4F1EA", "FDEFC2", "E5F2EB", "F8EBE6", "E7F3EC", "D9E8F6", "EFEAE1", "1C6B43"];
  const fills = [
    `<fill><patternFill patternType="none"/></fill>`,
    `<fill><patternFill patternType="gray125"/></fill>`,
    ...paints.map(
      (rgb) => `<fill><patternFill patternType="solid"><fgColor rgb="FF${rgb}"/><bgColor indexed="64"/></patternFill></fill>`,
    ),
  ];
  const borders = [
    `<border><left/><right/><top/><bottom/><diagonal/></border>`,
    `<border><left/><right/><top/><bottom style="thin"><color rgb="FFE3DCD0"/></bottom><diagonal/></border>`,
    `<border><left style="thin"><color rgb="FFE3DCD0"/></left><right style="thin"><color rgb="FFE3DCD0"/></right><top style="thin"><color rgb="FFE3DCD0"/></top><bottom style="thin"><color rgb="FFE3DCD0"/></bottom><diagonal/></border>`,
  ];
  const xf = (numFmtId: number, fontId: number, fillId: number, borderId: number, align = "") => {
    const apply = `applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"${align ? ' applyAlignment="1"' : ""}`;
    return `<xf numFmtId="${numFmtId}" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0" ${apply}>${align}</xf>`;
  };
  const xfs = [
    `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>`,
    xf(0, 1, 2, 0, `<alignment horizontal="left" vertical="center" wrapText="1"/>`),
    xf(0, 2, 0, 0, `<alignment vertical="center"/>`),
    xf(0, 3, 0, 0, `<alignment wrapText="1" vertical="center"/>`),
    xf(0, 4, 9, 0, `<alignment vertical="center"/>`),
    xf(0, 0, 4, 2, `<alignment vertical="center"/>`),
    xf(164, 0, 4, 2, `<alignment horizontal="right" vertical="center"/>`),
    xf(165, 0, 4, 2, `<alignment horizontal="center" vertical="center"/>`),
    xf(0, 0, 5, 1, `<alignment vertical="center"/>`),
    xf(164, 8, 5, 1, `<alignment horizontal="right" vertical="center"/>`),
    xf(164, 5, 6, 1, `<alignment horizontal="right" vertical="center"/>`),
    xf(164, 6, 7, 1, `<alignment horizontal="right" vertical="center"/>`),
    xf(164, 7, 5, 0, `<alignment horizontal="right" vertical="center"/>`),
    xf(0, 8, 0, 0, `<alignment vertical="center"/>`),
    xf(0, 0, 8, 2, `<alignment vertical="center"/>`),
    xf(164, 0, 8, 2, `<alignment horizontal="right" vertical="center"/>`),
    xf(165, 0, 8, 2, `<alignment horizontal="center" vertical="center"/>`),
    xf(0, 1, 10, 0, `<alignment horizontal="left" vertical="center" wrapText="1"/>`),
    xf(165, 0, 5, 1, `<alignment horizontal="center" vertical="center"/>`),
  ];
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0;[Red]-#,##0"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts>
<fonts count="${fonts.length}">${fonts.join("")}</fonts>
<fills count="${fills.length}">${fills.join("")}</fills>
<borders count="${borders.length}">${borders.join("")}</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${xfs.length}">${xfs.join("")}</cellXfs>
</styleSheet>`;
}

function sheetXml(sheet: SheetSpec): string {
  const width = Math.max(1, ...sheet.rows.map((row) => row.length));
  const lastCol = colName(width - 1);
  const lastRow = Math.max(1, sheet.rows.length);
  const cols = sheet.widths
    .map((size, index) => `<col min="${index + 1}" max="${index + 1}" width="${size}" customWidth="1"/>`)
    .join("");
  const body = sheet.rows
    .map((row, rowIndex) => {
      const height = sheet.heights?.[rowIndex + 1];
      const heightAttr = height ? ` ht="${height}" customHeight="1"` : "";
      const cells = row
        .map((item, column) => {
          const ref = `${colName(column)}${rowIndex + 1}`;
          const style = item.s ? ` s="${item.s}"` : "";
          if ((item.v == null || item.v === "") && !item.f) return item.s ? `<c r="${ref}" s="${item.s}"/>` : "";
          if (item.f) return `<c r="${ref}"${style}><f>${xmlEscape(item.f)}</f></c>`;
          if (typeof item.v === "number" && Number.isFinite(item.v)) return `<c r="${ref}"${style}><v>${item.v}</v></c>`;
          return `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${xmlEscape(String(item.v))}</t></is></c>`;
        })
        .join("");
      return `<row r="${rowIndex + 1}"${heightAttr}>${cells}</row>`;
    })
    .join("");
  const zoom = sheet.zoom ? ` zoomScale="${sheet.zoom}"` : "";
  const selected = sheet.selected ? ` tabSelected="1"` : "";
  const active = sheet.active ?? `A${(sheet.freeze ?? 0) + 1}`;
  const pane = sheet.freeze
    ? `<sheetViews><sheetView${selected}${zoom} workbookViewId="0"><pane ySplit="${sheet.freeze}" topLeftCell="A${sheet.freeze + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="${active}" sqref="${active}"/></sheetView></sheetViews>`
    : `<sheetViews><sheetView${selected}${zoom} workbookViewId="0"><selection activeCell="${active}" sqref="${active}"/></sheetView></sheetViews>`;
  const filter = sheet.filter ? `<autoFilter ref="${sheet.filter}"/>` : "";
  const merges =
    sheet.merges && sheet.merges.length > 0
      ? `<mergeCells count="${sheet.merges.length}">${sheet.merges.map((ref) => `<mergeCell ref="${ref}"/>`).join("")}</mergeCells>`
      : "";
  const validations =
    sheet.validations && sheet.validations.length > 0
      ? `<dataValidations count="${sheet.validations.length}">${sheet.validations
          .map((rule) => {
            const type = rule.kind === "whole" ? `type="whole" operator="between"` : `type="list"`;
            const title = rule.title ? ` promptTitle="${xmlEscape(rule.title)}"` : "";
            const prompt = rule.prompt ? ` prompt="${xmlEscape(rule.prompt)}"` : "";
            const second = rule.formula2 ? `<formula2>${xmlEscape(rule.formula2)}</formula2>` : "";
            return `<dataValidation ${type} allowBlank="1" showErrorMessage="1" showInputMessage="1"${title}${prompt} sqref="${rule.sqref}"><formula1>${xmlEscape(rule.formula1)}</formula1>${second}</dataValidation>`;
          })
          .join("")}</dataValidations>`
      : "";
  const drawing = sheet.drawing ? `<drawing r:id="${sheet.drawing.rel}"/>` : "";
  const xmlnsR = sheet.drawing ? ` xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"` : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"${xmlnsR}>
<sheetPr><tabColor rgb="FF${sheet.tab}"/><pageSetUpPr fitToPage="1"/></sheetPr>
<dimension ref="A1:${lastCol}${lastRow}"/>
${pane}
<sheetFormatPr defaultRowHeight="20"/>
<cols>${cols}</cols>
<sheetData>${body}</sheetData>
${filter}
${merges}
${validations}
<pageMargins left="0.5" right="0.5" top="0.55" bottom="0.5" header="0.25" footer="0.25"/>
<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0" paperSize="9"/>
${drawing}
</worksheet>`;
}

function contentTypes(sheetCount: number): string {
  const sheets = Array.from({ length: sheetCount }, (_, index) => {
    return `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`;
  }).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
${sheets}
<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>
<Override PartName="/xl/charts/chart1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>
</Types>`;
}

function workbookXml(sheets: SheetSpec[]): string {
  const list = sheets
    .map((sheet, index) => {
      const state = sheet.hidden ? ` state="hidden"` : "";
      return `<sheet name="${xmlEscape(sheet.name)}" sheetId="${index + 1}"${state} r:id="rId${index + 1}"/>`;
    })
    .join("");
  const names = [
    ["ctTgl", `Catat!$A$${FIRST}:$A$${CATAT_LAST}`],
    ["ctJenis", `Catat!$B$${FIRST}:$B$${CATAT_LAST}`],
    ["ctNom", `Catat!$C$${FIRST}:$C$${CATAT_LAST}`],
    ["ctDom", `Catat!$D$${FIRST}:$D$${CATAT_LAST}`],
    ["ctKat", `Catat!$E$${FIRST}:$E$${CATAT_LAST}`],
    ["ctTujuan", `Catat!$G$${FIRST}:$G$${CATAT_LAST}`],
    ["htInduk", `Hitung!$A$${FIRST}:$A$${CATAT_LAST}`],
    ["dkAwal", "Catat!$J$8"],
    ["dkAkhir", "Catat!$J$9"],
  ]
    .map(([name, ref]) => `<definedName name="${name}">${ref}</definedName>`)
    .join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<workbookPr/>
<bookViews><workbookView activeTab="0" windowWidth="28000" windowHeight="16000"/></bookViews>
<sheets>${list}</sheets>
<definedNames>${names}</definedNames>
<calcPr calcMode="auto" fullCalcOnLoad="1"/>
</workbook>`;
}

function workbookRels(sheetCount: number): string {
  const sheets = Array.from({ length: sheetCount }, (_, index) => {
    const id = index + 1;
    return `<Relationship Id="rId${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${id}.xml"/>`;
  }).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets}<Relationship Id="rId${sheetCount + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
}

const ROOT_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;

function drawingXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart">
<xdr:twoCellAnchor>
<xdr:from><xdr:col>5</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>7</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>
<xdr:to><xdr:col>12</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>22</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>
<xdr:graphicFrame macro="">
<xdr:nvGraphicFramePr><xdr:cNvPr id="2" name="Bagan bulan"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>
<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>
<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rId1"/></a:graphicData></a:graphic>
</xdr:graphicFrame>
<xdr:clientData/>
</xdr:twoCellAnchor>
</xdr:wsDr>`;
}

function chartXml(): string {
  const series = [
    { name: "Pemasukan", ref: "Ringkasan!$B$10:$B$21", color: "1C6B43" },
    { name: "Pengeluaran", ref: "Ringkasan!$C$10:$C$21", color: "9C3419" },
  ];
  const bars = series
    .map(
      (item, index) =>
        `<c:ser><c:idx val="${index}"/><c:order val="${index}"/><c:tx><c:v>${item.name}</c:v></c:tx><c:spPr><a:solidFill><a:srgbClr val="${item.color}"/></a:solidFill></c:spPr><c:cat><c:strRef><c:f>Ringkasan!$A$10:$A$21</c:f></c:strRef></c:cat><c:val><c:numRef><c:f>${item.ref}</c:f></c:numRef></c:val></c:ser>`,
    )
    .join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<c:chart>
<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1200"/></a:pPr><a:r><a:rPr lang="id-ID" sz="1400" b="1"><a:solidFill><a:srgbClr val="145446"/></a:solidFill><a:latin typeface="Georgia"/></a:rPr><a:t>Pemasukan dan pengeluaran</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>
<c:plotArea><c:layout/>
<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>${bars}<c:axId val="1"/><c:axId val="2"/></c:barChart>
<c:catAx><c:axId val="1"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/><c:crossAx val="2"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/></c:catAx>
<c:valAx><c:axId val="2"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:majorGridlines/><c:numFmt formatCode="#,##0" sourceLinked="0"/><c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="1"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>
</c:plotArea>
<c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend>
<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/>
</c:chart>
</c:chartSpace>`;
}

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function concat(parts: Array<number[] | Uint8Array>): Uint8Array {
  const size = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function u16(value: number): number[] {
  return [value & 255, (value >> 8) & 255];
}

function u32(value: number): number[] {
  return [value & 255, (value >> 8) & 255, (value >> 16) & 255, (value >>> 24) & 255];
}

function zipStore(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const encoder = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  const time = u16(12 << 11);
  const date = u16(((2026 - 1980) << 9) | (9 << 5) | 26);
  for (const file of files) {
    const name = encoder.encode(file.name);
    const crc = crc32(file.data);
    const local = concat([
      u32(0x04034b50), u16(20), u16(0x800), u16(0), time, date, u32(crc), u32(file.data.length), u32(file.data.length), u16(name.length), u16(0), name, file.data,
    ]);
    locals.push(local);
    centrals.push(concat([
      u32(0x02014b50), u16(20), u16(20), u16(0x800), u16(0), time, date, u32(crc), u32(file.data.length), u32(file.data.length),
      u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset), name,
    ]));
    offset += local.length;
  }
  const central = concat(centrals);
  const end = concat([u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length), u32(central.length), u32(offset), u16(0)]);
  return concat([...locals, central, end]);
}

function blank(width: number): Cell[] {
  return Array.from({ length: width }, () => cell(null));
}

function header(labels: string[], style = S.header): Cell[] {
  return labels.map((label) => cell(label, style));
}

type Tx = { date: string; jenis: "Pemasukan" | "Pengeluaran" | "Pindah"; amount: number; wallet: string; category: string; note: string; dest?: string };
type Budget = { name: string; category: string; cap: number };
type Wallet = { name: string; type: string; opening: number };
type Category = { name: string; type: string; parent: string };

const TXS: Tx[] = [
  { date: "2026-09-01", jenis: "Pemasukan", amount: 15000000, wallet: "BCA", category: "Gaji", note: "Gaji September" },
  { date: "2026-09-12", jenis: "Pemasukan", amount: 2500000, wallet: "BCA", category: "Freelance", note: "Proyek landing page" },
  { date: "2026-09-05", jenis: "Pengeluaran", amount: 62000, wallet: "Tunai", category: "Makanan & Minuman", note: "Makan siang" },
  { date: "2026-09-08", jenis: "Pengeluaran", amount: 150000, wallet: "BCA", category: "Transportasi", note: "Bensin" },
  { date: "2026-09-14", jenis: "Pengeluaran", amount: 85000, wallet: "GoPay", category: "Hiburan", note: "Bioskop" },
  { date: "2026-09-18", jenis: "Pengeluaran", amount: 210000, wallet: "BCA", category: "Makanan & Minuman", note: "Belanja sayur" },
  { date: "2026-09-22", jenis: "Pengeluaran", amount: 28000, wallet: "GoPay", category: "Sarapan", note: "Kopi susu" },
  { date: "2026-09-20", jenis: "Pindah", amount: 500000, wallet: "BCA", category: "", note: "Tarik tunai", dest: "Tunai" },
];

const BUDGETS: Budget[] = [
  { name: "Makanan", category: "Makanan & Minuman", cap: 2000000 },
  { name: "Transport", category: "Transportasi", cap: 800000 },
  { name: "Hiburan", category: "Hiburan", cap: 300000 },
  { name: "Semua pengeluaran", category: "", cap: 6000000 },
];

const WALLETS: Wallet[] = [
  { name: "Tunai", type: "Tunai", opening: 450000 },
  { name: "BCA", type: "Bank", opening: 6200000 },
  { name: "GoPay", type: "Dompet digital", opening: 1200000 },
];

const CATEGORIES: Category[] = [
  { name: "Makanan & Minuman", type: "Pengeluaran", parent: "" },
  { name: "Sarapan", type: "Pengeluaran", parent: "Makanan & Minuman" },
  { name: "Transportasi", type: "Pengeluaran", parent: "" },
  { name: "Tagihan", type: "Pengeluaran", parent: "" },
  { name: "Belanja", type: "Pengeluaran", parent: "" },
  { name: "Hiburan", type: "Pengeluaran", parent: "" },
  { name: "Kesehatan", type: "Pengeluaran", parent: "" },
  { name: "Pulsa", type: "Pengeluaran", parent: "Tagihan" },
  { name: "Gaji", type: "Pemasukan", parent: "" },
  { name: "Freelance", type: "Pemasukan", parent: "" },
  { name: "Pemasukan lain", type: "Pemasukan", parent: "" },
  { name: "Piutang", type: "Utang & piutang", parent: "" },
  { name: "Utang", type: "Utang & piutang", parent: "" },
];

function spentFormula(row: number): string {
  return `IF(A${row}="","",SUMPRODUCT((ctJenis="Pengeluaran")*(ctNom)*(ctTgl>=dkAwal)*(ctTgl<=dkAkhir)*(((B${row}="")+(ctKat=B${row})+(htInduk=B${row}))>0)))`;
}

function walletFormula(row: number): string {
  return `IF(A${row}="","",N(C${row})+SUMIFS(ctNom,ctDom,A${row},ctJenis,"Pemasukan")-SUMIFS(ctNom,ctDom,A${row},ctJenis,"Pengeluaran")-SUMIFS(ctNom,ctDom,A${row},ctJenis,"Pindah")+SUMIFS(ctNom,ctTujuan,A${row},ctJenis,"Pindah"))`;
}

function buildSheets(): SheetSpec[] {
  const jenis = "Daftar!$A$2:$A$4";
  const ya = "Daftar!$B$2:$B$3";
  const tipeDompet = "Daftar!$C$2:$C$7";
  const tipeKat = "Daftar!$D$2:$D$4";
  const freq = "Daftar!$E$2:$E$4";
  const namaDompet = `Dompet!$A$${FIRST}:$A$${WALLET_LAST}`;
  const namaKat = `Kategori!$A$${FIRST}:$A$${KAT_LAST}`;

  const catat: Cell[][] = [
    [cell("Catat pemasukan atau pengeluaran", S.title)],
    [cell("Ketik di sel kuning. Pilih Pemasukan, Pengeluaran, atau Pindah. Nominal selalu positif, tanpa tanda minus.", S.muted)],
    [cell("Kuning = ketik di sini", S.inText), cell(null), cell("Hijau = otomatis, jangan diubah", S.autoText), cell(null), cell("Biru = contoh, boleh dihapus", S.exText)],
    [cell("ISI DI SINI", S.section)],
    [cell("Baris biru contoh milik Alya. Hapus kalau mulai dari nol. Baris kuning kosong siap dipakai. Pindah antar dompet tidak dihitung sebagai pemasukan atau pengeluaran.", S.muted)],
    blank(12),
    [...header(["Tanggal", "Jenis", "Nominal (Rp)", "Dompet", "Kategori", "Catatan", "Dompet tujuan"]), ...blank(5)],
  ];
  for (let index = 0; index <= CATAT_LAST - FIRST; index += 1) {
    const tx = TXS[index];
    if (!tx) {
      catat.push([
        cell(null, S.inDate),
        cell(null, S.inText),
        cell(null, S.inMoney),
        cell(null, S.inText),
        cell(null, S.inText),
        cell(null, S.inText),
        cell(null, S.inText),
      ]);
      continue;
    }
    catat.push([
      cell(excelSerial(tx.date), S.exDate),
      cell(tx.jenis, S.exText),
      cell(tx.amount, S.exMoney),
      cell(tx.wallet, S.exText),
      cell(tx.category, S.exText),
      cell(tx.note, S.exText),
      cell(tx.dest ?? "", S.exText),
    ]);
  }
  const side = (row: number, label: string, value: Cell, labelStyle: number = S.label) => {
    const line = catat[row - 1];
    if (!line) return;
    while (line.length < 12) line.push(cell(null));
    line[8] = cell(label, labelStyle);
    line[9] = value;
  };
  side(1, "Bulan ini", cell("otomatis", S.headerAuto), S.headerAuto);
  side(2, "Pemasukan", formula(`SUMIFS(ctNom,ctJenis,"Pemasukan",ctTgl,">="&dkAwal,ctTgl,"<="&dkAkhir)`, S.autoIn));
  side(3, "Pengeluaran", formula(`SUMIFS(ctNom,ctJenis,"Pengeluaran",ctTgl,">="&dkAwal,ctTgl,"<="&dkAkhir)`, S.autoOut));
  side(4, "Selisih", formula("J2-J3", S.big));
  side(6, "Saldo dompet", formula(`SUMPRODUCT((Dompet!$A$${FIRST}:$A$${WALLET_LAST}<>"")*(Dompet!$E$${FIRST}:$E$${WALLET_LAST}<>"Tidak")*(Dompet!$D$${FIRST}:$D$${WALLET_LAST}))`, S.big));
  side(8, "Dari", formula("DATE(YEAR(TODAY()),MONTH(TODAY()),1)", S.autoDate));
  side(9, "Sampai", formula("EOMONTH(J8,0)", S.autoDate));
  side(11, "Pindah tidak masuk angka di atas.", cell(null), S.muted);

  const anggaran: Cell[][] = [
    [cell("Atur anggaran", S.title)],
    [cell("Isi tiga kolom kuning: nama, kategori, dan plafon. Terpakai, sisa, dan status terhitung dari pengeluaran bulan ini.", S.muted)],
    [cell("Kuning = ketik plafon", S.inText), cell(null), cell("Hijau = terpakai dan sisa", S.autoText), cell(null), cell("Kosongkan kategori untuk semua pengeluaran", S.muted)],
    [cell("ISI PLAFON DI SINI", S.section)],
    [cell("Subkategori ikut induk. Contoh: Sarapan masuk ke anggaran Makanan & Minuman. Kalau kategori dikosongkan, plafon berlaku untuk seluruh pengeluaran.", S.muted)],
    blank(6),
    [
      cell("Nama anggaran", S.header),
      cell("Kategori", S.header),
      cell("Plafon (Rp)", S.header),
      cell("Terpakai", S.headerAuto),
      cell("Sisa", S.headerAuto),
      cell("Status", S.headerAuto),
    ],
  ];
  for (let index = 0; index <= BUDGET_LAST - FIRST; index += 1) {
    const row = FIRST + index;
    const budget = BUDGETS[index];
    const tail: Cell[] = [
      formula(spentFormula(row), S.autoOut),
      formula(`IF(OR(A${row}="",C${row}=""),"",N(C${row})-N(D${row}))`, S.autoMoney),
      formula(
        `IF(OR(A${row}="",C${row}=""),"",IF(N(D${row})<=0,"Belum ada",IF(N(D${row})>=N(C${row}),"Lewat",IF(N(D${row})>=N(C${row})*0.75,"Hati-hati","Aman"))))`,
        S.autoText,
      ),
    ];
    if (!budget) {
      anggaran.push([cell(null, S.inText), cell(null, S.inText), cell(null, S.inMoney), ...tail]);
      continue;
    }
    anggaran.push([
      cell(budget.name, S.exText),
      cell(budget.category, S.exText),
      cell(budget.cap, S.exMoney),
      ...tail,
    ]);
  }

  const dompet: Cell[][] = [
    [cell("Dompet", S.title)],
    [cell("Isi nama dan saldo awal di sel kuning. Saldo sekarang mengikuti lembar Catat.", S.muted)],
    [cell("Tambah dompet baru di baris kuning kosong.", S.section)],
    blank(5),
    blank(5),
    blank(5),
    header(["Nama", "Tipe", "Saldo awal (Rp)", "Saldo sekarang", "Ikut total"]),
  ];
  for (let index = 0; index <= WALLET_LAST - FIRST; index += 1) {
    const row = FIRST + index;
    const wallet = WALLETS[index];
    const saldo = formula(walletFormula(row), S.autoMoney);
    if (!wallet) {
      dompet.push([cell(null, S.inText), cell(null, S.inText), cell(null, S.inMoney), saldo, cell("Ya", S.inText)]);
      continue;
    }
    dompet.push([cell(wallet.name, S.exText), cell(wallet.type, S.exText), cell(wallet.opening, S.exMoney), saldo, cell("Ya", S.exText)]);
  }

  const kategori: Cell[][] = [
    [cell("Kategori", S.title)],
    [cell("Mau kategori lain? Tulis namanya di baris kuning kosong, lalu pilih jenisnya. Induk diisi hanya untuk subkategori.", S.muted)],
    [cell("TAMBAH KATEGORI DI BARIS KUNING", S.section)],
    blank(3),
    blank(3),
    blank(3),
    header(["Nama", "Jenis", "Induk (kalau subkategori)"]),
  ];
  for (let index = 0; index <= KAT_LAST - FIRST; index += 1) {
    const category = CATEGORIES[index];
    if (!category) {
      kategori.push([cell(null, S.inText), cell(null, S.inText), cell(null, S.inText)]);
      continue;
    }
    kategori.push([cell(category.name, S.exText), cell(category.type, S.exText), cell(category.parent, S.exText)]);
  }

  const months = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
  const ringkasan: Cell[][] = [
    [cell("Ringkasan", S.title)],
    [cell("Lembar ini otomatis. Untuk mencatat, kembali ke lembar Catat. Untuk plafon, ke lembar Anggaran.", S.muted)],
    [cell("Pemasukan bulan ini", S.label), formula("Catat!J2", S.autoIn)],
    [cell("Pengeluaran bulan ini", S.label), formula("Catat!J3", S.autoOut)],
    [cell("Selisih", S.label), formula("Catat!J4", S.big)],
    [cell("Saldo dompet", S.label), formula("Catat!J6", S.big)],
    blank(4),
    [cell("Per bulan", S.section)],
    [...header(["Bulan", "Pemasukan", "Pengeluaran", "Selisih"]), cell(null)],
  ];
  months.forEach((month, index) => {
    const row = 10 + index;
    const start = `DATE(YEAR(dkAwal),${index + 1},1)`;
    const end = `EDATE(${start},1)`;
    ringkasan.push([
      cell(month, S.label),
      formula(`SUMIFS(ctNom,ctJenis,"Pemasukan",ctTgl,">="&${start},ctTgl,"<"&${end})`, S.autoIn),
      formula(`SUMIFS(ctNom,ctJenis,"Pengeluaran",ctTgl,">="&${start},ctTgl,"<"&${end})`, S.autoOut),
      formula(`B${row}-C${row}`, S.autoMoney),
    ]);
  });
  ringkasan.push(blank(4));
  ringkasan.push([cell("Per kategori, bulan ini. Angka ini tidak menggabungkan subkategori. Penggabungan ada di lembar Anggaran.", S.muted)]);
  ringkasan.push(header(["Kategori", "Jenis", "Pengeluaran", "Pemasukan"]));
  const catStart = ringkasan.length + 1;
  for (let index = 0; index < 16; index += 1) {
    const source = FIRST + index;
    const row = catStart + index;
    ringkasan.push([
      formula(`IF(Kategori!A${source}="","",Kategori!A${source})`, S.autoText),
      formula(`IF(A${row}="","",Kategori!B${source})`, S.autoText),
      formula(`IF(A${row}="","",SUMIFS(ctNom,ctJenis,"Pengeluaran",ctKat,A${row},ctTgl,">="&dkAwal,ctTgl,"<="&dkAkhir))`, S.autoOut),
      formula(`IF(A${row}="","",SUMIFS(ctNom,ctJenis,"Pemasukan",ctKat,A${row},ctTgl,">="&dkAwal,ctTgl,"<="&dkAkhir))`, S.autoIn),
    ]);
  }

  const berulang: Cell[][] = [
    [cell("Pengingat tagihan", S.title)],
    [cell("Ini hanya daftar ingat. Saat tagihan dibayar, catat lagi di lembar Catat sebagai Pengeluaran.", S.muted)],
    [cell("ISI JADWAL DI SINI", S.section)],
    blank(4),
    blank(4),
    blank(4),
    header(["Nama", "Nominal (Rp)", "Frekuensi", "Catatan"]),
  ];
  const rules = [
    ["Internet rumah", 329000, "Bulanan", "Bayar tiap tanggal 25"],
    ["Listrik PLN", 485000, "Bulanan", "Cek token"],
  ] as const;
  for (let index = 0; index < 8; index += 1) {
    const rule = rules[index];
    if (!rule) {
      berulang.push([cell(null, S.inText), cell(null, S.inMoney), cell(null, S.inText), cell(null, S.inText)]);
      continue;
    }
    berulang.push([cell(rule[0], S.exText), cell(rule[1], S.exMoney), cell(rule[2], S.exText), cell(rule[3], S.exText)]);
  }

  const hitung: Cell[][] = [];
  for (let row = 1; row <= CATAT_LAST; row += 1) {
    if (row < FIRST) {
      hitung.push([cell(null)]);
      continue;
    }
    hitung.push([formula(`IF(Catat!E${row}="","",IFERROR(VLOOKUP(Catat!E${row},Kategori!$A$${FIRST}:$C$${KAT_LAST},3,FALSE),""))`)]);
  }

  const daftar: Cell[][] = [
    header(["Jenis", "Ya/Tidak", "Tipe dompet", "Jenis kategori", "Frekuensi"]),
    [cell("Pemasukan"), cell("Ya"), cell("Tunai"), cell("Pengeluaran"), cell("Harian")],
    [cell("Pengeluaran"), cell("Tidak"), cell("Bank"), cell("Pemasukan"), cell("Mingguan")],
    [cell("Pindah"), cell(null), cell("Dompet digital"), cell("Utang & piutang"), cell("Bulanan")],
    [cell(null), cell(null), cell("Target")],
    [cell(null), cell(null), cell("Kredit")],
    [cell(null), cell(null), cell("Lainnya")],
  ];

  return [
    {
      name: "Catat",
      rows: catat,
      widths: [16, 16, 18, 16, 24, 28, 18, 3, 22, 20, 16, 18],
      freeze: 7,
      filter: `A7:G${CATAT_LAST}`,
      merges: ["A1:G1", "A2:G2", "A4:G4", "A5:G5"],
      tab: "9C3419",
      selected: true,
      zoom: 120,
      active: "A16",
      heights: { 1: 40, 2: 32, 3: 24, 4: 26, 5: 36, 7: 24 },
      validations: [
        { kind: "list", sqref: `B${FIRST}:B${CATAT_LAST}`, formula1: jenis, title: "Jenis", prompt: "Pilih Pemasukan, Pengeluaran, atau Pindah." },
        { kind: "list", sqref: `D${FIRST}:D${CATAT_LAST}`, formula1: namaDompet, title: "Dompet", prompt: "Pilih dompet. Tambah dompet baru di lembar Dompet." },
        { kind: "list", sqref: `E${FIRST}:E${CATAT_LAST}`, formula1: namaKat, title: "Kategori", prompt: "Pilih kategori. Kategori baru ditulis di lembar Kategori." },
        { kind: "list", sqref: `G${FIRST}:G${CATAT_LAST}`, formula1: namaDompet, title: "Dompet tujuan", prompt: "Isi hanya jika jenisnya Pindah." },
      ],
    },
    {
      name: "Anggaran",
      rows: anggaran,
      widths: [26, 26, 18, 18, 18, 16],
      freeze: 7,
      filter: `A7:F${BUDGET_LAST}`,
      merges: ["A1:F1", "A2:F2", "A4:F4", "A5:F5"],
      tab: "1C6B43",
      zoom: 120,
      active: "A12",
      heights: { 1: 40, 2: 32, 3: 24, 4: 26, 5: 36, 7: 24 },
      validations: [
        { kind: "list", sqref: `B${FIRST}:B${BUDGET_LAST}`, formula1: namaKat, title: "Kategori anggaran", prompt: "Pilih satu kategori, atau kosongkan untuk semua pengeluaran." },
      ],
    },
    {
      name: "Dompet",
      rows: dompet,
      widths: [22, 18, 20, 20, 14],
      freeze: 7,
      filter: `A7:E${WALLET_LAST}`,
      merges: ["A1:E1", "A2:E2", "A3:E3"],
      tab: "1D4E78",
      zoom: 120,
      active: "A11",
      heights: { 1: 36, 2: 28, 3: 24, 7: 24 },
      validations: [
        { kind: "list", sqref: `B${FIRST}:B${WALLET_LAST}`, formula1: tipeDompet, title: "Tipe", prompt: "Pilih tipe dompet." },
        { kind: "list", sqref: `E${FIRST}:E${WALLET_LAST}`, formula1: ya, title: "Ikut total", prompt: "Ya supaya saldo ini masuk total. Tidak kalau ingin disembunyikan." },
      ],
    },
    {
      name: "Kategori",
      rows: kategori,
      widths: [28, 22, 32],
      freeze: 7,
      filter: `A7:C${KAT_LAST}`,
      merges: ["A1:C1", "A2:C2", "A3:C3"],
      tab: "8D5A12",
      zoom: 120,
      active: "A21",
      heights: { 1: 36, 2: 32, 3: 24, 7: 24 },
      validations: [
        { kind: "list", sqref: `B${FIRST}:B${KAT_LAST}`, formula1: tipeKat, title: "Jenis kategori", prompt: "Pengeluaran, Pemasukan, atau Utang & piutang." },
        { kind: "list", sqref: `C${FIRST}:C${KAT_LAST}`, formula1: namaKat, title: "Induk", prompt: "Kosongkan kalau ini bukan subkategori." },
      ],
    },
    {
      name: "Ringkasan",
      rows: ringkasan,
      widths: [34, 18, 18, 16, 14, 14],
      merges: ["A1:D1", "A2:D2", "A8:D8"],
      tab: "145446",
      zoom: 110,
      heights: { 1: 36, 2: 28, 8: 24 },
      drawing: { rel: "rId1", file: 1 },
    },
    {
      name: "Berulang",
      rows: berulang,
      widths: [24, 18, 16, 36],
      freeze: 7,
      merges: ["A1:D1", "A2:D2", "A3:D3"],
      tab: "8D5A12",
      zoom: 120,
      active: "A10",
      heights: { 1: 36, 2: 32, 3: 24, 7: 24 },
      validations: [{ kind: "list", sqref: "C8:C15", formula1: freq, title: "Frekuensi", prompt: "Seberapa sering tagihan ini." }],
    },
    { name: "Hitung", rows: hitung, widths: [24], tab: "6F685E", hidden: true },
    { name: "Daftar", rows: daftar, widths: [16, 12, 18, 20, 14], tab: "6F685E", hidden: true },
  ];
}

export function buildDompetkuWorkbook(): Uint8Array {
  const sheets = buildSheets();
  const encoder = new TextEncoder();
  const files: { name: string; data: Uint8Array }[] = [
    { name: "[Content_Types].xml", data: encoder.encode(contentTypes(sheets.length)) },
    { name: "_rels/.rels", data: encoder.encode(ROOT_RELS) },
    { name: "xl/workbook.xml", data: encoder.encode(workbookXml(sheets)) },
    { name: "xl/_rels/workbook.xml.rels", data: encoder.encode(workbookRels(sheets.length)) },
    { name: "xl/styles.xml", data: encoder.encode(stylesXml()) },
  ];
  sheets.forEach((sheet, index) => {
    files.push({ name: `xl/worksheets/sheet${index + 1}.xml`, data: encoder.encode(sheetXml(sheet)) });
    if (sheet.drawing) {
      files.push({
        name: `xl/worksheets/_rels/sheet${index + 1}.xml.rels`,
        data: encoder.encode(
          `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="${sheet.drawing.rel}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing${sheet.drawing.file}.xml"/></Relationships>`,
        ),
      });
    }
  });
  files.push(
    { name: "xl/drawings/drawing1.xml", data: encoder.encode(drawingXml()) },
    {
      name: "xl/drawings/_rels/drawing1.xml.rels",
      data: encoder.encode(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart1.xml"/></Relationships>`,
      ),
    },
    { name: "xl/charts/chart1.xml", data: encoder.encode(chartXml()) },
  );
  return zipStore(files);
}

export function workbookBlob(): Blob {
  const bytes = buildDompetkuWorkbook();
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy], { type: XLSX_MIME });
}

export const WORKBOOK_MIME = XLSX_MIME;
