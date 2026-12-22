import mongoose from "mongoose";
import { isDatabaseConnected } from "../../config/database.js";
import Crop, { CROP_CATEGORIES } from "../crops/crop.model.js";
import Order from "../orders/order.model.js";
import Payment from "../payments/payment.model.js";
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

export function parseDistrict(value) {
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

// Fields an operator is allowed to edit on an open batch.
// Crop reference, operator identity, status, stock, and createdAt stay server-controlled.
const EDITABLE_BATCH_FIELDS = [
  "title",
  "description",
  "image",
  "district",
  "harvestDate",
  "totalKg",
  "pricePerKg",
  "minOrderKg",
  "deliveryCharge",
];

// Allowed batch statuses and operator-driven transitions.
// delivered and cancelled are final.
const BATCH_STATUSES = ["open", "dispatched", "delivered", "cancelled"];
const FINAL_BATCH_STATUSES = ["delivered", "cancelled"];
const ALLOWED_STATUS_TRANSITIONS = {
  open: ["dispatched", "cancelled"],
  dispatched: ["delivered"],
};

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

// Update one batch owned by the logged-in operator.
// Only open batches can be edited. availableKg is recalculated on the server.
export async function updateBatchById(userId, batchId, body = {}) {
  if (!isDatabaseConnected()) {
    throw new AppError(503, "Database is not connected yet.");
  }

  if (!mongoose.isValidObjectId(batchId)) {
    throw new AppError(400, "Invalid batch id.");
  }

  const input = getInputObject(body);
  const providedFields = Object.keys(input);
  const unknownFields = providedFields.filter(
    (field) => !EDITABLE_BATCH_FIELDS.includes(field),
  );

  if (unknownFields.length > 0) {
    throw new AppError(
      400,
      "Only title, description, image, district, harvestDate, totalKg, pricePerKg, minOrderKg, and deliveryCharge can be updated.",
    );
  }

  if (providedFields.length === 0) {
    throw new AppError(400, "Please provide at least one field to update.");
  }

  try {
    return await mongoose.connection.transaction(async (session) => {
      const batch = await Batch.findById(batchId).session(session);

      if (!batch) {
        throw new AppError(404, "Batch not found.");
      }

      if (String(batch.operatorId) !== String(userId)) {
        throw new AppError(403, "You can only edit your own harvest batches.");
      }

      if (batch.status !== "open") {
        throw new AppError(409, "Only open harvest batches can be edited.");
      }

      const updates = {};

      if ("title" in input) {
        updates.title = parseRequiredText(
          input.title,
          "Please provide a batch title.",
        );
      }
      if ("description" in input) {
        updates.description = parseRequiredText(
          input.description,
          "Please provide a batch description.",
        );
      }
      if ("image" in input) updates.image = parseImage(input.image);
      if ("district" in input) updates.district = parseDistrict(input.district);
      if ("harvestDate" in input) {
        updates.harvestDate = parseHarvestDate(input.harvestDate);
      }

      // Stock: totalKg cannot drop below what is already sold.
      // soldKg comes from the stored batch, never from the client.
      const soldKg = batch.totalKg - batch.availableKg;
      const nextTotalKg =
        "totalKg" in input
          ? parsePositiveNumber(
              input.totalKg,
              "Total kg must be a number greater than zero.",
            )
          : batch.totalKg;

      if (nextTotalKg < soldKg) {
        throw new AppError(
          400,
          "Total kg cannot be set below the kg already sold.",
        );
      }

      if ("totalKg" in input) {
        updates.totalKg = nextTotalKg;
        // availableKg is always recalculated on the server, never taken from input.
        updates.availableKg = nextTotalKg - soldKg;
      }

      if ("pricePerKg" in input) {
        updates.pricePerKg = parsePositiveNumber(
          input.pricePerKg,
          "Price per kg must be a number greater than zero.",
        );
      }

      const nextMinOrderKg =
        "minOrderKg" in input
          ? parsePositiveNumber(
              input.minOrderKg,
              "Minimum order kg must be a number greater than zero.",
            )
          : batch.minOrderKg;

      if (nextMinOrderKg > nextTotalKg) {
        throw new AppError(
          400,
          "Minimum order kg cannot be greater than total kg.",
        );
      }

      if ("minOrderKg" in input) {
        updates.minOrderKg = nextMinOrderKg;
      }

      if ("deliveryCharge" in input) {
        updates.deliveryCharge = parseDeliveryCharge(input.deliveryCharge);
      }

      Object.assign(batch, updates);
      await batch.save({ session });

      return toPublicBatch(batch.toObject());
    });
  } catch (error) {
    if (error instanceof AppError) throw error;

    if (
      error instanceof mongoose.Error.ValidationError ||
      error instanceof mongoose.Error.CastError
    ) {
      throw new AppError(400, "Please provide valid batch information.");
    }

    console.error("Could not update the harvest batch:", error.name);
    throw new AppError(500, "Could not update the harvest batch.");
  }
}

// Update only the status of one batch owned by the logged-in operator.
// Allowed: open -> dispatched, open -> cancelled, dispatched -> delivered.
// The write is a conditional atomic update matching id, owner, and current status.
export async function updateBatchStatusById(userId, batchId, body = {}) {
  if (!isDatabaseConnected()) {
    throw new AppError(503, "Database is not connected yet.");
  }

  if (!mongoose.isValidObjectId(batchId)) {
    throw new AppError(400, "Invalid batch id.");
  }

  const input = getInputObject(body);
  const providedFields = Object.keys(input);

  if (providedFields.some((field) => field !== "status")) {
    throw new AppError(400, "Only the batch status can be updated.");
  }

  if (!("status" in input)) {
    throw new AppError(400, "Please provide a batch status.");
  }

  const requestedStatus = input.status;

  if (
    typeof requestedStatus !== "string" ||
    !BATCH_STATUSES.includes(requestedStatus)
  ) {
    throw new AppError(
      400,
      "Batch status must be one of: open, dispatched, delivered, cancelled.",
    );
  }

  const ownershipMessage =
    "You can only update the status of your own harvest batches.";

  try {
    return await mongoose.connection.transaction(async (session) => {
      const batch = await Batch.findById(batchId).session(session).lean();

      if (!batch) {
        throw new AppError(404, "Batch not found.");
      }

      if (String(batch.operatorId) !== String(userId)) {
        throw new AppError(403, ownershipMessage);
      }

      if (FINAL_BATCH_STATUSES.includes(batch.status)) {
        throw new AppError(
          409,
          "This batch has a final status and cannot be changed.",
        );
      }

      const allowedNextStatuses = ALLOWED_STATUS_TRANSITIONS[batch.status] || [];
      if (!allowedNextStatuses.includes(requestedStatus)) {
        throw new AppError(
          409,
          `Cannot change batch status from "${batch.status}" to "${requestedStatus}".`,
        );
      }

      // Conditional atomic update: only succeeds if the batch still belongs to
      // this operator and is still in the status we read above. Only status is set.
      const updated = await Batch.findOneAndUpdate(
        { _id: batchId, operatorId: userId, status: batch.status },
        { $set: { status: requestedStatus } },
        { returnDocument: "after", runValidators: true, session },
      ).lean();

      if (!updated) {
        // Another request changed the batch between the read and the update.
        const fresh = await Batch.findById(batchId).session(session).lean();

        if (!fresh) {
          throw new AppError(404, "Batch not found.");
        }

        if (String(fresh.operatorId) !== String(userId)) {
          throw new AppError(403, ownershipMessage);
        }

        if (FINAL_BATCH_STATUSES.includes(fresh.status)) {
          throw new AppError(
            409,
            "This batch has a final status and cannot be changed.",
          );
        }

        throw new AppError(
          409,
          "Batch status changed while updating. Please refresh and try again.",
        );
      }

      if (requestedStatus === "cancelled") {
        const paidOrders = await Order.find({
          batchId,
          status: "confirmed",
          paymentStatus: "paid",
        }).select("_id").session(session).lean();
        const paidIds = paidOrders.map((order) => order._id);
        if (paidIds.length) {
          await Order.updateMany({ _id: { $in: paidIds } }, {
            $set: { status: "cancelled", paymentStatus: "refund_pending" },
          }, { session });
          await Payment.updateMany({
            orderId: { $in: paidIds },
            status: "VALID",
            refundStatus: { $exists: false },
          }, { $set: { refundStatus: "requested" } }, { session });
        }
        await Order.updateMany({ batchId, status: "confirmed" }, {
          $set: { status: "cancelled" },
        }, { session });
      } else {
        const previousOrderStatus = requestedStatus === "dispatched" ? "confirmed" : "dispatched";
        await Order.updateMany({ batchId, status: previousOrderStatus }, {
          $set: { status: requestedStatus },
        }, { session });
      }

      return toPublicBatch(updated);
    });
  } catch (error) {
    if (error instanceof AppError) throw error;

    if (
      error instanceof mongoose.Error.ValidationError ||
      error instanceof mongoose.Error.CastError
    ) {
      throw new AppError(400, "Please provide valid batch information.");
    }

    console.error("Could not update the harvest batch status:", error.name);
    throw new AppError(500, "Could not update the harvest batch status.");
  }
}

// Delete one batch owned by the logged-in operator only when no stock is sold.
// The delete is conditional on id, owner, and the stock values that were read.
// Batches referenced by any order are protected from deletion.
export async function deleteBatchById(userId, batchId) {
  if (!isDatabaseConnected()) {
    throw new AppError(503, "Database is not connected yet.");
  }

  if (!mongoose.isValidObjectId(batchId)) {
    throw new AppError(400, "Invalid batch id.");
  }

  const ownershipMessage = "You can only delete your own harvest batches.";
  const soldStockMessage =
    "This batch cannot be deleted because some stock has already been sold.";
  const existingOrderMessage =
    "This batch cannot be deleted because it has existing orders.";

  try {
    const batch = await Batch.findById(batchId).select("+orderRevision").lean();

    if (!batch) {
      throw new AppError(404, "Batch not found.");
    }

    if (String(batch.operatorId) !== String(userId)) {
      throw new AppError(403, ownershipMessage);
    }

    if (batch.availableKg < batch.totalKg) {
      throw new AppError(409, soldStockMessage);
    }
    if (await Order.exists({ batchId })) {
      throw new AppError(409, existingOrderMessage);
    }

    // Creating an order changes the revision in the same transaction as its insert.
    const deleted = await Batch.findOneAndDelete({
      _id: batchId,
      operatorId: userId,
      totalKg: batch.totalKg,
      availableKg: batch.availableKg,
      orderRevision: batch.orderRevision ?? { $exists: false },
    }).lean();

    if (!deleted) {
      // Another request changed or removed the batch between read and delete.
      const fresh = await Batch.findById(batchId).lean();

      if (!fresh) {
        throw new AppError(404, "Batch not found.");
      }

      if (String(fresh.operatorId) !== String(userId)) {
        throw new AppError(403, ownershipMessage);
      }

      if (fresh.availableKg < fresh.totalKg) {
        throw new AppError(409, soldStockMessage);
      }
      if (await Order.exists({ batchId })) {
        throw new AppError(409, existingOrderMessage);
      }

      throw new AppError(409, "Batch changed while deleting. Please try again.");
    }
  } catch (error) {
    if (error instanceof AppError) throw error;

    if (
      error instanceof mongoose.Error.ValidationError ||
      error instanceof mongoose.Error.CastError
    ) {
      throw new AppError(400, "Please provide valid batch information.");
    }

    console.error("Could not delete the harvest batch:", error.name);
    throw new AppError(500, "Could not delete the harvest batch.");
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

const PUBLIC_BATCH_FIELDS =
  "_id cropId cropName category title description image district harvestDate " +
  "totalKg availableKg pricePerKg minOrderKg deliveryCharge status operatorName farmName createdAt";
const BATCHES_PER_PAGE = 9;

function operatorBatchMetrics(match) {
  return Batch.aggregate([
    { $match: match },
    { $lookup: {
      from: Order.collection.name, localField: "_id", foreignField: "batchId",
      pipeline: [{ $count: "total" }], as: "orders",
    } },
    { $lookup: {
      from: Payment.collection.name, localField: "_id", foreignField: "batchId",
      pipeline: [
        { $match: { status: "VALID" } },
        { $group: { _id: null, revenue: { $sum: "$amount" } } },
      ],
      as: "payments",
    } },
    { $group: {
      _id: null,
      totalBatches: { $sum: 1 },
      openBatches: { $sum: { $cond: [{ $eq: ["$status", "open"] }, 1, 0] } },
      totalOrders: { $sum: { $sum: "$orders.total" } },
      totalKgSold: { $sum: { $subtract: ["$totalKg", "$availableKg"] } },
      availableKg: { $sum: "$availableKg" },
      totalRevenue: { $sum: { $sum: "$payments.revenue" } },
      batchTitle: { $first: "$title" },
    } },
    { $project: { _id: 0 } },
  ]);
}

export async function getOperatorStats(operatorId) {
  if (!isDatabaseConnected()) throw new AppError(503, "Database is not connected yet.");
  const [stats] = await operatorBatchMetrics({ operatorId: new mongoose.Types.ObjectId(operatorId) });
  return {
    totalBatches: stats?.totalBatches ?? 0,
    openBatches: stats?.openBatches ?? 0,
    totalOrders: stats?.totalOrders ?? 0,
    totalKgSold: stats?.totalKgSold ?? 0,
    totalRevenue: stats?.totalRevenue ?? 0,
  };
}

export async function getOperatorBatchOrders(operatorId, batchId) {
  if (!mongoose.isObjectIdOrHexString(batchId)) throw new AppError(400, "Invalid batch id.");
  if (!isDatabaseConnected()) throw new AppError(503, "Database is not connected yet.");
  const [stats] = await operatorBatchMetrics({
    _id: new mongoose.Types.ObjectId(batchId),
    operatorId: new mongoose.Types.ObjectId(operatorId),
  });
  if (!stats) throw new AppError(404, "Batch not found.");

  const orders = await Order.find({ batchId })
    .select("buyerName buyerPhone deliveryDistrict deliveryAddress quantityKg totalAmount status paymentStatus")
    .sort({ createdAt: -1, _id: -1 })
    .lean();
  const { batchTitle, totalKgSold, availableKg, totalRevenue } = stats;
  return {
    batchTitle,
    summary: { totalOrders: orders.length, totalKgSold, availableKg, totalRevenue },
    orders,
  };
}
const PUBLIC_BATCH_SORTS = {
  latest: { createdAt: -1, _id: 1 },
  "price-asc": { pricePerKg: 1, _id: 1 },
  "price-desc": { pricePerKg: -1, _id: 1 },
  "harvest-asc": { harvestDate: 1, _id: 1 },
};

export async function getOpenBatches(query) {
  const allowedParams = ["search", "category", "district", "sort", "page", "limit"];
  for (const [key, value] of Object.entries(query)) {
    if (!allowedParams.includes(key)) {
      throw new AppError(400, "Unknown batch query parameter.");
    }
    if (typeof value !== "string") {
      throw new AppError(400, "Each batch query parameter must have a single value.");
    }
  }

  const search = query.search?.trim() ?? "";
  const category = query.category?.trim();
  const district = query.district?.trim();
  const sort = query.sort?.trim() ?? "latest";
  const rawPage = query.page?.trim() ?? "1";
  const requestedPage = Number(rawPage);

  if (search.length > 100) {
    throw new AppError(400, "Search must be 100 characters or fewer.");
  }
  if (category && !CROP_CATEGORIES.includes(category)) {
    throw new AppError(400, "Please select a valid crop category.");
  }
  if (district) parseDistrict(district);
  if (!Object.hasOwn(PUBLIC_BATCH_SORTS, sort)) {
    throw new AppError(400, "Sort must be latest, price-asc, price-desc, or harvest-asc.");
  }
  if (
    !/^\d+$/.test(rawPage) ||
    requestedPage < 1 ||
    !Number.isSafeInteger((requestedPage - 1) * BATCHES_PER_PAGE)
  ) {
    throw new AppError(400, "Page must be a positive integer within the supported range.");
  }
  if (query.limit !== undefined && query.limit.trim() !== String(BATCHES_PER_PAGE)) {
    throw new AppError(400, "Batches are limited to 9 per page.");
  }
  if (!isDatabaseConnected()) {
    throw new AppError(503, "Database is not connected yet.");
  }

  const filter = { status: "open" };
  if (category) filter.category = category;
  if (district) filter.district = district;
  if (search) {
    // Treat the input as a literal substring, not as a regular expression.
    const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp(escapedSearch, "i");
    filter.$or = [{ title: pattern }, { cropName: pattern }];
  }

  function findPage(page) {
    return Batch.find(filter)
      .select(PUBLIC_BATCH_FIELDS)
      .sort(PUBLIC_BATCH_SORTS[sort])
      .skip((page - 1) * BATCHES_PER_PAGE)
      .limit(BATCHES_PER_PAGE)
      .lean();
  }

  const [results, total] = await Promise.all([
    findPage(requestedPage),
    Batch.countDocuments(filter),
  ]);
  const totalPages = Math.ceil(total / BATCHES_PER_PAGE);
  const page = Math.min(requestedPage, totalPages || 1);
  let batches = results;
  if (total === 0) batches = [];
  else if (page !== requestedPage) batches = await findPage(page);

  return { batches, total, page, totalPages, perPage: BATCHES_PER_PAGE };
}

export async function getOpenBatchById(batchId) {
  if (!mongoose.isObjectIdOrHexString(batchId)) {
    throw new AppError(400, "Invalid batch id.");
  }
  if (!isDatabaseConnected()) {
    throw new AppError(503, "Database is not connected yet.");
  }

  const batch = await Batch.findOne({ _id: batchId, status: "open" })
    .select(PUBLIC_BATCH_FIELDS)
    .lean();
  if (!batch) throw new AppError(404, "Batch not found.");
  return batch;
}

export async function getLatestAvailableBatches() {
  if (!isDatabaseConnected()) {
    throw new AppError(503, "Database is not connected yet.");
  }

  return Batch.find({ status: "open", availableKg: { $gt: 0 } })
    .select(PUBLIC_BATCH_FIELDS)
    .sort(PUBLIC_BATCH_SORTS.latest)
    .limit(6)
    .lean();
}
