import { createBatch, getBatchesByOperator } from "./batch.service.js";

// GET /batches/my-batches
// Any operator can list only their own batches (verified or unverified).
export async function listMyBatches(req, res) {
  const batches = await getBatchesByOperator(req.user.id);

  res.status(200).json(batches);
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
