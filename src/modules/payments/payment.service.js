import mongoose from "mongoose";
import { STRIPE_RETURN_BASE_URL } from "../../config/env.js";
import { AppError } from "../../utils/AppError.js";
import Batch from "../batches/batch.model.js";
import Order from "../orders/order.model.js";
import Payment from "./payment.model.js";
import { getStripe } from "./stripe.js";

const CURRENCY = "bdt";

function orderMetadata(order) {
  return { orderId: String(order._id), tranId: order.tranId };
}

function minorUnits(total) {
  const scaled = total * 100;
  const amount = Math.round(scaled);
  if (!Number.isSafeInteger(amount) || amount <= 0 || Math.abs(scaled - amount) > 0.000001) {
    throw new AppError(409, "The order total cannot be charged in BDT.");
  }
  return amount;
}

async function ownedOrder(buyerId, orderId) {
  if (typeof orderId !== "string" || !mongoose.isObjectIdOrHexString(orderId)) {
    throw new AppError(400, "Invalid order id.");
  }
  const order = await Order.findOne({ _id: orderId, buyerId }).lean();
  if (!order) throw new AppError(404, "Order not found.");
  if (order.status !== "pending" || order.paymentStatus !== "unpaid") {
    throw new AppError(409, "This order is no longer payable.");
  }
  return order;
}

function stockFilter(order) {
  return {
    _id: order.batchId,
    status: "open",
    harvestDate: { $gt: new Date() },
    availableKg: { $gte: order.quantityKg },
  };
}

export async function createCheckout(buyerId, orderId) {
  const order = await ownedOrder(buyerId, orderId);
  orderId = String(order._id);
  const stripe = getStripe();
  if (!await Batch.exists(stockFilter(order))) {
    throw new AppError(409, "This batch no longer has stock available for this order.");
  }

  const amountMinor = minorUnits(order.totalAmount);
  let payment;
  try {
    payment = await Payment.findOneAndUpdate({ orderId }, {
      $setOnInsert: {
        batchId: order.batchId,
        tranId: order.tranId,
        buyerEmail: order.buyerEmail,
        operatorEmail: order.operatorEmail,
        cropName: order.cropName,
        amount: order.totalAmount,
        amountMinor,
        checkoutExpiresAt: Math.floor(Date.now() / 1000) + 3600,
      },
    }, { upsert: true, returnDocument: "after" }).lean();
  } catch (error) {
    if (error.code !== 11000) throw error;
    payment = await Payment.findOne({ orderId }).lean();
  }

  if (payment.status !== "PENDING" || payment.amountMinor !== amountMinor) {
    throw new AppError(409, "This order is no longer payable.");
  }
  let checkout;
  if (payment.stripeSessionId) {
    checkout = await stripe.checkout.sessions.retrieve(payment.stripeSessionId);
  } else {
    // Never recreate an unbound session after its fixed expiry. Stripe may
    // eventually discard the idempotency key after a prolonged outage.
    if (payment.checkoutExpiresAt - Math.floor(Date.now() / 1000) < 1800) {
      throw new AppError(409, "The checkout setup window has ended. Create a new pre-order.");
    }
    const metadata = orderMetadata(order);
    checkout = await stripe.checkout.sessions.create({
      mode: "payment",
      payment_method_types: ["card"],
      adaptive_pricing: { enabled: false },
      automatic_tax: { enabled: false },
      customer_email: order.buyerEmail,
      client_reference_id: String(order._id),
      metadata,
      payment_intent_data: { metadata },
      expires_at: payment.checkoutExpiresAt,
      success_url: `${STRIPE_RETURN_BASE_URL}/payments/return`,
      cancel_url: `${STRIPE_RETURN_BASE_URL}/payments/cancelled`,
      line_items: [{
        quantity: 1,
        price_data: {
          currency: CURRENCY,
          unit_amount: payment.amountMinor,
          product_data: { name: order.batchTitle },
        },
      }],
    }, { idempotencyKey: `checkout-${orderId}` });
    const assigned = await Payment.updateOne({
      _id: payment._id,
      $or: [{ stripeSessionId: { $exists: false } }, { stripeSessionId: checkout.id }],
    }, { $set: { stripeSessionId: checkout.id } });
    if (!assigned.matchedCount) throw new AppError(409, "Checkout session changed.");
  }
  if (checkout.livemode !== false || checkout.status !== "open" || !checkout.url) {
    throw new AppError(409, "This checkout is no longer open.");
  }
  return { url: checkout.url };
}

