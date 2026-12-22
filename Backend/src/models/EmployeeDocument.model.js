import mongoose from 'mongoose';

export const EMP_DOC_CATEGORIES = ['Identity proof', 'Address proof', 'PAN / Tax', 'Education / Certificate', 'Experience letter', 'Offer / Appointment letter', 'Salary / Payslip', 'Bank', 'Insurance / Medical', 'Legal / Agreement', 'Other'];

/**
 * A document that belongs to ONE employee.
 *  source SELF    - the employee saved it for themselves (they can edit / delete it)
 *  source COMPANY - the company uploaded it for the employee (the employee can only view / download it)
 * The file lives outside the public uploads folder and is only streamed through an authenticated endpoint.
 */
const schema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true, index: true },
    brandId: { type: String, default: '', index: true },
    source: { type: String, enum: ['SELF', 'COMPANY'], required: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    category: { type: String, enum: EMP_DOC_CATEGORIES, default: 'Other' },
    documentNumber: { type: String, default: '', trim: true, maxlength: 60 },
    expiryDate: { type: String, default: '' }, // YYYY-MM-DD, optional
    notes: { type: String, default: '', trim: true, maxlength: 500 },
    fileKey: { type: String, required: true },
    fileName: { type: String, default: 'document' },
    mime: { type: String, required: true },
    size: { type: Number, required: true },
    hash: { type: String, default: '' },
    uploadedBy: { id: { type: String, default: '' }, name: { type: String, default: '' }, role: { type: String, default: '' } },
  },
  { timestamps: true }
);
schema.index({ employee: 1, createdAt: -1 });

export default mongoose.model('EmployeeDocument', schema);
