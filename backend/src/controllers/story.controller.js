"use strict";

const prisma = require("../config/prisma");
const {
  uploadBufferToCloudinary,
  deleteFromCloudinary,
} = require("../services/cloudinary.service");
const {
  sanitizeString,
  isValidUuid,
  PUBLIC_USER_SELECT,
} = require("../utils/validation");

const STORY_TTL_MS = 24 * 60 * 60 * 1000;

const createStory = async (req, res, next) => {
  let uploaded = null;
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "Please choose an image or video for your story.",
      });
    }

    const caption = sanitizeString(req.body?.caption || "", 300) || null;
    const resourceType = req.file.mimetype.startsWith("video/")
      ? "video"
      : "image";

    uploaded = await uploadBufferToCloudinary(req.file.buffer, {
      folder: "aura/stories",
      resourceType,
    });

    const story = await prisma.story.create({
      data: {
        authorId: req.user.id,
        mediaUrl: uploaded.url,
        mediaPublicId: uploaded.publicId,
        mediaType: uploaded.mediaType,
        caption,
        expiresAt: new Date(Date.now() + STORY_TTL_MS),
      },
      include: {
        author: { select: PUBLIC_USER_SELECT },
        _count: { select: { views: true } },
      },
    });

    return res.status(201).json({
      success: true,
      message: "Story added for 24 hours.",
      story: {
        ...story,
        viewsCount: story._count.views,
        isOwner: true,
      },
    });
  } catch (error) {
    if (uploaded?.publicId) {
      await deleteFromCloudinary(uploaded.publicId, uploaded.mediaType);
    }
    return next(error);
  }
};

const getStoryFeed = async (req, res, next) => {
  try {
    const now = new Date();
    const following = await prisma.follow.findMany({
      where: { followerId: req.user.id },
      select: { followingId: true },
    });

    const authorIds = [req.user.id, ...following.map((f) => f.followingId)];

    const stories = await prisma.story.findMany({
      where: {
        authorId: { in: authorIds },
        expiresAt: { gt: now },
        author: { isActive: true },
      },
      orderBy: { createdAt: "asc" },
      include: {
        author: { select: PUBLIC_USER_SELECT },
        views: {
          where: { viewerId: req.user.id },
          select: { id: true },
        },
        _count: { select: { views: true } },
      },
    });

    const groupMap = new Map();
    for (const story of stories) {
      if (!groupMap.has(story.authorId)) {
        groupMap.set(story.authorId, {
          author: story.author,
          isSelf: story.authorId === req.user.id,
          hasUnviewed: false,
          stories: [],
        });
      }

      const group = groupMap.get(story.authorId);
      const hasViewed = story.views.length > 0;
      if (!hasViewed && !group.isSelf) {
        group.hasUnviewed = true;
      }

      group.stories.push({
        id: story.id,
        mediaUrl: story.mediaUrl,
        mediaType: story.mediaType,
        caption: story.caption,
        expiresAt: story.expiresAt,
        createdAt: story.createdAt,
        hasViewed,
        viewsCount: story._count.views,
        isOwner: story.authorId === req.user.id,
      });
    }

    const groups = Array.from(groupMap.values()).sort((a, b) => {
      if (a.isSelf !== b.isSelf) return a.isSelf ? -1 : 1;
      if (a.hasUnviewed !== b.hasUnviewed) return a.hasUnviewed ? -1 : 1;
      return 0;
    });

    return res.status(200).json({
      success: true,
      storyGroups: groups,
    });
  } catch (error) {
    return next(error);
  }
};

const getMyStories = async (req, res, next) => {
  try {
    const stories = await prisma.story.findMany({
      where: { authorId: req.user.id },
      orderBy: { createdAt: "desc" },
      include: {
        _count: { select: { views: true } },
      },
    });

    const now = Date.now();
    return res.status(200).json({
      success: true,
      stories: stories.map((s) => ({
        id: s.id,
        mediaUrl: s.mediaUrl,
        mediaType: s.mediaType,
        caption: s.caption,
        expiresAt: s.expiresAt,
        createdAt: s.createdAt,
        isActive: s.expiresAt.getTime() > now,
        viewsCount: s._count.views,
      })),
    });
  } catch (error) {
    return next(error);
  }
};

