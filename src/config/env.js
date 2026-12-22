import dotenv from "dotenv";

// Load .env before any other file reads process.env.
// This file is imported by the config files, so dotenv always runs first.
dotenv.config();

// Thrown when the environment is unusable. The message only names variables
// and never contains their values, so secrets cannot leak into logs.
export class EnvironmentError extends Error {
  constructor(message) {
    super(message);
    this.name = "EnvironmentError";
  }
}

export const isProduction = process.env.NODE_ENV === "production";

// Every problem is collected first, so one failed startup reports all of them.
const problems = [];

// Read a variable as a trimmed string. Missing values become "".
function readEnv(name) {
  const value = process.env[name];
  return typeof value === "string" ? value.trim() : "";
}

function stripTrailingSlashes(value) {
  return value.replace(/\/+$/, "");
}

// PORT must be a whole number in the valid TCP range.
function validatePort(raw) {
  if (!raw) {
    return 5000;
  }

  if (!/^\d+$/.test(raw)) {
    problems.push("PORT must be a whole number between 1 and 65535.");
    return 5000;
  }

  const port = Number(raw);

  if (port < 1 || port > 65535) {
    problems.push("PORT must be between 1 and 65535.");
    return 5000;
  }

  return port;
}

// CLIENT_URL and BETTER_AUTH_URL must be absolute http(s) URLs.
// In production they are required; in development the localhost defaults apply.
function validateHttpUrl(name, raw, fallback) {
  const candidate = raw || fallback;

  if (!candidate) {
    problems.push(`${name} must be set in production.`);
    return "";
  }

  if (/\s/.test(candidate)) {
    problems.push(`${name} must not contain spaces.`);
    return "";
  }

  if (/[<>]/.test(candidate)) {
    problems.push(`${name} still contains placeholder characters.`);
    return "";
  }

  let parsed;

  try {
    parsed = new URL(candidate);
  } catch {
    problems.push(
      `${name} must be a valid absolute URL, for example http://localhost:3000.`,
    );
    return "";
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    problems.push(`${name} must start with http:// or https://.`);
    return "";
  }

  if (!parsed.hostname) {
    problems.push(`${name} must include a host name.`);
    return "";
  }

  // A public site URL should never carry credentials in it.
  if (parsed.username || parsed.password) {
    problems.push(`${name} must not contain credentials.`);
    return "";
  }

  return stripTrailingSlashes(candidate);
}

// MONGODB_URL is always required. Only the format is checked here, and no
// part of the value is ever printed or returned in an error message.
function validateMongoUrl(raw) {
  if (!raw) {
    problems.push("MONGODB_URL is required.");
    return "";
  }

  if (/\s/.test(raw)) {
    problems.push("MONGODB_URL must not contain spaces.");
    return "";
  }

  if (/[<>]/.test(raw)) {
    problems.push(
      "MONGODB_URL still contains placeholder characters such as <username>.",
    );
    return "";
  }

  if (!/^mongodb(\+srv)?:\/\//.test(raw)) {
    problems.push("MONGODB_URL must start with mongodb:// or mongodb+srv://.");
    return "";
  }

  let parsed;

  try {
    parsed = new URL(raw);
  } catch {
    problems.push("MONGODB_URL is not a valid MongoDB connection string.");
    return "";
  }

  if (!parsed.hostname) {
    problems.push("MONGODB_URL must include a host name.");
    return "";
  }

  return raw;
}

const rawPort = readEnv("PORT");
const rawClientUrl = readEnv("CLIENT_URL");
const rawAuthUrl = readEnv("BETTER_AUTH_URL");
const rawMongoUrl = readEnv("MONGODB_URL");

// Local development falls back to the usual Next.js address.
const clientUrl = validateHttpUrl(
  "CLIENT_URL",
  rawClientUrl,
  isProduction ? "" : "http://localhost:3000",
);

// BETTER_AUTH_URL must match the client's BETTER_AUTH_URL. In development it
// can safely follow CLIENT_URL; in production it must be set explicitly.
const authUrl = validateHttpUrl(
  "BETTER_AUTH_URL",
  rawAuthUrl,
  isProduction ? "" : clientUrl || "http://localhost:3000",
);

export const PORT = validatePort(rawPort);

// URL of the Next.js app. Used by CORS.
export const CLIENT_URL = clientUrl;

// BetterAuth signs JWT tokens with this issuer and audience.
// It must match the values used in the client's src/lib/auth.ts.
export const AUTH_URL = authUrl;

export const MONGODB_URL = validateMongoUrl(rawMongoUrl);
export const GEMINI_API_KEY = readEnv("GEMINI_API_KEY");
export const GEMINI_MODEL = readEnv("GEMINI_MODEL") || "gemini-3.1-flash-lite";

export const STRIPE_SECRET_KEY = readEnv("STRIPE_SECRET_KEY");
export const STRIPE_WEBHOOK_SECRET = readEnv("STRIPE_WEBHOOK_SECRET");
const stripeReturnBase = readEnv("STRIPE_RETURN_BASE_URL");
export const STRIPE_RETURN_BASE_URL = stripeReturnBase || STRIPE_SECRET_KEY
  ? validateHttpUrl("STRIPE_RETURN_BASE_URL", stripeReturnBase, isProduction ? "" : `http://localhost:${PORT}`)
  : "";

if (STRIPE_SECRET_KEY && !STRIPE_SECRET_KEY.startsWith("sk_test_")) {
  problems.push("STRIPE_SECRET_KEY must be a Stripe test secret key.");
}
if (STRIPE_WEBHOOK_SECRET && !STRIPE_WEBHOOK_SECRET.startsWith("whsec_")) {
  problems.push("STRIPE_WEBHOOK_SECRET must be a Stripe webhook signing secret.");
}

if (problems.length > 0) {
  throw new EnvironmentError(
    `Invalid server configuration:\n- ${problems.join("\n- ")}`,
  );
}
