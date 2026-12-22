import mongoose from "mongoose";

const orderSchema = new mongoose.Schema(
  {
    batchId: { type: mongoose.Schema.Types.ObjectId, ref: "Batch", required: true },
    batchTitle: { type: String, required: true },
    cropName: { type: String, required: true },
    image: { type: String, required: true },
    harvestDate: { type: Date, required: true },
    operatorEmail: { type: String, required: true },
    farmName: { type: String, required: true },
    buyerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    buyerName: { type: String, required: true },
    buyerEmail: { type: String, required: true },
    buyerPhone: { type: String, required: true, trim: true },
    deliveryAddress: { type: String, required: true, trim: true },
    deliveryDistrict: { type: String, required: true },
    quantityKg: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isSafeInteger,
    },
    pricePerKg: { type: Number, required: true },
    deliveryCharge: { type: Number, required: true, min: 0 },
    totalAmount: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ["pending", "confirmed", "dispatched", "delivered", "failed", "cancelled"],
      default: "pending",
    },
    paymentStatus: {
      type: String,
      enum: ["unpaid", "paid", "refund_pending", "refunded"],
      default: "unpaid",
    },
    tranId: { type: String, required: true, unique: true },
    createdAt: { type: Date, default: Date.now },
  },
  { collection: "orders", versionKey: false, autoIndex: false },
);

const Order = mongoose.models.Order || mongoose.model("Order", orderSchema);

export async function ensureOrderIndexes() {
  await Order.collection.createIndex({ tranId: 1 }, { unique: true });
  await Order.collection.createIndex({ batchId: 1 });
  await Order.collection.createIndex({ buyerId: 1, createdAt: -1, _id: -1 });
}

export default Order;
