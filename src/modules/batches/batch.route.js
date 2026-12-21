import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import {
  verifyOperator,
  verifyOperatorRole,
} from "../../middleware/verifyOperator.js";
import { addBatch, listMyBatches } from "./batch.controller.js";

const router = Router();

// Any operator account (verified or unverified) can view its own batches.
// Auth runs first (verifyToken), then the operator role check.
router.get("/my-batches", verifyToken, verifyOperatorRole, listMyBatches);

// Auth runs first (verifyToken), then the role and verification check
// (verifyOperator) before the controller creates the batch.
router.post("/", verifyToken, verifyOperator, addBatch);

export default router;