const recordStoryView = async (req, res, next) => {
  try {
    const storyId = req.params.id;
    if (!isValidUuid(storyId)) {
      return res.status(400).json({ success: false, message: "Invalid story ID." });
    }

    const story = await prisma.story.findUnique({
      where: { id: storyId },
      select: { id: true, authorId: true },
    });

    if (!story) {
      return res.status(404).json({ success: false, message: "Story not found." });
    }

    if (story.authorId !== req.user.id) {
      await prisma.storyView.upsert({
        where: {
          storyId_viewerId: { storyId, viewerId: req.user.id },
        },
        create: { storyId, viewerId: req.user.id },
        update: { viewedAt: new Date() },
      });
    }

    const viewsCount = await prisma.storyView.count({ where: { storyId } });

    return res.status(200).json({
      success: true,
      viewsCount,
    });
  } catch (error) {
    return next(error);
  }
};

const getStoryViews = async (req, res, next) => {
  try {
    const storyId = req.params.id;
    if (!isValidUuid(storyId)) {
      return res.status(400).json({ success: false, message: "Invalid story ID." });
    }

    const story = await prisma.story.findUnique({
      where: { id: storyId },
      select: { id: true, authorId: true },
    });

    if (!story) {
      return res.status(404).json({ success: false, message: "Story not found." });
    }

    if (story.authorId !== req.user.id && req.user.role !== "ADMIN") {
      return res.status(403).json({
        success: false,
        message: "Only the story author can see story viewers.",
      });
    }

    const views = await prisma.storyView.findMany({
      where: { storyId },
      orderBy: { viewedAt: "desc" },
      include: {
        viewer: { select: PUBLIC_USER_SELECT },
      },
    });

    return res.status(200).json({
      success: true,
      views: views.map((v) => ({
        viewedAt: v.viewedAt,
        viewer: v.viewer,
      })),
    });
  } catch (error) {
    return next(error);
  }
};

const deleteStory = async (req, res, next) => {
  try {
    const storyId = req.params.id;
    if (!isValidUuid(storyId)) {
      return res.status(400).json({ success: false, message: "Invalid story ID." });
    }

    const story = await prisma.story.findUnique({
      where: { id: storyId },
    });

    if (!story) {
      return res.status(404).json({ success: false, message: "Story not found." });
    }

    if (story.authorId !== req.user.id && req.user.role !== "ADMIN") {
      return res.status(403).json({
        success: false,
        message: "You do not have permission to delete this story.",
      });
    }

    await deleteFromCloudinary(story.mediaPublicId, story.mediaType);
    await prisma.story.delete({ where: { id: storyId } });

    return res.status(200).json({
      success: true,
      message: "Story deleted.",
    });
  } catch (error) {
    return next(error);
  }
};

// Highlights

const getUserHighlights = async (req, res, next) => {
  try {
    const userId = req.params.userId;
    if (!isValidUuid(userId)) {
      return res.status(400).json({ success: false, message: "Invalid user ID." });
    }

    const highlights = await prisma.highlight.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      include: {
        stories: {
          orderBy: { order: "asc" },
          include: {
            story: {
              select: {
                id: true,
                mediaUrl: true,
                mediaType: true,
                caption: true,
                createdAt: true,
                expiresAt: true,
              },
            },
          },
        },
      },
    });

    return res.status(200).json({
      success: true,
      highlights: highlights.map((h) => ({
        id: h.id,
        title: h.title,
        coverUrl: h.coverUrl || h.stories[0]?.story?.mediaUrl || null,
        createdAt: h.createdAt,
        stories: h.stories.map((item) => item.story),
      })),
    });
  } catch (error) {
    return next(error);
  }
};

const createHighlight = async (req, res, next) => {
  let uploadedCover = null;
  try {
    const title = sanitizeString(req.body?.title || "", 60);
    if (!title) {
      return res.status(400).json({
        success: false,
        message: "Highlight title is required.",
      });
    }

    let storyIds = req.body?.storyIds || [];
    if (typeof storyIds === "string") {
      try {
        storyIds = JSON.parse(storyIds);
      } catch {
        storyIds = storyIds.split(",").map((s) => s.trim()).filter(Boolean);
      }
    }
    if (!Array.isArray(storyIds)) {
      storyIds = [];
    }

    const validStoryIds = storyIds.filter(isValidUuid);
    let ownedStories = [];
    if (validStoryIds.length > 0) {
      ownedStories = await prisma.story.findMany({
        where: {
          id: { in: validStoryIds },
          authorId: req.user.id,
        },
        select: { id: true, mediaUrl: true },
      });
    }

    if (req.file) {
      uploadedCover = await uploadBufferToCloudinary(req.file.buffer, {
        folder: "aura/highlights",
        resourceType: "image",
      });
    }

    const coverUrl =
      uploadedCover?.url || ownedStories[0]?.mediaUrl || null;

    const highlight = await prisma.highlight.create({
      data: {
        userId: req.user.id,
        title,
        coverUrl,
        coverPublicId: uploadedCover?.publicId || null,
        stories:
          ownedStories.length > 0
            ? {
                create: ownedStories.map((s, idx) => ({
                  storyId: s.id,
                  order: idx,
                })),
              }
            : undefined,
      },
      include: {
        stories: {
          orderBy: { order: "asc" },
          include: { story: true },
        },
      },
    });

    return res.status(201).json({
      success: true,
      message: "Highlight created.",
      highlight: {
        id: highlight.id,
        title: highlight.title,
        coverUrl: highlight.coverUrl,
        createdAt: highlight.createdAt,
        stories: highlight.stories.map((item) => item.story),
      },
    });
  } catch (error) {
    if (uploadedCover?.publicId) {
      await deleteFromCloudinary(uploadedCover.publicId, "IMAGE");
    }
    return next(error);
  }
};

