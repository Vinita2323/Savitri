import mongoose from 'mongoose';

export const DOC_SECTION_ICONS = [
  'id',
  'address',
  'tax',
  'bank',
  'legal',
  'insurance',
  'emergency',
  'folder',
  'file',
  'briefcase',
  'shield',
  'award',
  'home',
  'car',
  'building',
  'receipt',
];

/** Default sections seeded once per owner the first time they open My Documents. */
export const DEFAULT_DOCUMENT_SECTIONS = [
  { slug: 'identity', label: 'Identity Documents', categories: ['Identity proof', 'Passport', 'Driving licence'], hint: 'Aadhaar, voter ID, passport, driving licence', icon: 'id', order: 1 },
  { slug: 'address', label: 'Address Proof', categories: ['Address proof'], hint: 'Utility bill, rent agreement, bank statement', icon: 'address', order: 2 },
  { slug: 'tax', label: 'Tax Documents', categories: ['PAN / Tax'], hint: 'PAN card, GST, income tax papers', icon: 'tax', order: 3 },
  { slug: 'bank', label: 'Bank Documents', categories: ['Bank'], hint: 'Cancelled cheque, passbook, account details', icon: 'bank', order: 4 },
  { slug: 'legal', label: 'Legal & Agreements', categories: ['Legal / Agreement'], hint: 'Contracts, agreements, licences', icon: 'legal', order: 5 },
  { slug: 'insurance', label: 'Insurance & Medical', categories: ['Insurance / Medical'], hint: 'Health and life insurance, medical records', icon: 'insurance', order: 6 },
  { slug: 'emergency', label: 'Emergency Contacts', categories: ['Emergency contact'], hint: 'Emergency contact details and papers', icon: 'emergency', order: 7 },
  { slug: 'other', label: 'Other Documents', categories: ['Other'], hint: 'Anything else you want to keep safe', icon: 'file', order: 8 },
];

/** One customizable "My Documents" sidebar section belonging to ONE admin / super admin. */
const schema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', required: true, index: true },
    slug: { type: String, required: true, lowercase: true, trim: true, maxlength: 50 },
    label: { type: String, required: true, trim: true, maxlength: 60 },
    hint: { type: String, default: '', trim: true, maxlength: 160 },
    categories: { type: [String], default: [] },
    icon: { type: String, enum: DOC_SECTION_ICONS, default: 'folder' },
    order: { type: Number, default: 100 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

schema.index({ owner: 1, slug: 1 }, { unique: true });
schema.index({ owner: 1, order: 1, createdAt: 1 });

export default mongoose.model('AdminDocumentSection', schema);