function checkSession(checkout, payment, order) {
  if (
    checkout.livemode !== false || checkout.mode !== "payment" ||
    checkout.id !== payment.stripeSessionId ||
    checkout.client_reference_id !== String(order._id) ||
    checkout.metadata?.orderId !== String(order._id) ||
    checkout.metadata?.tranId !== order.tranId ||
    checkout.currency !== CURRENCY || checkout.amount_total !== payment.amountMinor ||
    payment.amountMinor !== minorUnits(order.totalAmount)
  ) {
    throw new AppError(409, "Stripe checkout does not match the order.");
  }
}

export async function reconcileCheckout(sessionId, eventType) {
  const stripe = getStripe();
  const checkout = await stripe.checkout.sessions.retrieve(sessionId, { expand: ["payment_intent"] });
  const orderId = checkout.metadata?.orderId;
  if (!mongoose.isObjectIdOrHexString(orderId)) return;

  await mongoose.connection.transaction(async (session) => {
    const payment = await Payment.findOne({ orderId }).session(session);
    if (!payment) return;
    if (!payment.stripeSessionId) throw new AppError(503, "Checkout is still being registered.");
    const order = await Order.findById(orderId).session(session);
    if (!order) throw new AppError(409, "Checkout order is missing.");
    checkSession(checkout, payment, order);
    if (payment.status !== "PENDING") return;

    if (checkout.payment_status === "paid" && checkout.status === "complete") {
      const intent = checkout.payment_intent;
      if (
        !intent || intent.status !== "succeeded" || intent.livemode !== false ||
        intent.currency !== CURRENCY || intent.amount_received !== payment.amountMinor ||
        intent.metadata?.orderId !== String(order._id) || intent.metadata?.tranId !== order.tranId
      ) {
        throw new AppError(409, "Stripe payment does not match the order.");
      }

      // A batch write also serializes fulfillment with operator edits and status changes.
      const eligible = order.status === "pending" && order.paymentStatus === "unpaid";
      const deducted = eligible && await Batch.updateOne(
        stockFilter(order),
        { $inc: { availableKg: -order.quantityKg } },
        { session },
      );
      const fulfilled = deducted?.modifiedCount === 1;
      payment.status = "VALID";
      payment.valId = intent.id;
      payment.cardType = "card";
      if (!fulfilled) payment.refundStatus = "requested";
      order.status = fulfilled ? "confirmed" : "cancelled";
      order.paymentStatus = fulfilled ? "paid" : "refund_pending";
    } else if (checkout.payment_status === "unpaid" && checkout.status === "expired") {
      payment.status = "CANCELLED";
      if (order.status === "pending") order.status = "cancelled";
    } else if (
      eventType === "checkout.session.async_payment_failed" &&
      checkout.payment_status === "unpaid" && checkout.status === "complete"
    ) {
      payment.status = "FAILED";
      if (order.status === "pending") order.status = "failed";
    } else {
      return;
    }

    await payment.save({ session });
    await order.save({ session });
  });
}

export async function cancelCheckout(buyerId, orderId) {
  const order = await ownedOrder(buyerId, orderId);
  orderId = String(order._id);
  const stripe = getStripe();
  const payment = await Payment.findOne({ orderId, status: "PENDING" }).lean();
  if (!payment?.stripeSessionId) throw new AppError(409, "There is no open checkout to cancel.");
  let checkout = await stripe.checkout.sessions.retrieve(payment.stripeSessionId);
  if (checkout.status === "open") {
    try {
      checkout = await stripe.checkout.sessions.expire(checkout.id, {}, {
        idempotencyKey: `cancel-${orderId}`,
      });
    } catch (error) {
      checkout = await stripe.checkout.sessions.retrieve(checkout.id);
      if (checkout.status === "open") throw error;
    }
  }
  await reconcileCheckout(checkout.id);
  if (checkout.status !== "expired") throw new AppError(409, "Checkout is already complete.");
  return { message: "Checkout cancelled." };
}
