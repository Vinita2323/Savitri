import ExcelJS from 'exceljs';
import { hsnLabel, rateLabel } from '../utils/gstFields.js';
import { istDateString } from './employeeCore.js';

const rs = (paise) => Math.round(Number(paise) || 0) / 100;
const part = (paise) => (paise === null || paise === undefined ? '' : rs(paise)); // blank = states not known
const dmy = (d) => istDateString(d).split('-').reverse().join('-');
const words = (s) => String(s || '').replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
const rateOf = (l) => (Number(l.gstPercentX100) || 0) / 100;
const qty = (n) => Math.round(n * 1000) / 1000;

const sheet = (wb, name, title, subtitle, cols) => {
  const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 4 }], pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  cols.forEach((c, i) => { ws.getColumn(i + 1).width = c.w; if (c.money) ws.getColumn(i + 1).numFmt = '#,##0.00'; });
  ws.addRow([title]).font = { bold: true, size: 15 };
  ws.addRow([subtitle]).font = { color: { argb: 'FF6B7280' } };
  ws.addRow([]);
  const head = ws.addRow(cols.map((c) => c.h));
  head.eachCell((c) => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF047857' } }; });
  ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: cols.length } };
  return ws;
};
const totalRow = (ws, values) => {
  const r = ws.addRow(values);
  r.eachCell((c) => { c.font = { bold: true }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD1FAE5' } }; });
};

/**
 * Admin purchases as a workbook: one row per purchase, and one row per product line.
 * Totals count recorded purchases only; cancelled ones are still listed, with their status.
 */
export const adminPurchaseWorkbook = (docs, subtitle) => {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Natural Agro Farm';
  const recorded = docs.filter((d) => d.status === 'RECORDED');
  const sum = (key) => rs(recorded.reduce((t, d) => t + (d[key] || 0), 0));

  const p = sheet(wb, 'Purchases', 'Admin Purchases', subtitle, [
    { h: 'Date', w: 12 }, { h: 'Purchase ID', w: 22 }, { h: 'Admin', w: 22 }, { h: 'Purchase Head', w: 20 }, { h: 'Sub-Head', w: 20 }, { h: 'Supplier', w: 26 }, { h: 'Invoice No', w: 16 }, { h: 'Products', w: 34 }, { h: 'HSN', w: 16 }, { h: 'Quantity', w: 10 },
    { h: 'Taxable Value', w: 15, money: true }, { h: 'GST Rate', w: 11 }, { h: 'GST Amount', w: 13, money: true }, { h: 'CGST', w: 12, money: true }, { h: 'SGST', w: 12, money: true }, { h: 'IGST', w: 12, money: true }, { h: 'Other Charges', w: 13, money: true }, { h: 'Discount', w: 12, money: true }, { h: 'Total', w: 15, money: true }, { h: 'Paid', w: 14, money: true }, { h: 'Balance', w: 14, money: true }, { h: 'Payment', w: 11 }, { h: 'Status', w: 12 },
  ]);
  docs.forEach((d) => p.addRow([
    dmy(d.purchaseDate), d.purchaseId, d.adminName || '', d.purchaseHeadName || 'Uncategorized', d.purchaseSubHeadName || '', d.supplierName, d.invoiceNumber || '',
    d.lines.map((l) => l.productName).join(', '), hsnLabel(d.lines.map((l) => l.hsnCode)), d.totalQuantity,
    rs(d.subtotalPaise), rateLabel(d.lines.map(rateOf)), rs(d.gstPaise), part(d.cgstPaise), part(d.sgstPaise), part(d.igstPaise), rs(d.additionalExpensesPaise), rs(d.discountPaise), rs(d.finalPaise), rs(d.paidPaise), rs(Math.max(0, d.finalPaise - d.paidPaise)), words(d.paymentStatus), words(d.status),
  ]));
  totalRow(p, ['Total (recorded)', '', '', '', '', '', '', '', '', qty(recorded.reduce((t, d) => t + (d.totalQuantity || 0), 0)),
    sum('subtotalPaise'), '', sum('gstPaise'), sum('cgstPaise'), sum('sgstPaise'), sum('igstPaise'), sum('additionalExpensesPaise'), sum('discountPaise'), sum('finalPaise'), sum('paidPaise'), rs(recorded.reduce((t, d) => t + Math.max(0, d.finalPaise - d.paidPaise), 0)), '', '']);

  const i = sheet(wb, 'Products', 'Admin Purchases - product details', subtitle, [
    { h: 'Date', w: 12 }, { h: 'Purchase ID', w: 22 }, { h: 'Admin', w: 22 }, { h: 'Supplier', w: 26 }, { h: 'Product', w: 32 }, { h: 'SKU', w: 16 }, { h: 'HSN', w: 11 }, { h: 'Quantity', w: 10 }, { h: 'Unit', w: 8 },
    { h: 'Price / Unit', w: 13, money: true }, { h: 'Taxable Value', w: 15, money: true }, { h: 'GST Rate %', w: 11 }, { h: 'GST Amount', w: 13, money: true }, { h: 'CGST', w: 12, money: true }, { h: 'SGST', w: 12, money: true }, { h: 'IGST', w: 12, money: true }, { h: 'Line Total', w: 15, money: true }, { h: 'Status', w: 12 },
  ]);
  docs.forEach((d) => d.lines.forEach((l) => i.addRow([
    dmy(d.purchaseDate), d.purchaseId, d.adminName || '', d.supplierName, l.productName + (l.variantTitle ? ` (${l.variantTitle})` : ''), l.variantSku || l.sku || '', l.hsnCode || '', l.quantity, l.unit || '',
    rs(l.unitPricePaise), rs(l.subtotalPaise), rateOf(l), rs(l.gstPaise), part(l.cgstPaise), part(l.sgstPaise), part(l.igstPaise), rs((l.subtotalPaise || 0) + (l.gstPaise || 0)), words(d.status),
  ])));
  const lines = recorded.flatMap((d) => d.lines);
  const lineSum = (f) => rs(lines.reduce((t, l) => t + f(l), 0));
  totalRow(i, ['Total (recorded)', '', '', '', '', '', '', '', '', '', lineSum((l) => l.subtotalPaise || 0), '', lineSum((l) => l.gstPaise || 0), lineSum((l) => l.cgstPaise || 0), lineSum((l) => l.sgstPaise || 0), lineSum((l) => l.igstPaise || 0), lineSum((l) => (l.subtotalPaise || 0) + (l.gstPaise || 0)), '']);
  return wb;
};
