import mongoose from 'mongoose';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { CATEGORIES, CATEGORY_LABEL, loadTransactions, summarize, publicShape, rangeOf } from '../services/purchaseCategoryReportService.js';
import { COMPANY, amountInWords, voucherPdf, voucherExcel } from '../services/purchaseVoucher.js';
import { scopedSellerIds } from './sellerPurchaseController.js';

const dmy = (d) => (d ? String(d).split('-').reverse().join('-') : '');
const money = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const periodText = ({ from, to }) => (from && to ? `${dmy(from)} to ${dmy(to)}` : from ? `From ${dmy(from)}` : to ? `Up to ${dmy(to)}` : 'All dates');
const oldestFirst = (list) => [...list].reverse(); // books are read in date order

const fail = (res, err, next) => (err.status === 400 ? res.status(400).json({ success: false, message: err.message }) : next(err));
const load = async (req, category, extra) => loadTransactions({ category, scope: req.scope, sellerIds: category === 'seller' ? await scopedSellerIds(req.scope) : null, query: req.query, extra });
const badCategory = (res) => res.status(404).json({ success: false, message: 'Unknown purchase category.' });

/** GET /super-admin/purchase-records/summary?from&to */
export const getPurchaseRecordSummary = async (req, res, next) => {
  try {
    const lists = await Promise.all(CATEGORIES.map((c) => load({ ...req, query: { from: req.query.from, to: req.query.to } }, c)));
    res.json({ success: true, categories: Object.fromEntries(CATEGORIES.map((c, i) => [c, summarize(lists[i])])) });
  } catch (err) { fail(res, err, next); }
};

/** GET /super-admin/purchase-records/:category?from&to&search&page&limit */
export const listPurchaseRecords = async (req, res, next) => {
  try {
    const { category } = req.params;
    if (!CATEGORIES.includes(category)) return badCategory(res);
    const list = await load(req, category);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const pages = Math.max(1, Math.ceil(list.length / limit));
    const page = Math.min(pages, Math.max(1, Number(req.query.page) || 1));
    return res.json({ success: true, category, total: list.length, page, pages, summary: summarize(list), purchases: list.slice((page - 1) * limit, page * limit).map(publicShape) });
  } catch (err) { return fail(res, err, next); }
};

const brandNameOf = (req) => (req.scope?.isAll ? 'All brands' : req.scope?.brand?.name || req.scope?.brandId);

// one purchase of this category, inside the caller's brand scope
const findOne = async (req) => {
  const { category, id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) return null;
  const [one] = await load({ ...req, query: {} }, category, { _id: new mongoose.Types.ObjectId(id) });
  return one || null;
};
const noPurchase = (res) => res.status(404).json({ success: false, message: 'Purchase not found.' });

/** GET /super-admin/purchase-records/:category/:id */
export const getPurchaseRecord = async (req, res, next) => {
  try {
    if (!CATEGORIES.includes(req.params.category)) return badCategory(res);
    const one = await findOne(req);
    return one ? res.json({ success: true, company: COMPANY, brandName: one.brandName || brandNameOf(req), purchase: { ...publicShape(one), amountInWords: amountInWords(one.grandTotal) } }) : noPurchase(res);
  } catch (err) { return fail(res, err, next); }
};

/** GET /super-admin/purchase-records/:category/:id/export?format=pdf|xlsx  (one purchase as a voucher) */
export const exportPurchaseRecord = async (req, res, next) => {
  try {
    if (!CATEGORIES.includes(req.params.category)) return badCategory(res);
    const format = String(req.query.format || 'pdf').toLowerCase();
    if (!['pdf', 'xlsx'].includes(format)) return res.status(400).json({ success: false, message: 'Choose PDF or Excel.' });
    const one = await findOne(req);
    if (!one) return noPurchase(res);
    const brand = { brandName: one.brandName || brandNameOf(req) };
    res.setHeader('Content-Disposition', `attachment; filename="${String(one.purchaseId).replace(/[^\w.-]/g, '_')}.${format}"`);
    if (format === 'pdf') {
      res.setHeader('Content-Type', 'application/pdf');
      return voucherPdf(one, brand, res);
    }
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    await voucherExcel(one, brand).xlsx.write(res);
    return res.end();
  } catch (err) { return fail(res, err, next); }
};

