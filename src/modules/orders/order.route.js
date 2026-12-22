import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyUser } from "../../middleware/verifyUser.js";
import { addOrder, getMyOrder, listMyOrders } from "./order.controller.js";

const router = Router();

router.use(verifyToken, verifyUser);
router.post("/", addOrder);
router.get("/my-orders", listMyOrders);
router.get("/:id", getMyOrder);

export default router;
