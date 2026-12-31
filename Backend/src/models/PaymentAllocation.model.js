import mongoose from 'mongoose';

export const ALLOCATION_MODES = ['BIOGAS_RECEIVABLE', 'DUNG_PAYABLE', 'COMBINED'];
export const ALLOCATION_TARGET_KINDS = [
  'OPENING_DUNG',
  'OPENING_BIOGAS',
  'DUNG_PURCHASE',
  'BIOGAS_SALE',
  'GAS_READING',
];

const by = { id: { type: String, default: '' }, name: { type: String, default: '' }, role: { type: String, default: '' } };
const paise = { type: Number, required: true, min: 0, validate: Number.isInteger };
const posPaise = { type: Number, required: true, min: 1, validate: Number.isInteger };

/**
 * Immutable allocation record linking one FarmerPayment to one outstanding entry.
 * Enables full FIFO auditability and prevents allocating the same payment twice.
 */
const paymentAllocationSchema = new mongoose.Schema(
  {
    paymentId: { type: mongoose.Schema.Types.ObjectId, ref: 'FarmerPayment', required: true, index: true },
    paymentCode: { type: String, default: '' },
    farmer: { type: mongoose.Schema.Types.ObjectId, ref: 'Farmer', required: true, index: true },
    brandId: { type: String, required: true, index: true },
    direction: { type: String, enum: ['FROM_FARMER', 'TO_FARMER'], required: true },
    mode: { type: String, enum: ALLOCATION_MODES, required: true },
    targetKind: { type: String, enum: ALLOCATION_TARGET_KINDS, required: true },
    targetId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    targetCode: { type: String, default: '' },
    amountPaise: posPaise,
    previousBalancePaise: paise,
    newBalancePaise: paise,
    dueDateUsed: { type: String, default: '' }, // the effective FIFO date used for ordering
    allocatedAt: { type: Date, default: Date.now },
    status: { type: String, enum: ['ACTIVE', 'REVERSED'], default: 'ACTIVE', index: true },
    reversedAt: { type: Date, default: null },
    reversedBy: by,
    reverseReason: { type: String, default: '', maxlength: 300 },
  },
  { timestamps: true }
);

// Prevent the same payment from allocating to the same target more than once
paymentAllocationSchema.index({ paymentId: 1, targetKind: 1, targetId: 1 }, { unique: true });
paymentAllocationSchema.index({ farmer: 1, status: 1, allocatedAt: -1 });
paymentAllocationSchema.index({ targetKind: 1, targetId: 1, status: 1 });

export default mongoose.models.PaymentAllocation ||
  mongoose.model('PaymentAllocation', paymentAllocationSchema);