const updateHighlight = async (req, res, next) => {
  try {
    const id = req.params.id;
    if (!isValidUuid(id)) {
      return res.status(400).json({ success: false, message: "Invalid highlight ID." });
    }

    const highlight = await prisma.highlight.findUnique({ where: { id } });
    if (!highlight) {
      return res.status(404).json({ success: false, message: "Highlight not found." });
    }
    if (highlight.userId !== req.user.id) {
      return res.status(403).json({ success: false, message: "Forbidden." });
    }

    const title = sanitizeString(req.body?.title || "", 60);
    if (!title) {
      return res.status(400).json({
        success: false,
        message: "Highlight title cannot be empty.",
      });
    }

    const updated = await prisma.highlight.update({
      where: { id },
      data: { title },
    });

    return res.status(200).json({
      success: true,
      message: "Highlight updated.",
      highlight: updated,
    });
  } catch (error) {
    return next(error);
  }
};

const deleteHighlight = async (req, res, next) => {
  try {
    const id = req.params.id;
    if (!isValidUuid(id)) {
      return res.status(400).json({ success: false, message: "Invalid highlight ID." });
    }

    const highlight = await prisma.highlight.findUnique({ where: { id } });
    if (!highlight) {
      return res.status(404).json({ success: false, message: "Highlight not found." });
    }

    if (highlight.userId !== req.user.id && req.user.role !== "ADMIN") {
      return res.status(403).json({ success: false, message: "Forbidden." });
    }

    if (highlight.coverPublicId) {
      await deleteFromCloudinary(highlight.coverPublicId, "IMAGE");
    }

    await prisma.highlight.delete({ where: { id } });

    return res.status(200).json({
      success: true,
      message: "Highlight deleted.",
    });
  } catch (error) {
    return next(error);
  }
};

const addStoryToHighlight = async (req, res, next) => {
  try {
    const highlightId = req.params.id;
    const storyId = req.body?.storyId;
    if (!isValidUuid(highlightId) || !isValidUuid(storyId)) {
      return res.status(400).json({ success: false, message: "Invalid ID." });
    }

    const [highlight, story] = await Promise.all([
      prisma.highlight.findUnique({ where: { id: highlightId } }),
      prisma.story.findUnique({ where: { id: storyId } }),
    ]);

    if (!highlight || !story) {
      return res.status(404).json({ success: false, message: "Highlight or story not found." });
    }

    if (highlight.userId !== req.user.id || story.authorId !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: "You can only add your own stories to your own highlights.",
      });
    }

    const count = await prisma.highlightStory.count({ where: { highlightId } });

    await prisma.highlightStory.upsert({
      where: { highlightId_storyId: { highlightId, storyId } },
      create: { highlightId, storyId, order: count },
      update: {},
    });

    if (!highlight.coverUrl) {
      await prisma.highlight.update({
        where: { id: highlightId },
        data: { coverUrl: story.mediaUrl },
      });
    }

    return res.status(200).json({
      success: true,
      message: "Story added to highlight.",
    });
  } catch (error) {
    return next(error);
  }
};

const removeStoryFromHighlight = async (req, res, next) => {
  try {
    const { id: highlightId, storyId } = req.params;
    if (!isValidUuid(highlightId) || !isValidUuid(storyId)) {
      return res.status(400).json({ success: false, message: "Invalid ID." });
    }

    const highlight = await prisma.highlight.findUnique({
      where: { id: highlightId },
    });

    if (!highlight) {
      return res.status(404).json({ success: false, message: "Highlight not found." });
    }

    if (highlight.userId !== req.user.id && req.user.role !== "ADMIN") {
      return res.status(403).json({ success: false, message: "Forbidden." });
    }

    await prisma.highlightStory.deleteMany({
      where: { highlightId, storyId },
    });

    return res.status(200).json({
      success: true,
      message: "Story removed from highlight.",
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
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
};
