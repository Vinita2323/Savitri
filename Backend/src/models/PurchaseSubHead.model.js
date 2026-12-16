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
 * Second-level Purchase Sub-Head (Subcategory) belonging to one PurchaseHead.
 */
const purchaseSubHeadSchema = new mongoose.Schema(
  {
    headId: { type: mongoose.Schema.Types.ObjectId, ref: 'PurchaseHead', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    normalizedName: { type: String, required: true, lowercase: true, trim: true },
    slug: { type: String, lowercase: true, trim: true, default: '' },
    code: { type: String, trim: true, uppercase: true, maxlength: 24, default: '' },
    description: { type: String, trim: true, maxlength: 250, default: '' },
    status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE', index: true },
    createdBy: { type: actorSchema, default: () => ({}) },
    updatedBy: { type: actorSchema, default: () => ({}) },
  },
  { timestamps: true }
);

purchaseSubHeadSchema.pre('validate', function () {
  if (this.name) {
    this.name = String(this.name).trim().replace(/\s+/g, ' ');
    this.normalizedName = this.name.toLowerCase();
    this.slug = this.normalizedName.replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');
  }
});

purchaseSubHeadSchema.index({ headId: 1, normalizedName: 1 }, { unique: true });
purchaseSubHeadSchema.index({ headId: 1, status: 1, name: 1 });

export default mongoose.models.PurchaseSubHead || mongoose.model('PurchaseSubHead', purchaseSubHeadSchema);
