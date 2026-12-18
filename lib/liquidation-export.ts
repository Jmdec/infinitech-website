// lib/liquidation-export.ts
//
// Turns the CHECKED reimbursement rows into the "Liquidation Form" layout
// (Account Details / Additional Information / Liquidation Form / Total).
//
//   exportLiquidationXlsx(items)  -> downloads an .xlsx file   (needs: npm i exceljs)
//   printLiquidation(items)       -> opens the print dialog (choose "Save as PDF")

import {
  getPurposeDisplay,
  type Reimbursement,
} from "@/lib/reimbursement-types";

// The form always shows at least this many lines (blank ones are left empty).
const MIN_ROWS = 24;

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "June",
  "July",
  "Aug",
  "Sept",
  "Oct",
  "Nov",
  "Dec",
];

type Line = { date: string; particulars: string; amount: number };

function shortDate(value: string) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

function build(items: Reimbursement[]) {
  const sorted = [...items].sort((a, b) => {
    const diff =
      new Date(a.expense_date).getTime() - new Date(b.expense_date).getTime();
    return diff !== 0 ? diff : a.id.localeCompare(b.id);
  });

  const lines: Line[] = sorted.map((r) => ({
    date: shortDate(r.expense_date),
    // "Transportation — Client Viewing" -> "Transportation - Client Viewing"
    particulars: getPurposeDisplay(r).replace(/\s—\s/g, " - "),
    amount: Number(r.amount) || 0,
  }));

  const total = lines.reduce((sum, l) => sum + l.amount, 0);
  const names = Array.from(
    new Set(sorted.map((r) => r.employee_name).filter(Boolean)),
  );

  return { projectDetails: names.join(", "), lines, total };
}

const fmtAmount = (n: number) =>
  n.toLocaleString("en-US", {
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 2,
  });

const fileStamp = () => new Date().toISOString().slice(0, 10);

const LEFT_LABELS = [
  "PROJECT DETAILS",
  "OWNER NAME",
  "PS / SM NAME",
  "CLIENT NAME",
];
const RIGHT_LABELS = [
  "VOUCHER NUMBER",
  "BUDGET RELEASE DATE",
  "START DATE",
  "COMPLETION DATE",
];

/* ============================================================================
 * EXCEL
 * ========================================================================== */

export async function exportLiquidationXlsx(items: Reimbursement[]) {
  const ExcelJS = (await import("exceljs")).default;
  const { projectDetails, lines, total } = build(items);

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Liquidation Form", {
    views: [{ showGridLines: false }],
    pageSetup: {
      paperSize: 9, // A4
      orientation: "portrait",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: {
        left: 0.4,
        right: 0.4,
        top: 0.5,
        bottom: 0.5,
        header: 0.2,
        footer: 0.2,
      },
    },
  });

  ws.columns = [
    { width: 15 },
    { width: 64 },
    { width: 17 },
    { width: 19 },
    { width: 19 },
  ];

  const thin = { style: "thin" as const, color: { argb: "FF000000" } };
  const border = { top: thin, left: thin, bottom: thin, right: thin };
  const fill = (argb: string) => ({
    type: "pattern" as const,
    pattern: "solid" as const,
    fgColor: { argb },
  });
  const DARK = "FF7F7F7F";
  const LIGHT = "FFD9D9D9";
  const font = (size: number, bold = false, color = "FF000000") => ({
    name: "Arial",
    size,
    bold,
    color: { argb: color },
  });

  const boxBorders = (r1: number, r2: number) => {
    for (let r = r1; r <= r2; r++) {
      for (let c = 1; c <= 5; c++) ws.getCell(r, c).border = border;
    }
  };

  const bar = (
    r: number,
    text: string,
    bg: string,
    color: string,
    size = 12,
  ) => {
    boxBorders(r, r);
    ws.mergeCells(`A${r}:E${r}`);
    const cell = ws.getCell(`A${r}`);
    cell.value = text;
    cell.font = font(size, true, color);
    cell.fill = fill(bg);
    cell.alignment = { horizontal: "center", vertical: "middle" };
    ws.getRow(r).height = 20;
  };

  // ── ACCOUNT DETAILS ──
  bar(1, "ACCOUNT DETAILS", DARK, "FFFFFFFF");
  for (let i = 0; i < 4; i++) {
    const r = 2 + i;
    boxBorders(r, r);
    ws.mergeCells(`D${r}:E${r}`);
    ws.getRow(r).height = 17;

    const left = ws.getCell(`A${r}`);
    left.value = LEFT_LABELS[i];
    left.font = font(7, true);
    left.alignment = { vertical: "middle", wrapText: true };

    const value = ws.getCell(`B${r}`);
    value.value = i === 0 ? projectDetails : "";
    value.font = font(11);
    value.alignment = { vertical: "middle", horizontal: "left", indent: 1 };

    const right = ws.getCell(`C${r}`);
    right.value = RIGHT_LABELS[i];
    right.font = font(7, true);
    right.alignment = { vertical: "middle", wrapText: true };
  }

  // ── ADDITIONAL INFORMATION / NOTATION ──
  bar(6, "ADDITIONAL INFORMATION / NOTATION", LIGHT, "FF000000", 12);
  boxBorders(7, 9);
  ws.mergeCells("A7:E9");
  ws.getCell("A7").alignment = { vertical: "top", wrapText: true };
  ws.getCell("A7").font = font(10);

  // ── LIQUIDATION FORM ──
  bar(10, "LIQUIDATION FORM", DARK, "FFFFFFFF");

  const headers = [
    "DATE",
    "PARTICULARS",
    "ACTUAL EXPENSES",
    "EXPENSES W/MARK UP",
    "COMPANY INCOME",
  ];
  boxBorders(11, 11);
  headers.forEach((h, i) => {
    const cell = ws.getCell(11, i + 1);
    cell.value = h;
    cell.font = font(7, true);
    cell.fill = fill(LIGHT);
    cell.alignment = { horizontal: "center", vertical: "middle" };
  });
  ws.getRow(11).height = 15;

  const first = 12;
  const rowCount = Math.max(lines.length, MIN_ROWS);
  const last = first + rowCount - 1;

  for (let i = 0; i < rowCount; i++) {
    const r = first + i;
    boxBorders(r, r);
    const line = lines[i];

    const date = ws.getCell(`A${r}`);
    date.font = font(10);
    date.alignment = { vertical: "middle", horizontal: "left", indent: 1 };

    const part = ws.getCell(`B${r}`);
    part.font = font(10);
    part.alignment = { vertical: "middle", wrapText: true };

    const amt = ws.getCell(`C${r}`);
    amt.font = font(10);
    amt.alignment = { vertical: "middle", horizontal: "left", indent: 1 };

    if (line) {
      date.value = line.date;
      part.value = line.particulars;
      amt.value = line.amount;
      amt.numFmt = Number.isInteger(line.amount) ? "#,##0" : "#,##0.00";
    }

    const wrapLines = line ? Math.ceil(line.particulars.length / 68) : 1;
    ws.getRow(r).height = Math.max(20, wrapLines * 14 + 6);
  }

  // ── TOTAL ──
  const t = last + 1;
  boxBorders(t, t);
  ws.mergeCells(`A${t}:B${t}`);
  const label = ws.getCell(`A${t}`);
  label.value = "TOTAL";
  label.font = font(10, true);
  label.alignment = { horizontal: "right", vertical: "middle" };
  label.fill = fill(DARK);
  // Same gray as the form, with white text for contrast.
  label.font = font(10, true, "FFFFFFFF");

  const sum = ws.getCell(`C${t}`);
  sum.value = { formula: `SUM(C${first}:C${last})`, result: total };
  sum.numFmt = "#,##0.00";
  sum.font = font(12, true);
  sum.alignment = { horizontal: "left", vertical: "middle", indent: 1 };

  ws.getCell(`D${t}`).fill = fill(DARK);
  ws.getCell(`E${t}`).fill = fill(DARK);
  ws.getRow(t).height = 20;

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Liquidation-Form-${fileStamp()}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ============================================================================
 * PRINT / SAVE AS PDF
 * ========================================================================== */

