import express from "express";
import cors from "cors";
import { CLIENT_URL } from "./config/env.js";
import { isDatabaseConnected } from "./config/database.js";
import adminRouter from "./modules/admin/admin.route.js";
import aiRouter from "./modules/ai/ai.route.js";
import batchRouter, { operatorRouter } from "./modules/batches/batch.route.js";
import cropRouter from "./modules/crops/crop.route.js";
import orderRouter from "./modules/orders/order.route.js";
import paymentRouter, { stripeWebhook } from "./modules/payments/payment.route.js";
import {
  errorHandler,
  notFoundHandler,
} from "./middleware/errorHandler.js";

const app = express();

// The browser sends the JWT in the Authorization header, so CORS must allow it.
app.use(
  cors({
    origin: CLIENT_URL,
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);
app.post("/payments/webhook", stripeWebhook);
app.use(express.json());

// Simple root and health check routes.
app.get("/", (req, res) => {
  res.send("KrishiHaat API is running.");
});

app.get("/health", (req, res) => {
  res.json({ status: "ok", database: isDatabaseConnected() });
});

// Feature routes.
// Existing endpoints intentionally keep their current paths (no /api prefix).
app.use("/admin", adminRouter);
app.use("/ai", aiRouter);
app.use("/batches", batchRouter);
app.use("/operator", operatorRouter);
app.use("/crops", cropRouter);
app.use("/orders", orderRouter);
app.use("/payments", paymentRouter);

// Unknown routes and central error handling.
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
