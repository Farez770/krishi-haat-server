import {
  createBatch,
  deleteBatchById,
  getBatchesByOperator,
  getLatestAvailableBatches,
  getOpenBatchById,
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
  res.json(await getOpenBatchById(req.params.id));
}

// GET /batches/my-batches
// Any operator can list only their own batches (verified or unverified).
export async function listMyBatches(req, res) {
  const batches = await getBatchesByOperator(req.user.id);

  res.status(200).json(batches);
}

// PATCH /batches/:id
// Any operator may edit only their own open batches (ownership checked in service).
export async function editBatch(req, res) {
  const batch = await updateBatchById(req.user.id, req.params.id, req.body);

  res.status(200).json({
    message: "Harvest batch updated successfully.",
    batch,
  });
}

// PATCH /batches/:id/status
// Any operator may change the status of their own batch following allowed transitions.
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
// Any operator may delete only their own batch when no stock has been sold.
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
