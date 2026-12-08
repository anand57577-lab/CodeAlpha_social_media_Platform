"use strict";

const crypto = require("crypto");
const { OAuth2Client } = require("google-auth-library");
const { isGoogleOAuthConfigured, getBackendUrl } = require("../config/env");
const { AppError } = require("../middleware/error.middleware");

const oauthStates = new Map();
const oauthExchangeCodes = new Map();

const STATE_TTL_MS = 10 * 60 * 1000;
const EXCHANGE_TTL_MS = 5 * 60 * 1000;

function cleanupExpiredMaps() {
  const now = Date.now();
  for (const [key, entry] of oauthStates.entries()) {
    if (entry.expiresAt <= now) oauthStates.delete(key);
  }
  for (const [key, entry] of oauthExchangeCodes.entries()) {
    if (entry.expiresAt <= now) oauthExchangeCodes.delete(key);
  }
}

function getGoogleClient() {
  if (!isGoogleOAuthConfigured()) {
    throw new AppError(
      "Google OAuth is not configured on the server.",
      503,
      "GOOGLE_OAUTH_NOT_CONFIGURED"
    );
  }

  const callbackUrl =
    process.env.GOOGLE_CALLBACK_URL ||
    `${getBackendUrl()}/api/auth/google/callback`;

  return new OAuth2Client(
    process.env.GOOGLE_CLIENT_ID.trim(),
    process.env.GOOGLE_CLIENT_SECRET.trim(),
    callbackUrl
  );
}

function createGoogleAuthUrl() {
  cleanupExpiredMaps();
  const client = getGoogleClient();
  const state = crypto.randomBytes(24).toString("hex");
  oauthStates.set(state, { expiresAt: Date.now() + STATE_TTL_MS });

  return client.generateAuthUrl({
    access_type: "online",
    scope: ["openid", "email", "profile"],
    prompt: "select_account",
    state,
  });
}

async function verifyGoogleCallback(code, state) {
  cleanupExpiredMaps();
  if (!state || !oauthStates.has(state)) {
    throw new AppError("Invalid or expired OAuth state.", 400, "INVALID_OAUTH_STATE");
  }
  oauthStates.delete(state);

  const client = getGoogleClient();
  const { tokens } = await client.getToken(code);
  if (!tokens || !tokens.id_token) {
    throw new AppError("Failed to retrieve Google identity token.", 401);
  }

  const ticket = await client.verifyIdToken({
    idToken: tokens.id_token,
    audience: process.env.GOOGLE_CLIENT_ID.trim(),
  });

  const payload = ticket.getPayload();
  if (!payload || !payload.email) {
    throw new AppError("Google account did not provide an email address.", 400);
  }

  return {
    googleId: payload.sub,
    email: payload.email.toLowerCase(),
    emailVerified: Boolean(payload.email_verified),
    fullName: payload.name || payload.email.split("@")[0],
    avatarUrl: payload.picture || null,
  };
}

async function verifyGoogleIdToken(idToken) {
  if (!isGoogleOAuthConfigured()) {
    throw new AppError(
      "Google OAuth is not configured on the server.",
      503,
      "GOOGLE_OAUTH_NOT_CONFIGURED"
    );
  }

  const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID.trim());
  const ticket = await client.verifyIdToken({
    idToken,
    audience: process.env.GOOGLE_CLIENT_ID.trim(),
  });
  const payload = ticket.getPayload();
  if (!payload || !payload.email) {
    throw new AppError("Invalid Google token.", 401);
  }

  return {
    googleId: payload.sub,
    email: payload.email.toLowerCase(),
    emailVerified: Boolean(payload.email_verified),
    fullName: payload.name || payload.email.split("@")[0],
    avatarUrl: payload.picture || null,
  };
}

function createExchangeCode(userId) {
  cleanupExpiredMaps();
  const exchangeCode = crypto.randomBytes(32).toString("hex");
  oauthExchangeCodes.set(exchangeCode, {
    userId,
    expiresAt: Date.now() + EXCHANGE_TTL_MS,
  });
  return exchangeCode;
}

function consumeExchangeCode(exchangeCode) {
  cleanupExpiredMaps();
  const entry = oauthExchangeCodes.get(exchangeCode);
  if (!entry || entry.expiresAt <= Date.now()) {
    oauthExchangeCodes.delete(exchangeCode);
    return null;
  }
  oauthExchangeCodes.delete(exchangeCode);
  return entry.userId;
}

module.exports = {
  createGoogleAuthUrl,
  verifyGoogleCallback,
  verifyGoogleIdToken,
  createExchangeCode,
  consumeExchangeCode,
};
