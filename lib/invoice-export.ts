// lib/invoice-export.ts
// Requires: npm install docx jspdf html2canvas-pro
import {
  AlignmentType,
  BorderStyle,
  Document,
  ImageRun,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  WidthType,
} from "docx";

export type InvoiceExport = {
  company: { name: string; address: string; phone: string; website: string };
  logoSrc: string;
  invoiceNo: string;
  date: string; // already formatted
  terms: string;
  dueDate: string; // already formatted
  clientRows: [string, string][];
  productDescription: string;
  items: {
    product: string;
    description: string;
    boxed: boolean;
    qty: string;
    price: string;
    total: string;
  }[];
  subtotal: string;
  discount: string; // "" = hidden
  downpayment: string; // "" = hidden
  balance: string;
  conditions: string;
  paymentNote: string;
  bankName: string;
  accountName: string;
  accountNo: string;
  footer: string;
};

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ───────────────────────── PDF ─────────────────────────
 * Captures the on-screen preview, so the PDF looks the same as what you see.
 * Pages are cut between rows / blocks, not through a line of text.
 */
export async function downloadPdf(el: HTMLElement, filename: string) {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import("html2canvas-pro"),
    import("jspdf"),
  ]);

  // Tailwind makes <img> display:block, which shifts text down in the capture.
  const fix = document.createElement("style");
  fix.textContent = "img { display: inline-block !important; }";
  document.head.appendChild(fix);

  const breaks: number[] = []; // safe cut positions, in CSS px
  let cssHeight = 0;

  try {
    await document.fonts.ready;
    const canvas = await html2canvas(el, {
      scale: 2,
      useCORS: true,
      backgroundColor: "#ffffff",
      windowWidth: 1280,
      onclone: (_doc, clone) => {
        // Same width on every device, no screen-only border/shadow.
        Object.assign(clone.style, {
          width: "794px",
          minWidth: "794px",
          maxWidth: "794px",
          margin: "0",
          border: "0",
          boxShadow: "none",
        });
        const top = clone.getBoundingClientRect().top;
        cssHeight = clone.getBoundingClientRect().height;
        clone
          .querySelectorAll<HTMLElement>(".items tr, .items td p, .avoid-break")
          .forEach((node) => {
            // Cut between rows; inside a row only if the row is very tall.
            if (node.tagName === "P") {
              if (node.closest(".avoid-break")) return;
              if (node.closest("tr")!.getBoundingClientRect().height < 500)
                return;
            }
            const r = node.getBoundingClientRect();
            breaks.push(r.top - top, r.bottom - top);
          });
      },
    });

    const pdf = new jsPDF({ unit: "mm", format: "a4" });
    const pageW = 210;
    const pageH = 297;
    const marginY = 10;
    const ratio = canvas.width / 794; // canvas px per CSS px
    const pxPerMm = canvas.width / pageW;
    const maxSlice = (pageH - marginY * 2) * pxPerMm;
    const total = Math.min(canvas.height, Math.ceil(cssHeight * ratio));

    let start = 0;
    let page = 0;
    while (start < total - 2) {
      let end = start + maxSlice;
      if (end < total) {
        const safe = breaks
          .map((b) => b * ratio)
          .filter((b) => b > start + maxSlice * 0.4 && b <= end);
        if (safe.length) end = Math.max(...safe);
      } else {
        end = total;
      }

      const slice = document.createElement("canvas");
      slice.width = canvas.width;
      slice.height = Math.ceil(end - start);
      const ctx = slice.getContext("2d")!;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, slice.width, slice.height);
      ctx.drawImage(canvas, 0, -start);

      if (page > 0) pdf.addPage();
      pdf.addImage(
        slice.toDataURL("image/jpeg", 0.95),
        "JPEG",
        0,
        marginY,
        pageW,
        slice.height / pxPerMm,
      );
      start = end;
      page++;
    }
    pdf.save(`${filename}.pdf`);
  } finally {
    fix.remove();
  }
}

/* ───────────────────────── DOCX ─────────────────────────
 * A real, editable Word file (text and tables, not a picture).
 */
const FULL = 10318; // A4 width minus 14mm side margins, in twips
const NAVY = "1F3864";
const GRAY = "64748B";

const NONE = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
const line = (color: string, size: number) => ({
  style: BorderStyle.SINGLE,
  size,
  color,
});
const NO_BORDERS = { top: NONE, bottom: NONE, left: NONE, right: NONE };

type RunOpts = {
  bold?: boolean;
  italics?: boolean;
  size?: number; // points
  color?: string;
  align?: (typeof AlignmentType)[keyof typeof AlignmentType];
  before?: number;
  after?: number;
};

