"use strict";

const express = require("express");
const {
  createPost,
  getHomeFeed,
  getExplorePosts,
  getUserPosts,
  getSavedPosts,
  getPostByIdOrSlug,
  updatePost,
  deletePost,
  likePost,
  unlikePost,
  savePost,
  unsavePost,
  getComments,
  addComment,
  deleteComment,
} = require("../controllers/post.controller");
const {
  authenticateToken,
  optionalAuth,
} = require("../middleware/auth.middleware");
const { mediaUpload } = require("../middleware/upload.middleware");

const router = express.Router();

router.post("/", authenticateToken, mediaUpload.array("media", 10), createPost);
router.get("/feed", authenticateToken, getHomeFeed);
router.get("/explore", optionalAuth, getExplorePosts);
router.get("/saved", authenticateToken, getSavedPosts);
router.get("/user/:userId", optionalAuth, getUserPosts);

router.get("/:idOrSlug", optionalAuth, getPostByIdOrSlug);
router.patch("/:id", authenticateToken, updatePost);
router.delete("/:id", authenticateToken, deletePost);

router.post("/:id/like", authenticateToken, likePost);
router.delete("/:id/like", authenticateToken, unlikePost);

router.post("/:id/save", authenticateToken, savePost);
router.delete("/:id/save", authenticateToken, unsavePost);

router.get("/:id/comments", optionalAuth, getComments);
router.post("/:id/comments", authenticateToken, addComment);
router.delete("/:postId/comments/:commentId", authenticateToken, deleteComment);

module.exports = router;
