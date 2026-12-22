import {
  getAdminBatches, getAdminPayments, getAdminStats, getAllUsers, setUserVerificationById,
} from "./admin.service.js";

export async function adminStats(req, res) {
  res.json(await getAdminStats());
}

export async function listBatches(req, res) {
  res.json(await getAdminBatches(req.query.status));
}

export async function listPayments(req, res) {
  res.json(await getAdminPayments(req.query.status));
}

// GET /admin/users?role=user|operator|admin
// Express 5 forwards async errors to errorHandler automatically.
export async function listUsers(req, res) {
  const users = await getAllUsers(req.query.role);
  res.json(users);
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
