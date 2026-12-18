import { createRemoteJWKSet, jwtVerify } from "jose";
import mongoose from "mongoose";
import { AUTH_URL } from "../config/env.js";
import { isDatabaseConnected } from "../config/database.js";
import User from "../modules/users/user.model.js";

// Public keys from BetterAuth's JWKS endpoint.
// They are used to check that a JWT token is real (not fake).
// createRemoteJWKSet caches the keys, so this is created only once.
const JWKS = createRemoteJWKSet(new URL("/api/auth/jwks", AUTH_URL));

// verifyToken runs before every protected route.
// Step 1: Read "Authorization: Bearer <token>".
// Step 2: Verify the JWT signature, issuer and audience using JWKS.
// Step 3: Load the fresh user with the Mongoose User model so role and
//         isVerified always come from MongoDB.
export async function verifyToken(req, res, next) {
  const authHeader = req.headers.authorization || "";

  if (!authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ message: "Please log in to continue." });
  }

  const token = authHeader.slice("Bearer ".length).trim();

  if (!token) {
    return res.status(401).json({ message: "Please log in to continue." });
  }

  let payload;

  try {
    const verified = await jwtVerify(token, JWKS, {
      issuer: AUTH_URL,
      audience: AUTH_URL,
    });
    payload = verified.payload;
  } catch {
    return res.status(401).json({
      message: "Your login token is invalid or expired. Please log in again.",
    });
  }

  if (!isDatabaseConnected()) {
    return res
      .status(503)
      .json({ message: "Database is not connected yet." });
  }

  const userId = typeof payload.sub === "string" ? payload.sub : "";

  if (!mongoose.isValidObjectId(userId)) {
    return res.status(401).json({ message: "Invalid login token." });
  }

  try {
    // lean() returns a plain object with the existing database fields.
    const user = await User.findById(userId).lean();

    if (!user) {
      return res
        .status(401)
        .json({ message: "User not found. Please log in again." });
    }

    // req.user is trusted because it comes from the database, not the request body.
    req.user = {
      id: String(user._id),
      name: user.name || "",
      email: user.email || "",
      role: user.role || "user",
      isVerified: Boolean(user.isVerified),
      farmName: user.farmName || "",
      district: user.district || "",
    };

    next();
  } catch (error) {
    next(error);
  }
}
