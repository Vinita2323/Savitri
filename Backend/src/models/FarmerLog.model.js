import mongoose from 'mongoose';

export const FARMER_TYPES = ['DUNG', 'GAS', 'BOTH'];
/** The categories a new installation starts with; Super Admin manages the list from then on. */
export const DEFAULT_CATEGORIES = { MESS: 'Mess', NATURAL_FARM: 'Natural Farm', BIOGAS_PLANT: 'Biogas Plant', VERMICOMPOST: 'Vermicompost', WASTE_SERVICES: 'Waste Services', OTHER: 'Other / Miscellaneous' };
export const DEFAULT_GAS_RATE_PAISE = 2500; // Rs 25 per meter unit

const by = { id: { type: String, default: '' }, name: { type: String, default: '' }, role: { type: String, default: '' } };
const paise = { type: Number, required: true, min: 0, validate: Number.isInteger };

/** A farmer of one brand: sells dung, takes biogas through a meter, or both. */
const farmerSchema = new mongoose.Schema(
  {
    brandId: { type: String, required: true, index: true },
    brandName: { type: String, default: '' },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    nameKey: { type: String, required: true },
    phone: { type: String, default: '', trim: true, maxlength: 20 },
    village: { type: String, default: '', trim: true, maxlength: 100 },
    type: { type: String, enum: FARMER_TYPES, required: true },
    meterNo: { type: String, default: '', trim: true, maxlength: 30 },
    openingReadingMilli: { type: Number, default: 0, min: 0 }, // meter value when the farmer was added
    gasRatePaise: { type: Number, default: DEFAULT_GAS_RATE_PAISE, min: 1 },
    openingDuePaise: { type: Number, default: 0, validate: Number.isInteger }, // old dues when added: positive = farmer owes
    active: { type: Boolean, default: true },
    createdBy: by,
  },
  { timestamps: true }
);
farmerSchema.index({ brandId: 1, nameKey: 1, phone: 1 }, { unique: true });

const entry = {
  farmer: { type: mongoose.Schema.Types.ObjectId, ref: 'Farmer', required: true, index: true },
  brandId: { type: String, required: true, index: true },
  date: { type: String, required: true }, // YYYY-MM-DD (IST)
  note: { type: String, default: '', maxlength: 300 },
  status: { type: String, enum: ['RECORDED', 'CANCELLED'], default: 'RECORDED' },
  createdBy: by,
  cancelledBy: by,
  cancelReason: { type: String, default: '', maxlength: 300 },
};

/** One meter reading. Units = this reading minus the previous one; the rate is frozen on the entry. */
const readingSchema = new mongoose.Schema(
  {
    ...entry,
    previousMilli: paise,
    readingMilli: paise,
    unitsMilli: paise,
    ratePaise: paise,
    amountPaise: paise,
    paidPaise: { type: Number, default: 0, min: 0, validate: Number.isInteger },
    balancePaise: { type: Number, default: null }, // null on legacy readings -> treated as amountPaise - paidPaise
    payStatus: { type: String, enum: ['PAID', 'PARTIAL', 'UNPAID'], default: 'UNPAID' },
    dueDate: { type: String, default: '' },
    proof: { key: String, name: String, mime: String, size: Number },
  },
  { timestamps: true }
);
// one reading per farmer per day, and two people saving at once cannot both bill the same gas
readingSchema.index({ farmer: 1, date: 1 }, { unique: true, partialFilterExpression: { status: 'RECORDED' } });

/** Money settled on the farmer's account (not against one dung entry). */
const paymentSchema = new mongoose.Schema(
  {
    ...entry,
    code: { type: String, default: '' },
    direction: { type: String, enum: ['TO_FARMER', 'FROM_FARMER'], required: true },
    mode: { type: String, enum: ['BIOGAS_RECEIVABLE', 'DUNG_PAYABLE', 'COMBINED', ''], default: '' },
    amountPaise: paise,
    method: { type: String, required: true },
    reference: { type: String, default: '', maxlength: 80 },
    proof: { key: String, name: String, mime: String, size: Number },
    allocationsSummary: [
      {
        _id: false,
        targetKind: { type: String, default: '' },
        targetId: { type: mongoose.Schema.Types.ObjectId, default: null },
        targetCode: { type: String, default: '' },
        amountPaise: { type: Number, default: 0 },
      },
    ],
    idempotencyKey: { type: String, default: undefined },
  },
  { timestamps: true }
);
paymentSchema.index({ farmer: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } });

/** A plant / site expense logged by an employee with proof; it counts only once an admin approves it. */
const expenseSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true },
    employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true, index: true },
    employeeCode: { type: String, default: '' },
    employeeName: { type: String, default: '' },
    brandId: { type: String, default: '', index: true },
    brandName: { type: String, default: '' },
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Seller', default: null, index: true }, // only when the expense is for a seller
    sellerName: { type: String, default: '' },
    date: { type: String, required: true, index: true },
    category: { type: String, required: true }, // key of an ExpenseCategory
    amountPaise: paise,
    note: { type: String, default: '', maxlength: 500 },
    proof: { key: String, name: String, mime: String, size: Number }, // expenses saved with a single file
    proofs: [{ _id: false, key: String, name: String, mime: String, size: Number }],
    status: { type: String, enum: ['PENDING', 'APPROVED', 'REJECTED'], default: 'PENDING', index: true },
    decidedBy: by,
    decidedAt: { type: Date, default: null },
    rejectReason: { type: String, default: '', maxlength: 300 },
    payment: { type: { code: String, paidOn: String, method: String, reference: String, by, at: Date }, default: null, _id: false }, // null = not paid yet
    idempotencyKey: { type: String, default: undefined },
  },
  { timestamps: true }
);
expenseSchema.index({ employee: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } });

/** The headings and standard rates a brand's site uses on its monthly biogas bill and new entries. */
const reportHeaderSchema = new mongoose.Schema(
  {
    brandId: { type: String, required: true, unique: true },
    heading: { type: String, default: '', maxlength: 200 },
    address: { type: String, default: '', maxlength: 200 },
    gasRatePaise: { type: Number, default: DEFAULT_GAS_RATE_PAISE, min: 1 },
    dungRatePaise: { type: Number, default: 50, min: 0 },
  },
  { timestamps: true }
);

/** One shared list for all brands. A category is hidden, never deleted, so past expenses keep their name. */
const categorySchema = new mongoose.Schema(
  { key: { type: String, required: true, unique: true }, label: { type: String, required: true, maxlength: 60 }, labelKey: { type: String, required: true, unique: true }, active: { type: Boolean, default: true }, order: { type: Number, default: 100 } },
  { timestamps: true }
);

const model = (name, schema) => mongoose.models[name] || mongoose.model(name, schema);
export const Farmer = model('Farmer', farmerSchema);
export const BillHeader = model('BillHeader', reportHeaderSchema);
export const ExpenseCategory = model('ExpenseCategory', categorySchema);
export const GasReading = model('GasReading', readingSchema);
export const FarmerPayment = model('FarmerPayment', paymentSchema);
export const SiteExpense = model('SiteExpense', expenseSchema);
