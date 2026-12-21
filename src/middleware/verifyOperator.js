// Allow only accounts with role "operator", whether verified or not.
// Always use after verifyToken: verifyToken, verifyOperatorRole.
// Use this for read-only operator routes; creating batches still uses
// verifyOperator, which also requires admin verification.
export function verifyOperatorRole(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ message: "Please log in to continue." });
  }

  if (req.user.role !== "operator") {
    return res.status(403).json({ message: "Operator access is required." });
  }

  next();
}

// Allow only verified operator accounts.
// Always use after verifyToken: verifyToken, verifyOperator.
export function verifyOperator(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ message: "Please log in to continue." });
  }

  if (req.user.role !== "operator") {
    return res
      .status(403)
      .json({ message: "Only operator accounts can create batches." });
  }

  if (!req.user.isVerified) {
    return res.status(403).json({
      message:
        "Your account is waiting for admin verification. You can create batches after you are verified.",
    });
  }

  next();
}
