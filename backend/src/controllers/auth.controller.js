"use strict";

const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const prisma = require("../config/prisma");
const { getFrontendUrl } = require("../config/env");
const {
  uploadBufferToCloudinary,
  deleteFromCloudinary,
} = require("../services/cloudinary.service");
const {
  sendVerificationEmail,
  sendPasswordResetEmail,
} = require("../services/email.service");
const {
  createGoogleAuthUrl,
  verifyGoogleCallback,
  verifyGoogleIdToken,
  createExchangeCode,
  consumeExchangeCode,
} = require("../services/googleAuth.service");
const {
  sanitizeString,
  isValidEmail,
  isValidUsername,
  hashToken,
  SELF_USER_SELECT,
} = require("../utils/validation");

const OTP_TTL_MS = 15 * 60 * 1000;
const RESET_TTL_MS = 30 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;

function signAuthToken(user, rememberMe = true) {
  const expiresIn = rememberMe
    ? process.env.JWT_EXPIRES_IN || "7d"
    : "1d";

  return jwt.sign(
    {
      id: user.id,
      role: user.role,
      tokenVersion: user.tokenVersion,
    },
    process.env.JWT_SECRET,
    { expiresIn }
  );
}

function setAuthCookie(res, token, rememberMe = true) {
  const isProd = process.env.NODE_ENV === "production";
  res.cookie("aura_token", token, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? "none" : "lax",
    maxAge: rememberMe ? 7 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000,
    path: "/",
  });
}

function formatSafeUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    fullName: user.fullName,
    username: user.username,
    email: user.email,
    avatarUrl: user.avatarUrl,
    bio: user.bio,
    role: user.role,
    emailVerified: user.emailVerified,
    isActive: user.isActive,
    profile: user.profile || null,
    createdAt: user.createdAt,
  };
}

async function generateUniqueUsername(baseInput) {
  const cleaned =
    (baseInput || "aura_user")
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, "_")
      .replace(/_+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 22) || "aura_user";

  const candidate = cleaned.length >= 3 ? cleaned : `${cleaned}_user`;
  const existing = await prisma.user.findUnique({
    where: { username: candidate },
    select: { id: true },
  });
  if (!existing) return candidate;

  for (let i = 0; i < 8; i += 1) {
    const suffix = crypto.randomInt(100, 9999);
    const attempt = `${candidate.slice(0, 24)}_${suffix}`;
    const taken = await prisma.user.findUnique({
      where: { username: attempt },
      select: { id: true },
    });
    if (!taken) return attempt;
  }

  return `aura_${crypto.randomBytes(4).toString("hex")}`;
}

async function issueVerificationToken(user) {
  const otp = String(crypto.randomInt(100000, 1000000));
  const rawToken = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + OTP_TTL_MS);

  await prisma.emailVerificationToken.deleteMany({
    where: { userId: user.id },
  });

  await prisma.emailVerificationToken.create({
    data: {
      userId: user.id,
      otpHash: hashToken(otp),
      tokenHash: hashToken(rawToken),
      expiresAt,
      lastSentAt: new Date(),
    },
  });

  const verificationLink = `${getFrontendUrl()}/verify-email.html?token=${encodeURIComponent(
    rawToken
  )}&email=${encodeURIComponent(user.email)}`;

  const emailResult = await sendVerificationEmail({
    to: user.email,
    fullName: user.fullName,
    otp,
    verificationLink,
  });

  return emailResult;
}

