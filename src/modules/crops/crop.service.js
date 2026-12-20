import mongoose from "mongoose";
import { isDatabaseConnected } from "../../config/database.js";
import Crop, { CROP_CATEGORIES } from "./crop.model.js";
import { AppError } from "../../utils/AppError.js";

const DUPLICATE_CROP_NAME_MESSAGE = "A crop with this name already exists.";

// Accept only absolute http(s) image URLs.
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

function toPublicCrop(crop) {
  return { ...crop, _id: crop._id.toString() };
}

// Create a crop (Admin only). New crops are active by default.
export async function createCrop(body = {}) {
  if (!isDatabaseConnected()) {
    throw new AppError(503, "Database is not connected yet.");
  }

  const input =
    body && typeof body === "object" && !Array.isArray(body) ? body : {};
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const category =
    typeof input.category === "string" ? input.category.trim() : "";
  const image = typeof input.image === "string" ? input.image.trim() : "";
  const season = typeof input.season === "string" ? input.season.trim() : "";
  const description =
    typeof input.description === "string" ? input.description.trim() : "";

  if (!name) {
    throw new AppError(400, "Please provide a crop name.");
  }

  if (!CROP_CATEGORIES.includes(category)) {
    throw new AppError(
      400,
      `Category must be one of: ${CROP_CATEGORIES.join(", ")}.`,
    );
  }

  if (!isValidImageUrl(image)) {
    throw new AppError(
      400,
      "Please provide a valid crop image URL starting with http:// or https://.",
    );
  }

  if (!season) {
    throw new AppError(400, "Please provide the crop season.");
  }

  if (!description) {
    throw new AppError(400, "Please provide a crop description.");
  }

  let isActive = true;

  if (input.isActive !== undefined) {
    if (typeof input.isActive !== "boolean") {
      throw new AppError(400, "isActive must be true or false.");
    }
    isActive = input.isActive;
  }

  try {
    // Friendly duplicate check before insert. The unique index on name is the
    // final guard, so a race still fails with code 11000 below.
    const existing = await Crop.findOne({ name }).lean();

    if (existing) {
      throw new AppError(409, DUPLICATE_CROP_NAME_MESSAGE);
    }

    const createdCrop = await Crop.create({
      name,
      category,
      image,
      season,
      description,
      isActive,
    });

    return toPublicCrop(createdCrop.toObject());
  } catch (error) {
    if (error instanceof AppError) throw error;

    // Duplicate key from the unique index on "name".
    if (error?.code === 11000) {
      throw new AppError(409, DUPLICATE_CROP_NAME_MESSAGE);
    }

    if (
      error instanceof mongoose.Error.ValidationError ||
      error instanceof mongoose.Error.CastError
    ) {
      throw new AppError(400, "Please provide valid crop information.");
    }

    console.error("Could not create the crop:", error?.name);
    throw new AppError(500, "Could not create the crop.");
  }
}

// Return every crop (Admin only), sorted by name.
export async function getAllCrops() {
  if (!isDatabaseConnected()) {
    throw new AppError(503, "Database is not connected yet.");
  }

  try {
    const crops = await Crop.find({}).sort({ name: 1 }).lean();
    return crops.map(toPublicCrop);
  } catch (error) {
    console.error("Could not load crops:", error?.name);
    throw new AppError(500, "Could not load crops.");
  }
}

// Return only active crops (verified operators and admins), sorted by name.
export async function getActiveCrops() {
  if (!isDatabaseConnected()) {
    throw new AppError(503, "Database is not connected yet.");
  }

  try {
    const crops = await Crop.find({ isActive: true }).sort({ name: 1 }).lean();
    return crops.map(toPublicCrop);
  } catch (error) {
    console.error("Could not load active crops:", error?.name);
    throw new AppError(500, "Could not load active crops.");
  }
}
