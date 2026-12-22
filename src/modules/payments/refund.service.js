import mongoose from "mongoose";
import Order from "../orders/order.model.js";
import Payment from "./payment.model.js";
import { getStripe } from "./stripe.js";

export async function reconcileRefund(refundId) {
  const refund = await getStripe().refunds.retrieve(refundId);
  if (refund.metadata?.source !== "krishihaat") return;
  const orderId = refund.metadata.orderId;
  if (!mongoose.isObjectIdOrHexString(orderId)) return;

  await mongoose.connection.transaction(async (session) => {
    const payment = await Payment.findOne({
      orderId, valId: refund.payment_intent, status: "VALID",
    }).session(session);
    if (
      !payment?.refundStatus || payment.refundStatus === "succeeded" ||
      refund.payment_intent !== payment.valId || refund.currency !== "bdt" ||
      refund.amount !== payment.amountMinor ||
      (payment.refundId && payment.refundId !== refund.id)
    ) return;

    payment.refundId = refund.id;
    payment.refundStatus = refund.status ?? "pending";
    payment.refundFailureReason = refund.failure_reason ?? undefined;
    await payment.save({ session });

    if (refund.status === "succeeded") {
      await Order.updateOne(
        { _id: orderId, paymentStatus: "refund_pending" },
        { $set: { paymentStatus: "refunded" } },
        { session },
      );
    }
  });
}

async function processRefund(payment, stripe) {
  if (payment.refundId) {
    await reconcileRefund(payment.refundId);
    return;
  }

  const orderId = String(payment.orderId);
  // Reconcile an earlier creation that reached Stripe but wasn't recorded locally.
  for await (const refund of stripe.refunds.list({ payment_intent: payment.valId })) {
    if (refund.metadata?.source === "krishihaat" && refund.metadata?.orderId === orderId) {
      await reconcileRefund(refund.id);
      return;
    }
  }

  const claim = await Payment.findOneAndUpdate(
    { _id: payment._id, refundStatus: "requested", refundAttemptedAt: { $exists: false } },
    { $set: { refundAttemptedAt: new Date() } },
    { returnDocument: "after" },
  ).lean() ?? await Payment.findById(payment._id).lean();

  if (!claim || claim.refundId || claim.refundStatus !== "requested") return;
  // Stop automatic creation before Stripe can prune an ambiguous idempotency key.
  if (Date.now() - claim.refundAttemptedAt.getTime() >= 23 * 60 * 60 * 1000) {
    await Payment.updateOne(
      { _id: claim._id, refundStatus: "requested", refundId: { $exists: false } },
      { $set: { refundStatus: "needs_review" } },
    );
    return;
  }

  const refund = await stripe.refunds.create({
    payment_intent: payment.valId,
    amount: payment.amountMinor,
    metadata: { source: "krishihaat", orderId },
  }, { idempotencyKey: `refund-${payment.valId}` });
  await reconcileRefund(refund.id);
}

export async function processPendingRefunds() {
  const stripe = getStripe();
  const payments = await Payment.find({
    refundStatus: { $in: ["requested", "pending", "requires_action"] },
  }).sort({ refundCheckedAt: 1 }).limit(20).lean();
  for (const payment of payments) {
    await Payment.updateOne({ _id: payment._id }, { $set: { refundCheckedAt: new Date() } });
    try {
      await processRefund(payment, stripe);
    } catch (error) {
      console.error("Stripe refund reconciliation failed:", payment._id.toString(), error.type ?? error.name);
    }
  }
}

export function startRefundWorker() {
  let running = false;
  async function run() {
    if (running) return;
    running = true;
    try {
      await processPendingRefunds();
    } catch (error) {
      console.error("Refund worker failed:", error.name);
    } finally {
      running = false;
    }
  }
  void run();
  setInterval(run, 30_000).unref();
}
