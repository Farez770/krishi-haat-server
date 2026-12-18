import mongoose from "mongoose";

// This schema matches the currently implemented batch documents.
// The final assignment batch schema (crops, availableKg, etc.) will be
// introduced later after Admin Crop Management is implemented.
const batchSchema = new mongoose.Schema(
  {
    cropName: { type: String, required: true, trim: true },
    category: { type: String, required: true, trim: true },
    quantity: {
      type: Number,
      required: true,
      validate: {
        validator: (value) => Number.isFinite(value) && value > 0,
        message: "Quantity must be greater than zero.",
      },
    },
    unit: { type: String, required: true, trim: true },
    price: {
      type: Number,
      required: true,
      validate: {
        validator: (value) => Number.isFinite(value) && value > 0,
        message: "Price must be greater than zero.",
      },
    },
    harvestDate: { type: Date, required: true },
    // Existing batches store operatorId as a string, not an ObjectId ref.
    operatorId: { type: String, required: true },
    operatorName: { type: String, required: true },
    farmName: { type: String, required: true },
    district: { type: String, required: true },
    status: {
      type: String,
      enum: ["open", "dispatched", "delivered", "cancelled"],
      default: "open",
    },
    createdAt: { type: Date, default: Date.now },
  },
  {
    // Use the existing collection name exactly.
    collection: "batches",
    // Existing documents do not contain Mongoose's "__v" field.
    versionKey: false,
    autoIndex: false,
  },
);

// Reuse the compiled model if this file is imported more than once.
const Batch = mongoose.models.Batch || mongoose.model("Batch", batchSchema);

export default Batch;
