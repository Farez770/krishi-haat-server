import Stripe from "stripe";
import { STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET } from "../../config/env.js";
import { AppError } from "../../utils/AppError.js";

let stripe;

export function getStripe() {
  if (!STRIPE_SECRET_KEY || !STRIPE_WEBHOOK_SECRET) {
    throw new AppError(503, "Stripe sandbox payments are not configured.");
  }
  stripe ??= new Stripe(STRIPE_SECRET_KEY, { maxNetworkRetries: 2, timeout: 15000 });
  return stripe;
}

export function verifyStripeEvent(body, signature) {
  const client = getStripe();
  try {
    return client.webhooks.constructEvent(body, signature, STRIPE_WEBHOOK_SECRET);
  } catch {
    throw new AppError(400, "Invalid Stripe webhook signature.");
  }
}