const register = async (req, res, next) => {
  let uploadedAvatar = null;

  try {
    let { fullName, username, email, password } = req.body || {};

    if (!fullName || !username || !email || !password) {
      return res.status(400).json({
        success: false,
        message: "All fields are required.",
      });
    }

    fullName = sanitizeString(fullName, 100);
    username = sanitizeString(username, 30).toLowerCase();
    email = sanitizeString(email, 254).toLowerCase();

    if (fullName.length < 2 || fullName.length > 100) {
      return res.status(400).json({
        success: false,
        message: "Full name must be between 2 and 100 characters.",
      });
    }

    if (!isValidUsername(username)) {
      return res.status(400).json({
        success: false,
        message:
          "Username must be 3–30 characters and contain only lowercase letters, numbers or underscores.",
      });
    }

    if (!isValidEmail(email)) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid email address.",
      });
    }

    if (typeof password !== "string" || password.length < 8 || password.length > 72) {
      return res.status(400).json({
        success: false,
        message: "Password must be between 8 and 72 characters.",
      });
    }

    const existingUser = await prisma.user.findFirst({
      where: { OR: [{ email }, { username }] },
      select: { email: true, username: true },
    });

    if (existingUser) {
      if (existingUser.email === email) {
        return res.status(409).json({
          success: false,
          message: "An account with this email already exists.",
        });
      }
      return res.status(409).json({
        success: false,
        message: "This username is already taken.",
      });
    }

    if (req.file) {
      uploadedAvatar = await uploadBufferToCloudinary(req.file.buffer, {
        folder: "aura/avatars",
        resourceType: "image",
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const user = await prisma.user.create({
      data: {
        fullName,
        username,
        email,
        passwordHash,
        avatarUrl: uploadedAvatar ? uploadedAvatar.url : null,
        avatarPublicId: uploadedAvatar ? uploadedAvatar.publicId : null,
        role: "USER",
        emailVerified: false,
        profile: {
          create: {},
        },
      },
      select: SELF_USER_SELECT,
    });

    let emailResult = { sent: false };
    try {
      emailResult = await issueVerificationToken(user);
    } catch (mailError) {
      console.error("Verification email dispatch error:", mailError.message);
      emailResult = { sent: false, reason: "EMAIL_SEND_FAILED" };
    }

    return res.status(201).json({
      success: true,
      requiresVerification: true,
      emailSent: Boolean(emailResult.sent),
      emailReason: emailResult.reason || null,
      message: emailResult.sent
        ? "Account created! Please check your email for your 6-digit verification code."
        : emailResult.reason === "EMAIL_SEND_FAILED"
          ? "Account created, but sending the verification email failed. Please click Resend."
          : "Account created! Configure SMTP email credentials in backend/.env to send verification emails.",
      user: formatSafeUser(user),
    });
  } catch (error) {
    if (uploadedAvatar?.publicId) {
      await deleteFromCloudinary(uploadedAvatar.publicId, "IMAGE");
    }

    if (error.code === "P2002") {
      return res.status(409).json({
        success: false,
        message: "Email or username is already registered.",
      });
    }

    return next(error);
  }
};

const verifyEmail = async (req, res, next) => {
  try {
    const email = sanitizeString(req.body?.email || req.query?.email || "", 254).toLowerCase();
    const otp = sanitizeString(req.body?.otp || "", 12);
    const token = sanitizeString(req.body?.token || req.query?.token || "", 128);

    if (!token && (!email || !otp)) {
      return res.status(400).json({
        success: false,
        message: "Provide a verification token or your email and 6-digit OTP code.",
      });
    }

    let record = null;

    if (token) {
      record = await prisma.emailVerificationToken.findUnique({
        where: { tokenHash: hashToken(token) },
        include: { user: { select: SELF_USER_SELECT } },
      });
    } else {
      const user = await prisma.user.findUnique({
        where: { email },
        select: { id: true, emailVerified: true },
      });

      if (!user) {
        return res.status(400).json({
          success: false,
          message: "Invalid or expired verification code.",
        });
      }

      if (user.emailVerified) {
        return res.status(200).json({
          success: true,
          message: "Your email is already verified. You can sign in now.",
        });
      }

      const latest = await prisma.emailVerificationToken.findFirst({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        include: { user: { select: SELF_USER_SELECT } },
      });

      if (!latest) {
        return res.status(400).json({
          success: false,
          message: "No active verification code found. Please request a new one.",
        });
      }

      if (latest.attempts >= 5) {
        return res.status(429).json({
          success: false,
          message: "Too many incorrect attempts. Please request a new verification code.",
        });
      }

      if (latest.otpHash !== hashToken(otp)) {
        await prisma.emailVerificationToken.update({
          where: { id: latest.id },
          data: { attempts: { increment: 1 } },
        });
        return res.status(400).json({
          success: false,
          message: "Invalid verification code.",
        });
      }

      record = latest;
    }

    if (!record || record.expiresAt <= new Date()) {
      return res.status(400).json({
        success: false,
        message: "Verification code or link has expired. Please request a new one.",
      });
    }

    const updatedUser = await prisma.$transaction(async (tx) => {
      const u = await tx.user.update({
        where: { id: record.userId },
        data: {
          emailVerified: true,
          emailVerifiedAt: new Date(),
          lastLoginAt: new Date(),
        },
        select: {
          ...SELF_USER_SELECT,
          tokenVersion: true,
        },
      });
      await tx.emailVerificationToken.deleteMany({
        where: { userId: record.userId },
      });
      return u;
    });

    const authToken = signAuthToken(updatedUser, true);
    setAuthCookie(res, authToken, true);

    return res.status(200).json({
      success: true,
      message: "Email verified successfully! Welcome to Aura.",
      token: authToken,
      user: formatSafeUser(updatedUser),
    });
  } catch (error) {
    return next(error);
  }
};

const resendVerification = async (req, res, next) => {
  try {
    const email = sanitizeString(req.body?.email || "", 254).toLowerCase();
    if (!isValidEmail(email)) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid email address.",
      });
    }

    const user = await prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        fullName: true,
        email: true,
        emailVerified: true,
        isActive: true,
      },
    });

    if (!user || !user.isActive) {
      return res.status(200).json({
        success: true,
        message: "If an unverified account exists for this email, a new code has been sent.",
      });
    }

    if (user.emailVerified) {
      return res.status(200).json({
        success: true,
        alreadyVerified: true,
        message: "This email is already verified. You can sign in.",
      });
    }

    const latest = await prisma.emailVerificationToken.findFirst({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
    });

    if (latest && Date.now() - latest.lastSentAt.getTime() < RESEND_COOLDOWN_MS) {
      const waitSeconds = Math.ceil(
        (RESEND_COOLDOWN_MS - (Date.now() - latest.lastSentAt.getTime())) / 1000
      );
      return res.status(429).json({
        success: false,
        message: `Please wait ${waitSeconds} seconds before requesting another verification email.`,
      });
    }

    const result = await issueVerificationToken(user);
    if (!result.sent) {
      return res.status(503).json({
        success: false,
        code: "EMAIL_NOT_CONFIGURED",
        message: "Email service is not configured on the server.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "A new verification code has been sent to your email.",
    });
  } catch (error) {
    return next(error);
  }
};

