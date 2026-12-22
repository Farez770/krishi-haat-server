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
  refundReason: String,
  refundId: String,
  refundAttemptedAt: Date,
  refundCheckedAt: Date,
  refundFailureReason: String,
  createdAt: { type: Date, default: Date.now },
}, { collection: "payments", versionKey: false, autoIndex: false });

const Payment = mongoose.models.Payment || mongoose.model("Payment", paymentSchema);

export async function ensurePaymentIndexes() {
  await Payment.collection.createIndex({ orderId: 1 }, {
    name: "one_payable_or_paid_attempt",
    unique: true,
    partialFilterExpression: { status: { $in: ["PENDING", "VALID"] } },
  });
  // Upgrade the previous one-attempt-per-order index without dropping its protection first.
  const indexes = await Payment.collection.indexes();
  if (indexes.some((index) => index.name === "orderId_1" && index.unique)) {
    try {
      await Payment.collection.dropIndex("orderId_1");
    } catch (error) {
      if (error.codeName !== "IndexNotFound") throw error;
    }
  }
  await Payment.collection.createIndex({ stripeSessionId: 1 }, { unique: true, sparse: true });
  await Payment.collection.createIndex({ valId: 1 }, { unique: true, sparse: true });
  await Payment.collection.createIndex({ refundStatus: 1, refundCheckedAt: 1 });
}

export default Payment;
