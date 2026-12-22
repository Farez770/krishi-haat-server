import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyUser } from "../../middleware/verifyUser.js";
import { chat } from "./ai.controller.js";

const router = Router();
router.post("/chat", verifyToken, verifyUser, chat);
export default router;
