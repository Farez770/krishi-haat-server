import mongoose from "mongoose";
import { isDatabaseConnected } from "../../config/database.js";
import { AppError } from "../../utils/AppError.js";
import Batch from "../batches/batch.model.js";
import { parseDistrict } from "../batches/batch.service.js";
import Order from "./order.model.js";
import Payment from "../payments/payment.model.js";
import { canPay } from "../payments/payment.service.js";

function requireDatabase() {
  if (!isDatabaseConnected()) {
    throw new AppError(503, "Database is not connected yet.");
  }
}

export async function createOrder(buyer, body) {
  requireDatabase();
  const { batchId, quantityKg, buyerPhone, deliveryDistrict, deliveryAddress } = body ?? {};

  if (typeof batchId !== "string" || !mongoose.isObjectIdOrHexString(batchId)) {
    throw new AppError(400, "Invalid batch id.");
  }
  if (!Number.isSafeInteger(quantityKg) || quantityKg < 1) {
    throw new AppError(400, "Order quantity must be a positive whole number.");
  }

  const phone = typeof buyerPhone === "string" ? buyerPhone.trim() : "";
  if (!/^(?:\+?88)?01[3-9]\d{8}$/.test(phone.replace(/[ -]/g, ""))) {
    throw new AppError(400, "Please provide a valid Bangladeshi mobile number.");
  }
  const district = parseDistrict(deliveryDistrict);
  const address = typeof deliveryAddress === "string" ? deliveryAddress.trim() : "";
  if (!address) {
    throw new AppError(400, "Delivery address is required.");
  }

  const orderId = new mongoose.Types.ObjectId();
  return mongoose.connection.transaction(async (session) => {
    const batch = await Batch.findById(batchId).session(session).lean();
    if (!batch) throw new AppError(404, "Batch not found.");
    if (batch.status !== "open" || !(new Date(batch.harvestDate).getTime() > Date.now())) {
      throw new AppError(409, "This batch is no longer open for pre-orders.");
    }
    if (quantityKg > batch.availableKg) {
      throw new AppError(409, "The requested quantity exceeds available stock.");
    }
    if (quantityKg < batch.minOrderKg) {
      throw new AppError(400, "The requested quantity is below the minimum order.");
    }

    const totalAmount = quantityKg * batch.pricePerKg + batch.deliveryCharge;
    if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
      throw new AppError(409, "This batch does not have valid pricing.");
    }

    // Write the batch in this transaction so a concurrent delete cannot orphan the order.
    await Batch.updateOne({ _id: batch._id }, { $inc: { orderRevision: 1 } }, { session });

    const order = new Order({
      _id: orderId,
      tranId: `KH-${orderId}`,
      batchId: batch._id,
      batchTitle: batch.title,
      cropName: batch.cropName,
      image: batch.image,
      harvestDate: batch.harvestDate,
      operatorEmail: batch.operatorEmail,
      farmName: batch.farmName,
      buyerId: buyer.id,
      buyerName: buyer.name,
      buyerEmail: buyer.email,
      buyerPhone: phone,
      deliveryDistrict: district,
      deliveryAddress: address,
      quantityKg,
      pricePerKg: batch.pricePerKg,
      deliveryCharge: batch.deliveryCharge,
      totalAmount,
    });

    return order.save({ session });
  });
}

export async function getBuyerOrders(buyerId) {
  requireDatabase();
  const orders = await Order.find({ buyerId }).sort({ createdAt: -1, _id: -1 }).lean();
  const batches = await Batch.find({
    _id: { $in: orders.filter(canPay).map((order) => order.batchId) },
    status: "open",
    harvestDate: { $gt: new Date() },
  }).select("availableKg").lean();
  const stock = new Map(batches.map((batch) => [String(batch._id), batch.availableKg]));
  return orders.map((order) => ({
    ...order,
    canPay: canPay(order) && (stock.get(String(order.batchId)) ?? 0) >= order.quantityKg,
  }));
}

export async function getBuyerStats(buyerId) {
  requireDatabase();
  const [stats] = await Order.aggregate([
    { $match: { buyerId: new mongoose.Types.ObjectId(buyerId) } },
    { $lookup: { from: Payment.collection.name, localField: "_id", foreignField: "orderId",
      pipeline: [{ $match: { status: "VALID" } }, { $project: { amount: 1 } }], as: "payments" } },
    { $group: {
      _id: null,
      totalOrders: { $sum: 1 },
      activeOrders: { $sum: { $cond: [{ $in: ["$status", ["confirmed", "dispatched"]] }, 1, 0] } },
      totalKgPurchased: { $sum: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$quantityKg", 0] } },
      totalSpent: { $sum: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, { $sum: "$payments.amount" }, 0] } },
    } },
    { $project: { _id: 0 } },
  ]);
  return stats ?? { totalOrders: 0, activeOrders: 0, totalKgPurchased: 0, totalSpent: 0 };
}

export async function getBuyerPaymentHistory(buyerId) {
  requireDatabase();
  return Order.aggregate([
    { $match: { buyerId: new mongoose.Types.ObjectId(buyerId) } },
    { $lookup: { from: Payment.collection.name, localField: "_id", foreignField: "orderId",
      pipeline: [{ $match: { status: { $in: ["VALID", "FAILED", "CANCELLED"] } } }], as: "payment" } },
    { $unwind: "$payment" },
    { $project: {
      _id: "$payment._id", orderId: "$_id", batchTitle: 1, cropName: 1,
      amount: "$payment.amount", currency: "$payment.currency", tranId: "$payment.tranId",
      cardType: "$payment.cardType", status: "$payment.status",
      refundStatus: "$payment.refundStatus", createdAt: "$payment.createdAt",
    } },
    { $sort: { createdAt: -1, _id: -1 } },
  ]);
}

export async function getBuyerOrder(buyerId, orderId) {
  if (!mongoose.isObjectIdOrHexString(orderId)) {
    throw new AppError(400, "Invalid order id.");
  }
  requireDatabase();
  const order = await Order.findOne({ _id: orderId, buyerId }).lean();
  if (!order) throw new AppError(404, "Order not found.");
  return order;
}
