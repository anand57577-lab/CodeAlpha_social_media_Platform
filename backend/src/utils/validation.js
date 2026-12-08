"use strict";

const crypto = require("crypto");

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_REGEX = /^[a-z0-9_]{3,30}$/;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function sanitizeString(value, maxLength = 500) {
  if (typeof value !== "string") return "";
  return value.replace(/\0/g, "").trim().slice(0, maxLength);
}

function isValidEmail(email) {
  return typeof email === "string" && email.length <= 254 && EMAIL_REGEX.test(email);
}

function isValidUsername(username) {
  return typeof username === "string" && USERNAME_REGEX.test(username);
}

function isValidUuid(id) {
  return typeof id === "string" && UUID_REGEX.test(id);
}

function isValidHttpUrl(value) {
  if (!value || typeof value !== "string") return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function parsePagination(query = {}, defaultLimit = 12, maxLimit = 50) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const rawLimit = Number.parseInt(query.limit, 10) || defaultLimit;
  const limit = Math.min(maxLimit, Math.max(1, rawLimit));
  const skip = (page - 1) * limit;
  return { page, limit, skip };
}

function hashToken(value) {
  return crypto.createHash("sha256").update(String(value)).digest("hex");
}

function generateShareSlug() {
  return crypto.randomBytes(6).toString("base64url");
}

const PUBLIC_USER_SELECT = {
  id: true,
  fullName: true,
  username: true,
  avatarUrl: true,
  bio: true,
  role: true,
  emailVerified: true,
  isActive: true,
  createdAt: true,
};

const SELF_USER_SELECT = {
  ...PUBLIC_USER_SELECT,
  email: true,
  googleId: true,
  emailVerifiedAt: true,
  lastLoginAt: true,
  updatedAt: true,
  profile: {
    select: {
      id: true,
      headline: true,
      website: true,
      location: true,
      coverUrl: true,
      isPrivate: true,
      updatedAt: true,
    },
  },
};

module.exports = {
  sanitizeString,
  isValidEmail,
  isValidUsername,
  isValidUuid,
  isValidHttpUrl,
  parsePagination,
  hashToken,
  generateShareSlug,
  PUBLIC_USER_SELECT,
  SELF_USER_SELECT,
};