// ───────────── export columns (one row per product line) ─────────────
// `once` columns are transaction amounts: written on the first line of a purchase only, so a column total never counts them twice.
const COLUMNS = [
  { h: 'Purchase ID', w: 22, v: (t) => t.purchaseId },
  { h: 'Invoice Number', w: 18, v: (t) => t.invoiceNumber },
  { h: 'Purchase Date', w: 13, v: (t) => dmy(t.date) },
  { h: 'Purchaser Name', w: 26, v: (t) => t.purchaserName },
  { h: 'Purchaser Role', w: 13, v: (t) => t.purchaserRole },
  { h: 'Brand', w: 28, v: (t) => t.brandName },
  { h: 'Vendor Name', w: 26, v: (t) => t.vendorName },
  { h: 'Vendor GSTIN', w: 19, v: (t) => t.vendorGstin },
  { h: 'Purchaser GSTIN', w: 19, v: (t) => t.purchaserGstin },
  { h: 'Product Name', w: 32, v: (t, l) => l.productName },
  { h: 'SKU', w: 16, v: (t, l) => l.sku },
  { h: 'HSN Code', w: 11, v: (t, l) => l.hsnCode },
  { h: 'Category', w: 18, v: (t, l) => l.category },
  { h: 'Quantity', w: 10, v: (t, l) => l.quantity },
  { h: 'Unit', w: 9, v: (t, l) => l.unit },
  { h: 'Purchase Price', w: 15, n: true, v: (t, l) => l.price },
  { h: 'Total Product Amount', w: 18, n: true, v: (t, l) => l.amount },
  { h: 'GST Rate %', w: 11, v: (t, l) => l.gstPercent ?? '' },
  { h: 'CGST', w: 11, n: true, v: (t, l) => l.cgst ?? '' },
  { h: 'SGST', w: 11, n: true, v: (t, l) => l.sgst ?? '' },
  { h: 'IGST', w: 11, n: true, v: (t, l) => l.igst ?? '' },
  { h: 'GST Amount', w: 12, n: true, v: (t, l) => l.gst },
  { h: 'Other Charges', w: 13, n: true, once: true, v: (t) => t.otherCharges },
  { h: 'Discount', w: 12, n: true, once: true, v: (t) => t.discount },
  { h: 'Grand Total', w: 15, n: true, once: true, v: (t) => t.grandTotal },
  { h: 'Payment Method', w: 18, v: (t) => t.paymentMethod },
  { h: 'Transaction Reference', w: 24, v: (t) => t.transactionReference },
  { h: 'Payment Status', w: 14, v: (t) => t.paymentStatus },
];
const lineRow = (t, l, i) => COLUMNS.map((c) => (c.once && i > 0 ? '' : c.v(t, l)));

// ───────────── CSV ─────────────
const csvCell = (value) => {
  let s = value === null || value === undefined ? '' : String(value);
  if (typeof value !== 'number' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`; // spreadsheet formula injection guard
  return `"${s.replace(/"/g, '""')}"`;
};
export const toCsv = (list) => [COLUMNS.map((c) => c.h), ...oldestFirst(list).flatMap((t) => t.lines.map((l, i) => lineRow(t, l, i)))].map((r) => r.map(csvCell).join(',')).join('\r\n');

