import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyAdmin } from "../../middleware/verifyAdmin.js";
import {
  listPendingOperators,
  verifyOperator,
} from "./admin.controller.js";

const router = Router();

// Auth runs first (verifyToken), then the admin role check (verifyAdmin).
router.get(
  "/operators/pending",
  verifyToken,
  verifyAdmin,
  listPendingOperators,
);

router.patch(
  "/operators/:id/verify",
  verifyToken,
  verifyAdmin,
  verifyOperator,
);

export default router;
