import { AppError } from "../utils/AppError.js";

// Unknown route: return JSON instead of Express's default HTML page.
export function notFoundHandler(req, res) {
  res.status(404).json({ message: "Route not found." });
}

// Central error handler.
// Controllers/services can throw AppError to send a specific status and message.
// Express 5 also sends unexpected async errors here automatically.
export function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  const isKnownError = error instanceof AppError;
  const statusCode = isKnownError ? error.statusCode : 500;
  const message = isKnownError ? error.message : "Internal server error.";

  // Log unexpected server errors for debugging.
  if (!isKnownError) {
    if (typeof error.type === "string" && error.type.startsWith("Stripe")) {
      console.error("Stripe request failed:", error.type, error.code);
    } else {
      console.dir(error);
    }
  }

  res.status(statusCode).json({ message });
}
