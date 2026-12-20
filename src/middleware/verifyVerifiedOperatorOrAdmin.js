// Allow verified operator accounts and admin accounts.
// Always use after verifyToken: verifyToken, verifyVerifiedOperatorOrAdmin.
export function verifyVerifiedOperatorOrAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ message: "Please log in to continue." });
  }

  const isAdmin = req.user.role === "admin";
  const isVerifiedOperator =
    req.user.role === "operator" && req.user.isVerified === true;

  if (!isAdmin && !isVerifiedOperator) {
    return res.status(403).json({
      message: "Only verified operators or admins can access active crops.",
    });
  }

  next();
}
