import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyAdmin } from "../../middleware/verifyAdmin.js";
import { verifyVerifiedOperatorOrAdmin } from "../../middleware/verifyVerifiedOperatorOrAdmin.js";
import {
  addCrop,
  listActiveCrops,
  listCrops,
} from "./crop.controller.js";

const router = Router();

// Admin only: create a crop and list every crop.
router.post("/", verifyToken, verifyAdmin, addCrop);
router.get("/", verifyToken, verifyAdmin, listCrops);

// Verified operator or admin: list only active crops (for batch creation).
router.get(
  "/active",
  verifyToken,
  verifyVerifiedOperatorOrAdmin,
  listActiveCrops,
);

export default router;
