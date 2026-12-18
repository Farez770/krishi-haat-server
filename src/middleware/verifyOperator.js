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
