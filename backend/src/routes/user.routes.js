"use strict";

const express = require("express");
const {
  getProfile,
  updateMyProfile,
  uploadAvatar,
  removeAvatar,
  uploadCover,
  removeCover,
  followUser,
  unfollowUser,
  getFollowers,
  getFollowing,
  searchUsers,
  getSuggestedUsers,
} = require("../controllers/user.controller");
const {
  authenticateToken,
  optionalAuth,
} = require("../middleware/auth.middleware");
const { imageUpload } = require("../middleware/upload.middleware");

const router = express.Router();

router.get("/search", optionalAuth, searchUsers);
router.get("/suggestions", authenticateToken, getSuggestedUsers);

router.patch("/me/profile", authenticateToken, updateMyProfile);
router.post(
  "/me/avatar",
  authenticateToken,
  imageUpload.single("avatar"),
  uploadAvatar
);
router.delete("/me/avatar", authenticateToken, removeAvatar);
router.post(
  "/me/cover",
  authenticateToken,
  imageUpload.single("cover"),
  uploadCover
);
router.delete("/me/cover", authenticateToken, removeCover);

router.post("/:userId/follow", authenticateToken, followUser);
router.delete("/:userId/follow", authenticateToken, unfollowUser);
router.get("/:userId/followers", optionalAuth, getFollowers);
router.get("/:userId/following", optionalAuth, getFollowing);

router.get("/:username", optionalAuth, getProfile);

module.exports = router;