// ───────────── Excel ─────────────
const INR = '#,##0.00';
const solid = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const sheetWith = (wb, name, title, subtitle, cols) => {
  const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 4 }] });
  ws.addRow([title]).font = { bold: true, size: 14, color: { argb: 'FF1A2E0A' } };
  ws.addRow([subtitle]).font = { color: { argb: 'FF6B7280' } };
  ws.addRow([]);
  const head = ws.addRow(cols.map((c) => c.h));
  head.eachCell((c) => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = solid('FF047857'); c.alignment = { wrapText: true, vertical: 'middle' }; });
  head.height = 30;
  cols.forEach((c, i) => { ws.getColumn(i + 1).width = c.w; if (c.n) ws.getColumn(i + 1).numFmt = INR; });
  ws.pageSetup = { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '4:4' };
  return ws;
};
const totalStyle = (row, argb) => { row.font = { bold: true }; row.eachCell({ includeEmpty: true }, (c) => { c.fill = solid(argb); c.border = { top: { style: 'thin' }, bottom: { style: 'thin' } }; }); };

export const toExcel = (list, title, subtitle) => {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Natural Agro Farm';
  const s = summarize(list);
  const ordered = oldestFirst(list);
  const sumOf = (key) => Math.round(list.reduce((a, t) => a + t[key], 0) * 100) / 100;

  // 1. one row per purchase
  const pCols = [
    { h: 'Purchase ID', w: 22 }, { h: 'Invoice Number', w: 18 }, { h: 'Purchase Date', w: 13 }, { h: 'Purchaser Name', w: 26 }, { h: 'Purchaser Role', w: 13 }, { h: 'Brand', w: 28 }, { h: 'Vendor Name', w: 26 }, { h: 'Vendor GSTIN', w: 19 }, { h: 'Purchaser GSTIN', w: 19 },
    { h: 'Products', w: 10 }, { h: 'Quantity', w: 10 }, { h: 'Subtotal', w: 15, n: true }, { h: 'GST / Tax', w: 12, n: true }, { h: 'CGST', w: 11, n: true }, { h: 'SGST', w: 11, n: true }, { h: 'IGST', w: 11, n: true }, { h: 'Other Charges', w: 13, n: true }, { h: 'Discount', w: 12, n: true },
    { h: 'Grand Total', w: 15, n: true }, { h: 'Paid', w: 14, n: true }, { h: 'Balance Due', w: 14, n: true }, { h: 'Payment Method', w: 18 }, { h: 'Transaction Reference', w: 24 }, { h: 'Payment Status', w: 14 },
  ];
  const p = sheetWith(wb, 'Purchases', title, subtitle, pCols);
  ordered.forEach((t) => p.addRow([t.purchaseId, t.invoiceNumber, dmy(t.date), t.purchaserName, t.purchaserRole, t.brandName, t.vendorName, t.vendorGstin, t.purchaserGstin, t.totalItems, t.totalQuantity, t.subtotal, t.tax, t.cgst ?? '', t.sgst ?? '', t.igst ?? '', t.otherCharges, t.discount, t.grandTotal, t.paid, t.balance, t.paymentMethod, t.transactionReference, t.paymentStatus]));
  p.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: pCols.length } };
  totalStyle(p.addRow([`TOTAL (${s.totalPurchases} purchases${list.some((t) => t.purchaserRole === 'Employee') ? ', quantity in kg' : ''})`, '', '', '', '', '', '', '', '', s.totalProducts, s.totalQuantity, sumOf('subtotal'), s.totalTax, sumOf('cgst'), sumOf('sgst'), sumOf('igst'), sumOf('otherCharges'), sumOf('discount'), s.totalAmount, s.totalPaid, sumOf('balance'), '', '', '']), 'FFD1FAE5');

  // 2. every product, grouped under its purchase with a total row per purchase
  const d = sheetWith(wb, 'Purchase Details', `${title} - product details`, subtitle, COLUMNS);
  const col = (h) => COLUMNS.findIndex((c) => c.h === h);
  ordered.forEach((t) => {
    t.lines.forEach((l, i) => d.addRow(lineRow(t, l, i).map((v, n) => (COLUMNS[n].once ? '' : v))));
    const total = COLUMNS.map(() => '');
    total[0] = `${t.purchaseId} total`;
    total[col('Quantity')] = t.totalQuantity;
    total[col('Total Product Amount')] = t.subtotal;
    total[col('GST Amount')] = t.tax;
    ['CGST', 'SGST', 'IGST'].forEach((h) => { total[col(h)] = t[h.toLowerCase()] ?? ''; });
    total[col('Other Charges')] = t.otherCharges;
    total[col('Discount')] = t.discount;
    total[col('Grand Total')] = t.grandTotal;
    totalStyle(d.addRow(total), 'FFF3F4F6');
  });
  const grand = COLUMNS.map(() => '');
  grand[0] = 'GRAND TOTAL';
  grand[col('Total Product Amount')] = sumOf('subtotal');
  grand[col('GST Amount')] = s.totalTax;
  ['CGST', 'SGST', 'IGST'].forEach((h) => { grand[col(h)] = sumOf(h.toLowerCase()); });
  grand[col('Other Charges')] = sumOf('otherCharges');
  grand[col('Discount')] = sumOf('discount');
  grand[col('Grand Total')] = s.totalAmount;
  totalStyle(d.addRow(grand), 'FFD1FAE5');
  return wb;
};

