// This file only validates configuration, connects to MongoDB and starts the
// Express server. App setup (CORS, routes, middleware) lives in src/app.js.

function stopStartup(message) {
  console.error(`KrishiHaat API did not start: ${message}`);
  process.exitCode = 1;
}

async function startServer() {
  let PORT;
  let app;
  let connectToMongoDB;

  try {
    // Import the configuration first, so an invalid environment stops startup
    // before Express or Mongoose is loaded. Dynamic imports let this file catch
    // configuration errors and print a clean message instead of a stack trace.
    ({ PORT } = await import("./src/config/env.js"));
    ({ default: app } = await import("./src/app.js"));
    ({ connectToMongoDB } = await import("./src/config/database.js"));
  } catch (error) {
    const isConfigError = error?.name === "EnvironmentError";

    stopStartup(
      isConfigError
        ? error.message
        : "the server could not be loaded because of a configuration problem.",
    );

    if (!isConfigError) {
      console.error("Reason:", error?.name || "Unknown error");
    }

    return;
  }

  // The API must not listen until the database is ready.
  try {
    await connectToMongoDB();
  } catch {
    stopStartup("the initial MongoDB connection failed.");
    return;
  }

  // Initialize feature indexes before accepting requests.
  try {
    const { ensureCropIndexes } = await import(
      "./src/modules/crops/crop.model.js"
    );
    await ensureCropIndexes();
    const { ensureOrderIndexes } = await import("./src/modules/orders/order.model.js");
    await ensureOrderIndexes();
    const { ensurePaymentIndexes } = await import("./src/modules/payments/payment.model.js");
    await ensurePaymentIndexes();
  } catch (error) {
    console.error("Reason:", error?.name || "Unknown error");
    stopStartup("the feature indexes could not be initialized.");

    // The database is already connected here, so close it to let the process exit.
    const { default: mongoose } = await import("mongoose");
    await mongoose.disconnect().catch(() => {});
    return;
  }

  const { isProduction, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET } = await import("./src/config/env.js");
  if (STRIPE_SECRET_KEY && (!isProduction || STRIPE_WEBHOOK_SECRET)) {
    const { startRefundWorker } = await import("./src/modules/payments/refund.service.js");
    startRefundWorker();
  }

  app.listen(PORT, () => {
    console.log(`KrishiHaat API listening on port ${PORT}`);
    console.log(`API running at http://localhost:${PORT}`);
  });
}

startServer();
