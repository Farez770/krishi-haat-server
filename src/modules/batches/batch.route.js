import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyOperator } from "../../middleware/verifyOperator.js";
import { addBatch } from "./batch.controller.js";

const router = Router();

// Auth runs first (verifyToken), then the role and verification check
// (verifyOperator) before the controller creates the batch.
router.post("/", verifyToken, verifyOperator, addBatch);

export default router;
