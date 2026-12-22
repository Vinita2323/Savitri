import PDFDocument from 'pdfkit';
import { fmtPaise } from '../utils/payrollMoney.js';
import { drawHeader } from './payrollReports.js';

const METHOD = { CASH: 'Cash', BANK_TRANSFER: 'Bank transfer', UPI: 'UPI', CARD: 'Card', CHEQUE: 'Cheque', CREDIT: 'Credit', OTHER: 'Other' };

export const renderPurchasePaymentSlip = async (d) => {
  const doc = new PDFDocument({ size: 'A4', margin: 40 });
  const L = 40; const W = doc.page.width - 80;
  const money = (p) => `Rs. ${fmtPaise(p)}`;
  drawHeader(doc, d, L, W);
  const title = d.kind === 'dung' ? 'DUNG PURCHASE PAYMENT SLIP' : 'PURCHASE PAYMENT SLIP';
  doc.fillColor('#000').font('Helvetica-Bold').fontSize(14).text(title, L, 118, { width: W, align: 'center' });
  const reversed = d.payment.reversed;
  doc.roundedRect(L + W / 2 - 80, 142, 160, 24, 12).fill(reversed ? '#fee2e2' : '#d1fae5');
  doc.fillColor(reversed ? '#991b1b' : '#065f46').font('Helvetica-Bold').fontSize(11).text(reversed ? 'PAYMENT REVERSED' : 'PAYMENT RECORDED', L + W / 2 - 80, 149, { width: 160, align: 'center' });
  const kv = (x, y, k, v) => { doc.font('Helvetica').fontSize(8).fillColor('#64748b').text(k, x, y); doc.font('Helvetica-Bold').fontSize(10).fillColor('#000').text(String(v || '-'), x, y + 11, { width: 160 }); };
  doc.roundedRect(L, 184, W, 112, 4).lineWidth(0.6).strokeColor('#cbd5e1').stroke();
  kv(L + 14, 194, 'Slip no', d.payment.code); kv(L + 190, 194, 'Payment date', d.payment.paidOn); kv(L + 366, 194, 'Payment method', METHOD[d.payment.method] || d.payment.method);
  kv(L + 14, 232, d.kind === 'dung' ? 'Paid to (farmer)' : 'Paid to (supplier)', d.party); kv(L + 190, 232, 'Purchase no', d.purchaseRef); kv(L + 366, 232, 'Reference / UTR', d.payment.reference || '-');
  kv(L + 14, 270, 'Purchase date', d.purchaseDate); kv(L + 190, 270, 'Recorded by', d.payment.by); kv(L + 366, 270, 'Note', d.payment.note || '-');
  doc.rect(L, 312, W, 46).fill('#ecfdf5');
  doc.fillColor('#065f46').font('Helvetica').fontSize(9).text('Amount paid', L + 14, 320);
  doc.font('Helvetica-Bold').fontSize(18).text(money(d.payment.amountPaise), L + 14, 334);
  let y = 378;
  [['Purchase amount', money(d.totalPaise)], ['Total paid so far', money(d.paidPaise)], ['Balance due', money(d.balancePaise)]].forEach(([k, v], i) => {
    doc.font(i === 0 ? 'Helvetica-Bold' : 'Helvetica').fillColor('#000').fontSize(9.5).text(k, L + 14, y); doc.text(v, L + 14, y, { width: W - 28, align: 'right' }); y += 20;
    doc.moveTo(L, y - 5).lineTo(L + W, y - 5).lineWidth(0.3).strokeColor('#e2e8f0').stroke();
  });
  doc.fillColor('#64748b').font('Helvetica').fontSize(8).text('This is a computer generated slip. It does not need a signature.', L, y + 30, { width: W, align: 'center' });
  doc.end();
  return new Promise((resolve, reject) => { const chunks = []; doc.on('data', (c) => chunks.push(c)); doc.on('end', () => resolve(Buffer.concat(chunks))); doc.on('error', reject); });
};
