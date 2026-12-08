"use strict";

class AppError extends Error {
  constructor(message, statusCode = 500, code = undefined, details = undefined) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    message: "Route not found",
  });
}

function globalErrorHandler(err, req, res, next) {
  if (err && err.name === "MulterError") {
    const message =
      err.code === "LIMIT_FILE_SIZE"
        ? "Uploaded file exceeds the maximum allowed size."
        : err.code === "LIMIT_FILE_COUNT"
          ? "Too many files uploaded in a single request."
          : err.message;
    return res.status(400).json({
      success: false,
      message,
    });
  }

  if (err && err.message && err.message.startsWith("CORS policy")) {
    return res.status(403).json({
      success: false,
      message: err.message,
    });
  }

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      message: err.message,
      code: err.code,
      details: err.details,
    });
  }

  if (err && err.code === "P2002") {
    return res.status(409).json({
      success: false,
      message: "A record with this unique value already exists.",
    });
  }

  if (err && err.code === "P2025") {
    return res.status(404).json({
      success: false,
      message: "Requested record was not found.",
    });
  }

  console.error("Server error:", {
    message: err?.message,
    code: err?.code,
    path: req.originalUrl,
    method: req.method,
  });

  return res.status(err?.statusCode || 500).json({
    success: false,
    message:
      err?.statusCode && err.statusCode < 500
        ? err.message
        : "Internal server error",
    error: process.env.NODE_ENV === "development" ? err?.message : undefined,
  });
}

module.exports = {
  AppError,
  notFoundHandler,
  globalErrorHandler,
};
