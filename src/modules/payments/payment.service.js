import mongoose from "mongoose";
import { STRIPE_RETURN_BASE_URL } from "../../config/env.js";
import { AppError } from "../../utils/AppError.js";
import Batch from "../batches/batch.model.js";
import Order from "../orders/order.model.js";
import Payment from "./payment.model.js";
import { getStripe } from "./stripe.js";

const CURRENCY = "bdt";
const PAYABLE_STATUSES = ["pending", "failed", "cancelled"];

function orderMetadata(order, payment) {
  return {
    source: "krishihaat",
    attemptId: String(payment._id),
    orderId: String(order._id),
    tranId: order.tranId,
  };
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
  return order;
}

export function canPay(order) {
  return order.paymentStatus === "unpaid" && PAYABLE_STATUSES.includes(order.status);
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
  if (!canPay(order)) throw new AppError(409, "This order is no longer payable.");
  const stripe = getStripe();
  if (!await Batch.exists(stockFilter(order))) {
    throw new AppError(409, "This batch no longer has stock available for this order.");
  }

  const amountMinor = minorUnits(order.totalAmount);
  const activeFilter = { orderId, status: { $in: ["PENDING", "VALID"] } };
  let payment = await Payment.findOne(activeFilter).lean();
  if (payment?.stripeSessionId && payment.status === "PENDING") {
    const previous = await stripe.checkout.sessions.retrieve(payment.stripeSessionId);
    if (previous.status !== "open") {
      await reconcileCheckout(previous.id);
      payment = await Payment.findOne(activeFilter).lean();
    }
  } else if (payment?.status === "PENDING" &&
    payment.checkoutExpiresAt <= Math.floor(Date.now() / 1000)) {
    await Payment.updateOne({
      _id: payment._id, status: "PENDING", stripeSessionId: { $exists: false },
    }, { $set: { status: "CANCELLED" } });
    payment = await Payment.findOne(activeFilter).lean();
  }

  if (!payment) {
    try {
      payment = await Payment.findOneAndUpdate(activeFilter, {
        $setOnInsert: {
          orderId,
          status: "PENDING",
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
      payment = await Payment.findOne(activeFilter).lean();
    }
  }

  if (!payment || payment.status !== "PENDING" || payment.amountMinor !== amountMinor) {
    throw new AppError(409, "This order is no longer payable.");
  }
  let checkout;
  if (payment.stripeSessionId) {
    checkout = await stripe.checkout.sessions.retrieve(payment.stripeSessionId);
  } else {
    // Never recreate an unbound session after its fixed expiry. Stripe may
    // eventually discard the idempotency key after a prolonged outage.
    if (payment.checkoutExpiresAt - Math.floor(Date.now() / 1000) < 1800) {
      throw new AppError(409, "This checkout setup expired. Try again after the session expires.");
    }
    const metadata = orderMetadata(order, payment);
    const returnQuery = `orderId=${orderId}&attemptId=${payment._id}`;
    const sessionParams = {
      mode: "payment",
      adaptive_pricing: { enabled: false },
      automatic_tax: { enabled: false },
      customer_email: order.buyerEmail,
      client_reference_id: String(order._id),
      metadata,
      payment_intent_data: { metadata },
      expires_at: payment.checkoutExpiresAt,
      success_url: `${STRIPE_RETURN_BASE_URL}/payments/return?${returnQuery}`,
      cancel_url: `${STRIPE_RETURN_BASE_URL}/payments/cancelled?${returnQuery}`,
      line_items: [{
        quantity: 1,
        price_data: {
          currency: CURRENCY,
          unit_amount: payment.amountMinor,
          product_data: { name: order.batchTitle },
        },
      }],
    };
    const idempotencyKey = `krishihaat-checkout-${payment._id}`;
    const cardOnly = { ...sessionParams, allowed_payment_method_types: ["card"] };
    try {
      checkout = await stripe.checkout.sessions.create(cardOnly, { idempotencyKey });
    } catch (error) {
      if (error.type !== "StripeIdempotencyError") throw error;

      // Replay the old request first. If Stripe already created its session,
      // reuse it. A new key is safe only after Stripe confirms it rejected it.
      try {
        checkout = await stripe.checkout.sessions.create({
          ...sessionParams,
          payment_method_types: ["card"],
        }, { idempotencyKey });
      } catch (legacyError) {
        if (legacyError.type !== "StripeInvalidRequestError" ||
            legacyError.param !== "payment_method_types") throw legacyError;
        checkout = await stripe.checkout.sessions.create(cardOnly, {
          idempotencyKey: `${idempotencyKey}-card-v2`,
        });
      }
    }
    const assigned = await Payment.updateOne({
      _id: payment._id,
      status: "PENDING",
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
    (checkout.metadata?.source && checkout.metadata.source !== "krishihaat") ||
    (checkout.metadata?.attemptId && checkout.metadata.attemptId !== String(payment._id)) ||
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
  const known = await Payment.findOne({ stripeSessionId: sessionId }).select("_id").lean();
  if (!known) return;
  const stripe = getStripe();
  const checkout = await stripe.checkout.sessions.retrieve(sessionId, { expand: ["payment_intent"] });

  await mongoose.connection.transaction(async (session) => {
    const payment = await Payment.findById(known._id).session(session);
    if (!payment) return;
    const order = await Order.findById(payment.orderId).session(session);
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
      const eligible = canPay(order);
      const deducted = eligible && await Batch.updateOne(
        stockFilter(order),
        { $inc: { availableKg: -order.quantityKg } },
        { session },
      );
      const fulfilled = deducted?.modifiedCount === 1;
      payment.status = "VALID";
      payment.valId = intent.id;
      payment.cardType = "card";
      if (!fulfilled) {
        payment.refundStatus = "requested";
        payment.refundReason = "batch_unavailable";
      }
      order.status = fulfilled ? "confirmed" : "cancelled";
      order.paymentStatus = fulfilled ? "paid" : "refund_pending";
    } else if (checkout.payment_status === "unpaid" && checkout.status === "expired") {
      payment.status = "CANCELLED";
      if (canPay(order)) order.status = "failed";
    } else if (
      eventType === "checkout.session.async_payment_failed" &&
      checkout.payment_status === "unpaid" && checkout.status === "complete"
    ) {
      payment.status = "FAILED";
      if (canPay(order)) order.status = "failed";
    } else {
      return;
    }

    await payment.save({ session });
    await order.save({ session });
  });
}

export async function cancelCheckout(buyerId, orderId, attemptId) {
  const order = await ownedOrder(buyerId, orderId);
  orderId = String(order._id);
  const stripe = getStripe();
  if (attemptId !== undefined && !mongoose.isObjectIdOrHexString(attemptId)) {
    throw new AppError(400, "Invalid payment attempt id.");
  }
  const query = { orderId, status: "PENDING" };
  if (attemptId !== undefined) query._id = attemptId;
  const payment = await Payment.findOne(query).lean();
  if (!payment?.stripeSessionId) throw new AppError(409, "There is no open checkout to cancel.");
  let checkout = await stripe.checkout.sessions.retrieve(payment.stripeSessionId);
  if (checkout.status === "open") {
    try {
      checkout = await stripe.checkout.sessions.expire(checkout.id, {}, {
        idempotencyKey: `krishihaat-cancel-${payment._id}`,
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

export async function getCheckoutStatus(buyerId, orderId, attemptId) {
  const order = await ownedOrder(buyerId, orderId);
  if (attemptId !== undefined && !mongoose.isObjectIdOrHexString(attemptId)) {
    throw new AppError(400, "Invalid payment attempt id.");
  }
  const query = { orderId: order._id };
  if (attemptId !== undefined) query._id = attemptId;
  let payment = await Payment.findOne(query).sort({ _id: -1 }).lean();
  if (attemptId !== undefined && !payment) throw new AppError(404, "Payment attempt not found.");
  if (payment?.status === "PENDING" && payment.stripeSessionId) {
    await reconcileCheckout(payment.stripeSessionId);
    payment = await Payment.findById(payment._id).lean();
  }
  const current = await ownedOrder(buyerId, orderId);
  return {
    order: current,
    attempt: payment && {
      id: payment._id,
      status: payment.status,
      refundReason: payment.refundReason,
    },
    canPay: canPay(current) && Boolean(await Batch.exists(stockFilter(current))),
  };
}
