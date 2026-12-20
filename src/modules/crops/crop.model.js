import mongoose from "mongoose";
import { isDatabaseConnected } from "../../config/database.js";

// The six crop categories used across the platform.
// Keep this list in sync with the client's src/lib/crop-categories.ts.
export const CROP_CATEGORIES = [
  "Fruit",
  "Vegetable",
  "Rice & Grain",
  "Fish",
  "Honey & Dairy",
  "Spice",
];

// Master list of crops that harvest batches are created from.
// Uses the exact collection name "crops" and Mongoose's automatic ObjectIds.
const cropSchema = new mongoose.Schema(
  {
    // unique: true declares the database unique index on name. Because
    // autoIndex is off (see below), the index is created explicitly with
    // ensureCropIndexes().
    name: { type: String, required: true, unique: true, trim: true },
    category: {
      type: String,
      required: true,
      enum: CROP_CATEGORIES,
    },
    image: { type: String, required: true },
    season: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    isActive: { type: Boolean, default: true },
    createdAt: { type: Date, default: Date.now },
  },
  {
    // Use the assignment's exact collection name.
    collection: "crops",
    // New documents do not need Mongoose's "__v" field.
    versionKey: false,
    // Follow the shared database configuration: never create indexes
    // automatically on startup. The schema still declares its indexes so
    // Mongoose knows about them and so they can be created safely on demand.
    autoIndex: false,
  },
);

// Reuse the compiled model if this file is imported more than once.
const Crop = mongoose.models.Crop || mongoose.model("Crop", cropSchema);

// Safely initialize the crops collection indexes.
//
// Why this helper exists:
// - The shared connection (src/config/database.js) and this schema both set
//   autoIndex: false, so Mongoose will NOT create the unique index on startup
//   and will not touch any other collection.
// - Once the database is connected, a deployment step or one-off migration
//   script can call ensureCropIndexes() once. It uses createIndex(), which is
//   idempotent: calling it again when the identical index already exists is a
//   no-op, and unlike syncIndexes() it never drops other indexes.
// - If the collection already contains duplicate names, MongoDB refuses to
//   build the unique index and this promise rejects; remove duplicates first.
// - After the index exists, inserting or renaming to a duplicate name fails
//   with MongoDB error code 11000 (duplicate key). Services must catch that
//   error and return a friendly validation / conflict message.
export async function ensureCropIndexes() {
  if (!isDatabaseConnected()) {
    throw new Error("Database is not connected yet.");
  }

  // Matches the schema definition: ascending unique index on "name".
  await Crop.collection.createIndex({ name: 1 }, { unique: true });
}

export { cropSchema };
export default Crop;