// ───────────── PDF ─────────────
export const toPdf = (list, title, subtitle, out) => {
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 30, bufferPages: true });
  doc.pipe(out);
  const left = 30;
  const W = doc.page.width - 60;
  const bottom = () => doc.page.height - 40;
  const widths = [23, 12, 11, 9, 7, 7, 11, 8, 10, 12].map((w, _, a) => (w * W) / a.reduce((x, y) => x + y, 0));
  const right = [4, 6, 7, 8, 9];
  const text = (str, x, y, w, opts = {}) => doc.text(String(str ?? ''), x, y, { width: w, ...opts });
  const row = (cells, { bold = false, fill, color = '#1F2937' } = {}) => {
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8);
    const h = Math.max(...cells.map((c, i) => doc.heightOfString(String(c ?? '') || ' ', { width: widths[i] - 8 }))) + 7;
    if (doc.y + h > bottom()) doc.addPage();
    const y = doc.y;
    if (fill) doc.save().rect(left, y, W, h).fill(fill).restore();
    doc.fillColor(color);
    let x = left;
    cells.forEach((c, i) => { text(c, x + 4, y + 4, widths[i] - 8, { align: right.includes(i) ? 'right' : 'left' }); x += widths[i]; });
    doc.save().moveTo(left, y + h).lineTo(left + W, y + h).lineWidth(0.4).strokeColor('#D1D5DB').stroke().restore();
    doc.y = y + h;
  };

  const s = summarize(list);
  doc.fillColor('#1A2E0A').font('Helvetica-Bold').fontSize(17).text(title, left, 30);
  doc.fillColor('#6B7280').font('Helvetica').fontSize(9).text(subtitle, left, doc.y + 2, { width: W });
  doc.fillColor('#047857').font('Helvetica-Bold').fontSize(10).text(`Purchases: ${s.totalPurchases}     Products: ${s.totalProducts}     GST: Rs. ${money(s.totalTax)}     Total amount: Rs. ${money(s.totalAmount)}     Paid: Rs. ${money(s.totalPaid)}`, left, doc.y + 8, { width: W });
  doc.y += 14;

  oldestFirst(list).forEach((t) => {
    const info = [
      `Invoice: ${t.invoiceNumber || '-'}    Vendor: ${t.vendorName || '-'}    Vendor GSTIN: ${t.vendorGstin || 'Not added'}    Buyer GSTIN: ${t.purchaserGstin || 'Not added'}`,
      `Brand: ${t.brandName || '-'}    Payment: ${t.paymentMethod || '-'} (${t.paymentStatus})    Reference: ${t.transactionReference || '-'}`,
    ];
    doc.font('Helvetica').fontSize(8.5);
    const infoH = info.reduce((a, l) => a + doc.heightOfString(l, { width: W - 16 }), 0);
    if (doc.y + infoH + 70 > bottom()) doc.addPage(); // keep a purchase heading with its first product
    const y = doc.y;
    doc.save().rect(left, y, W, infoH + 24).fill('#ECFDF5').restore();
    doc.fillColor('#065F46').font('Helvetica-Bold').fontSize(10).text(`${t.purchaseId}    ${dmy(t.date)}    ${t.purchaserRole}: ${t.purchaserName}`, left + 8, y + 6, { width: W - 16, height: 13, ellipsis: true });
    doc.fillColor('#374151').font('Helvetica').fontSize(8.5);
    let ly = y + 20;
    info.forEach((l) => { doc.text(l, left + 8, ly, { width: W - 16 }); ly = doc.y; });
    doc.y = y + infoH + 24;
    row(['Product', 'SKU', 'Category', 'HSN', 'Qty', 'Unit', 'Price', 'GST Rate', 'GST Amt', 'Amount'], { bold: true, fill: '#047857', color: '#FFFFFF' });
    t.lines.forEach((l) => row([l.productName, l.sku || '-', l.category || '-', l.hsnCode || '-', l.quantity, l.unit || '-', money(l.price), l.gstPercent == null ? '-' : `${l.gstPercent}%`, l.gstPercent == null ? '-' : money(l.gst), money(l.amount)]));
    const extra = [`Subtotal ${money(t.subtotal)}`, `GST ${money(t.tax)}`, t.cgst == null ? '' : `CGST ${money(t.cgst)}`, t.sgst == null ? '' : `SGST ${money(t.sgst)}`, t.igst == null ? '' : `IGST ${money(t.igst)}`, t.otherCharges ? `Other charges ${money(t.otherCharges)}` : '', t.discount ? `Discount ${money(t.discount)}` : '', `Paid ${money(t.paid)}`, `Balance ${money(t.balance)}`].filter(Boolean).join('   |   ');
    if (doc.y + 34 > bottom()) doc.addPage();
    doc.fillColor('#6B7280').font('Helvetica').fontSize(8).text(extra, left, doc.y + 4, { width: W, align: 'right' });
    doc.fillColor('#111827').font('Helvetica-Bold').fontSize(10).text(`Grand total: Rs. ${money(t.grandTotal)}`, left, doc.y + 2, { width: W, align: 'right' });
    doc.y += 12;
  });
  if (!list.length) doc.fillColor('#6B7280').font('Helvetica').fontSize(10).text('No purchases for these filters.', left, doc.y);

  const pages = doc.bufferedPageRange();
  for (let i = pages.start; i < pages.start + pages.count; i += 1) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0;
    doc.fillColor('#9CA3AF').font('Helvetica').fontSize(8).text(`${title}  -  Page ${i + 1} of ${pages.count}`, left, doc.page.height - 24, { width: W, align: 'center', lineBreak: false });
  }
  doc.end();
};

