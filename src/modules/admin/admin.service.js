import mongoose from "mongoose";
import { isDatabaseConnected } from "../../config/database.js";
import User from "../users/user.model.js";
import { AppError } from "../../utils/AppError.js";

// Return operators where isVerified is not true yet.
export async function getPendingOperators() {
  if (!isDatabaseConnected()) {
    throw new AppError(503, "Database is not connected yet.");
  }

  try {
    const operators = await User.find({
      role: "operator",
      isVerified: { $ne: true },
    })
      .select("name email phone district farmName createdAt")
      .sort({ createdAt: 1 })
      .lean();

    // Convert ObjectId to string so the JSON response stays the same.
    return operators.map((operator) => ({
      ...operator,
      _id: operator._id.toString(),
    }));
  } catch (error) {
    console.error("Could not load pending operators:", error.name);
    throw new AppError(500, "Could not load pending operators.");
  }
}

// Set isVerified to true for one operator account.
export async function verifyOperatorById(id) {
  if (!isDatabaseConnected()) {
    throw new AppError(503, "Database is not connected yet.");
  }

  if (!mongoose.isValidObjectId(id)) {
    throw new AppError(400, "Invalid operator id.");
  }

  try {
    const operator = await User.findOneAndUpdate(
      { _id: id, role: "operator" },
      { $set: { isVerified: true, updatedAt: new Date() } },
      { new: true },
    ).lean();

    if (!operator) {
      throw new AppError(404, "Operator not found.");
    }

    return { ...operator, _id: operator._id.toString() };
  } catch (error) {
    // 404 is an expected error, so send it back unchanged.
    if (error instanceof AppError) throw error;

    console.error("Could not verify the operator:", error.name);
    throw new AppError(500, "Could not verify the operator.");
  }
}
