import mongoose from "mongoose";

// BetterAuth stores its users in the existing collection named "user".
// The explicit collection name prevents Mongoose from creating "users".
// autoIndex is off because BetterAuth already owns this collection's indexes
// (including the unique email index).
const userSchema = new mongoose.Schema(
  {
    name: { type: String },
    email: { type: String },
    image: { type: String },
    emailVerified: { type: Boolean },
    role: {
      type: String,
      enum: ["user", "operator", "admin"],
      default: "user",
    },
    phone: { type: String },
    district: { type: String },
    address: { type: String },
    farmName: { type: String },
    isVerified: { type: Boolean, default: false },
    createdAt: { type: Date },
    updatedAt: { type: Date },
  },
  {
    // Do not rename or duplicate the BetterAuth-owned collection.
    collection: "user",
    // Existing BetterAuth documents do not contain Mongoose's "__v" field.
    versionKey: false,
    autoIndex: false,
  },
);

// Reuse the compiled model if this file is imported more than once.
const User = mongoose.models.User || mongoose.model("User", userSchema);

export default User;
