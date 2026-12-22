import mongoose from "mongoose";
import { MONGODB_URL } from "./env.js";
import { AppError } from "../utils/AppError.js";

// The existing KrishiHaat database. Do not create a new database name here.
const DATABASE_NAME = "krishi-haat-DB";

let initialization;
let indexesReady = false;

function logMongoFailure(stage, error) {
  const serverError = error?.reason?.servers?.values?.().next().value?.error;
  const code = error?.code ?? error?.cause?.code ?? serverError?.code ?? serverError?.cause?.code;
  // Driver messages and topology objects can contain connection details.
  console.error("MongoDB initialization failed", {
    stage,
    type: typeof error?.name === "string" && /^[A-Za-z]{1,50}$/.test(error.name) ? error.name : "Error",
    code: Number.isInteger(code) || typeof code === "string" && /^[A-Z][A-Z_0-9]{1,40}$/.test(code) ? code : undefined,
  });
}

async function initializeMongoDB() {
  let stage = "connect";
  try {
    if (!isDatabaseConnected()) {
      await mongoose.connect(MONGODB_URL, {
        dbName: DATABASE_NAME,
        autoIndex: false,
        serverSelectionTimeoutMS: 10_000,
      });
      console.log("You successfully connected to MongoDB!");
    }

    if (!indexesReady) {
      stage = "indexes";
      const { ensureCropIndexes } = await import("../modules/crops/crop.model.js");
      const { ensureOrderIndexes } = await import("../modules/orders/order.model.js");
      const { ensurePaymentIndexes } = await import("../modules/payments/payment.model.js");
      await ensureCropIndexes();
      await ensureOrderIndexes();
      await ensurePaymentIndexes();
      indexesReady = true;
    }

    return mongoose.connection.db;
  } catch (error) {
    logMongoFailure(stage, error);
    throw new AppError(503, "Database is not connected yet.");
  }
}

export async function connectToMongoDB() {
  if (isDatabaseConnected() && indexesReady) return mongoose.connection.db;

  // Concurrent cold requests share this initialization within the function instance.
  initialization ??= initializeMongoDB().finally(() => { initialization = undefined; });
  return initialization;
}

export async function requireMongoDB(req, res, next) {
  await connectToMongoDB();
  next();
}

// readyState 1 means Mongoose is connected and ready to run queries.
export function isDatabaseConnected() {
  return mongoose.connection.readyState === 1;
}
