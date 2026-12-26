import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';

const rs = (p) => (p / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qty = (m) => (m / 1000).toLocaleString('en-IN', { maximumFractionDigits: 3 });
const day = (d) => d.split('-').reverse().join('-');
const HEAD = ['Date', 'Dung (kg)', 'Dung amount', 'Meter reading', 'Gas units', 'Gas amount', 'Paid to farmer', 'Received'];
const TYPE = { DUNG: 'Dung only', GAS: 'Gas only', BOTH: 'Dung and gas' };

const balanceLine = (p) => (p > 0 ? `Company to pay the farmer: Rs. ${rs(p)}` : p < 0 ? `Farmer to pay the company: Rs. ${rs(-p)}` : 'Nothing due');
const about = (s) => [s.farmer.name, s.farmer.village, s.farmer.phone, TYPE[s.farmer.type], s.farmer.meterNo && `Meter ${s.farmer.meterNo}`].filter(Boolean).join('  |  ');

export const sheetExcel = async (s) => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(s.month);
  ws.addRow([`${s.farmer.brandName} - Farmer monthly sheet ${s.month}`]).font = { bold: true, size: 14 };
  ws.addRow([about(s)]);
  ws.addRow([`Balance brought forward: ${balanceLine(s.openingPaise)}`]);
  ws.addRow([]);
  ws.addRow(HEAD).font = { bold: true };
  const num = (v) => (v ? v : null);
  s.rows.forEach((r) => ws.addRow([day(r.date), num(r.dungKgMilli / 1000), num(r.dungPaise / 100), r.readingMilli === null ? null : r.readingMilli / 1000, num(r.unitsMilli / 1000), num(r.gasPaise / 100), num(r.paidPaise / 100), num(r.receivedPaise / 100)]));
  const t = s.totals;
  ws.addRow(['Total', t.dungKgMilli / 1000, t.dungPaise / 100, null, t.unitsMilli / 1000, t.gasPaise / 100, t.paidPaise / 100, t.receivedPaise / 100]).font = { bold: true };
  ws.addRow([]);
  ws.addRow([balanceLine(s.closingPaise)]).font = { bold: true };
  ws.columns.forEach((c, i) => { c.width = i === 0 ? 14 : 16; if ([3, 6, 7, 8].includes(i + 1)) c.numFmt = '#,##0.00'; });
  return Buffer.from(await wb.xlsx.writeBuffer());
};

const MODE = { CASH: 'Cash', UPI: 'UPI', BANK_TRANSFER: 'Bank transfer', OTHER: 'Other' };