/** GET /super-admin/purchase-records/:category/export?format=xlsx|pdf|csv&from&to&search */
export const exportPurchaseRecords = async (req, res, next) => {
  try {
    const { category } = req.params;
    if (!CATEGORIES.includes(category)) return badCategory(res);
    const format = String(req.query.format || 'xlsx').toLowerCase();
    if (!['xlsx', 'pdf', 'csv'].includes(format)) return res.status(400).json({ success: false, message: 'Choose Excel, PDF or CSV.' });
    const list = await load(req, category);
    const range = rangeOf(req.query);
    const search = String(req.query.search || '').trim().slice(0, 80);
    const title = `${CATEGORY_LABEL[category].replace(/s$/, '')} Report`;
    const subtitle = `${req.scope?.isAll ? 'All brands' : req.scope?.brand?.name || req.scope?.brandId}  |  ${periodText(range)}${search ? `  |  Search: ${search}` : ''}  |  Cancelled purchases are not included  |  Amounts in INR`;
    const name = `${category}-purchase-report_${range.from || 'all'}_to_${range.to || 'all'}.${format}`;
    res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
    if (format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      return res.send(`\ufeff${toCsv(list)}`);
    }
    if (format === 'pdf') {
      res.setHeader('Content-Type', 'application/pdf');
      return toPdf(list, title, subtitle, res);
    }
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    await toExcel(list, title, subtitle).xlsx.write(res);
    return res.end();
  } catch (err) { return fail(res, err, next); }
};
