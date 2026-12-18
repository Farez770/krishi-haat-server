import dotenv from "dotenv";

// Load .env before any other file reads process.env.
// This file is imported by the config files, so dotenv always runs first.
dotenv.config();

// Remove a trailing slash so URL joins are predictable.
function withoutTrailingSlash(url) {
  return url.replace(/\/$/, "");
}

export const PORT = process.env.PORT || 5000;

// URL of the Next.js app. Used by CORS.
export const CLIENT_URL = withoutTrailingSlash(
  process.env.CLIENT_URL ||
    process.env.BETTER_AUTH_URL ||
    "http://localhost:3000",
);

// BetterAuth signs JWT tokens with this issuer and audience.
// It must match the values used in the client's src/lib/auth.ts.
export const AUTH_URL = withoutTrailingSlash(
  process.env.BETTER_AUTH_URL ||
    process.env.CLIENT_URL ||
    "http://localhost:3000",
);

export const MONGODB_URL = process.env.MONGODB_URL;