const login = async (req, res, next) => {
  try {
    const { email, password, rememberMe = true } = req.body || {};

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Email and password are required.",
      });
    }

    const normalizedEmail = sanitizeString(email, 254).toLowerCase();

    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      include: {
        profile: {
          select: {
            id: true,
            headline: true,
            website: true,
            location: true,
            coverUrl: true,
            isPrivate: true,
          },
        },
      },
    });

    if (!user || !user.passwordHash) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        code: "ACCOUNT_DEACTIVATED",
        message: "This account has been deactivated. Please contact an administrator.",
      });
    }

    if (!user.emailVerified) {
      return res.status(403).json({
        success: false,
        code: "EMAIL_NOT_VERIFIED",
        email: user.email,
        message: "Please verify your email address before signing in.",
      });
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const token = signAuthToken(user, Boolean(rememberMe));
    setAuthCookie(res, token, Boolean(rememberMe));

    return res.status(200).json({
      success: true,
      message: "Login successful!",
      token,
      user: formatSafeUser(user),
    });
  } catch (error) {
    return next(error);
  }
};

const adminLogin = async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Admin email and password are required.",
      });
    }

    const normalizedEmail = sanitizeString(email, 254).toLowerCase();
    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      include: { profile: true },
    });

    if (!user || !user.passwordHash) {
      return res.status(401).json({
        success: false,
        message: "Invalid administrator credentials.",
      });
    }

    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
    if (!isPasswordValid || user.role !== "ADMIN") {
      return res.status(401).json({
        success: false,
        message: "Invalid administrator credentials.",
      });
    }

    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        message: "Administrator account is deactivated.",
      });
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const token = signAuthToken(user, false);
    setAuthCookie(res, token, false);

    return res.status(200).json({
      success: true,
      message: "Admin login successful.",
      token,
      user: formatSafeUser(user),
    });
  } catch (error) {
    return next(error);
  }
};

