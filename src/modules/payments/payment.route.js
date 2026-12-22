import express, { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyUser } from "../../middleware/verifyUser.js";
import { AppError } from "../../utils/AppError.js";
import { cancelCheckout, createCheckout, reconcileCheckout } from "./payment.service.js";
import { reconcileRefund } from "./refund.service.js";
import { verifyStripeEvent } from "./stripe.js";

export const stripeWebhook = [
  express.raw({ type: "application/json", limit: "1mb" }),
  async (req, res) => {
    const event = verifyStripeEvent(req.body, req.headers["stripe-signature"]);
    if (event.livemode !== false) throw new AppError(400, "Only Stripe sandbox events are accepted.");

    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded":
      case "checkout.session.async_payment_failed":
      case "checkout.session.expired":
        await reconcileCheckout(event.data.object.id, event.type);
        break;
      case "refund.created":
      case "refund.updated":
      case "refund.failed":
        await reconcileRefund(event.data.object.id);
        break;
    }
    res.json({ received: true });
  },
];

const router = Router();

router.post("/checkout/:orderId", verifyToken, verifyUser, async (req, res) => {
  res.json(await createCheckout(req.user.id, req.params.orderId));
});
router.post("/checkout/:orderId/cancel", verifyToken, verifyUser, async (req, res) => {
  res.json(await cancelCheckout(req.user.id, req.params.orderId));
});
router.get("/return", (req, res) => {
  res.type("text").send("Checkout ended. Check your order for its verified payment status.");
});
router.get("/cancelled", (req, res) => {
  res.type("text").send("You left Checkout. An open checkout remains payable until explicitly cancelled or expired.");
});

export default router;
