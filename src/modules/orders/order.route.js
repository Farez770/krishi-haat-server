import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyUser } from "../../middleware/verifyUser.js";
import { addOrder, getMyOrder, listMyOrders } from "./order.controller.js";
import { getBuyerStats } from "./order.service.js";

const router = Router();

router.use(verifyToken, verifyUser);
router.post("/", addOrder);
router.get(["/my", "/my-orders"], listMyOrders);
router.get("/stats", async (req, res) => res.json(await getBuyerStats(req.user.id)));
router.get("/:id", getMyOrder);

export default router;