const forgotPassword = async (req, res, next) => {
  try {
    const email = sanitizeString(req.body?.email || "", 254).toLowerCase();
    if (!isValidEmail(email)) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid email address.",
      });
    }

    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, fullName: true, email: true, isActive: true },
    });

    if (user && user.isActive) {
      const rawToken = crypto.randomBytes(32).toString("hex");
      await prisma.passwordResetToken.deleteMany({
        where: { userId: user.id, usedAt: null },
      });
      await prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash: hashToken(rawToken),
          expiresAt: new Date(Date.now() + RESET_TTL_MS),
        },
      });

      const resetLink = `${getFrontendUrl()}/reset-password.html?token=${encodeURIComponent(
        rawToken
      )}`;

      try {
        const result = await sendPasswordResetEmail({
          to: user.email,
          fullName: user.fullName,
          resetLink,
        });
        if (!result.sent) {
          return res.status(503).json({
            success: false,
            code: "EMAIL_NOT_CONFIGURED",
            message: "Email service is not configured on the server yet.",
          });
        }
      } catch (mailErr) {
        console.error("Password reset email error:", mailErr.message);
        return res.status(502).json({
          success: false,
          message: "Unable to send password reset email right now.",
        });
      }
    }

    return res.status(200).json({
      success: true,
      message:
        "If an account exists with that email, a password reset link has been sent.",
    });
  } catch (error) {
    return next(error);
  }
};

const resetPassword = async (req, res, next) => {
  try {
    const token = sanitizeString(req.body?.token || "", 128);
    const password = req.body?.password;

    if (!token) {
      return res.status(400).json({
        success: false,
        message: "Reset token is required.",
      });
    }

    if (typeof password !== "string" || password.length < 8 || password.length > 72) {
      return res.status(400).json({
        success: false,
        message: "Password must be between 8 and 72 characters.",
      });
    }

    const record = await prisma.passwordResetToken.findUnique({
      where: { tokenHash: hashToken(token) },
      select: { id: true, userId: true, expiresAt: true, usedAt: true },
    });

    if (!record || record.usedAt || record.expiresAt <= new Date()) {
      return res.status(400).json({
        success: false,
        message: "Password reset link is invalid or has expired.",
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    await prisma.$transaction([
      prisma.user.update({
        where: { id: record.userId },
        data: {
          passwordHash,
          tokenVersion: { increment: 1 },
          emailVerified: true,
          emailVerifiedAt: new Date(),
        },
      }),
      prisma.passwordResetToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
    ]);

    return res.status(200).json({
      success: true,
      message: "Your password has been reset. You can now sign in.",
    });
  } catch (error) {
    return next(error);
  }
};

async function upsertGoogleUser(googleProfile) {
  let user = await prisma.user.findFirst({
    where: {
      OR: [
        { googleId: googleProfile.googleId },
        { email: googleProfile.email },
      ],
    },
    include: { profile: true },
  });

  if (user) {
    if (!user.isActive) {
      return { deactivated: true };
    }
    user = await prisma.user.update({
      where: { id: user.id },
      data: {
        googleId: user.googleId || googleProfile.googleId,
        avatarUrl: user.avatarUrl || googleProfile.avatarUrl,
        emailVerified: true,
        emailVerifiedAt: user.emailVerifiedAt || new Date(),
        lastLoginAt: new Date(),
        profile: user.profile ? undefined : { create: {} },
      },
      include: { profile: true },
    });
    return { user };
  }

  const username = await generateUniqueUsername(
    googleProfile.email.split("@")[0] || googleProfile.fullName
  );

  user = await prisma.user.create({
    data: {
      fullName: sanitizeString(googleProfile.fullName, 100) || "Aura User",
      username,
      email: googleProfile.email,
      googleId: googleProfile.googleId,
      avatarUrl: googleProfile.avatarUrl,
      emailVerified: true,
      emailVerifiedAt: new Date(),
      lastLoginAt: new Date(),
      role: "USER",
      profile: { create: {} },
    },
    include: { profile: true },
  });

  return { user };
}

const googleAuthRedirect = (req, res) => {
  try {
    const authUrl = createGoogleAuthUrl();
    return res.redirect(authUrl);
  } catch (error) {
    const frontendUrl = getFrontendUrl();
    return res.redirect(
      `${frontendUrl}/login.html?oauth_error=${encodeURIComponent(
        error.message || "Google OAuth is not configured."
      )}`
    );
  }
};

const googleAuthCallback = async (req, res) => {
  const frontendUrl = getFrontendUrl();
  try {
    const { code, state, error } = req.query;
    if (error) {
      return res.redirect(
        `${frontendUrl}/login.html?oauth_error=${encodeURIComponent(
          "Google sign-in was cancelled or denied."
        )}`
      );
    }

    if (!code) {
      return res.redirect(
        `${frontendUrl}/login.html?oauth_error=${encodeURIComponent(
          "Missing authorization code from Google."
        )}`
      );
    }

    const googleProfile = await verifyGoogleCallback(code, state);
    const { user, deactivated } = await upsertGoogleUser(googleProfile);

    if (deactivated) {
      return res.redirect(
        `${frontendUrl}/login.html?oauth_error=${encodeURIComponent(
          "This account has been deactivated."
        )}`
      );
    }

    const exchangeCode = createExchangeCode(user.id);
    return res.redirect(
      `${frontendUrl}/login.html?oauth_code=${encodeURIComponent(exchangeCode)}`
    );
  } catch (err) {
    return res.redirect(
      `${frontendUrl}/login.html?oauth_error=${encodeURIComponent(
        err.message || "Google authentication failed."
      )}`
    );
  }
};

const googleAuthExchange = async (req, res, next) => {
  try {
    const code = sanitizeString(req.body?.code || "", 128);
    if (!code) {
      return res.status(400).json({
        success: false,
        message: "OAuth exchange code is required.",
      });
    }

    const userId = consumeExchangeCode(code);
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "OAuth session expired. Please sign in with Google again.",
      });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true },
    });

    if (!user || !user.isActive) {
      return res.status(403).json({
        success: false,
        message: "Account not found or deactivated.",
      });
    }

    const token = signAuthToken(user, true);
    setAuthCookie(res, token, true);

    return res.status(200).json({
      success: true,
      message: "Signed in with Google!",
      token,
      user: formatSafeUser(user),
    });
  } catch (error) {
    return next(error);
  }
};

