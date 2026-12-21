import mongoose from "mongoose";
import { isDatabaseConnected } from "../../config/database.js";
import User from "../users/user.model.js";
import { AppError } from "../../utils/AppError.js";

const USER_ROLES = ["user", "operator", "admin"];

// Pick only safe fields for admin responses.
// This keeps private/sensitive fields (like address) out of the response.
function toSafeUser(user) {
  return {
    _id: user._id.toString(),
    name: user.name ?? null,
    email: user.email ?? null,
    image: user.image ?? null,
    // Legacy user documents may not have a role field yet; treat them as "user".
    role: user.role || "user",
    district: user.district ?? null,
    phone: user.phone ?? null,
    farmName: user.farmName ?? null,
    // Missing isVerified means the account is not verified.
    isVerified: Boolean(user.isVerified),
    createdAt: user.createdAt ?? null,
  };
}

// GET /admin/users
// role is optional: "user", "operator", or "admin".
export async function getAllUsers(role) {
  if (!isDatabaseConnected()) {
    throw new AppError(503, "Database is not connected yet.");
  }

  // Missing or empty role means "all users".
  const roleFilter = role === undefined || role === "" ? "" : role;

  if (roleFilter && !USER_ROLES.includes(roleFilter)) {
    throw new AppError(
      400,
      "Role filter must be one of: user, operator, admin.",
    );
  }

  let filter = {};

  if (roleFilter === "user") {
    // Older users have no role field. They count as "user" in the filter too.
    filter = {
      $or: [
        { role: "user" },
        { role: { $exists: false } },
        { role: null },
        { role: "" },
      ],
    };
  } else if (roleFilter) {
    filter = { role: roleFilter };
  }

  try {
    const users = await User.find(filter)
      .select(
        "name email image role phone district farmName isVerified createdAt",
      )
      .sort({ createdAt: -1 })
      .lean();

    return users.map(toSafeUser);
  } catch (error) {
    console.error("Could not load users:", error.name);
    throw new AppError(500, "Could not load users.");
  }
}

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

// Shared helper for verify and unverify.
// Only operator accounts can be changed, and only isVerified is updated.
async function updateOperatorVerification(id, isVerified, action) {
  if (!isDatabaseConnected()) {
    throw new AppError(503, "Database is not connected yet.");
  }

  if (!mongoose.isValidObjectId(id)) {
    throw new AppError(400, "Invalid operator id.");
  }

  try {
    const operator = await User.findOneAndUpdate(
      { _id: id, role: "operator" },
      { $set: { isVerified } },
      { new: true },
    ).lean();

    if (!operator) {
      throw new AppError(404, "Operator not found.");
    }

    return operator;
  } catch (error) {
    // 404 is an expected error, so send it back unchanged.
    if (error instanceof AppError) throw error;

    console.error(`Could not ${action} the operator:`, error.name);
    throw new AppError(500, `Could not ${action} the operator.`);
  }
}

// PATCH /admin/operators/:id/verify (existing endpoint)
// Returns the same operator document shape as before for frontend compatibility.
export async function verifyOperatorById(id) {
  const operator = await updateOperatorVerification(id, true, "verify");
  return { ...operator, _id: operator._id.toString() };
}

// PATCH /admin/users/:id/verify and /unverify
// Returns only the safe fields used by GET /admin/users.
export async function setUserVerificationById(id, isVerified) {
  const action = isVerified ? "verify" : "unverify";
  const operator = await updateOperatorVerification(id, isVerified, action);
  return toSafeUser(operator);
}
