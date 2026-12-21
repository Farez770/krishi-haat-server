import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyAdmin } from "../../middleware/verifyAdmin.js";
import {
  listUsers,
  unverifyUser,
  verifyUser,
} from "./admin.controller.js";

const router = Router();

// Auth runs first (verifyToken), then the admin role check (verifyAdmin).
router.get("/users", verifyToken, verifyAdmin, listUsers);
router.patch("/users/:id/verify", verifyToken, verifyAdmin, verifyUser);
router.patch("/users/:id/unverify", verifyToken, verifyAdmin, unverifyUser);

export default router;