const googleTokenLogin = async (req, res, next) => {
  try {
    const credential = req.body?.credential;
    if (!credential) {
      return res.status(400).json({
        success: false,
        message: "Google ID token credential is required.",
      });
    }

    const googleProfile = await verifyGoogleIdToken(credential);
    const { user, deactivated } = await upsertGoogleUser(googleProfile);

    if (deactivated) {
      return res.status(403).json({
        success: false,
        message: "This account has been deactivated.",
      });
    }

    const token = signAuthToken(user, true);
    setAuthCookie(res, token, true);

    return res.status(200).json({
      success: true,
      message: "Signed in with Google!",
      token,
      user: formatSafeUser(user),
    });
  } catch (error) {
    return next(error);
  }
};

const me = async (req, res, next) => {
  try {
    const [user, unreadNotifications] = await Promise.all([
      prisma.user.findUnique({
        where: { id: req.user.id },
        select: {
          ...SELF_USER_SELECT,
          _count: {
            select: {
              posts: true,
              followers: true,
              following: true,
            },
          },
        },
      }),
      prisma.notification.count({
        where: { recipientId: req.user.id, isRead: false },
      }),
    ]);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    return res.status(200).json({
      success: true,
      user: {
        ...formatSafeUser(user),
        stats: {
          posts: user._count.posts,
          followers: user._count.followers,
          following: user._count.following,
          unreadNotifications,
        },
      },
    });
  } catch (error) {
    return next(error);
  }
};

const logout = (req, res) => {
  const isProd = process.env.NODE_ENV === "production";
  res.clearCookie("aura_token", {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? "none" : "lax",
    path: "/",
  });
  return res.status(200).json({
    success: true,
    message: "Logged out successfully.",
  });
};

const changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body || {};

    if (!newPassword || typeof newPassword !== "string" || newPassword.length < 8 || newPassword.length > 72) {
      return res.status(400).json({
        success: false,
        message: "New password must be between 8 and 72 characters.",
      });
    }

    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
    });

    if (!user) {
      return res.status(404).json({ success: false, message: "User not found." });
    }

    if (user.passwordHash) {
      if (!currentPassword) {
        return res.status(400).json({
          success: false,
          message: "Current password is required.",
        });
      }
      const valid = await bcrypt.compare(currentPassword, user.passwordHash);
      if (!valid) {
        return res.status(401).json({
          success: false,
          message: "Current password is incorrect.",
        });
      }
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        tokenVersion: { increment: 1 },
      },
      include: { profile: true },
    });

    const token = signAuthToken(updated, true);
    setAuthCookie(res, token, true);

    return res.status(200).json({
      success: true,
      message: "Password updated successfully.",
      token,
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  register,
  verifyEmail,
  resendVerification,
  login,
  adminLogin,
  forgotPassword,
  resetPassword,
  googleAuthRedirect,
  googleAuthCallback,
  googleAuthExchange,
  googleTokenLogin,
  me,
  logout,
  changePassword,
};
