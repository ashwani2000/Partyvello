import mongoose from 'mongoose';

const invoiceCounterSchema = new mongoose.Schema(
  {
    _id: { type: String },
    sequence: { type: Number, default: 0 },
  },
  { versionKey: false },
);

export default mongoose.models.InvoiceCounter || mongoose.model('InvoiceCounter', invoiceCounterSchema);
