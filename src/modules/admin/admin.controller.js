import {
  getAllUsers,
  getPendingOperators,
  setUserVerificationById,
  verifyOperatorById,
} from "./admin.service.js";

// GET /admin/users?role=user|operator|admin
export async function listUsers(req, res) {
  const users = await getAllUsers(req.query.role);
  res.json(users);
}

// GET /admin/operators/pending
// Express 5 forwards async errors to errorHandler automatically.
export async function listPendingOperators(req, res) {
  const operators = await getPendingOperators();
  res.json(operators);
}

// PATCH /admin/operators/:id/verify (existing endpoint)
export async function verifyOperator(req, res) {
  const operator = await verifyOperatorById(req.params.id);
  res.json({
    message: "Operator verified successfully.",
    operator,
  });
}

// PATCH /admin/users/:id/verify
export async function verifyUser(req, res) {
  const operator = await setUserVerificationById(req.params.id, true);
  res.json({
    message: "Operator verified successfully.",
    operator,
  });
}

// PATCH /admin/users/:id/unverify
export async function unverifyUser(req, res) {
  const operator = await setUserVerificationById(req.params.id, false);
  res.json({
    message: "Operator unverified successfully.",
    operator,
  });
}
