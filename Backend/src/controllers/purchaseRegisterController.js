import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { buildRegister } from '../services/purchaseRegisterService.js';
import { scopedSellerIds } from './sellerPurchaseController.js';

const INK = '1F2937'; const BRAND = '1E3A8A'; const SOFT = 'EEF2FF'; const LINE = 'D1D5DB';
const dmy = (d) => { const [y, m, dd] = String(d).split('-'); return dd ? `${dd}-${m}-${y}` : d; };
const money = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const KIND_TITLE = { all: 'All purchases', admin: 'Admin purchases', seller: 'Seller purchases', dung: 'Dung purchases' };

// ───────────── Excel ─────────────
const toExcel = async (reg) => {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Natural Agro Farm'; wb.created = new Date();
  const INR = '#,##0.00;[Red]-#,##0.00';
  const title = (ws, text, cols) => {
    ws.mergeCells(1, 1, 1, cols); ws.getCell(1, 1).value = text; ws.getCell(1, 1).font = { bold: true, size: 14, color: { argb: `FF${BRAND}` } };
    ws.mergeCells(2, 1, 2, cols); ws.getCell(2, 1).value = `${reg.meta.brandName} · ${dmy(reg.meta.from)} to ${dmy(reg.meta.to)} · ${KIND_TITLE[reg.meta.kind]}`; ws.getCell(2, 1).font = { color: { argb: 'FF6B7280' } };
    ws.addRow([]);
  };
  const header = (ws, cols) => {
    const row = ws.addRow(cols.map((c) => c.h));
    row.eachCell((c) => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${BRAND}` } }; c.alignment = { vertical: 'middle', wrapText: true }; });
    row.height = 22;
    cols.forEach((c, i) => { ws.getColumn(i + 1).width = c.w; if (c.n) ws.getColumn(i + 1).numFmt = INR; });
    return row;
  };
  const finish = (ws, headerRowNo, nCols, totalRow) => {
    ws.views = [{ state: 'frozen', ySplit: headerRowNo }];
    ws.autoFilter = { from: { row: headerRowNo, column: 1 }, to: { row: headerRowNo, column: nCols } };
    ws.eachRow((row, n) => { if (n > headerRowNo) row.eachCell((c) => { c.border = { bottom: { style: 'hair', color: { argb: `FF${LINE}` } } }; }); });
    ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };
    ws.headerFooter = { oddFooter: '&LNatural Agro Farm - Purchase register&RPage &P of &N' };
    if (totalRow) { totalRow.font = { bold: true }; totalRow.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${SOFT}` } }; c.border = { top: { style: 'thin' } }; }); }
  };

  // 1. Summary
  const s = wb.addWorksheet('Summary', { properties: { tabColor: { argb: `FF${BRAND}` } } });
  title(s, 'Purchase Register - Summary', 8);
  const t = reg.totals;
  const kv = [['Period', `${dmy(reg.meta.from)} to ${dmy(reg.meta.to)} (${reg.meta.fy})`], ['Brand / store', reg.meta.brandName], ['Report type', KIND_TITLE[reg.meta.kind]], ['Generated on', new Date(reg.meta.generatedAt).toLocaleString('en-IN')], ['Cancelled purchases', 'Not included']];
  kv.forEach(([k, v]) => { const r = s.addRow([k, v]); r.getCell(1).font = { bold: true }; });
  s.addRow([]);
  const sh = header(s, [{ h: 'Particulars', w: 34 }, { h: 'No. of purchases', w: 16 }, { h: 'Taxable value', w: 18, n: 1 }, { h: 'GST', w: 14, n: 1 }, { h: 'CGST', w: 12, n: 1 }, { h: 'SGST', w: 12, n: 1 }, { h: 'IGST', w: 12, n: 1 }, { h: 'Other charges', w: 15, n: 1 }, { h: 'Discount', w: 14, n: 1 }, { h: 'Total', w: 18, n: 1 }, { h: 'Paid', w: 16, n: 1 }, { h: 'Balance due', w: 16, n: 1 }]);
  s.getColumn(2).numFmt = '0';
  reg.byType.forEach((x) => s.addRow([x.key, x.count, x.taxable, x.gst, x.cgst, x.sgst, x.igst, x.other, x.discount, x.total, x.paid, x.balance]));
  const tr = s.addRow(['Grand total', t.count, t.taxable, t.gst, t.cgst, t.sgst, t.igst, t.other, t.discount, t.total, t.paid, t.balance]);
  finish(s, sh.number, 12, tr); s.views = [];
  s.addRow([]);
  const note = s.addRow(['Notes: amounts are in Indian rupees. GST is shown only where it was entered on the purchase. CGST / SGST / IGST are shown only where the supplier and buyer states were known, so they can add up to less than the total GST. Balance due is the amount still owed to suppliers.']);
  s.mergeCells(note.number, 1, note.number, 12); note.getCell(1).alignment = { wrapText: true, vertical: 'top' }; note.height = 34; note.getCell(1).font = { italic: true, color: { argb: 'FF6B7280' } };

  // 2. Register
  const w = wb.addWorksheet('Purchase Register'); title(w, 'Purchase Register', 17);
  const wh = header(w, [{ h: 'Date', w: 12 }, { h: 'Voucher no.', w: 18 }, { h: 'Type', w: 16 }, { h: 'Supplier / party', w: 28 }, { h: 'Phone', w: 14 }, { h: 'Supplier invoice no.', w: 18 }, { h: 'Purchase head', w: 20 }, { h: 'Sub-head', w: 18 }, { h: 'Items', w: 36 }, { h: 'HSN', w: 12 }, { h: 'Qty', w: 9 }, { h: 'Taxable value', w: 15, n: 1 }, { h: 'GST rate', w: 10 }, { h: 'GST amount', w: 13, n: 1 }, { h: 'CGST', w: 12, n: 1 }, { h: 'SGST', w: 12, n: 1 }, { h: 'IGST', w: 12, n: 1 }, { h: 'Other charges', w: 13, n: 1 }, { h: 'Discount', w: 12, n: 1 }, { h: 'Total', w: 15, n: 1 }, { h: 'Paid', w: 15, n: 1 }, { h: 'Balance', w: 15, n: 1 }, { h: 'Payment', w: 11 }, { h: 'Recorded by', w: 20 }]);
  reg.rows.forEach((r) => w.addRow([dmy(r.date), r.voucher, { admin: 'Admin', seller: 'Seller', dung: 'Dung' }[r.type], r.party, r.phone, r.invoiceNo, r.head, r.subHead, r.items, r.hsn, r.qty, r.taxable, r.gstRate, r.gst, r.cgst, r.sgst, r.igst, r.other, r.discount, r.total, r.paid, r.balance, r.status, r.by]));
  const wt = w.addRow(['Total', '', '', '', '', '', '', '', '', '', '', t.taxable, '', t.gst, t.cgst, t.sgst, t.igst, t.other, t.discount, t.total, t.paid, t.balance, '', '']);
  finish(w, wh.number, 24, wt);

  // 3. Item details
  const d = wb.addWorksheet('Item Details'); title(d, 'Item-wise Details', 13);
  const dh = header(d, [{ h: 'Date', w: 12 }, { h: 'Voucher no.', w: 18 }, { h: 'Type', w: 16 }, { h: 'Supplier / party', w: 28 }, { h: 'Item', w: 34 }, { h: 'SKU', w: 16 }, { h: 'HSN', w: 10 }, { h: 'Unit', w: 8 }, { h: 'Qty', w: 9 }, { h: 'Rate', w: 13, n: 1 }, { h: 'Taxable value', w: 15, n: 1 }, { h: 'GST rate %', w: 11 }, { h: 'GST amount', w: 13, n: 1 }, { h: 'CGST', w: 12, n: 1 }, { h: 'SGST', w: 12, n: 1 }, { h: 'IGST', w: 12, n: 1 }, { h: 'Line total', w: 15, n: 1 }]);
  reg.items.forEach((i) => d.addRow([dmy(i.date), i.voucher, i.type, i.party, i.product, i.sku, i.hsn, i.unit, i.qty, i.rate, i.taxable, i.gstPct, i.gst, i.cgst, i.sgst, i.igst, i.total]));
  finish(d, dh.number, 17);

  // roll-up sheets
  const rollup = (name, label, list, first) => {
    const ws = wb.addWorksheet(name); title(ws, label, 8);
    const h = header(ws, [{ h: first, w: 34 }, { h: 'No. of purchases', w: 16 }, { h: 'Taxable value', w: 17, n: 1 }, { h: 'GST', w: 14, n: 1 }, { h: 'Total', w: 17, n: 1 }, { h: 'Paid', w: 16, n: 1 }, { h: 'Balance due', w: 16, n: 1 }]);
    ws.getColumn(2).numFmt = '0';
    list.forEach((x) => ws.addRow([x.key, x.count, x.taxable, x.gst, x.total, x.paid, x.balance]));
    const tt = ws.addRow(['Total', t.count, t.taxable, t.gst, t.total, t.paid, t.balance]);
    finish(ws, h.number, 7, tt);
  };
  rollup('By Supplier', 'Supplier-wise Summary', reg.bySupplier, 'Supplier / party');
  rollup('By Head', 'Purchase Head-wise Summary', reg.byHead, 'Purchase head');
  rollup('By Month', 'Month-wise Summary', reg.byMonth.map((m) => ({ ...m, key: new Date(`${m.key}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) })), 'Month');

  // GST
  const g = wb.addWorksheet('GST Summary'); title(g, 'GST Summary', 7);
  const gh = header(g, [{ h: 'GST rate', w: 14 }, { h: 'Taxable value', w: 18, n: 1 }, { h: 'GST amount', w: 16, n: 1 }, { h: 'CGST', w: 12, n: 1 }, { h: 'SGST', w: 12, n: 1 }, { h: 'IGST', w: 12, n: 1 }, { h: 'Invoice value', w: 18, n: 1 }]);
  reg.gstSummary.forEach((x) => g.addRow([`${x.rate}%`, x.taxable, x.gst, x.cgst, x.sgst, x.igst, r2(x.taxable + x.gst)]));
  const gt = g.addRow(['Total', r2(reg.gstSummary.reduce((a, x) => a + x.taxable, 0)), r2(reg.gstSummary.reduce((a, x) => a + x.gst, 0)), ...['cgst', 'sgst', 'igst'].map((k) => r2(reg.gstSummary.reduce((a, x) => a + x[k], 0))), r2(reg.gstSummary.reduce((a, x) => a + x.taxable + x.gst, 0))]);
  finish(g, gh.number, 7, gt);

  // Payments
  const p = wb.addWorksheet('Payments'); title(p, 'Payments recorded against purchases', 8);
  const ph = header(p, [{ h: 'Date', w: 12 }, { h: 'Voucher no.', w: 18 }, { h: 'Type', w: 16 }, { h: 'Paid to', w: 28 }, { h: 'Method', w: 14 }, { h: 'Reference', w: 22 }, { h: 'Amount', w: 15, n: 1 }, { h: 'Recorded by', w: 20 }]);
  reg.payments.forEach((x) => p.addRow([dmy(x.date), x.voucher, x.type, x.party, x.method, x.reference, x.amount, x.by]));
  const pt = p.addRow(['Total', '', '', '', '', '', r2(reg.payments.reduce((a, x) => a + x.amount, 0)), '']);
  finish(p, ph.number, 8, pt);
  p.addRow([]); const pn = p.addRow(['Payments made at the time of purchase are included in the "Paid" column of the register but are not listed here.']); pn.getCell(1).font = { italic: true, color: { argb: 'FF6B7280' } };
  return wb;
};
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

// ───────────── PDF ─────────────
const toPdf = (reg, res) => {
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 30, bufferPages: true });
  doc.pipe(res);
  const W = doc.page.width - 60; const left = 30;
  const t = reg.totals;
  const ensure = (h) => { if (doc.y + h > doc.page.height - 45) doc.addPage(); };
  const rect = (x, y, w, h, fill) => doc.save().rect(x, y, w, h).fill(fill).restore();

  // title block
  rect(0, 0, doc.page.width, 78, `#${BRAND}`);
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(20).text('Purchase Register', left, 20);
  doc.font('Helvetica').fontSize(10).text(`${reg.meta.brandName}   |   ${dmy(reg.meta.from)} to ${dmy(reg.meta.to)}   |   ${reg.meta.fy}   |   ${KIND_TITLE[reg.meta.kind]}`, left, 48);
  doc.fontSize(8.5).fillColor('#c7d2fe').text(`Generated ${new Date(reg.meta.generatedAt).toLocaleString('en-IN')}  -  Cancelled purchases are not included  -  Amounts in Indian rupees (Rs.)`, left, 63);
  doc.y = 92;

  // KPI tiles
  const tiles = [['Purchases', String(t.count)], ['Taxable value', money(t.taxable)], ['GST', money(t.gst)], ['Total purchase', money(t.total)], ['Paid', money(t.paid)], ['Balance due', money(t.balance)]];
  const tw = (W - 10 * (tiles.length - 1)) / tiles.length; const ty = doc.y;
  tiles.forEach(([l, v], i) => {
    const x = left + i * (tw + 10);
    rect(x, ty, tw, 46, `#${SOFT}`);
    doc.fillColor('#6B7280').font('Helvetica').fontSize(8).text(l.toUpperCase(), x + 8, ty + 8, { width: tw - 16 });
    doc.fillColor(i === 5 && t.balance > 0 ? '#B91C1C' : `#${INK}`).font('Helvetica-Bold').fontSize(13).text(v, x + 8, ty + 22, { width: tw - 16 });
  });
  doc.y = ty + 60;

  const table = (heading, cols, data, totalRow) => {
    ensure(60);
    doc.fillColor(`#${BRAND}`).font('Helvetica-Bold').fontSize(11).text(heading, left, doc.y);
    doc.y += 4;
    const widths = cols.map((c) => c.w * (W / cols.reduce((a, x) => a + x.w, 0)));
    const drawRow = (cells, opts = {}) => {
      const heights = cells.map((c, i) => doc.font(opts.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8).heightOfString(String(c ?? ''), { width: widths[i] - 8 }));
      const h = Math.max(...heights, 9) + 8;
      if (doc.y + h > doc.page.height - 45) { doc.addPage(); drawHead(); }
      const y = doc.y;
      if (opts.fill) rect(left, y, W, h, opts.fill);
      let x = left;
      cells.forEach((c, i) => { doc.fillColor(opts.color || `#${INK}`).font(opts.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8).text(String(c ?? ''), x + 4, y + 4, { width: widths[i] - 8, align: cols[i].r ? 'right' : 'left' }); x += widths[i]; });
      doc.save().moveTo(left, y + h).lineTo(left + W, y + h).lineWidth(0.4).strokeColor(`#${LINE}`).stroke().restore();
      doc.y = y + h;
    };
    const drawHead = () => drawRow(cols.map((c) => c.h), { bold: true, fill: `#${BRAND}`, color: '#ffffff' });
    drawHead();
    data.forEach((r, i) => drawRow(r, { fill: i % 2 ? '#F9FAFB' : null }));
    if (totalRow) drawRow(totalRow, { bold: true, fill: `#${SOFT}` });
    doc.y += 14;
  };

  table('Summary by type', [{ h: 'Particulars', w: 22 }, { h: 'No.', w: 7, r: 1 }, { h: 'Taxable value', w: 14, r: 1 }, { h: 'GST', w: 11, r: 1 }, { h: 'Total', w: 14, r: 1 }, { h: 'Paid', w: 14, r: 1 }, { h: 'Balance due', w: 14, r: 1 }],
    reg.byType.map((x) => [x.key, x.count, money(x.taxable), money(x.gst), money(x.total), money(x.paid), money(x.balance)]),
    ['Grand total', t.count, money(t.taxable), money(t.gst), money(t.total), money(t.paid), money(t.balance)]);
  if (reg.gstSummary.length) table('GST summary (purchases with GST recorded)', [{ h: 'GST rate', w: 12 }, { h: 'Taxable value', w: 20, r: 1 }, { h: 'GST amount', w: 20, r: 1 }, { h: 'CGST', w: 16, r: 1 }, { h: 'SGST', w: 16, r: 1 }, { h: 'IGST', w: 16, r: 1 }, { h: 'Invoice value', w: 20, r: 1 }], reg.gstSummary.map((x) => [`${x.rate}%`, money(x.taxable), money(x.gst), money(x.cgst), money(x.sgst), money(x.igst), money(x.taxable + x.gst)]), ['Total', money(reg.gstSummary.reduce((a, x) => a + x.taxable, 0)), money(reg.gstSummary.reduce((a, x) => a + x.gst, 0)), ...['cgst', 'sgst', 'igst'].map((k) => money(reg.gstSummary.reduce((a, x) => a + x[k], 0))), money(reg.gstSummary.reduce((a, x) => a + x.taxable + x.gst, 0))]);
  table('Month-wise', [{ h: 'Month', w: 22 }, { h: 'No.', w: 7, r: 1 }, { h: 'Total', w: 16, r: 1 }, { h: 'Paid', w: 16, r: 1 }, { h: 'Balance due', w: 16, r: 1 }], reg.byMonth.map((m) => [new Date(`${m.key}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }), m.count, money(m.total), money(m.paid), money(m.balance)]));
  table('Purchase head-wise', [{ h: 'Purchase head', w: 30 }, { h: 'No.', w: 7, r: 1 }, { h: 'Total', w: 16, r: 1 }, { h: 'Paid', w: 16, r: 1 }, { h: 'Balance due', w: 16, r: 1 }], reg.byHead.map((m) => [m.key, m.count, money(m.total), money(m.paid), money(m.balance)]));
  table('Supplier-wise', [{ h: 'Supplier / party', w: 32 }, { h: 'No.', w: 7, r: 1 }, { h: 'Total', w: 16, r: 1 }, { h: 'Paid', w: 16, r: 1 }, { h: 'Balance due', w: 16, r: 1 }], reg.bySupplier.map((m) => [m.key, m.count, money(m.total), money(m.paid), money(m.balance)]));

  doc.addPage();
  table('Purchase register (all entries)', [{ h: 'Date', w: 9 }, { h: 'Voucher', w: 13 }, { h: 'Supplier / party', w: 18 }, { h: 'Invoice no.', w: 10 }, { h: 'Head', w: 12 }, { h: 'Items', w: 18 }, { h: 'HSN', w: 9 }, { h: 'Taxable', w: 10, r: 1 }, { h: 'GST %', w: 6, r: 1 }, { h: 'GST amt', w: 8, r: 1 }, { h: 'CGST', w: 7, r: 1 }, { h: 'SGST', w: 7, r: 1 }, { h: 'IGST', w: 7, r: 1 }, { h: 'Total', w: 10, r: 1 }, { h: 'Paid', w: 10, r: 1 }, { h: 'Balance', w: 10, r: 1 }, { h: 'Status', w: 8 }],
    reg.rows.map((r) => [dmy(r.date), r.voucher, r.party, r.invoiceNo, r.head, r.items, r.hsn || '-', money(r.taxable), r.gstRate || '-', money(r.gst), ...[r.cgst, r.sgst, r.igst].map((v) => (v == null ? '-' : money(v))), money(r.total), money(r.paid), money(r.balance), r.status]),
    ['Total', '', '', '', '', '', '', money(t.taxable), '', money(t.gst), money(t.cgst), money(t.sgst), money(t.igst), money(t.total), money(t.paid), money(t.balance), '']);

  ensure(80);
  doc.y += 20;
  const sy = doc.y;
  doc.save().moveTo(left, sy + 36).lineTo(left + 180, sy + 36).strokeColor('#9CA3AF').stroke().moveTo(left + W - 180, sy + 36).lineTo(left + W, sy + 36).stroke().restore();
  doc.fillColor('#6B7280').font('Helvetica').fontSize(8.5).text('Prepared by', left, sy + 40).text('Reviewed by (Chartered Accountant)', left + W - 180, sy + 40);

  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i += 1) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0;
    doc.fillColor('#9CA3AF').font('Helvetica').fontSize(8).text(`Natural Agro Farm  -  Purchase register  -  Page ${i + 1} of ${range.count}`, left, doc.page.height - 26, { width: W, align: 'center', lineBreak: false });
  }
  doc.end();
};

/** GET /purchase-manage/register?from&to&kind&format=json|xlsx|pdf  (Admin and Super Admin; brand scope applies) */
export const purchaseRegister = async (req, res, next) => {
  try {
    const sellerIds = await scopedSellerIds(req.scope);
    const reg = await buildRegister({ scope: req.scope, sellerIds, query: req.query });
    const fmt = String(req.query.format || 'json').toLowerCase();
    const base = `purchase-register_${reg.meta.from}_to_${reg.meta.to}`;
    if (fmt === 'xlsx') {
      const wb = await toExcel(reg);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${base}.xlsx"`);
      await wb.xlsx.write(res); return res.end();
    }
    if (fmt === 'pdf') {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${base}.pdf"`);
      return toPdf(reg, res);
    }
    return res.json({ success: true, ...reg, rows: undefined, items: undefined, payments: undefined, counts: { rows: reg.rows.length } });
  } catch (err) {
    if (err.status === 400) return res.status(400).json({ success: false, message: err.message });
    return next(err);
  }
};
