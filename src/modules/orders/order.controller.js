import { createOrder, getBuyerOrder, getBuyerOrders } from "./order.service.js";

export async function addOrder(req, res) {
  const order = await createOrder(req.user, req.body);
  res.status(201).json({ message: "Pre-order created successfully.", order });
}

export async function listMyOrders(req, res) {
  res.json(await getBuyerOrders(req.user.id));
}

export async function getMyOrder(req, res) {
  res.json(await getBuyerOrder(req.user.id, req.params.id));
}
