import { getDb } from "../../config/database.js";
import { AppError } from "../../utils/AppError.js";

// Create a harvest batch for the logged-in operator.
// The controller passes req.user (loaded fresh from MongoDB by verifyToken).
export async function createBatch(user, body = {}) {
  const db = getDb();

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

  const batch = {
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
    const result = await db.collection("batches").insertOne(batch);
    return { ...batch, _id: result.insertedId.toString() };
  } catch (error) {
    console.dir(error);
    throw new AppError(500, "Could not create the harvest batch.");
  }
}
