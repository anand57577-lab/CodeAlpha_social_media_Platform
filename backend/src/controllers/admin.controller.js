"use strict";

const prisma = require("../config/prisma");
const { deleteFromCloudinary } = require("../services/cloudinary.service");
const {
  sanitizeString,
  isValidUuid,
  parsePagination,
} = require("../utils/validation");

const SAFE_ADMIN_USER_SELECT = {
  id: true,
  fullName: true,
  username: true,
  email: true,
  avatarUrl: true,
  bio: true,
  role: true,
  isActive: true,
  emailVerified: true,
  emailVerifiedAt: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
  profile: {
    select: {
      headline: true,
      website: true,
      location: true,
      coverUrl: true,
      isPrivate: true,
    },
  },
};

const getPlatformStats = async (req, res, next) => {
  try {
    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    const [
      totalUsers,
      activeUsers,
      verifiedUsers,
      adminCount,
      recentSignups7d,
      totalPosts,
      totalComments,
      totalLikes,
      totalFollows,
      totalStories,
      activeStories,
      totalHighlights,
      totalNotifications,
      unreadNotifications,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { isActive: true } }),
      prisma.user.count({ where: { emailVerified: true } }),
      prisma.user.count({ where: { role: "ADMIN" } }),
      prisma.user.count({ where: { createdAt: { gte: sevenDaysAgo } } }),
      prisma.post.count(),
      prisma.comment.count(),
      prisma.like.count(),
      prisma.follow.count(),
      prisma.story.count(),
      prisma.story.count({ where: { expiresAt: { gt: now } } }),
      prisma.highlight.count(),
      prisma.notification.count(),
      prisma.notification.count({ where: { isRead: false } }),
    ]);

    return res.status(200).json({
      success: true,
      stats: {
        totalUsers,
        activeUsers,
        inactiveUsers: totalUsers - activeUsers,
        verifiedUsers,
        unverifiedUsers: totalUsers - verifiedUsers,
        adminCount,
        recentSignups7d,
        totalPosts,
        totalComments,
        totalLikes,
        totalFollows,
        totalStories,
        activeStories,
        totalHighlights,
        totalNotifications,
        unreadNotifications,
      },
    });
  } catch (error) {
    return next(error);
  }
};

const listUsers = async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePagination(req.query, 12, 50);
    const q = sanitizeString(req.query.q || "", 80);
    const role =
      req.query.role === "ADMIN" || req.query.role === "USER"
        ? req.query.role
        : undefined;
    const status = req.query.status;
    const verified = req.query.verified;

    const where = {
      ...(role ? { role } : {}),
      ...(status === "active" ? { isActive: true } : {}),
      ...(status === "inactive" ? { isActive: false } : {}),
      ...(verified === "true" ? { emailVerified: true } : {}),
      ...(verified === "false" ? { emailVerified: false } : {}),
      ...(q
        ? {
            OR: [
              { fullName: { contains: q, mode: "insensitive" } },
              { username: { contains: q, mode: "insensitive" } },
              { email: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        select: {
          ...SAFE_ADMIN_USER_SELECT,
          _count: {
            select: {
              posts: true,
              followers: true,
              following: true,
              likes: true,
              comments: true,
              stories: true,
              highlights: true,
            },
          },
        },
      }),
      prisma.user.count({ where }),
    ]);

    return res.status(200).json({
      success: true,
      users,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    return next(error);
  }
};

const getUserDetail = async (req, res, next) => {
  try {
    const userId = req.params.id;
    if (!isValidUuid(userId)) {
      return res.status(400).json({ success: false, message: "Invalid user ID." });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        ...SAFE_ADMIN_USER_SELECT,
        _count: {
          select: {
            posts: true,
            followers: true,
            following: true,
            likes: true,
            comments: true,
            stories: true,
            highlights: true,
            notificationsReceived: true,
          },
        },
        posts: {
          take: 12,
          orderBy: { createdAt: "desc" },
          include: {
            media: { orderBy: { order: "asc" } },
            _count: { select: { likes: true, comments: true } },
          },
        },
        followers: {
          take: 15,
          include: {
            follower: {
              select: { id: true, username: true, fullName: true, avatarUrl: true },
            },
          },
        },
        following: {
          take: 15,
          include: {
            following: {
              select: { id: true, username: true, fullName: true, avatarUrl: true },
            },
          },
        },
        stories: {
          take: 10,
          orderBy: { createdAt: "desc" },
          include: { _count: { select: { views: true } } },
        },
        highlights: {
          include: {
            _count: { select: { stories: true } },
          },
        },
      },
    });

    if (!user) {
      return res.status(404).json({ success: false, message: "User not found." });
    }

    return res.status(200).json({
      success: true,
      user,
    });
  } catch (error) {
    return next(error);
  }
};