const p = (text: string, o: RunOpts = {}) =>
  new Paragraph({
    alignment: o.align,
    spacing: { before: o.before ?? 0, after: o.after ?? 0 },
    children: [
      new TextRun({
        text,
        bold: o.bold,
        italics: o.italics,
        color: o.color,
        size: (o.size ?? 8.5) * 2,
      }),
    ],
  });

// Same "# heading" rule as the preview.
const lines = (text: string, o: RunOpts = {}) =>
  text
    .split("\n")
    .map((l) =>
      l.startsWith("# ")
        ? p(l.slice(2), { ...o, bold: true, before: 80 })
        : p(l, o),
    );

const cell = (
  children: (Paragraph | Table)[],
  width: number,
  extra: Partial<ConstructorParameters<typeof TableCell>[0]> = {},
) =>
  new TableCell({
    width: { size: width, type: WidthType.DXA },
    margins: { top: 40, bottom: 40, left: 100, right: 100 },
    borders: NO_BORDERS,
    ...extra,
    children,
  });

const table = (widths: number[], rows: TableRow[]) =>
  new Table({
    width: { size: widths.reduce((a, b) => a + b, 0), type: WidthType.DXA },
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    borders: { ...NO_BORDERS, insideHorizontal: NONE, insideVertical: NONE },
    rows,
  });

// A full-width box (shaded and/or bordered).
const box = (
  children: Paragraph[],
  width: number,
  fill?: string,
  border?: string,
) =>
  table(
    [width],
    [
      new TableRow({
        cantSplit: true,
        children: [
          cell(children, width, {
            shading: fill ? { type: ShadingType.CLEAR, fill } : undefined,
            borders: border
              ? {
                  top: line(border, 6),
                  bottom: line(border, 6),
                  left: line(border, 6),
                  right: line(border, 6),
                }
              : NO_BORDERS,
          }),
        ],
      }),
    ],
  );

async function loadLogo(src: string) {
  try {
    const res = await fetch(src);
    if (!res.ok) return null;
    const data = await res.arrayBuffer();
    // PNG width and height are stored at bytes 16-23.
    const view = new DataView(data);
    const w = view.getUint32(16);
    const h = view.getUint32(20);
    const scale = Math.min(200 / w, 100 / h);
    return new ImageRun({
      type: "png",
      data,
      transformation: {
        width: Math.round(w * scale),
        height: Math.round(h * scale),
      },
    });
  } catch {
    return null; // same as the preview: just skip the logo
  }
}

