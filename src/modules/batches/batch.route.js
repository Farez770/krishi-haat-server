import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import {
  verifyOperator,
  verifyOperatorRole,
} from "../../middleware/verifyOperator.js";
import {
  addBatch,
  editBatch,
  editBatchStatus,
  getPublicBatch,
  listLatestBatches,
  listBatchOrders,
  listMyBatches,
  listPublicBatches,
  removeBatch,
  operatorStats,
} from "./batch.controller.js";

const router = Router();
export const operatorRouter = Router();
operatorRouter.get("/stats", verifyToken, verifyOperatorRole, operatorStats);

// Any operator account (verified or unverified) can view its own batches.
// Auth runs first (verifyToken), then the operator role check.
router.get("/my-batches", verifyToken, verifyOperatorRole, listMyBatches);

router.get("/", listPublicBatches);
router.get("/latest", listLatestBatches);
router.get("/:id/orders", verifyToken, verifyOperatorRole, listBatchOrders);
router.get("/:id", getPublicBatch);

// Any operator account can change the status of a batch they own.
router.patch(
  "/:id/status",
  verifyToken,
  verifyOperatorRole,
  editBatchStatus,
);

// Any operator account can attempt to edit a batch; the service checks
// ownership and that the batch status is open.
router.patch("/:id", verifyToken, verifyOperatorRole, editBatch);

// Any operator account can delete their own unsold batch.
router.delete("/:id", verifyToken, verifyOperatorRole, removeBatch);

// Auth runs first (verifyToken), then the role and verification check
// (verifyOperator) before the controller creates the batch.
router.post("/", verifyToken, verifyOperator, addBatch);

export default router;
