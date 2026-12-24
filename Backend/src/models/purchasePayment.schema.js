import mongoose from 'mongoose';

export const LEDGER_METHODS = ['CASH', 'BANK_TRANSFER', 'UPI', 'CARD', 'CHEQUE', 'CREDIT', 'OTHER'];

/** One payment made against a purchase. A wrong payment is never erased: it is marked reversed and stops counting. */
export const paymentSchema = new mongoose.Schema(
  {
    code: { type: String, default: '' },
    at: { type: Date, default: Date.now },
    paidOn: { type: String, default: '' }, // YYYY-MM-DD (IST)
    amountPaise: { type: Number, required: true, min: 1, validate: Number.isInteger },
    method: { type: String, enum: LEDGER_METHODS, default: 'CASH' },
    reference: { type: String, default: '', trim: true, maxlength: 80 },
    note: { type: String, default: '', trim: true, maxlength: 200 },
    by: { name: { type: String, default: '' }, role: { type: String, default: '' } },
    // optional proof of this payment, kept in private storage (see utils/paymentReceipts.js)
    receipt: { key: { type: String, default: '' }, name: { type: String, default: '' }, mime: { type: String, default: '' }, size: { type: Number, default: 0 } },
    reversed: { type: Boolean, default: false },
    reversedAt: { type: Date, default: null },
    reversedBy: { type: String, default: '' },
    reverseReason: { type: String, default: '', maxlength: 300 },
  },
  { _id: true }
);
