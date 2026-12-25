import mongoose from 'mongoose';
import { paymentSchema } from './purchasePayment.schema.js';

/**
 * A stock purchase (restock) recorded by a seller: what they bought, how many, at what cost and from whom.
 * Recording one can also add the quantity to the product's stock (see sellerPurchaseController).
 */
const sellerPurchaseSchema = new mongoose.Schema(
  {
    purchaseId: { type: String, required: true, unique: true, index: true },
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Seller', required: true, index: true },

    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    productName: { type: String, required: true, trim: true },
    sku: { type: String, trim: true, default: '' },
    hsnCode: { type: String, trim: true, default: '' }, // HSN / SAC code of the goods bought (4 to 8 digits)
    variantSku: { type: String, trim: true, default: '' },
    variantTitle: { type: String, trim: true, default: '' },
    category: { type: String, trim: true, default: '' },
    purchaseHead: { type: mongoose.Schema.Types.ObjectId, ref: 'PurchaseHead', default: null, index: true },
    purchaseHeadName: { type: String, trim: true, default: '' },
    purchaseSubHead: { type: mongoose.Schema.Types.ObjectId, ref: 'PurchaseSubHead', default: null, index: true },
    purchaseSubHeadName: { type: String, trim: true, default: '' },
    unit: { type: String, trim: true, default: '' },

    quantity: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 },
    totalAmount: { type: Number, required: true, min: 0 }, // what is payable: quantity x unit price + GST
    gstPercent: { type: Number, default: null, min: 0, max: 100 }, // null = no GST was recorded
    gstAmount: { type: Number, default: 0, min: 0 },
    cgstPaise: { type: Number, default: null }, sgstPaise: { type: Number, default: null }, igstPaise: { type: Number, default: null }, // null = states not known
    supplierGstin: { type: String, default: '', trim: true, uppercase: true },
    supplierStateCode: { type: String, default: '' },
    buyerStateCode: { type: String, default: '' },

    supplierName: { type: String, required: true, trim: true, maxlength: 120 },
    supplierPhone: { type: String, trim: true, default: '', maxlength: 20 },
    invoiceNumber: { type: String, trim: true, default: '', maxlength: 60 },
    notes: { type: String, trim: true, default: '', maxlength: 500 },

    // Attached supplier bill / invoice (PDF or image). See sellerPurchaseController for how the reference is validated.
    invoiceFile: {
      url: { type: String, trim: true, default: '' },
      name: { type: String, trim: true, default: '' },
      mime: { type: String, trim: true, default: '' },
      size: { type: Number, default: 0 },
    },
    // All attached bills (up to 10). `invoiceFile` above stays equal to the first one; older purchases only have it.
    invoiceFiles: { type: [{ _id: false, url: String, name: String, mime: String, size: Number }], default: [] },
    // Photos of the goods as proof of the purchase (up to 5), referenced the same way as the bill.
    proofPhotos: { type: [{ _id: false, url: String, name: String, mime: String, size: Number }], default: [] },
    purchaseDate: { type: Date, required: true, index: true },

    // Set when this stock was given by an admin from the admin's own stock (only that admin can take it back)
    fromAdminId: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null, index: true },
    fromAdminProduct: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', default: null },
    fromAdminVariantSku: { type: String, default: '' },

    // Stock effect
    stockUpdated: { type: Boolean, default: false },
    previousStock: { type: Number, default: null },
    newStock: { type: Number, default: null },
    costPriceUpdated: { type: Boolean, default: false },

    // Payment to the supplier, recorded by an admin
    payments: { type: [paymentSchema], default: [] },
    paidPaise: { type: Number, default: 0 },
    paymentStatus: { type: String, enum: ['PAID', 'UNPAID', 'PARTIAL'], default: 'UNPAID' },

    status: { type: String, enum: ['RECORDED', 'CANCELLED'], default: 'RECORDED', index: true },
    cancelledAt: { type: Date, default: null },
    cancelReason: { type: String, trim: true, default: '', maxlength: 300 },
  },
  { timestamps: true }
);

sellerPurchaseSchema.index({ sellerId: 1, purchaseDate: -1 });
sellerPurchaseSchema.index({ supplierName: 1 });

export default mongoose.models.SellerPurchase || mongoose.model('SellerPurchase', sellerPurchaseSchema);
