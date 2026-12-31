import mongoose from 'mongoose';
import { paymentSchema } from './purchasePayment.schema.js';

export const DUNG_TYPES = ['COW', 'BUFFALO', 'MIXED', 'OTHER'];
export const DUNG_UNITS = ['KG', 'QUINTAL', 'TONNE'];
export const BIOGAS_UNITS = ['CYLINDER', 'KG', 'M3'];
export const SETTLEMENTS = ['MONEY', 'BIOGAS', 'BOTH'];
export const PAY_METHODS = ['CASH', 'UPI', 'BANK_TRANSFER', 'OTHER'];
export const QUALITIES = ['GOOD', 'AVERAGE', 'WET'];

/**
 * Dung (gobar) bought from a farmer by an employee: who sold it, how much, at what rate, and how the farmer is settled
 * (money, biogas returned at a price, or both). Money is integer paise; quantities keep 3 decimals.
 */
const schema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true },
    employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true, index: true },
    employeeCode: { type: String, default: '' },
    employeeName: { type: String, default: '' },
    brandId: { type: String, default: '', index: true },
    brandName: { type: String, default: '' },
    idempotencyKey: { type: String, default: undefined },

    purchaseDate: { type: String, required: true, index: true }, // YYYY-MM-DD (IST)
    dueDate: { type: String, default: '' }, // optional YYYY-MM-DD (IST)
    farmerRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Farmer', default: null, index: true },
    farmer: {
      name: { type: String, required: true, trim: true, maxlength: 100 },
      phone: { type: String, default: '', trim: true, maxlength: 20 },
      village: { type: String, default: '', trim: true, maxlength: 100 },
    },
    dungType: { type: String, enum: DUNG_TYPES, default: 'COW' },
    quality: { type: String, enum: [...QUALITIES, ''], default: '' },
    quantityMilli: { type: Number, required: true, min: 1, validate: Number.isInteger }, // quantity x 1000 (exact)
    unit: { type: String, enum: DUNG_UNITS, default: 'KG' },
    quantityKgMilli: { type: Number, required: true, min: 1 }, // same quantity in kg x 1000, for totals
    ratePaise: { type: Number, required: true, min: 1, validate: Number.isInteger }, // per unit
    amountPaise: { type: Number, required: true, min: 1, validate: Number.isInteger }, // what the farmer is owed in total

    settlement: { type: String, enum: SETTLEMENTS, default: 'MONEY' },
    payments: { type: [paymentSchema], default: [] },
    cashPaidPaise: { type: Number, default: 0, min: 0 },
    biogas: {
      quantityMilli: { type: Number, default: 0 },
      unit: { type: String, enum: [...BIOGAS_UNITS, ''], default: '' },
      ratePaise: { type: Number, default: 0 },
      valuePaise: { type: Number, default: 0 }, // what the biogas returned is worth, counted against the amount owed
    },
    balancePaise: { type: Number, default: 0, min: 0 }, // still owed to the farmer
    payStatus: { type: String, enum: ['PAID', 'PARTIAL', 'UNPAID'], default: 'UNPAID', index: true },

    vehicleNo: { type: String, default: '', trim: true, maxlength: 20 },
    notes: { type: String, default: '', trim: true, maxlength: 500 },
    proof: { key: String, name: String, mime: String, size: Number },

    status: { type: String, enum: ['RECORDED', 'CANCELLED'], default: 'RECORDED', index: true },
    cancelledAt: { type: Date, default: null },
    cancelledBy: { name: { type: String, default: '' }, role: { type: String, default: '' } },
    cancelReason: { type: String, default: '', maxlength: 300 },
    history: [{ at: { type: Date, default: Date.now }, action: String, by: { type: String, default: '' }, note: { type: String, default: '' } }],
  },
  { timestamps: true }
);

schema.index({ employee: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } });
schema.index({ employee: 1, purchaseDate: -1 });
schema.index({ brandId: 1, purchaseDate: -1 });

export default mongoose.models.DungPurchase || mongoose.model('DungPurchase', schema);
