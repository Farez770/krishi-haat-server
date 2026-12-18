import { createBatch } from "./batch.service.js";

// POST /batches
// Only verified operators reach this controller (verifyToken + verifyOperator).
export async function addBatch(req, res) {
  const batch = await createBatch(req.user, req.body);

  res.status(201).json({
    message: "Harvest batch created successfully.",
    batch,
  });
}