const esc = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[c] as string,
  );

/** Returns false if the browser blocked the pop-up window. */
export function printLiquidation(items: Reimbursement[]): boolean {
  const { projectDetails, lines, total } = build(items);
  const rowCount = Math.max(lines.length, MIN_ROWS);

  const detailRows = LEFT_LABELS.map(
    (label, i) => `
      <tr class="detail">
        <td class="lbl">${label}</td>
        <td class="val">${i === 0 ? esc(projectDetails) : ""}</td>
        <td class="lbl">${RIGHT_LABELS[i]}</td>
        <td colspan="2"></td>
      </tr>`,
  ).join("");

  const bodyRows = Array.from({ length: rowCount }, (_, i) => {
    const l = lines[i];
    return `
      <tr class="line">
        <td class="date">${l ? esc(l.date) : ""}</td>
        <td class="part">${l ? esc(l.particulars) : ""}</td>
        <td class="amt">${l ? fmtAmount(l.amount) : ""}</td>
        <td></td>
        <td></td>
      </tr>`;
  }).join("");

  const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>Liquidation Form</title>
<style>
  @page { size: A4 portrait; margin: 10mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #000; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  td, th { border: 1px solid #000; padding: 2px 5px; font-size: 11px; vertical-align: middle; }
  .bar { background: #7f7f7f; color: #fff; text-align: center; font-size: 15px; font-weight: bold; padding: 3px; }
  .bar.light { background: #d9d9d9; color: #000; }
  .lbl { font-size: 7px; font-weight: bold; }
  .val { font-size: 13px; padding-left: 8px; }
  .detail td { height: 16px; }
  .notes td { height: 62px; }
  .cols th { background: #d9d9d9; font-size: 7px; font-weight: bold; text-align: center; padding: 1px; }
  .line td { height: 22px; }
  .date { padding-left: 8px; }
  .part { line-height: 1.25; }
  .amt { padding-left: 8px; }
  .total td { background: #7f7f7f; color: #fff; font-weight: bold; height: 20px; }
  .total td.sum { background: #fff; color: #000; font-size: 14px; padding-left: 8px; }
  .total td.label { text-align: right; font-size: 11px; }
  tr { page-break-inside: avoid; }
</style>
</head>
<body>
<table>
  <colgroup>
    <col style="width:11%"><col style="width:47%"><col style="width:14%">
    <col style="width:14%"><col style="width:14%">
  </colgroup>
  <tr><td class="bar" colspan="5">ACCOUNT DETAILS</td></tr>
  ${detailRows}
  <tr><td class="bar light" colspan="5">ADDITIONAL INFORMATION / NOTATION</td></tr>
  <tr class="notes"><td colspan="5"></td></tr>
  <tr><td class="bar" colspan="5">LIQUIDATION FORM</td></tr>
  <tr class="cols">
    <th>DATE</th><th>PARTICULARS</th><th>ACTUAL EXPENSES</th>
    <th>EXPENSES W/MARK UP</th><th>COMPANY INCOME</th>
  </tr>
  ${bodyRows}
  <tr class="total">
    <td class="label" colspan="2">TOTAL</td>
    <td class="sum">${total.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
    <td></td><td></td>
  </tr>
</table>
<script>
  window.onload = function () { window.focus(); window.print(); };
</script>
</body>
</html>`;

  const win = window.open("", "_blank");
  if (!win) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  return true;
}
