import { Router } from "express";
import { requireMongoDB } from "../../config/database.js";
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

router.get("/", requireMongoDB, listPublicBatches);
router.get("/latest", requireMongoDB, listLatestBatches);
router.get("/:id/orders", verifyToken, verifyOperatorRole, listBatchOrders);
router.get("/:id", requireMongoDB, getPublicBatch);

// Only verified operators can change batches. Services also enforce ownership.
router.patch(
  "/:id/status",
  verifyToken,
  verifyOperator,
  editBatchStatus,
);

router.patch("/:id", verifyToken, verifyOperator, editBatch);

router.delete("/:id", verifyToken, verifyOperator, removeBatch);

// Auth runs first (verifyToken), then the role and verification check
// (verifyOperator) before the controller creates the batch.
router.post("/", verifyToken, verifyOperator, addBatch);

export default router;
