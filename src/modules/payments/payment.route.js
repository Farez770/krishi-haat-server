import express, { Router } from "express";
import { connectToMongoDB } from "../../config/database.js";
import { CLIENT_URL } from "../../config/env.js";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyUser } from "../../middleware/verifyUser.js";
import { AppError } from "../../utils/AppError.js";
import { cancelCheckout, createCheckout, getCheckoutStatus, reconcileCheckout } from "./payment.service.js";
import { reconcileRefund } from "./refund.service.js";
import { verifyStripeEvent } from "./stripe.js";
import { getBuyerPaymentHistory } from "../orders/order.service.js";

export const stripeWebhook = [
  express.raw({ type: "application/json", limit: "1mb" }),
  async (req, res) => {
    const event = verifyStripeEvent(req.body, req.headers["stripe-signature"]);
    if (event.livemode !== false) throw new AppError(400, "Only Stripe sandbox events are accepted.");
    const { metadata } = event.data.object;
    if (metadata?.source && metadata.source !== "krishihaat") {
      return res.json({ received: true });
    }

    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded":
      case "checkout.session.async_payment_failed":
      case "checkout.session.expired":
        await connectToMongoDB();
        await reconcileCheckout(event.data.object.id, event.type);
        break;
      case "refund.created":
      case "refund.updated":
      case "refund.failed":
        if (metadata?.source === "krishihaat") {
          await connectToMongoDB();
          await reconcileRefund(event.data.object.id);
        }
        break;
    }
    res.json({ received: true });
  },
];

const router = Router();

router.get("/my", verifyToken, verifyUser, async (req, res) => {
  res.set("Cache-Control", "no-store");
  res.json(await getBuyerPaymentHistory(req.user.id));
});

router.post("/checkout/:orderId", verifyToken, verifyUser, async (req, res) => {
  res.json(await createCheckout(req.user.id, req.params.orderId));
});
router.post("/checkout/:orderId/cancel", verifyToken, verifyUser, async (req, res) => {
  res.json(await cancelCheckout(req.user.id, req.params.orderId, req.body?.attemptId));
});
router.get("/checkout/:orderId/status", verifyToken, verifyUser, async (req, res) => {
  res.set("Cache-Control", "no-store");
  res.json(await getCheckoutStatus(req.user.id, req.params.orderId, req.query.attemptId));
});

function returnToClient(path) {
  return (req, res) => {
    const url = new URL(path, CLIENT_URL);
    for (const name of ["orderId", "attemptId"]) {
      const value = req.query[name];
      if (typeof value === "string" && /^[a-f\d]{24}$/i.test(value)) {
        url.searchParams.set(name, value);
      }
    }
    res.redirect(303, url.toString());
  };
}

router.get("/return", returnToClient("/payment/success"));
router.get("/cancelled", returnToClient("/payment/cancel"));

export default router;
