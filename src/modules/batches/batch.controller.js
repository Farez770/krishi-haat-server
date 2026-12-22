import {
  createBatch,
  deleteBatchById,
  getBatchesByOperator,
  getLatestAvailableBatches,
  getBatchById,
  getOpenBatches,
  getOperatorBatchOrders,
  getOperatorStats,
  updateBatchById,
  updateBatchStatusById,
} from "./batch.service.js";

export async function operatorStats(req, res) {
  res.set("Cache-Control", "no-store");
  res.json(await getOperatorStats(req.user.id));
}

export async function listBatchOrders(req, res) {
  res.set("Cache-Control", "no-store");
  res.json(await getOperatorBatchOrders(req.user.id, req.params.id));
}

export async function listPublicBatches(req, res) {
  res.json(await getOpenBatches(req.query));
}

export async function listLatestBatches(req, res) {
  res.json(await getLatestAvailableBatches());
}

export async function getPublicBatch(req, res) {
  res.json(await getBatchById(req.params.id));
}

// GET /batches/my-batches
// Any operator can list only their own batches (verified or unverified).
export async function listMyBatches(req, res) {
  const batches = await getBatchesByOperator(req.user.id);

  res.status(200).json(batches);
}

// PATCH /batches/:id
// Verified operators may edit only their own open batches.
export async function editBatch(req, res) {
  const batch = await updateBatchById(req.user.id, req.params.id, req.body);

  res.status(200).json({
    message: "Harvest batch updated successfully.",
    batch,
  });
}

// PATCH /batches/:id/status
// Verified operators may change the status of their own batch following allowed transitions.
export async function editBatchStatus(req, res) {
  const batch = await updateBatchStatusById(
    req.user.id,
    req.params.id,
    req.body,
  );

  res.status(200).json({
    message: "Harvest batch status updated successfully.",
    batch,
  });
}

// DELETE /batches/:id
// Verified operators may delete only their own unsold batches without orders.
export async function removeBatch(req, res) {
  await deleteBatchById(req.user.id, req.params.id);

  res.status(200).json({
    message: "Harvest batch deleted successfully.",
  });
}

// POST /batches
// Only verified operators reach this controller (verifyToken + verifyOperator).
export async function addBatch(req, res) {
  const batch = await createBatch(req.user, req.body);

  res.status(201).json({
    message: "Harvest batch created successfully.",
    batch,
  });
}
