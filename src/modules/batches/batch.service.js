import mongoose from "mongoose";
import { isDatabaseConnected } from "../../config/database.js";
import Crop from "../crops/crop.model.js";
import Batch from "./batch.model.js";
import { AppError } from "../../utils/AppError.js";

// All 64 districts of Bangladesh.
// Keep in sync with the client's src/lib/districts.ts.
const DISTRICTS = [
  "Bagerhat",
  "Bandarban",
  "Barguna",
  "Barishal",
  "Bhola",
  "Bogura",
  "Brahmanbaria",
  "Chandpur",
  "Chapainawabganj",
  "Chattogram",
  "Chuadanga",
  "Cox's Bazar",
  "Cumilla",
  "Dhaka",
  "Dinajpur",
  "Faridpur",
  "Feni",
  "Gaibandha",
  "Gazipur",
  "Gopalganj",
  "Habiganj",
  "Jamalpur",
  "Jashore",
  "Jhalokati",
  "Jhenaidah",
  "Joypurhat",
  "Khagrachhari",
  "Khulna",
  "Kishoreganj",
  "Kurigram",
  "Kushtia",
  "Lakshmipur",
  "Lalmonirhat",
  "Madaripur",
  "Magura",
  "Manikganj",
  "Meherpur",
  "Moulvibazar",
  "Munshiganj",
  "Mymensingh",
  "Naogaon",
  "Narail",
  "Narayanganj",
  "Narsingdi",
  "Natore",
  "Netrakona",
  "Nilphamari",
  "Noakhali",
  "Pabna",
  "Panchagarh",
  "Patuakhali",
  "Pirojpur",
  "Rajbari",
  "Rajshahi",
  "Rangamati",
  "Rangpur",
  "Satkhira",
  "Shariatpur",
  "Sherpur",
  "Sirajganj",
  "Sunamganj",
  "Sylhet",
  "Tangail",
  "Thakurgaon",
];

// Accept only absolute http(s) image URLs (same rule as crop images).
function isValidImageUrl(value) {
  if (!value || /\s/.test(value) || /[<>]/.test(value)) {
    return false;
  }

  try {
    const parsed = new URL(value);
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      Boolean(parsed.hostname)
    );
  } catch {
    return false;
  }
}

// Body must be a JSON object. Arrays and other values are treated as empty.
function getInputObject(body) {
  return body && typeof body === "object" && !Array.isArray(body) ? body : {};
}

function parseRequiredText(value, message) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) {
    throw new AppError(400, message);
  }
  return text;
}

function parseImage(value) {
  const image = typeof value === "string" ? value.trim() : "";
  if (!isValidImageUrl(image)) {
    throw new AppError(
      400,
      "Please provide a valid batch image URL starting with http:// or https://.",
    );
  }
  return image;
}

function parseDistrict(value) {
  const district = typeof value === "string" ? value.trim() : "";
  if (!DISTRICTS.includes(district)) {
    throw new AppError(400, "Please select a valid district.");
  }
  return district;
}

function parseHarvestDate(value) {
  const harvestDate = value ? new Date(value) : null;

  if (
    !(harvestDate instanceof Date) ||
    Number.isNaN(harvestDate.getTime())
  ) {
    throw new AppError(400, "Please provide a valid harvest date.");
  }

  if (harvestDate.getTime() <= Date.now()) {
    throw new AppError(400, "Harvest date must be in the future.");
  }

  return harvestDate;
}

function parsePositiveNumber(value, message) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new AppError(400, message);
  }
  return value;
}

function parseDeliveryCharge(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new AppError(400, "Please provide a valid delivery charge.");
  }
  if (value < 0) {
    throw new AppError(400, "Delivery charge cannot be negative.");
  }
  return value;
}

// Return consistent string ids and no Mongoose internals.
function toPublicBatch(batch) {
  return {
    ...batch,
    _id: batch._id.toString(),
    cropId: batch.cropId.toString(),
    operatorId: batch.operatorId.toString(),
  };
}

// Create a harvest batch for the logged-in operator.
// The controller passes req.user (loaded fresh from MongoDB by verifyToken).
export async function createBatch(user, body = {}) {
  if (!isDatabaseConnected()) {
    throw new AppError(503, "Database is not connected yet.");
  }

  const input = getInputObject(body);

  const cropId =
    typeof input.cropId === "string" ? input.cropId.trim() : "";
  if (!mongoose.isValidObjectId(cropId)) {
    throw new AppError(400, "Invalid crop id.");
  }

  const title = parseRequiredText(input.title, "Please provide a batch title.");
  const description = parseRequiredText(
    input.description,
    "Please provide a batch description.",
  );
  const image = parseImage(input.image);
  const district = parseDistrict(input.district);
  const harvestDate = parseHarvestDate(input.harvestDate);

  const totalKg = parsePositiveNumber(
    input.totalKg,
    "Total kg must be a number greater than zero.",
  );
  const pricePerKg = parsePositiveNumber(
    input.pricePerKg,
    "Price per kg must be a number greater than zero.",
  );
  const minOrderKg = parsePositiveNumber(
    input.minOrderKg,
    "Minimum order kg must be a number greater than zero.",
  );
  if (minOrderKg > totalKg) {
    throw new AppError(
      400,
      "Minimum order kg cannot be greater than total kg.",
    );
  }
  const deliveryCharge = parseDeliveryCharge(input.deliveryCharge);

  try {
    // The batch must come from a real, active crop.
    const crop = await Crop.findById(cropId).lean();

    if (!crop) {
      throw new AppError(404, "Crop not found.");
    }

    if (!crop.isActive) {
      throw new AppError(
        400,
        "This crop is inactive and cannot be used for new harvest batches.",
      );
    }

    const batchData = {
      // Link to the crop and keep name/category as snapshots.
      cropId: crop._id,
      cropName: crop.name,
      category: crop.category,
      title,
      description,
      image,
      district,
      harvestDate,
      totalKg,
      // Stock starts equal to totalKg; only the server sets it.
      availableKg: totalKg,
      pricePerKg,
      minOrderKg,
      deliveryCharge,
      status: "open",
      // Operator identity comes from the fresh logged-in user.
      operatorId: user.id,
      operatorName: user.name,
      operatorEmail: user.email,
      farmName: user.farmName,
      createdAt: new Date(),
    };

    // Batch.create runs the Mongoose schema validation before inserting.
    const createdBatch = await Batch.create(batchData);

    return toPublicBatch(createdBatch.toObject());
  } catch (error) {
    // Expected 400/404 errors are sent back unchanged.
    if (error instanceof AppError) throw error;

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

// List all batches owned by one operator, newest createdAt first.
// The controller passes req.user.id (loaded fresh from MongoDB by verifyToken).
export async function getBatchesByOperator(operatorId) {
  if (!isDatabaseConnected()) {
    throw new AppError(503, "Database is not connected yet.");
  }

  if (!mongoose.isValidObjectId(operatorId)) {
    throw new AppError(400, "Invalid operator id.");
  }

  try {
    const batches = await Batch.find({ operatorId })
      .sort({ createdAt: -1 })
      .lean();

    return batches.map(toPublicBatch);
  } catch (error) {
    console.error("Could not load operator batches:", error.name);
    throw new AppError(500, "Could not load your harvest batches.");
  }
}
