"use strict";

const express = require("express");
const {
  createStory,
  getStoryFeed,
  getMyStories,
  recordStoryView,
  getStoryViews,
  deleteStory,
  getUserHighlights,
  createHighlight,
  updateHighlight,
  deleteHighlight,
  addStoryToHighlight,
  removeStoryFromHighlight,
} = require("../controllers/story.controller");
const {
  authenticateToken,
  optionalAuth,
} = require("../middleware/auth.middleware");
const { mediaUpload, imageUpload } = require("../middleware/upload.middleware");

const router = express.Router();

// Stories
router.post("/", authenticateToken, mediaUpload.single("media"), createStory);
router.get("/feed", authenticateToken, getStoryFeed);
router.get("/mine", authenticateToken, getMyStories);
router.post("/:id/view", authenticateToken, recordStoryView);
router.get("/:id/views", authenticateToken, getStoryViews);
router.delete("/:id", authenticateToken, deleteStory);

// Highlights
router.get("/highlights/user/:userId", optionalAuth, getUserHighlights);
router.post(
  "/highlights",
  authenticateToken,
  imageUpload.single("cover"),
  createHighlight
);
router.patch("/highlights/:id", authenticateToken, updateHighlight);
router.delete("/highlights/:id", authenticateToken, deleteHighlight);
router.post("/highlights/:id/stories", authenticateToken, addStoryToHighlight);
router.delete(
  "/highlights/:id/stories/:storyId",
  authenticateToken,
  removeStoryFromHighlight
);

module.exports = router;
