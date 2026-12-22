import mongoose from "mongoose";
import { isDatabaseConnected } from "../../config/database.js";
import User from "../users/user.model.js";
import Batch from "../batches/batch.model.js";
import Order from "../orders/order.model.js";
import Payment from "../payments/payment.model.js";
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

// PATCH /admin/users/:id/verify and /unverify
// Returns only the safe fields used by GET /admin/users.
export async function setUserVerificationById(id, isVerified) {
  const action = isVerified ? "verify" : "unverify";
  const operator = await updateOperatorVerification(id, isVerified, action);
  return toSafeUser(operator);
}

function statusFilter(status, allowed) {
  if (!isDatabaseConnected()) throw new AppError(503, "Database is not connected yet.");
  if (status === undefined || status === "") return {};
  if (!allowed.includes(status)) {
    throw new AppError(400, `Status must be one of: ${allowed.join(", ")}.`);
  }
  return { status };
}

async function getValidRevenue() {
  const [result] = await Payment.aggregate([
    { $match: { status: "VALID" } },
    { $group: { _id: null, total: { $sum: "$amount" } } },
  ]);
  return result?.total ?? 0;
}

export async function getAdminStats() {
  if (!isDatabaseConnected()) throw new AppError(503, "Database is not connected yet.");
  const now = new Date();
  const months = Array.from({ length: 6 }, (_, index) =>
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + index, 1)),
  );
  const [users, batches, revenue, orders] = await Promise.all([
    User.aggregate([{ $group: {
      _id: null,
      totalUsers: { $sum: 1 },
      totalOperators: { $sum: { $cond: [{ $eq: ["$role", "operator"] }, 1, 0] } },
      pendingOperators: { $sum: { $cond: [
        { $and: [{ $eq: ["$role", "operator"] }, { $ne: [{ $ifNull: ["$isVerified", false] }, true] }] },
        1, 0,
      ] } },
    } }]),
    Batch.aggregate([{ $count: "total" }]),
    getValidRevenue(),
    Order.aggregate([
      { $match: { createdAt: { $gte: months[0], $lte: now } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$createdAt", timezone: "UTC" } }, count: { $sum: 1 } } },
    ]),
  ]);
  const counts = new Map(orders.map((order) => [order._id, order.count]));
  return {
    totalUsers: users[0]?.totalUsers ?? 0,
    totalOperators: users[0]?.totalOperators ?? 0,
    pendingOperators: users[0]?.pendingOperators ?? 0,
    totalBatches: batches[0]?.total ?? 0,
    totalRevenue: revenue,
    ordersByMonth: months.map((date) => {
      const month = date.toISOString().slice(0, 7);
      return { month, count: counts.get(month) ?? 0 };
    }),
  };
}

export async function getAdminBatches(status) {
  const filter = statusFilter(status, ["open", "dispatched", "delivered", "cancelled"]);
  return Batch.aggregate([
    { $match: filter },
    { $sort: { createdAt: -1, _id: -1 } },
    { $project: {
      title: 1, operatorName: 1, operatorEmail: 1, cropName: 1, harvestDate: 1,
      totalKg: 1, status: 1, soldKg: { $subtract: ["$totalKg", "$availableKg"] },
    } },
  ]);
}

export async function getAdminPayments(status) {
  const allowed = ["VALID", "FAILED", "CANCELLED"];
  const filter = statusFilter(status, allowed);
  const [payments, totalValidRevenue] = await Promise.all([
    Payment.find(filter.status ? filter : { status: { $in: allowed } })
      .select("tranId buyerEmail operatorEmail cropName amount currency cardType status createdAt")
      .sort({ createdAt: -1, _id: -1 }).lean(),
    getValidRevenue(),
  ]);
  return { payments, totalValidRevenue };
}