/** The monthly biogas bill in the site's own register format, with live formulas so a correction in Excel adds up again. */
export const billExcel = async (b) => {
  const wb = new ExcelJS.Workbook();
  wb.calcProperties.fullCalcOnLoad = true; // totals and zero results are worked out when the file opens
  const ws = wb.addWorksheet('Sheet1', { pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.2, right: 0.2, top: 0.3, bottom: 0.3, header: 0, footer: 0 } } });
  const anyPaid = b.rows.some((r) => r.paidPaise);
  const cols = [['S.No.', 6], ['Name of Consumer', 24], ['Biogas Meter No.', 12], ['Previous Month', 10], ['Current Month', 10], ['Total Reading', 9], ['Rate', 7], ['Amount', 10], ['Dung From Farmer', 10], ['Rate', 7], ['Amount for Dung Purchase', 12], ['Total Bill Payable', 11], ['Previous Due Amount', 11], ['Net Payable Amount', 11], ['Payment received', 11], ...(anyPaid ? [['Paid to Farmer', 11]] : []), ['Payment Due', 11], ['Payment Date', 12], ['Payment Mode', 12], ['Consumer Signature', 14], ['Site Incharge Signature', 14]];
  ws.columns = cols.map(([, width]) => ({ width }));
  const at = (name) => ws.getColumn(cols.findIndex(([h]) => h === name) + 1).letter;
  const last = ws.getColumn(cols.length).letter;
  const border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } };
  const band = (row, value, size, fill) => {
    ws.mergeCells(`A${row}:${last}${row}`);
    const c = ws.getCell(`A${row}`);
    c.value = value; c.alignment = { horizontal: 'center', vertical: 'middle' }; c.font = { bold: true, size }; c.border = border;
    if (fill) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fill } };
    ws.getRow(row).height = size + 10;
  };
  const red = { bold: true, size: 14, color: { argb: 'FFFF0000' } };
  const bold = { bold: true, size: 14 };
  band(1, 'MONTHLY REPORT : BIOGAS BILL', 18, 'FFFFFF00');
  band(3, { richText: [{ text: `${b.heading} | Monthly Bio-Gas Sell Record - Month : `, font: bold }, { text: b.monthName, font: red }, { text: ' FY: ', font: bold }, { text: b.fy, font: red }] }, 14);
  band(4, b.address, 14);
  const head = ws.getRow(5);
  head.values = cols.map(([h]) => h);
  head.height = 48;
  head.eachCell((c) => { c.font = { bold: true }; c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; c.border = border; });
  const r2 = (p) => Math.round(p) / 100;
  b.rows.forEach((r, i) => {
    const n = 6 + i;
    const f = (formula, result) => ({ formula, result });
    const values = {
      'S.No.': i + 1, 'Name of Consumer': r.name, 'Biogas Meter No.': r.meterNo, 'Previous Month': r.previousReading, 'Current Month': r.currentReading, 'Total Reading': r.units,
      Amount: r2(r.gasPaise), 'Dung From Farmer': r.dungKg, 'Amount for Dung Purchase': r2(r.dungPaise),
      'Total Bill Payable': f(`${at('Amount')}${n}-${at('Amount for Dung Purchase')}${n}`, r2(r.billPaise)),
      'Previous Due Amount': r2(r.previousDuePaise),
      'Net Payable Amount': f(`${at('Previous Due Amount')}${n}+${at('Total Bill Payable')}${n}`, r2(r.netPaise)),
      'Payment received': r2(r.receivedPaise), 'Paid to Farmer': r2(r.paidPaise),
      'Payment Due': f(`${at('Net Payable Amount')}${n}-${at('Payment received')}${n}${anyPaid ? `+${at('Paid to Farmer')}${n}` : ''}`, r2(r.duePaise)),
      'Payment Date': r.paymentDate ? day(r.paymentDate) : '', 'Payment Mode': MODE[r.paymentMode] || '',
    };
    const row = ws.getRow(n);
    // both "Rate" columns share a heading, so they are placed by position
    row.values = cols.map(([h], k) => (h === 'Rate' ? r2(k < 7 ? r.gasRatePaise : r.dungRatePaise) : values[h] ?? ''));
    row.height = 18;
    row.eachCell({ includeEmpty: true }, (c) => { c.border = border; c.alignment = { horizontal: 'center', vertical: 'middle' }; });
    row.getCell(2).alignment = { horizontal: 'left', vertical: 'middle' };
  });
  if (b.rows.length) {
    const end = 5 + b.rows.length;
    const total = ws.getRow(end + 1);
    ['Total Reading', 'Amount', 'Dung From Farmer', 'Amount for Dung Purchase', 'Total Bill Payable', 'Previous Due Amount', 'Net Payable Amount', 'Payment received', ...(anyPaid ? ['Paid to Farmer'] : []), 'Payment Due'].forEach((h) => { total.getCell(at(h)).value = { formula: `SUM(${at(h)}6:${at(h)}${end})` }; });
    total.getCell(2).value = 'Total';
    for (let k = 1; k <= cols.length; k += 1) { total.getCell(k).border = border; total.getCell(k).font = { bold: true }; total.getCell(k).alignment = { horizontal: 'center' }; }
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
};

export const sheetPdf = (s) => {
  const doc = new PDFDocument({ size: 'A4', margin: 36 });
  const L = 36; const W = doc.page.width - 72;
  const widths = [64, 58, 70, 68, 52, 68, 74, 69];
  const line = (cells, y, bold) => {
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5).fillColor('#000');
    let x = L;
    cells.forEach((c, i) => { doc.text(c, x + 3, y, { width: widths[i] - 6, align: i ? 'right' : 'left', lineBreak: false }); x += widths[i]; });
    doc.moveTo(L, y + 13).lineTo(L + W, y + 13).lineWidth(0.3).strokeColor('#cbd5e1').stroke();
  };
  doc.font('Helvetica-Bold').fontSize(14).text(`${s.farmer.brandName} - Farmer monthly sheet ${s.month}`, L, 36, { width: W });
  doc.font('Helvetica').fontSize(10).text(about(s), { width: W });
  doc.text(`Balance brought forward: ${balanceLine(s.openingPaise)}`, { width: W });
  let y = doc.y + 10;
  line(HEAD, y, true); y += 18;
  s.rows.forEach((r) => {
    if (y > doc.page.height - 80) { doc.addPage(); y = 36; line(HEAD, y, true); y += 18; }
    const v = (n, f) => (n ? f(n) : '-');
    line([day(r.date), v(r.dungKgMilli, qty), v(r.dungPaise, rs), r.readingMilli === null ? '-' : qty(r.readingMilli), v(r.unitsMilli, qty), v(r.gasPaise, rs), v(r.paidPaise, rs), v(r.receivedPaise, rs)], y); y += 16;
  });
  const t = s.totals;
  line(['Total', qty(t.dungKgMilli), rs(t.dungPaise), '', qty(t.unitsMilli), rs(t.gasPaise), rs(t.paidPaise), rs(t.receivedPaise)], y, true); y += 26;
  doc.font('Helvetica-Bold').fontSize(11).text(balanceLine(s.closingPaise), L, y, { width: W });
  doc.fontSize(9).font('Helvetica').text('Farmer signature: ____________________          Supervisor signature: ____________________', L, y + 50, { width: W });
  doc.end();
  return new Promise((resolve, reject) => { const chunks = []; doc.on('data', (c) => chunks.push(c)); doc.on('end', () => resolve(Buffer.concat(chunks))); doc.on('error', reject); });
};
