"use strict";

const jwt = require("jsonwebtoken");
const prisma = require("../config/prisma");

function extractToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }
  if (req.cookies && req.cookies.aura_token) {
    return req.cookies.aura_token;
  }
  return null;
}

async function resolveUserFromToken(token) {
  const decoded = jwt.verify(token, process.env.JWT_SECRET);
  if (!decoded || !decoded.id) {
    return null;
  }

  const user = await prisma.user.findUnique({
    where: { id: decoded.id },
    select: {
      id: true,
      fullName: true,
      username: true,
      email: true,
      avatarUrl: true,
      bio: true,
      role: true,
      isActive: true,
      emailVerified: true,
      tokenVersion: true,
    },
  });

  if (!user || !user.isActive) {
    return null;
  }

  if (
    typeof decoded.tokenVersion === "number" &&
    decoded.tokenVersion !== user.tokenVersion
  ) {
    return null;
  }

  return user;
}

const authenticateToken = async (req, res, next) => {
  const token = extractToken(req);

  if (!token) {
    return res.status(401).json({
      success: false,
      message: "Authentication token is required.",
    });
  }

  try {
    const user = await resolveUserFromToken(token);
    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Invalid, expired, or deactivated user session.",
      });
    }

    req.user = user;
    return next();
  } catch (error) {
    return res.status(401).json({
      success: false,
      message: "Invalid or expired authentication token.",
    });
  }
};

const optionalAuth = async (req, res, next) => {
  const token = extractToken(req);
  if (!token) {
    req.user = null;
    return next();
  }

  try {
    req.user = await resolveUserFromToken(token);
  } catch {
    req.user = null;
  }
  return next();
};

const requireVerified = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: "Authentication required.",
    });
  }
  if (!req.user.emailVerified) {
    return res.status(403).json({
      success: false,
      code: "EMAIL_NOT_VERIFIED",
      message: "Please verify your email address before performing this action.",
    });
  }
  return next();
};

const requireAdmin = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: "Authentication required.",
    });
  }
  if (req.user.role !== "ADMIN") {
    return res.status(403).json({
      success: false,
      message: "Administrator privileges are required.",
    });
  }
  return next();
};

authenticateToken.authenticateToken = authenticateToken;
authenticateToken.optionalAuth = optionalAuth;
authenticateToken.requireVerified = requireVerified;
authenticateToken.requireAdmin = requireAdmin;
authenticateToken.extractToken = extractToken;

module.exports = authenticateToken;
