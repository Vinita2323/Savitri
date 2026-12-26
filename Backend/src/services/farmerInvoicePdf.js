import PDFDocument from 'pdfkit';
import { drawHeader } from './payrollReports.js';
import { fmtPaise } from '../utils/payrollMoney.js';

const METHOD = { CASH: 'Cash', UPI: 'UPI', BANK_TRANSFER: 'Bank transfer', OTHER: 'Other' };

/**
 * One payment as a printable invoice. d = { company, title, number, date, partyLabel, party, details: [[label, value]],
 * amountPaise, method, reference, by, cancelled }
 */
export const renderInvoice = (d) => {
  const doc = new PDFDocument({ size: 'A4', margin: 40 });
  const L = 40; const W = doc.page.width - 80;
  drawHeader(doc, d, L, W);
  doc.fillColor('#000').font('Helvetica-Bold').fontSize(14).text(d.title, L, 118, { width: W, align: 'center' });
  if (d.cancelled) doc.fillColor('#b91c1c').fontSize(12).text('CANCELLED', L, 138, { width: W, align: 'center' });
  let y = 164;
  const row = (k, v, bold) => {
    doc.font('Helvetica').fontSize(9.5).fillColor('#64748b').text(k, L + 10, y, { width: 150 });
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(10).fillColor('#000').text(String(v || '-'), L + 170, y, { width: W - 180 });
    y = Math.max(doc.y, y + 14) + 8;
    doc.moveTo(L, y - 4).lineTo(L + W, y - 4).lineWidth(0.3).strokeColor('#e2e8f0').stroke();
  };
  row('Invoice no', d.number, true);
  row('Payment date', String(d.date).split('-').reverse().join('-'));
  row(d.partyLabel, d.party, true);
  d.details.forEach(([k, v]) => row(k, v));
  row('Payment method', METHOD[d.method] || d.method);
  row('Reference / UTR', d.reference);
  row('Recorded by', d.by);
  y += 6;
  doc.rect(L, y, W, 48).fill('#ecfdf5');
  doc.fillColor('#065f46').font('Helvetica').fontSize(9).text('Amount paid', L + 14, y + 8);
  doc.font('Helvetica-Bold').fontSize(18).text(`Rs. ${fmtPaise(d.amountPaise)}`, L + 14, y + 22);
  doc.fillColor('#000').font('Helvetica').fontSize(9).text('Receiver signature: ____________________          Authorised signature: ____________________', L, y + 100, { width: W });
  doc.fillColor('#64748b').fontSize(8).text('This invoice is generated from the payment recorded in the system.', L, y + 122, { width: W, align: 'center' });
  doc.end();
  return new Promise((resolve, reject) => { const chunks = []; doc.on('data', (c) => chunks.push(c)); doc.on('end', () => resolve(Buffer.concat(chunks))); doc.on('error', reject); });
};
