import mongoose from 'mongoose';

const actorSchema = new mongoose.Schema(
  {
    id: { type: mongoose.Schema.Types.ObjectId, default: null },
    name: { type: String, default: '' },
    role: { type: String, default: '' },
  },
  { _id: false }
);

/**
 * Top-level Purchase Head (Category) created by Super Admin or Admin
 * to classify stock purchases across Admin and Seller panels.
 */
const purchaseHeadSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    normalizedName: { type: String, required: true, lowercase: true, trim: true, unique: true },
    slug: { type: String, lowercase: true, trim: true, default: '' },
    code: { type: String, trim: true, uppercase: true, maxlength: 24, default: '' },
    description: { type: String, trim: true, maxlength: 250, default: '' },
    status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE', index: true },
    createdBy: { type: actorSchema, default: () => ({}) },
    updatedBy: { type: actorSchema, default: () => ({}) },
  },
  { timestamps: true }
);

purchaseHeadSchema.pre('validate', function () {
  if (this.name) {
    this.name = String(this.name).trim().replace(/\s+/g, ' ');
    this.normalizedName = this.name.toLowerCase();
    this.slug = this.normalizedName.replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');
  }
});

purchaseHeadSchema.index({ status: 1, name: 1 });

export default mongoose.models.PurchaseHead || mongoose.model('PurchaseHead', purchaseHeadSchema);
