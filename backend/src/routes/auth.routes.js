"use strict";

const express = require("express");
const {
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
} = require("../controllers/auth.controller");
const { authenticateToken } = require("../middleware/auth.middleware");
const {
  authLimiter,
  verificationLimiter,
} = require("../middleware/rateLimit.middleware");
const { imageUpload } = require("../middleware/upload.middleware");

const router = express.Router();

router.post(
  "/register",
  authLimiter,
  imageUpload.single("profilePicture"),
  register
);
router.post("/verify-email", verificationLimiter, verifyEmail);
router.post("/resend-verification", verificationLimiter, resendVerification);

router.post("/login", authLimiter, login);
router.post("/admin/login", authLimiter, adminLogin);

router.post("/forgot-password", verificationLimiter, forgotPassword);
router.post("/reset-password", authLimiter, resetPassword);

router.get("/google", googleAuthRedirect);
router.get("/google/callback", googleAuthCallback);
router.post("/google/exchange", authLimiter, googleAuthExchange);
router.post("/google", authLimiter, googleTokenLogin);

router.get("/me", authenticateToken, me);
router.post("/logout", logout);
router.post("/change-password", authenticateToken, changePassword);

module.exports = router;