export async function buildDocx(d: InvoiceExport) {
  const logo = await loadLogo(d.logoSrc);

  const letterhead = table(
    [6700, FULL - 6700],
    [
      new TableRow({
        children: [
          cell(
            [
              p(d.company.name, { bold: true, size: 13 }),
              p(d.company.address, { bold: true, size: 8, color: GRAY }),
              p(d.company.phone, { bold: true, size: 8, color: GRAY }),
              p(d.company.website, { bold: true, size: 8, color: "2563EB" }),
            ],
            6700,
          ),
          cell(
            [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: logo ? [logo] : [],
              }),
            ],
            FULL - 6700,
          ),
        ],
      }),
    ],
  );

  const client = table(
    [1600, 4400],
    d.clientRows.map(
      ([k, v]) =>
        new TableRow({
          children: [
            cell([p(k, { bold: true, size: 8, color: GRAY })], 1600),
            cell(
              `: ${v}`
                .split("\n")
                .map((l) => p(l, { bold: true, size: 8, color: GRAY })),
              4400,
            ),
          ],
        }),
    ),
  );

  const meta = table(
    [1400, 2600],
    [
      ["INVOICE #", d.invoiceNo],
      ["DATE", d.date],
      ["TERMS", d.terms],
      ["DUE DATE", d.dueDate],
    ].map(
      ([k, v]) =>
        new TableRow({
          children: [
            cell([p(k, { bold: true, size: 8, color: GRAY })], 1400),
            cell([p(v, { size: 8 })], 2600),
          ],
        }),
    ),
  );

  const info = table(
    [6200, FULL - 6200],
    [
      new TableRow({
        children: [
          cell(
            [p("CLIENT INFORMATION", { bold: true, size: 8 }), client, p("")],
            6200,
          ),
          cell([meta, p("")], FULL - 6200),
        ],
      }),
    ],
  );

  /* Items */
  const cols = [5618, 800, 1900, 2000];
  const headBorders = { ...NO_BORDERS, bottom: line("000000", 12) };
  const right = AlignmentType.RIGHT;

  const items = table(cols, [
    new TableRow({
      tableHeader: true,
      children: ["Description", "Qty", "Price", "Total"].map((h, i) =>
        cell(
          [p(h, { bold: true, size: 8, align: i ? right : undefined })],
          cols[i],
          { borders: headBorders },
        ),
      ),
    }),
    ...d.items.map((it) => {
      const title = it.product
        ? [
            p(it.product, {
              bold: true,
              color: it.boxed ? NAVY : undefined,
              after: it.boxed ? 60 : 0,
            }),
          ]
        : [];

      if (it.boxed) {
        return new TableRow({
          cantSplit: true,
          children: [
            cell(
              [
                ...title,
                box(lines(it.description), FULL - 220, undefined, "15803D"),
                p("", { size: 2 }),
              ],
              FULL,
              { columnSpan: 4 },
            ),
          ],
        });
      }

      return new TableRow({
        cantSplit: true,
        children: [
          cell([...title, ...lines(it.description)], cols[0]),
          cell([p(it.qty, { align: right })], cols[1]),
          cell([p(it.price, { align: right })], cols[2]),
          cell([p(it.total, { align: right })], cols[3]),
        ],
      });
    }),
  ]);

  /* Totals */
  const totalRows: [string, string, string?][] = [["Subtotal", d.subtotal]];
  if (d.discount) totalRows.push(["Less: Discount", d.discount, "DC2626"]);
  if (d.downpayment)
    totalRows.push(["Less: Downpayment", d.downpayment, "DC2626"]);
  totalRows.push(["Balance Due", d.balance, "FFFFFF"]);

  const spacerW = 4618;
  const totals = table(
    [spacerW, 3700, 2000],
    totalRows.map(([k, v, color], i) => {
      const top = i === 0 ? line("000000", 12) : NONE;
      const borders = { ...NO_BORDERS, top };
      const isBalance = k === "Balance Due";
      return new TableRow({
        cantSplit: true,
        children: [
          cell([p("")], spacerW, { borders }),
          cell([p(k, { bold: true, size: 8, after: 0 })], 3700, { borders }),
          cell([p(v, { bold: true, size: 8, color, align: right })], 2000, {
            borders,
            shading: isBalance
              ? { type: ShadingType.CLEAR, fill: NAVY }
              : undefined,
          }),
        ],
      });
    }),
  );

  const gap = () => p("", { before: 200 });

  const doc = new Document({
    styles: { default: { document: { run: { font: "Arial", size: 17 } } } },
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 },
            margin: { top: 680, bottom: 680, left: 794, right: 794 },
          },
        },
        children: [
          letterhead,
          p("INVOICE", { bold: true, size: 20, before: 240, after: 120 }),
          info,
          ...(d.productDescription.trim()
            ? [
                p(`Product Description: ${d.productDescription}`, {
                  bold: true,
                  before: 120,
                }),
              ]
            : []),
          gap(),
          items,
          gap(),
          totals,
          ...(d.conditions.trim()
            ? [
                gap(),
                box(
                  [
                    p("TERMS & CONDITIONS", { bold: true, size: 8 }),
                    ...d.conditions.split("\n").map((l) => p(l, { size: 7.5 })),
                  ],
                  FULL,
                  "D9D9D9",
                ),
              ]
            : []),
          gap(),
          box(
            [
              p(d.paymentNote, { size: 7.5 }),
              p(`Bank Name: ${d.bankName}`, { size: 7.5, bold: true }),
              p(`Bank Account Name: ${d.accountName}`, {
                size: 7.5,
                bold: true,
              }),
              p(`Account No.: ${d.accountNo}`, { size: 7.5, bold: true }),
            ],
            FULL,
            "ECECEC",
          ),
          gap(),
          table(
            [FULL - 3600, 3600],
            [
              new TableRow({
                cantSplit: true,
                children: [
                  cell([p("")], FULL - 3600),
                  cell(
                    [
                      p("Accepted By:", {
                        bold: true,
                        size: 8,
                        color: "94A3B8",
                      }),
                      new Paragraph({
                        spacing: { before: 600 },
                        alignment: AlignmentType.CENTER,
                        border: { top: line("000000", 6) },
                        children: [
                          new TextRun({
                            text: "CLIENT SIGNATURE",
                            bold: true,
                            size: 16,
                          }),
                        ],
                      }),
                    ],
                    3600,
                  ),
                ],
              }),
            ],
          ),
          p(d.footer, {
            italics: true,
            size: 8,
            color: GRAY,
            align: AlignmentType.CENTER,
            before: 320,
          }),
        ],
      },
    ],
  });

  return Packer.toBlob(doc);
}

export async function downloadDocx(d: InvoiceExport, filename: string) {
  saveBlob(await buildDocx(d), `${filename}.docx`);
}
