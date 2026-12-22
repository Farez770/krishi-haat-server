import mongoose from "mongoose";

const paymentSchema = new mongoose.Schema({
  orderId: { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: true },
  batchId: { type: mongoose.Schema.Types.ObjectId, ref: "Batch", required: true },
  tranId: { type: String, required: true },
  stripeSessionId: String,
  valId: String, // Stripe PaymentIntent ID for a verified charge.
  amount: { type: Number, required: true },
  amountMinor: { type: Number, required: true },
  currency: { type: String, enum: ["BDT"], default: "BDT" },
  status: { type: String, enum: ["PENDING", "VALID", "FAILED", "CANCELLED"], default: "PENDING" },
  cardType: String,
  buyerEmail: { type: String, required: true },
  operatorEmail: { type: String, required: true },
  cropName: { type: String, required: true },
  checkoutExpiresAt: { type: Number, required: true },
  refundStatus: String,
  refundId: String,
  refundAttemptedAt: Date,
  refundCheckedAt: Date,
  refundFailureReason: String,
  createdAt: { type: Date, default: Date.now },
}, { collection: "payments", versionKey: false, autoIndex: false });

const Payment = mongoose.models.Payment || mongoose.model("Payment", paymentSchema);

export async function ensurePaymentIndexes() {
  await Payment.collection.createIndex({ orderId: 1 }, { unique: true });
  await Payment.collection.createIndex({ stripeSessionId: 1 }, { unique: true, sparse: true });
  await Payment.collection.createIndex({ valId: 1 }, { unique: true, sparse: true });
  await Payment.collection.createIndex({ refundStatus: 1, refundCheckedAt: 1 });
}

export default Payment;
