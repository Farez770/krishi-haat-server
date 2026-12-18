export class AppError extends Error {
  // statusCode is the HTTP status we want to send back (400, 401, 403, 404, 500...).
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}
