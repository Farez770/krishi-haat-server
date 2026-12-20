import mongoose from "mongoose";
import { isDatabaseConnected } from "../../config/database.js";
import Crop, { CROP_CATEGORIES } from "./crop.model.js";
import Batch from "../batches/batch.model.js";
import { AppError } from "../../utils/AppError.js";

const DUPLICATE_CROP_NAME_MESSAGE = "A crop with this name already exists.";
const CROP_NOT_FOUND_MESSAGE = "Crop not found.";
const INVALID_CROP_ID_MESSAGE = "Invalid crop id.";
const ALLOWED_UPDATE_FIELDS = [
  "name",
  "category",
  "image",
  "season",
  "description",
  "isActive",
];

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

// Body must be a JSON object. Arrays and other values are treated as empty.
function getInputObject(body) {
  return body && typeof body === "object" && !Array.isArray(body) ? body : {};
}

// Field validators shared by crop creation and crop updates.
function parseName(value) {
  const name = typeof value === "string" ? value.trim() : "";
  if (!name) {
    throw new AppError(400, "Please provide a crop name.");
  }
  return name;
}

function parseCategory(value) {
  const category = typeof value === "string" ? value.trim() : "";
  if (!CROP_CATEGORIES.includes(category)) {
    throw new AppError(
      400,
      `Category must be one of: ${CROP_CATEGORIES.join(", ")}.`,
    );
  }
  return category;
}

function parseImage(value) {
  const image = typeof value === "string" ? value.trim() : "";
  if (!isValidImageUrl(image)) {
    throw new AppError(
      400,
      "Please provide a valid crop image URL starting with http:// or https://.",
    );
  }
  return image;
}

function parseSeason(value) {
  const season = typeof value === "string" ? value.trim() : "";
  if (!season) {
    throw new AppError(400, "Please provide the crop season.");
  }
  return season;
}

function parseDescription(value) {
  const description = typeof value === "string" ? value.trim() : "";
  if (!description) {
    throw new AppError(400, "Please provide a crop description.");
  }
  return description;
}

function parseIsActive(value) {
  if (typeof value !== "boolean") {
    throw new AppError(400, "isActive must be true or false.");
  }
  return value;
}

// Create a crop (Admin only). New crops are active by default.
export async function createCrop(body = {}) {
  if (!isDatabaseConnected()) {
    throw new AppError(503, "Database is not connected yet.");
  }

  const input = getInputObject(body);
  const name = parseName(input.name);
  const category = parseCategory(input.category);
  const image = parseImage(input.image);
  const season = parseSeason(input.season);
  const description = parseDescription(input.description);
  const isActive =
    input.isActive === undefined ? true : parseIsActive(input.isActive);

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

// Return only active crops (public list and verified operators/admins),
// sorted by name.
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

// Update one crop (Admin only). Also used to activate or deactivate a crop
// through the isActive field.
export async function updateCropById(cropId, body = {}) {
  if (!isDatabaseConnected()) {
    throw new AppError(503, "Database is not connected yet.");
  }

  if (!mongoose.isValidObjectId(cropId)) {
    throw new AppError(400, INVALID_CROP_ID_MESSAGE);
  }

  const input = getInputObject(body);
  const providedFields = Object.keys(input);
  const unknownFields = providedFields.filter(
    (field) => !ALLOWED_UPDATE_FIELDS.includes(field),
  );

  if (unknownFields.length > 0) {
    throw new AppError(
      400,
      "Only name, category, image, season, description, and isActive can be updated.",
    );
  }

  if (providedFields.length === 0) {
    throw new AppError(400, "Please provide at least one field to update.");
  }

  const updates = {};

  if ("name" in input) updates.name = parseName(input.name);
  if ("category" in input) updates.category = parseCategory(input.category);
  if ("image" in input) updates.image = parseImage(input.image);
  if ("season" in input) updates.season = parseSeason(input.season);
  if ("description" in input) {
    updates.description = parseDescription(input.description);
  }
  if ("isActive" in input) updates.isActive = parseIsActive(input.isActive);

  try {
    const crop = await Crop.findById(cropId).lean();

    if (!crop) {
      throw new AppError(404, CROP_NOT_FOUND_MESSAGE);
    }

    const isRenaming =
      updates.name !== undefined && updates.name !== crop.name;

    // Friendly duplicate check before saving. The unique index on name is the
    // final guard, so a race still fails with code 11000 below.
    if (isRenaming) {
      const duplicate = await Crop.findOne({
        name: updates.name,
        _id: { $ne: crop._id },
      }).lean();

      if (duplicate) {
        throw new AppError(409, DUPLICATE_CROP_NAME_MESSAGE);
      }
    }

    const updatedCrop = await Crop.findByIdAndUpdate(
      cropId,
      { $set: updates },
      { new: true, runValidators: true },
    ).lean();

    if (!updatedCrop) {
      throw new AppError(404, CROP_NOT_FOUND_MESSAGE);
    }

    // Legacy batches only store the crop name (no cropId). When a crop is
    // renamed, update those legacy batch references so they still point to
    // this crop and deletion protection keeps working.
    if (isRenaming) {
      await Batch.updateMany(
        { cropName: crop.name, cropId: { $exists: false } },
        { $set: { cropName: updatedCrop.name } },
      );
    }

    return toPublicCrop(updatedCrop);
  } catch (error) {
    if (error instanceof AppError) throw error;

    if (error?.code === 11000) {
      throw new AppError(409, DUPLICATE_CROP_NAME_MESSAGE);
    }

    if (
      error instanceof mongoose.Error.ValidationError ||
      error instanceof mongoose.Error.CastError
    ) {
      throw new AppError(400, "Please provide valid crop information.");
    }

    console.error("Could not update the crop:", error?.name);
    throw new AppError(500, "Could not update the crop.");
  }
}

// Delete one crop (Admin only) when no batch uses it.
export async function deleteCropById(cropId) {
  if (!isDatabaseConnected()) {
    throw new AppError(503, "Database is not connected yet.");
  }

  if (!mongoose.isValidObjectId(cropId)) {
    throw new AppError(400, INVALID_CROP_ID_MESSAGE);
  }

  try {
    const crop = await Crop.findById(cropId).lean();

    if (!crop) {
      throw new AppError(404, CROP_NOT_FOUND_MESSAGE);
    }

    // A batch can reference a crop by cropId (new batches) or by cropName
    // (legacy batches). Either kind of reference blocks deletion.
    const usedByBatch = await Batch.exists({
      $or: [
        { cropId: crop._id },
        { cropId: crop._id.toString() },
        { cropName: crop.name },
      ],
    });

    if (usedByBatch) {
      throw new AppError(
        409,
        "This crop cannot be deleted because one or more batches are using it.",
      );
    }

    const deletedCrop = await Crop.findByIdAndDelete(cropId);

    if (!deletedCrop) {
      throw new AppError(404, CROP_NOT_FOUND_MESSAGE);
    }
  } catch (error) {
    if (error instanceof AppError) throw error;

    console.error("Could not delete the crop:", error?.name);
    throw new AppError(500, "Could not delete the crop.");
  }
}
