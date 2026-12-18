import mongoose from "mongoose";
import { isDatabaseConnected } from "../../config/database.js";
import Batch from "./batch.model.js";
import { AppError } from "../../utils/AppError.js";

// Create a harvest batch for the logged-in operator.
// The controller passes req.user (loaded fresh from MongoDB by verifyToken).
export async function createBatch(user, body = {}) {
  if (!isDatabaseConnected()) {
    throw new AppError(503, "Database is not connected yet.");
  }

  const cropName = String(body.cropName || "").trim();
  const category = String(body.category || "").trim();
  const unit = String(body.unit || "").trim();
  const quantity = Number(body.quantity);
  const price = Number(body.price);
  const harvestDate = body.harvestDate ? new Date(body.harvestDate) : null;

  const isValidDate =
    harvestDate instanceof Date && !Number.isNaN(harvestDate.getTime());

  if (
    !cropName ||
    !category ||
    !unit ||
    !Number.isFinite(quantity) ||
    quantity <= 0 ||
    !Number.isFinite(price) ||
    price <= 0 ||
    !isValidDate
  ) {
    throw new AppError(400, "Please provide valid batch information.");
  }

  const batchData = {
    cropName,
    category,
    quantity,
    unit,
    price,
    harvestDate,
    operatorId: user.id,
    operatorName: user.name,
    farmName: user.farmName,
    district: user.district,
    status: "open",
    createdAt: new Date(),
  };

  try {
    // Batch.create runs the Mongoose schema validation before inserting.
    const createdBatch = await Batch.create(batchData);
    const batch = createdBatch.toObject();

    return { ...batch, _id: batch._id.toString() };
  } catch (error) {
    // Keep the existing 400 message for invalid batch data.
    if (
      error instanceof mongoose.Error.ValidationError ||
      error instanceof mongoose.Error.CastError
    ) {
      throw new AppError(400, "Please provide valid batch information.");
    }

    console.error("Could not create the harvest batch:", error.name);
    throw new AppError(500, "Could not create the harvest batch.");
  }
}
