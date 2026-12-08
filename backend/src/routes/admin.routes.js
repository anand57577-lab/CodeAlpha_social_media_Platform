"use strict";

const express = require("express");
const {
  getPlatformStats,
  listUsers,
  getUserDetail,
  updateUserStatus,
  updateUserVerification,
  listPosts,
  getPostDetail,
  deletePost,
  listComments,
  deleteComment,
  listFollows,
  listStoriesAndHighlights,
  deleteStory,
  deleteHighlight,
  listNotifications,
} = require("../controllers/admin.controller");
const {
  authenticateToken,
  requireAdmin,
} = require("../middleware/auth.middleware");

const router = express.Router();

router.use(authenticateToken, requireAdmin);

router.get("/stats", getPlatformStats);

router.get("/users", listUsers);
router.get("/users/:id", getUserDetail);
router.patch("/users/:id/status", updateUserStatus);
router.patch("/users/:id/verify", updateUserVerification);

router.get("/posts", listPosts);
router.get("/posts/:id", getPostDetail);
router.delete("/posts/:id", deletePost);

router.get("/comments", listComments);
router.delete("/comments/:id", deleteComment);

router.get("/follows", listFollows);

router.get("/stories", listStoriesAndHighlights);
router.delete("/stories/:id", deleteStory);
router.delete("/highlights/:id", deleteHighlight);

router.get("/notifications", listNotifications);

module.exports = router;
