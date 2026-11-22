import mongoose from 'mongoose';

const orderSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true },
    items: [
      {
        productId: String,
        sku: String,
        name: String,
        quantity: Number,
        price: Number,
        unitPrice: Number,
        taxableValue: Number,
        hsnCode: String,
        gstRate: Number,
        cgstRate: Number,
        cgstAmount: Number,
        sgstRate: Number,
        sgstAmount: Number,
        utgstRate: Number,
        utgstAmount: Number,
        igstRate: Number,
        igstAmount: Number,
        taxAmount: Number,
        total: Number,
      },
    ],
    subtotal: Number,
    taxTotal: Number,
    shippingAmount: Number,
    shippingRatePercent: Number,
    total: Number,
    status: { type: String, default: 'Pending' },
    shippingAddress: Object,
    customer: Object,
    seller: Object,
    placeOfSupply: Object,
    invoicePrefix: String,
    reverseChargeApplicable: Boolean,
    currency: { type: String, default: 'INR' },
    razorpayOrderId: String,
    razorpayPaymentId: String,
    invoice: Object,
  },
  { timestamps: true },
);

orderSchema.index({ razorpayOrderId: 1 }, { unique: true, sparse: true });
orderSchema.index({ 'invoice.invoiceNumber': 1 }, { unique: true, sparse: true });

export default mongoose.models.Order || mongoose.model('Order', orderSchema);