const updateUserStatus = async (req, res, next) => {
  try {
    const userId = req.params.id;
    if (!isValidUuid(userId)) {
      return res.status(400).json({ success: false, message: "Invalid user ID." });
    }

    if (userId === req.user.id) {
      return res.status(400).json({
        success: false,
        message: "You cannot deactivate your own administrator account.",
      });
    }

    const isActive = Boolean(req.body?.isActive);

    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        isActive,
        ...(isActive ? {} : { tokenVersion: { increment: 1 } }),
      },
      select: SAFE_ADMIN_USER_SELECT,
    });

    return res.status(200).json({
      success: true,
      message: isActive ? "User account activated." : "User account deactivated.",
      user: updated,
    });
  } catch (error) {
    return next(error);
  }
};

const updateUserVerification = async (req, res, next) => {
  try {
    const userId = req.params.id;
    if (!isValidUuid(userId)) {
      return res.status(400).json({ success: false, message: "Invalid user ID." });
    }

    const emailVerified = Boolean(req.body?.emailVerified);
    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        emailVerified,
        emailVerifiedAt: emailVerified ? new Date() : null,
      },
      select: SAFE_ADMIN_USER_SELECT,
    });

    return res.status(200).json({
      success: true,
      message: emailVerified ? "User marked as verified." : "User marked as unverified.",
      user: updated,
    });
  } catch (error) {
    return next(error);
  }
};

const listPosts = async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePagination(req.query, 12, 50);
    const q = sanitizeString(req.query.q || "", 80);

    const where = q
      ? {
          OR: [
            { caption: { contains: q, mode: "insensitive" } },
            { author: { username: { contains: q, mode: "insensitive" } } },
            { author: { fullName: { contains: q, mode: "insensitive" } } },
          ],
        }
      : {};

    const [posts, total] = await Promise.all([
      prisma.post.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          author: {
            select: {
              id: true,
              username: true,
              fullName: true,
              avatarUrl: true,
              isActive: true,
            },
          },
          media: { orderBy: { order: "asc" } },
          _count: { select: { likes: true, comments: true, savedBy: true } },
        },
      }),
      prisma.post.count({ where }),
    ]);

    return res.status(200).json({
      success: true,
      posts,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    return next(error);
  }
};

const getPostDetail = async (req, res, next) => {
  try {
    const postId = req.params.id;
    if (!isValidUuid(postId)) {
      return res.status(400).json({ success: false, message: "Invalid post ID." });
    }

    const post = await prisma.post.findUnique({
      where: { id: postId },
      include: {
        author: {
          select: {
            id: true,
            username: true,
            fullName: true,
            email: true,
            avatarUrl: true,
          },
        },
        media: { orderBy: { order: "asc" } },
        likes: {
          orderBy: { createdAt: "desc" },
          include: {
            user: {
              select: { id: true, username: true, fullName: true, avatarUrl: true },
            },
          },
        },
        comments: {
          orderBy: { createdAt: "desc" },
          include: {
            author: {
              select: { id: true, username: true, fullName: true, avatarUrl: true },
            },
          },
        },
        _count: { select: { likes: true, comments: true, savedBy: true } },
      },
    });

    if (!post) {
      return res.status(404).json({ success: false, message: "Post not found." });
    }

    return res.status(200).json({
      success: true,
      post,
    });
  } catch (error) {
    return next(error);
  }
};

const deletePost = async (req, res, next) => {
  try {
    const postId = req.params.id;
    if (!isValidUuid(postId)) {
      return res.status(400).json({ success: false, message: "Invalid post ID." });
    }

    const post = await prisma.post.findUnique({
      where: { id: postId },
      include: { media: true },
    });

    if (!post) {
      return res.status(404).json({ success: false, message: "Post not found." });
    }

    for (const item of post.media) {
      await deleteFromCloudinary(item.publicId, item.mediaType);
    }

    await prisma.post.delete({ where: { id: postId } });

    return res.status(200).json({
      success: true,
      message: "Post and associated media deleted.",
    });
  } catch (error) {
    return next(error);
  }
};

const listComments = async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePagination(req.query, 15, 50);
    const q = sanitizeString(req.query.q || "", 80);

    const where = q
      ? {
          OR: [
            { content: { contains: q, mode: "insensitive" } },
            { author: { username: { contains: q, mode: "insensitive" } } },
          ],
        }
      : {};

    const [comments, total] = await Promise.all([
      prisma.comment.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          author: {
            select: { id: true, username: true, fullName: true, avatarUrl: true },
          },
          post: {
            select: { id: true, caption: true, shareSlug: true },
          },
        },
      }),
      prisma.comment.count({ where }),
    ]);

    return res.status(200).json({
      success: true,
      comments,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    return next(error);
  }
};

