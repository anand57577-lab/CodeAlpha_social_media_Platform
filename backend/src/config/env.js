"use strict";

function isPlaceholder(value) {
  if (!value || typeof value !== "string") return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  return (
    trimmed.startsWith("replace_with_") ||
    trimmed.startsWith("your_") ||
    trimmed.includes("YOUR_PASSWORD")
  );
}

function getCorsOrigins() {
  const raw = [
    process.env.FRONTEND_URL,
    ...(process.env.CORS_ORIGINS ? process.env.CORS_ORIGINS.split(",") : []),
  ]
    .map((origin) => (origin ? origin.trim().replace(/\/+$/, "") : ""))
    .filter(Boolean);

  return [...new Set(raw)];
}

function getFrontendUrl() {
  const url = process.env.FRONTEND_URL ? process.env.FRONTEND_URL.trim().replace(/\/+$/, "") : "";
  if (!url && process.env.NODE_ENV === "production") {
    throw new Error("FRONTEND_URL must be configured in production.");
  }
  return url || "http://localhost:5500";
}

function getBackendUrl() {
  const url = process.env.BACKEND_URL ? process.env.BACKEND_URL.trim().replace(/\/+$/, "") : "";
  if (url) return url;
  const port = process.env.PORT || 8001;
  return `http://localhost:${port}`;
}

function isCloudinaryConfigured() {
  return (
    !isPlaceholder(process.env.CLOUDINARY_CLOUD_NAME) &&
    !isPlaceholder(process.env.CLOUDINARY_API_KEY) &&
    !isPlaceholder(process.env.CLOUDINARY_API_SECRET)
  );
}

function isEmailConfigured() {
  return (
    !isPlaceholder(process.env.EMAIL_HOST) &&
    !isPlaceholder(process.env.EMAIL_USER) &&
    !isPlaceholder(process.env.EMAIL_PASSWORD)
  );
}

function isGoogleOAuthConfigured() {
  return (
    !isPlaceholder(process.env.GOOGLE_CLIENT_ID) &&
    !isPlaceholder(process.env.GOOGLE_CLIENT_SECRET)
  );
}

function validateCoreEnv() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required.");
  }
  if (!process.env.JWT_SECRET || isPlaceholder(process.env.JWT_SECRET)) {
    throw new Error("JWT_SECRET must be set to a strong non-placeholder secret.");
  }
  if (process.env.NODE_ENV === "production" && process.env.JWT_SECRET.length < 32) {
    throw new Error("JWT_SECRET must be at least 32 characters in production.");
  }
}

module.exports = {
  isPlaceholder,
  getCorsOrigins,
  getFrontendUrl,
  getBackendUrl,
  isCloudinaryConfigured,
  isEmailConfigured,
  isGoogleOAuthConfigured,
  validateCoreEnv,
};
