import {
  getPendingOperators,
  verifyOperatorById,
} from "./admin.service.js";

// GET /admin/operators/pending
// Express 5 forwards async errors to errorHandler automatically.
export async function listPendingOperators(req, res) {
  const operators = await getPendingOperators();
  res.json(operators);
}

// PATCH /admin/operators/:id/verify
export async function verifyOperator(req, res) {
  const operator = await verifyOperatorById(req.params.id);
  res.json({
    message: "Operator verified successfully.",
    operator,
  });
}
