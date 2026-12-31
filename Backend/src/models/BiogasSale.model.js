import mongoose from 'mongoose';

export const BIOGAS_SALE_UNITS = ['CYLINDER', 'KG', 'M3', 'UNIT'];
export const BIOGAS_SALE_METHODS = ['CASH', 'UPI', 'BANK_TRANSFER', 'OTHER', 'CREDIT', ''];
export const BIOGAS_SALE_STATUSES = ['RECORDED', 'CANCELLED'];

const by = { id: { type: String, default: '' }, name: { type: String, default: '' }, role: { type: String, default: '' } };
const paise = { type: Number, required: true, min: 0, validate: Number.isInteger };
const posPaise = { type: Number, required: true, min: 1, validate: Number.isInteger };

/**
 * Separate Biogas Sales transaction (receivable: farmer/customer owes the company).
 * Distinct from DungPurchase (payable) and meter GasReading entries.
 */
const biogasSaleSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true },
    farmer: { type: mongoose.Schema.Types.ObjectId, ref: 'Farmer', required: true, index: true },
    farmerSnapshot: {
      name: { type: String, default: '' },
      phone: { type: String, default: '' },
      village: { type: String, default: '' },
    },
    brandId: { type: String, required: true, index: true },
    brandName: { type: String, default: '' },
    saleDate: { type: String, required: true, index: true }, // YYYY-MM-DD (IST)
    dueDate: { type: String, default: '' }, // optional YYYY-MM-DD (IST)
    quantityMilli: { type: Number, default: 0, min: 0, validate: Number.isInteger }, // qty x 1000
    unit: { type: String, enum: [...BIOGAS_SALE_UNITS, ''], default: 'UNIT' },
    ratePaise: { type: Number, default: 0, min: 0, validate: Number.isInteger },
    amountPaise: posPaise,
    receivedPaise: { type: Number, default: 0, min: 0, validate: Number.isInteger },
    balancePaise: paise,
    payStatus: { type: String, enum: ['PAID', 'PARTIAL', 'UNPAID'], default: 'UNPAID', index: true },
    paymentMethod: { type: String, enum: BIOGAS_SALE_METHODS, default: '' },
    remarks: { type: String, default: '', trim: true, maxlength: 500 },
    proof: { key: String, name: String, mime: String, size: Number },
    status: { type: String, enum: BIOGAS_SALE_STATUSES, default: 'RECORDED', index: true },
    cancelledAt: { type: Date, default: null },
    cancelledBy: by,
    cancelReason: { type: String, default: '', maxlength: 300 },
    createdBy: by,
    history: [
      {
        _id: false,
        at: { type: Date, default: Date.now },
        action: String,
        by: { type: String, default: '' },
        note: { type: String, default: '' },
      },
    ],
    idempotencyKey: { type: String, default: undefined },
  },
  { timestamps: true }
);

biogasSaleSchema.index(
  { farmer: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
);
biogasSaleSchema.index({ brandId: 1, saleDate: -1 });
biogasSaleSchema.index({ farmer: 1, status: 1, balancePaise: 1 });

export default mongoose.models.BiogasSale || mongoose.model('BiogasSale', biogasSaleSchema);