const deleteComment = async (req, res, next) => {
  try {
    const commentId = req.params.id;
    if (!isValidUuid(commentId)) {
      return res.status(400).json({ success: false, message: "Invalid comment ID." });
    }

    await prisma.comment.delete({ where: { id: commentId } });
    return res.status(200).json({
      success: true,
      message: "Comment removed.",
    });
  } catch (error) {
    return next(error);
  }
};

const listFollows = async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePagination(req.query, 20, 60);
    const q = sanitizeString(req.query.q || "", 80);

    const where = q
      ? {
          OR: [
            { follower: { username: { contains: q, mode: "insensitive" } } },
            { following: { username: { contains: q, mode: "insensitive" } } },
          ],
        }
      : {};

    const [follows, total] = await Promise.all([
      prisma.follow.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          follower: {
            select: { id: true, username: true, fullName: true, avatarUrl: true },
          },
          following: {
            select: { id: true, username: true, fullName: true, avatarUrl: true },
          },
        },
      }),
      prisma.follow.count({ where }),
    ]);

    return res.status(200).json({
      success: true,
      follows,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    return next(error);
  }
};

const listStoriesAndHighlights = async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePagination(req.query, 15, 50);
    const activeFilter = req.query.active;
    const q = sanitizeString(req.query.q || "", 80);
    const now = new Date();

    const where = {
      ...(activeFilter === "true" ? { expiresAt: { gt: now } } : {}),
      ...(activeFilter === "false" ? { expiresAt: { lte: now } } : {}),
      ...(q
        ? {
            OR: [
              { caption: { contains: q, mode: "insensitive" } },
              { author: { username: { contains: q, mode: "insensitive" } } },
            ],
          }
        : {}),
    };

    const [stories, totalStories, highlights] = await Promise.all([
      prisma.story.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          author: {
            select: { id: true, username: true, fullName: true, avatarUrl: true },
          },
          _count: { select: { views: true, highlightItems: true } },
        },
      }),
      prisma.story.count({ where }),
      prisma.highlight.findMany({
        take: 30,
        orderBy: { createdAt: "desc" },
        include: {
          user: {
            select: { id: true, username: true, fullName: true, avatarUrl: true },
          },
          _count: { select: { stories: true } },
        },
      }),
    ]);

    return res.status(200).json({
      success: true,
      stories: stories.map((s) => ({
        ...s,
        isActive: s.expiresAt.getTime() > now.getTime(),
      })),
      highlights,
      pagination: {
        page,
        limit,
        total: totalStories,
        totalPages: Math.ceil(totalStories / limit),
      },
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

    const story = await prisma.story.findUnique({ where: { id: storyId } });
    if (!story) {
      return res.status(404).json({ success: false, message: "Story not found." });
    }

    await deleteFromCloudinary(story.mediaPublicId, story.mediaType);
    await prisma.story.delete({ where: { id: storyId } });

    return res.status(200).json({
      success: true,
      message: "Story and media asset removed.",
    });
  } catch (error) {
    return next(error);
  }
};

const deleteHighlight = async (req, res, next) => {
  try {
    const highlightId = req.params.id;
    if (!isValidUuid(highlightId)) {
      return res.status(400).json({ success: false, message: "Invalid highlight ID." });
    }

    const highlight = await prisma.highlight.findUnique({
      where: { id: highlightId },
    });
    if (!highlight) {
      return res.status(404).json({ success: false, message: "Highlight not found." });
    }

    if (highlight.coverPublicId) {
      await deleteFromCloudinary(highlight.coverPublicId, "IMAGE");
    }

    await prisma.highlight.delete({ where: { id: highlightId } });

    return res.status(200).json({
      success: true,
      message: "Highlight removed.",
    });
  } catch (error) {
    return next(error);
  }
};

const listNotifications = async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePagination(req.query, 20, 60);
    const type = req.query.type;
    const isRead = req.query.isRead;

    const validTypes = ["LIKE", "COMMENT", "FOLLOW", "STORY_VIEW", "SYSTEM"];
    const where = {
      ...(validTypes.includes(type) ? { type } : {}),
      ...(isRead === "true" ? { isRead: true } : {}),
      ...(isRead === "false" ? { isRead: false } : {}),
    };

    const [notifications, total] = await Promise.all([
      prisma.notification.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          actor: {
            select: { id: true, username: true, fullName: true, avatarUrl: true },
          },
          recipient: {
            select: { id: true, username: true, fullName: true, avatarUrl: true },
          },
          post: { select: { id: true, shareSlug: true } },
        },
      }),
      prisma.notification.count({ where }),
    ]);

    return res.status(200).json({
      success: true,
      notifications,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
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
};
