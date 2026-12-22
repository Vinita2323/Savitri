import mongoose from 'mongoose';
import { selectedVariantSchema } from '../utils/selectedVariants.js';

const orderItemSchema = new mongoose.Schema({
  product: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Product',
    required: true,
  },
  name: { type: String, required: true },
  price: { type: Number, required: true },
  originalPrice: { type: Number },
  quantity: { type: Number, required: true, min: 1 },
  image: { type: String },
  seller: { type: String, default: 'Savitri Official Store' },
  // The seller record that owns the product. Orders are routed by this id when it is known (the seller text can differ from the seller's business name).
  sellerId: { type: String, default: '' },
  variantSku: { type: String, default: '' },
  variantId: { type: String, default: '' },
  sku: { type: String, default: '' },
  variantTitle: { type: String, default: '' },
  selectedAttributes: { type: mongoose.Schema.Types.Mixed, default: undefined },
  selectedVariants: { type: [selectedVariantSchema], default: undefined },
});

const orderSchema = new mongoose.Schema(
  {
    orderId: {
      type: String,
      required: true,
      unique: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    items: [orderItemSchema],
    shippingAddress: {
      fullName: { type: String, required: true },
      phone: { type: String, required: true },
      altPhone: { type: String, default: '' },
      email: { type: String, default: '' },
      addressLine1: { type: String, required: true },
      addressLine2: { type: String, default: '' },
      landmark: { type: String, default: '' },
      city: { type: String, required: true },
      state: { type: String, required: true },
      pincode: { type: String, required: true },
      country: { type: String, default: 'India' },
      addressType: { type: String, enum: ['Home', 'Office', 'Other'], default: 'Home' },
    },
    deliverySlot: {
      date: { type: String, default: 'Today' },
      time: { type: String, default: 'Standard Delivery' },
    },
    deliveryInstructions: { type: String, default: '' },
    // Delivery method chosen per seller at checkout (decided server-side; see services/fulfillmentService.js).
    // Legacy orders have no plan and are treated as INSTANT.
    fulfillmentPlan: {
      type: [{ sellerKey: String, sellerId: { type: String, default: '' }, method: { type: String, enum: ['INSTANT', 'STANDARD'] }, locationVerified: { type: Boolean, default: false }, _id: false }],
      default: [],
    },
    orderSource: {
      type: String,
      enum: ['ONLINE', 'POS', 'ADMIN', 'APP'],
      default: 'ONLINE',
    },
    posInvoiceNumber: { type: String, default: null },
    paymentMethod: {
      type: String,
      enum: ['COD', 'UPI', 'CARD', 'NETBANKING', 'WALLET', 'ONLINE'],
      default: 'COD',
    },
    paymentStatus: {
      type: String,
      enum: ['Pending', 'Paid', 'Failed'],
      default: 'Pending',
    },
    orderStatus: {
      type: String,
      enum: [
        'Payment Pending',
        'Placed',
        'Accepted',
        'Packed',
        'Rejected',
        'Processing',
        'Reached Store / Pickup',
        'Out for Delivery',
        'Delivered',
        'Cancelled',
        'Returned',
        'Return to Origin',
        'Returned to Seller',
        'Return Requested',
        'Return Approved',
        'Return Rejected',
        'Refund Completed',
        'Refunded',
      ],
      default: 'Placed',
    },
    returnReason: { type: String, default: '' },
    returnStatus: {
      type: String,
      enum: [null, 'Pending', 'Approved', 'Rejected', 'Completed', 'Refunded'],
      default: null,
    },
    returnedAt: { type: Date },
    refundStatus: {
      type: String,
      enum: [null, 'Pending', 'Initiated', 'Completed', 'Failed', 'Refunded'],
      default: null,
    },
    refundedAt: { type: Date },
    sellerStatus: {
      type: String,
      enum: [
        'Pending',
        'Accepted',
        'ACCEPTED',
        'Packed',
        'PACKED',
        'Rejected',
        'REJECTED',
        'Processing',
        'PROCESSING',
        'Out for Delivery',
        'OUT_FOR_DELIVERY',
        'Reached Store',
        'Reached Store / Pickup',
        'Delivered',
        'DELIVERED',
        'Cancelled',
      ],
      default: 'Pending',
    },
    rejectionReason: { type: String, default: '' },
    acceptedAt: { type: Date },
    rejectedAt: { type: Date },
    // Razorpay gateway state (written by order verification and the Razorpay webhook)
    // reserved = stock held for an unpaid online order; finalized = deduction kept; released = returned
    stockHold: {
      type: String,
      enum: ['none', 'reserved', 'finalized', 'released'],
      default: 'none',
    },
    razorpay: {
      orderId: { type: String, default: null },
      paymentId: { type: String, default: null },
      paymentStatus: {
        type: String,
        enum: [null, 'authorized', 'captured', 'failed'],
        default: null,
      },
      method: { type: String, default: null },
      amount: { type: Number, default: null }, // paise, as reported by Razorpay
      currency: { type: String, default: null },
      capturedAt: { type: Date, default: null },
      failedAt: { type: Date, default: null },
      failureCode: { type: String, default: null },
      failureReason: { type: String, default: null },
    },
    itemsTotal: { type: Number, required: true },
    shippingFee: { type: Number, required: true, default: 0 },
    codCharge: { type: Number, required: true, default: 0 },
    discount: { type: Number, required: true, default: 0 },
    gst: { type: Number, required: true, default: 0 },
    grandTotal: { type: Number, required: true },

    // Dynamic Commission & Earning Snapshot Fields
    sellerCommissionRate: { type: Number, default: 10 },
    sellerCommissionAmount: { type: Number, default: 0 },
    sellerEarning: { type: Number, default: 0 },
    captainCommissionRate: { type: Number, default: 5 },
    captainCommissionAmount: { type: Number, default: 0 },
    captainEarning: { type: Number, default: 0 },

    // Captain Delivery Fields
    captainId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Captain',
      default: null,
    },
    captainStatus: {
      type: String,
      enum: [null, 'Assigned', 'Accepted', 'Rejected', 'At Pickup', 'Picked Up', 'In Transit', 'Delivered'],
      default: null,
    },
    pickupOtp: { type: String, default: null },
    pickupOtpVerified: { type: Boolean, default: false },
    pickupOtpVerifiedAt: { type: Date, default: null },
    deliveryOtp: { type: String, default: null },
    deliveryOtpVerified: { type: Boolean, default: false },
    deliveryOtpVerifiedAt: { type: Date, default: null },
    captainEarnings: { type: Number, default: 0 },
    proofOfDeliveryUrl: { type: String, default: null },
    captainAssignedAt: { type: Date, default: null },
    captainPickedUpAt: { type: Date, default: null },
    captainDeliveredAt: { type: Date, default: null },
  },
  {
    timestamps: true,
  }
);
// Targeted query pattern indexes
orderSchema.index({ user: 1, createdAt: -1 });
orderSchema.index({ captainId: 1, captainStatus: 1 });
orderSchema.index({ captainId: 1, createdAt: -1 });
orderSchema.index({ orderStatus: 1, createdAt: -1 });
orderSchema.index({ paymentStatus: 1, createdAt: -1 });
// Record the customer payment in the central ledger whenever an order becomes Paid
// (idempotent; covers save() and findOneAndUpdate()/updateOne() paths used across controllers).
const touchesPaid = (update) => /"paymentStatus":"Paid"/.test(JSON.stringify(update || {}));
orderSchema.pre('save', function () {
  this.$locals.becamePaid = this.paymentStatus === 'Paid' && (this.isNew || this.isModified('paymentStatus'));
});
orderSchema.post('save', function (doc) {
  if (this.$locals?.becamePaid) {
    import('../utils/ledgerHelper.js').then((m) => m.recordCustomerPayment(doc._id)).catch(() => {});
  }
});
orderSchema.pre(['findOneAndUpdate', 'updateOne'], function () {
  this._paidTouch = touchesPaid(this.getUpdate());
});
orderSchema.post('findOneAndUpdate', function (doc) {
  if (this._paidTouch && doc?._id) {
    import('../utils/ledgerHelper.js').then((m) => m.recordCustomerPayment(doc._id)).catch(() => {});
  }
});
orderSchema.post('updateOne', function () {
  const id = this.getFilter()?._id;
  if (this._paidTouch && id) {
    import('../utils/ledgerHelper.js').then((m) => m.recordCustomerPayment(id)).catch(() => {});
  }
});

orderSchema.index({ sellerStatus: 1, createdAt: -1 });
orderSchema.index({ createdAt: -1 });
orderSchema.index({ 'razorpay.orderId': 1 }, { partialFilterExpression: { 'razorpay.orderId': { $type: 'string' } } });

const Order = mongoose.model('Order', orderSchema);
export default Order;
