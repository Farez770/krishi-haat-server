import mongoose from "mongoose";
import { CROP_CATEGORIES } from "../crops/crop.model.js";

// Final harvest batch schema from the assignment specification.
// A batch is created by an operator from an active crop. cropName and
// category are saved as snapshots of the crop at creation time.
const batchSchema = new mongoose.Schema(
  {
    // Live reference to the master crop.
    cropId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Crop",
      required: true,
    },
    // Snapshots copied from the crop (cropName, category).
    cropName: { type: String, required: true, trim: true },
    category: {
      type: String,
      required: true,
      enum: CROP_CATEGORIES,
    },
    title: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    image: { type: String, required: true, trim: true },
    district: { type: String, required: true, trim: true },
    harvestDate: { type: Date, required: true },
    totalKg: {
      type: Number,
      required: true,
      validate: {
        validator: (value) => Number.isFinite(value) && value > 0,
        message: "Total kg must be greater than zero.",
      },
    },
    // Starts equal to totalKg and decreases after validated payments.
    availableKg: {
      type: Number,
      required: true,
      min: [0, "Available kg cannot be negative."],
      validate: {
        validator(value) {
          return (
            Number.isFinite(value) &&
            this.totalKg !== undefined &&
            value <= this.totalKg
          );
        },
        message: "Available kg cannot be greater than total kg.",
      },
    },
    // Coordinates order creation with deletion without reserving stock.
    orderRevision: { type: Number, select: false },
    pricePerKg: {
      type: Number,
      required: true,
      validate: {
        validator: (value) => Number.isFinite(value) && value > 0,
        message: "Price per kg must be greater than zero.",
      },
    },
    minOrderKg: {
      type: Number,
      required: true,
      validate: [
        {
          validator: (value) => Number.isFinite(value) && value > 0,
          message: "Minimum order kg must be greater than zero.",
        },
        {
          validator(value) {
            return (
              this.totalKg !== undefined && value <= this.totalKg
            );
          },
          message: "Minimum order kg cannot be greater than total kg.",
        },
      ],
    },
    deliveryCharge: {
      type: Number,
      required: true,
      min: [0, "Delivery charge cannot be negative."],
    },
    status: {
      type: String,
      enum: ["open", "dispatched", "delivered", "cancelled"],
      default: "open",
    },
    // Operator identity is copied from the fresh logged-in user.
    operatorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    operatorName: { type: String, required: true },
    operatorEmail: { type: String, required: true, trim: true },
    farmName: { type: String, required: true },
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
