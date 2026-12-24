import mongoose from 'mongoose';

export const VENDOR_TYPES = ['Supplier', 'Manufacturer', 'Wholesaler', 'Farmer', 'Distributor', 'Service provider', 'Transporter', 'Other'];

export const VENDOR_DOC_TYPES = ['GST certificate', 'PAN card', 'Cancelled cheque', 'FSSAI licence', 'Udyam (MSME) certificate', 'Agreement', 'Other'];

/**
 * A vendor the business buys from. One shared list per brand scope (an Admin and the Super Admin see the same vendors),
 * used to fill in the supplier details on a purchase. Money limits are integer paise.
 */
const schema = new mongoose.Schema(
  {
    vendorCode: { type: String, required: true, unique: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    nameKey: { type: String, required: true, index: true }, // lower-case name without extra spaces (duplicate check)
    brandId: { type: String, default: '', index: true }, // '' = shared by every brand
    vendorType: { type: String, enum: VENDOR_TYPES, default: 'Supplier' },
    category: { type: String, default: '', trim: true, maxlength: 80 }, // what they supply, e.g. "Packaging", "Cattle feed"
    isImportant: { type: Boolean, default: false, index: true }, // starred / key vendor
    status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE', index: true },

    contactPerson: { type: String, default: '', trim: true, maxlength: 100 },
    phone: { type: String, default: '', trim: true, maxlength: 20 },
    altPhone: { type: String, default: '', trim: true, maxlength: 20 },
    email: { type: String, default: '', trim: true, lowercase: true, maxlength: 120 },
    website: { type: String, default: '', trim: true, maxlength: 160 },
    address: { type: String, default: '', trim: true, maxlength: 250 },
    city: { type: String, default: '', trim: true, maxlength: 80 },
    state: { type: String, default: '', trim: true, maxlength: 80 },
    pincode: { type: String, default: '', trim: true, maxlength: 10 },

    gstin: { type: String, default: '', trim: true, uppercase: true, maxlength: 15 },
    pan: { type: String, default: '', trim: true, uppercase: true, maxlength: 10 },

    bank: {
      accountName: { type: String, default: '', trim: true, maxlength: 100 },
      accountNumber: { type: String, default: '', trim: true, maxlength: 30 },
      ifsc: { type: String, default: '', trim: true, uppercase: true, maxlength: 11 },
      bankName: { type: String, default: '', trim: true, maxlength: 100 },
      branch: { type: String, default: '', trim: true, maxlength: 100 },
      upi: { type: String, default: '', trim: true, maxlength: 80 },
    },

    paymentTerms: { type: String, default: '', trim: true, maxlength: 120 }, // e.g. "30 days credit"
    creditDays: { type: Number, default: 0, min: 0, max: 365 },
    creditLimitPaise: { type: Number, default: 0, min: 0 },
    rating: { type: Number, default: 0, min: 0, max: 5 },
    notes: { type: String, default: '', trim: true, maxlength: 1000 },

    // uploaded papers; the files are in private storage (see utils/vendorDocuments.js)
    documents: [{ type: { type: String, enum: VENDOR_DOC_TYPES, default: 'Other' }, key: { type: String, required: true }, name: { type: String, default: '' }, mime: { type: String, default: '' }, size: { type: Number, default: 0 }, uploadedBy: { type: String, default: '' }, uploadedAt: { type: Date, default: Date.now } }],

    createdBy: { id: { type: mongoose.Schema.Types.ObjectId, default: null }, name: { type: String, default: '' }, role: { type: String, default: '' } },
    updatedBy: { id: { type: mongoose.Schema.Types.ObjectId, default: null }, name: { type: String, default: '' } },
  },
  { timestamps: true }
);

schema.index({ brandId: 1, nameKey: 1 }, { unique: true });

export default mongoose.models.Vendor || mongoose.model('Vendor', schema);
