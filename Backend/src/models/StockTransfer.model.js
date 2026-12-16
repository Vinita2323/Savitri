import mongoose from 'mongoose';

/**
 * Stock an admin sends to a seller. The admin's stock is held from the moment it is sent; it reaches the seller's catalogue
 * only when the seller accepts. A rejected or taken-back transfer returns it to the admin.
 */
const schema = new mongoose.Schema(
  {
    transferId: { type: String, required: true, unique: true }, // TRF-..., also the SellerPurchase id once accepted
    adminId: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', required: true, index: true },
    adminName: { type: String, default: '' },
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Seller', required: true, index: true },

    adminProduct: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    variantSku: { type: String, default: '' },
    variantTitle: { type: String, default: '' },
    productName: { type: String, default: '' },
    sku: { type: String, default: '' },
    image: { type: String, default: '' },

    quantity: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 },

    // ACCEPTING / TAKING are held only while one request is moving the stock
    status: { type: String, enum: ['PENDING', 'ACCEPTING', 'ACCEPTED', 'REJECTED', 'TAKING', 'TAKEN_BACK'], default: 'PENDING', index: true },
    sellerProduct: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', default: null },
    decidedAt: { type: Date, default: null },
    rejectReason: { type: String, default: '', maxlength: 300 },
  },
  { timestamps: true }
);

export default mongoose.models.StockTransfer || mongoose.model('StockTransfer', schema);
