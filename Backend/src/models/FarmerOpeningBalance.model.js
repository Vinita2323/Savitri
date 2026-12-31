import mongoose from 'mongoose';

export const OPENING_TYPES = ['DUNG_PURCHASE', 'BIOGAS_SALE'];
export const OPENING_STATUSES = ['RECORDED', 'ADJUSTED', 'VOIDED'];
export const PAY_STATUSES = ['PAID', 'PARTIAL', 'UNPAID'];

const by = { id: { type: String, default: '' }, name: { type: String, default: '' }, role: { type: String, default: '' } };
const paise = { type: Number, required: true, min: 0, validate: Number.isInteger };
const posPaise = { type: Number, required: true, min: 1, validate: Number.isInteger };

/**
 * Previous outstanding balance (opening dues) recorded before regular app entries.
 * Stored separately from DungPurchase and BiogasSale so reports never double-count it.
 * - DUNG_PURCHASE = payable (company owes farmer)
 * - BIOGAS_SALE = receivable (farmer owes company)
 */
const farmerOpeningBalanceSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true },
    farmer: { type: mongoose.Schema.Types.ObjectId, ref: 'Farmer', required: true, index: true },
    brandId: { type: String, required: true, index: true },
    type: { type: String, enum: OPENING_TYPES, required: true, index: true },
    amountPaise: posPaise,
    paidPaise: { type: Number, default: 0, min: 0, validate: Number.isInteger },
    balancePaise: paise,
    payStatus: { type: String, enum: PAY_STATUSES, default: 'UNPAID', index: true },
    entryDate: { type: String, required: true, index: true }, // YYYY-MM-DD (IST)
    dueDate: { type: String, default: '' }, // optional YYYY-MM-DD (IST)
    remarks: { type: String, default: '', trim: true, maxlength: 500 },
    proof: { key: String, name: String, mime: String, size: Number },
    isLegacyConversion: { type: Boolean, default: false },
    legacySourcePaise: { type: Number, default: 0, validate: Number.isInteger },
    status: { type: String, enum: OPENING_STATUSES, default: 'RECORDED', index: true },
    adjustments: [
      {
        _id: false,
        at: { type: Date, default: Date.now },
        previousAmountPaise: paise,
        newAmountPaise: paise,
        deltaPaise: { type: Number, required: true, validate: Number.isInteger },
        reason: { type: String, required: true, maxlength: 300 },
        by,
      },
    ],
    idempotencyKey: { type: String, default: undefined },
    createdBy: by,
  },
  { timestamps: true }
);

// Prevent duplicate conversion of Farmer.openingDuePaise even under concurrent requests
farmerOpeningBalanceSchema.index(
  { farmer: 1, isLegacyConversion: 1 },
  { unique: true, partialFilterExpression: { isLegacyConversion: true } }
);
// Prevent duplicate submission with the same idempotencyKey
farmerOpeningBalanceSchema.index(
  { farmer: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
);
farmerOpeningBalanceSchema.index({ farmer: 1, status: 1, type: 1 });
farmerOpeningBalanceSchema.index({ brandId: 1, entryDate: -1 });

export default mongoose.models.FarmerOpeningBalance ||
  mongoose.model('FarmerOpeningBalance', farmerOpeningBalanceSchema);
