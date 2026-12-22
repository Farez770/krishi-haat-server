import { Router } from "express";
import { requireMongoDB } from "../../config/database.js";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyAdmin } from "../../middleware/verifyAdmin.js";
import { verifyVerifiedOperatorOrAdmin } from "../../middleware/verifyVerifiedOperatorOrAdmin.js";
import {
  addCrop,
  editCrop,
  listActiveCrops,
  listCrops,
  removeCrop,
} from "./crop.controller.js";

const router = Router();

// Public: list active crops.
router.get("/", requireMongoDB, listActiveCrops);

// Admin only: create a crop and list every crop.
router.post("/", verifyToken, verifyAdmin, addCrop);
router.get("/all", verifyToken, verifyAdmin, listCrops);

// Verified operator or admin: list only active crops (for batch creation).
router.get(
  "/active",
  verifyToken,
  verifyVerifiedOperatorOrAdmin,
  listActiveCrops,
);

// Admin only: update or delete a crop by id.
router.patch("/:id", verifyToken, verifyAdmin, editCrop);
router.delete("/:id", verifyToken, verifyAdmin, removeCrop);

export default router;
