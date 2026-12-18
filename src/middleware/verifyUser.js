// Allow only accounts with role "user" (buyers).
// Always use after verifyToken: verifyToken, verifyUser.
export function verifyUser(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ message: "Please log in to continue." });
  }

  if (req.user.role !== "user") {
    return res.status(403).json({ message: "Buyer access is required." });
  }

  next();
}
