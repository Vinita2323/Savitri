import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';

/** One purchase as a printable voucher (PDF and Excel). `t` is a transaction from purchaseCategoryReportService. */
export const COMPANY = 'Natural Agro Farm';

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const under100 = (n) => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]} ${ONES[n % 10]}`.trim());
const under1000 = (n) => [n >= 100 ? `${ONES[Math.floor(n / 100)]} Hundred` : '', under100(n % 100)].filter(Boolean).join(' ');
const indian = (n) => [
  n >= 10000000 ? `${indian(Math.floor(n / 10000000))} Crore` : '',
  Math.floor(n / 100000) % 100 ? `${under100(Math.floor(n / 100000) % 100)} Lakh` : '',
  Math.floor(n / 1000) % 100 ? `${under100(Math.floor(n / 1000) % 100)} Thousand` : '',
  under1000(n % 1000),
].filter(Boolean).join(' ');

/** 9900.5 -> "Rupees Nine Thousand Nine Hundred and Fifty Paise Only" */
export const amountInWords = (value) => {
  const paise = Math.round((Number(value) || 0) * 100);
  const rupees = Math.floor(paise / 100);
  const rest = paise % 100;
  return `Rupees ${indian(rupees) || 'Zero'}${rest ? ` and ${under100(rest)} Paise` : ''} Only`;
};

const dmy = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
const money = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 3 });

/** The label / value lines shared by the PDF and Excel invoice. */
const metaRows = (t) => [
  ['Purchase ID', t.purchaseId],
  ['Invoice No.', t.invoiceNumber || '-'],
  ['Purchase Date', dmy(t.date)],
  ['Payment Method', t.paymentMethod || '-'],
  ['Reference', t.transactionReference || '-'],
  ['Payment Status', t.paymentStatus],
];
const rate = (l) => (l.gstPercent == null ? '-' : `${num(l.gstPercent)}%`); // '-' = no GST recorded
const gstAmt = (l) => (l.gstPercent == null ? '-' : money(l.gst));
const describe = (l) => [l.sku ? `SKU: ${l.sku}` : '', l.category].filter(Boolean).join('  |  ');
const summaryRows = (t) => [
  ...(t.cgst == null ? [['Tax / GST', t.tax]] : [['CGST', t.cgst], ['SGST', t.sgst], ['IGST', t.igst]]),
  ...(t.otherCharges ? [['Other Charges', t.otherCharges]] : []),
  ...(t.discount ? [['Discount', -t.discount]] : []),
  ['Total', t.grandTotal],
  ['Paid', t.paid],
  ['Balance Due', t.balance],
];

// ───────────── PDF ─────────────
const BLUE = '#14399A';
const PALE = '#B7CEF7';
const SHADE = '#F3F4F6';
const INK = '#111827';
const MUTED = '#6B7280';
const LINE = '#111827';

export const voucherPdf = (t, { brandName }, out) => {
  const doc = new PDFDocument({ size: 'A4', margin: 36, bufferPages: true });
  doc.pipe(out);
  const L = 36;
  const W = doc.page.width - 72;
  const half = W * 0.5;
  const bottom = () => doc.page.height - 46;
  const font = (size, color = INK, bold = false) => doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).fillColor(color);
  const text = (v, x, y, o = {}) => doc.text(String(v ?? ''), x, y, o);
  const box = (x, y, w, h, fill) => {
    if (fill) doc.save().rect(x, y, w, h).fill(fill).restore();
    doc.save().rect(x, y, w, h).lineWidth(0.7).strokeColor(LINE).stroke().restore();
  };
  const room = (h) => { if (doc.y + h > bottom()) { doc.addPage(); doc.y = 36; return true; } return false; };

  // letterhead
  box(L, 36, W, 76);
  font(14, INK, true); text(COMPANY, L + 10, 48, { width: half });
  font(9, MUTED); text(brandName, L + 10, doc.y + 3, { width: half });
  font(24, BLUE); text('PURCHASE INVOICE', L + W * 0.4, 66, { width: W * 0.6 - 12, align: 'right' });

  // purchase reference
  let y = 112;
  box(L, y, half, 98); box(L + half, y, W - half, 98);
  metaRows(t).forEach(([k, v], i) => {
    font(8.5, MUTED); text(k, L + 10, y + 8 + i * 14.5);
    font(8.5, INK, true); text(v, L + 100, y + 8 + i * 14.5, { width: half - 108, height: 11, ellipsis: true });
  });

  // vendor and purchaser
  y += 98;
  box(L, y, half, 22, SHADE); box(L + half, y, W - half, 22, SHADE);
  font(10, INK); text('Vendor', L + 10, y + 6); text('Purchased By', L + half + 10, y + 6);
  y += 22;
  const parties = [
    [t.vendorName || '-', [t.vendorPhone ? `Phone: ${t.vendorPhone}` : '', `GSTIN: ${t.vendorGstin || 'Not added'}`].filter(Boolean).join('\n')],
    [t.purchaserName, `${t.purchaserRole}\nGSTIN: ${t.purchaserGstin || 'Not added'}`],
  ];
  const ph = Math.max(...parties.map(([name]) => font(10.5, INK, true).heightOfString(name, { width: half - 20 }))) + 46;
  parties.forEach(([name, sub], i) => {
    const x = L + i * half;
    box(x, y, half, ph);
    font(10.5, INK, true); text(name, x + 10, y + 9, { width: half - 20 });
    font(8.5, MUTED); text(sub, x + 10, doc.y + 3, { width: half - 20 });
  });
  doc.y = y + ph;

  // items
  const widths = [22, W - 22 - 52 - 44 - 62 - 42 - 58 - 76, 52, 44, 62, 42, 58, 76];
  const align = ['left', 'left', 'left', 'right', 'right', 'right', 'right', 'right'];
  const cells = (height, draw, fill) => {
    let x = L;
    const top = doc.y;
    widths.forEach((w, i) => { box(x, top, w, height, fill); draw(i, x + 7, top, w - 14); x += w; });
    doc.y = top + height;
  };
  const tableHead = () => cells(22, (i, x, top, w) => { font(9, '#FFFFFF'); text(['#', 'Item & Description', 'HSN', 'Qty', 'Rate', 'GST %', 'GST Amt', 'Amount'][i], x, top + 7, { width: w, align: align[i] }); }, BLUE);
  tableHead();
  t.lines.forEach((l, n) => {
    const info = describe(l);
    const h = font(9).heightOfString(l.productName, { width: widths[1] - 14 }) + (info ? font(8).heightOfString(info, { width: widths[1] - 14 }) + 1 : 0) + 8;
    if (room(Math.max(h, 26))) tableHead();
    cells(Math.max(h, 26), (i, x, top, w) => {
      const value = [n + 1, l.productName, l.hsnCode || '-', num(l.quantity), money(l.price), rate(l), gstAmt(l), money(l.amount)][i];
      font(9); text(value, x, top + 4, { width: w, align: align[i] });
      if (i === 1 && info) { font(8, MUTED); text(info, x, doc.y + 1, { width: w }); }
      if (i === 3 && l.unit) { font(8, MUTED); text(l.unit, x, top + 15, { width: w, align: 'right' }); }
    });
  });
  room(22);
  y = doc.y;
  box(L, y, W - 76, 22); box(L + W - 76, y, 76, 22);
  font(8.5, MUTED); text(`Products: ${t.totalItems}   |   Total quantity: ${num(t.totalQuantity)}`, L + 10, y + 7);
  font(9, INK, true); text('Sub Total', L, y + 7, { width: W - 83, align: 'right' });
  font(9); text(money(t.subtotal), L + W - 69, y + 7, { width: 62, align: 'right' });
  doc.y = y + 22;

  // words and notes on the left, totals on the right
  const rows = summaryRows(t);
  const side = 230;
  const boxH = rows.length * 18 + 14;
  font(9);
  const leftH = 60 + (t.notes ? doc.heightOfString(t.notes, { width: W - side - 20 }) + 24 : 0);
  const blockH = Math.max(boxH, leftH);
  room(blockH + 44);
  y = doc.y;
  box(L, y, W, blockH);
  box(L + W - side, y, side, boxH, PALE);
  rows.forEach(([k, v], i) => {
    font(10, INK, true); text(k, L + W - side + 10, y + 10 + i * 18);
    text(`Rs. ${money(v)}`, L + W - side + 90, y + 10 + i * 18, { width: side - 100, align: 'right' });
  });
  font(8, MUTED); text('Amount in words', L + 10, y + 10);
  font(9.5, INK, true); text(amountInWords(t.grandTotal), L + 10, y + 22, { width: W - side - 20 });
  if (t.notes) { font(8, MUTED); text('Notes', L + 10, doc.y + 8); font(9); text(t.notes, L + 10, doc.y + 2, { width: W - side - 20 }); }
  y += blockH;

  box(L, y, W, 44);
  doc.save().moveTo(L + W - 180, y + 28).lineTo(L + W - 12, y + 28).lineWidth(0.6).strokeColor('#9CA3AF').stroke().restore();
  font(8.5, MUTED); text('Authorised Signature', L + W - 180, y + 32, { width: 168, align: 'center' });

  const pages = doc.bufferedPageRange();
  for (let i = pages.start; i < pages.start + pages.count; i += 1) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0;
    font(7.5, '#9CA3AF'); text(`${t.purchaseId}  |  Page ${i + 1} of ${pages.count}`, L, doc.page.height - 28, { width: W, align: 'center', lineBreak: false });
  }
  doc.end();
};

// ───────────── Excel ─────────────
const fill = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const edge = { style: 'thin', color: { argb: 'FF111827' } };
const BOX = { top: edge, left: edge, bottom: edge, right: edge };
const GREY = { color: { argb: 'FF6B7280' } };

export const voucherExcel = (t, { brandName }) => {
  const wb = new ExcelJS.Workbook();
  wb.creator = COMPANY;
  const ws = wb.addWorksheet('Purchase Invoice', { views: [{ showGridLines: false }] });
  [6, 38, 11, 9, 8, 13, 8, 12, 16].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  ws.pageSetup = { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } };

  // a row made of merged cells: parts = [[from, to, value, style]]
  const add = (parts, height) => {
    const r = ws.addRow([]);
    parts.forEach(([a, b, value, style = {}]) => {
      if (b > a) ws.mergeCells(r.number, a, r.number, b);
      const c = r.getCell(a);
      c.value = value;
      c.border = BOX;
      Object.assign(c, style);
      c.alignment = { vertical: 'middle', wrapText: true, ...style.alignment };
    });
    if (height) r.height = height;
    return r;
  };
  const right = { alignment: { horizontal: 'right' } };

  add([[1, 2, COMPANY, { font: { bold: true, size: 15 } }], [3, 9, 'PURCHASE INVOICE', { font: { size: 22, color: { argb: 'FF14399A' } }, ...right }]], 36);
  add([[1, 2, brandName, { font: GREY }], [3, 9, '']]);
  metaRows(t).forEach(([k, v]) => add([[1, 1, ''], [2, 2, `${k}:  ${v}`], [3, 9, '']]));
  const shade = { fill: fill('FFF3F4F6'), font: { bold: true } };
  add([[1, 2, 'Vendor', shade], [3, 9, 'Purchased By', shade]], 20);
  add([[1, 2, t.vendorName || '-', { font: { bold: true } }], [3, 9, t.purchaserName, { font: { bold: true } }]], 20);
  add([[1, 2, t.vendorPhone ? `Phone: ${t.vendorPhone}` : '', { font: GREY }], [3, 9, t.purchaserRole, { font: GREY }]]);
  add([[1, 2, `GSTIN: ${t.vendorGstin || 'Not added'}`], [3, 9, `GSTIN: ${t.purchaserGstin || 'Not added'}`]]);

  const blue = { fill: fill('FF14399A'), font: { bold: true, color: { argb: 'FFFFFFFF' } } };
  add(['#', 'Item & Description', 'HSN', 'Qty', 'Unit', 'Rate', 'GST %', 'GST Amt', 'Amount'].map((h, i) => [i + 1, i + 1, h, { ...blue, ...(i === 3 || i > 4 ? right : {}) }]), 22);
  t.lines.forEach((l, n) => {
    const info = describe(l);
    const item = info ? { richText: [{ text: l.productName }, { text: `\n${info}`, font: { size: 9, ...GREY } }] } : l.productName;
    add([[1, 1, n + 1], [2, 2, item], [3, 3, l.hsnCode || '-'], [4, 4, l.quantity], [5, 5, l.unit || '-'], [6, 6, l.price, { numFmt: '#,##0.00' }], [7, 7, rate(l), right], [8, 8, l.gstPercent == null ? '-' : l.gst, { numFmt: '#,##0.00', ...right }], [9, 9, l.amount, { numFmt: '#,##0.00' }]], info ? 32 : 20);
  });
  add([[1, 5, `Products: ${t.totalItems}   |   Total quantity: ${num(t.totalQuantity)}`, { font: GREY }], [6, 8, 'Sub Total', { font: { bold: true }, ...right }], [9, 9, t.subtotal, { numFmt: '#,##0.00' }]], 20);

  const pale = { fill: fill('FFB7CEF7'), font: { bold: true } };
  const words = [['Amount in words', { font: GREY }], [amountInWords(t.grandTotal), { font: { bold: true } }], [t.notes ? `Notes: ${t.notes}` : '', {}]];
  summaryRows(t).forEach(([k, v], i) => {
    const [value, style] = words[i] || ['', {}];
    add([[1, 5, value, style], [6, 8, k, pale], [9, 9, v, { ...pale, numFmt: '"Rs. "#,##0.00' }]], 20);
  });
  add([[1, 5, ''], [6, 9, '']], 34);
  add([[1, 5, ''], [6, 9, 'Authorised Signature', { font: GREY, alignment: { horizontal: 'center' } }]]);
  return wb;
};
