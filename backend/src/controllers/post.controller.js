"use strict";

const prisma = require("../config/prisma");
const {
  uploadBufferToCloudinary,
  deleteFromCloudinary,
} = require("../services/cloudinary.service");
const { createNotification } = require("../services/notification.service");
const {
  sanitizeString,
  isValidUuid,
  parsePagination,
  generateShareSlug,
  PUBLIC_USER_SELECT,
} = require("../utils/validation");

function buildPostInclude(currentUserId) {
  return {
    author: {
      select: PUBLIC_USER_SELECT,
    },
    media: {
      orderBy: { order: "asc" },
    },
    _count: {
      select: {
        likes: true,
        comments: true,
        savedBy: true,
      },
    },
    comments: {
      take: 3,
      orderBy: { createdAt: "desc" },
      include: {
        author: {
          select: {
            id: true,
            username: true,
            fullName: true,
            avatarUrl: true,
          },
        },
      },
    },
    ...(currentUserId
      ? {
          likes: {
            where: { userId: currentUserId },
            select: { id: true },
          },
          savedBy: {
            where: { userId: currentUserId },
            select: { id: true },
          },
        }
      : {}),
  };
}

function formatPost(post, currentUserId) {
  return {
    id: post.id,
    caption: post.caption,
    location: post.location,
    shareSlug: post.shareSlug,
    createdAt: post.createdAt,
    updatedAt: post.updatedAt,
    author: post.author,
    media: post.media,
    likesCount: post._count?.likes ?? 0,
    commentsCount: post._count?.comments ?? 0,
    savesCount: post._count?.savedBy ?? 0,
    isLiked: Array.isArray(post.likes) ? post.likes.length > 0 : false,
    isSaved: Array.isArray(post.savedBy) ? post.savedBy.length > 0 : false,
    isOwner: Boolean(currentUserId && post.authorId === currentUserId),
    recentComments: Array.isArray(post.comments) ? [...post.comments].reverse() : [],
  };
}

const createPost = async (req, res, next) => {
  const uploadedAssets = [];

  try {
    const caption = sanitizeString(req.body?.caption || "", 2200) || null;
    const location = sanitizeString(req.body?.location || "", 120) || null;
    const files = Array.isArray(req.files) ? req.files : [];

    if (files.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Please upload at least one photo or video for your post.",
      });
    }

    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      const resourceType = file.mimetype.startsWith("video/") ? "video" : "image";
      const result = await uploadBufferToCloudinary(file.buffer, {
        folder: "aura/posts",
        resourceType,
      });
      uploadedAssets.push({
        ...result,
        mimeType: file.mimetype,
        order: i,
      });
    }

    const post = await prisma.post.create({
      data: {
        authorId: req.user.id,
        caption,
        location,
        shareSlug: generateShareSlug(),
        media: {
          create: uploadedAssets.map((asset) => ({
            url: asset.url,
            publicId: asset.publicId,
            mediaType: asset.mediaType,
            mimeType: asset.mimeType,
            width: asset.width,
            height: asset.height,
            duration: asset.duration,
            bytes: asset.bytes,
            order: asset.order,
          })),
        },
      },
      include: buildPostInclude(req.user.id),
    });

    return res.status(201).json({
      success: true,
      message: "Post shared successfully.",
      post: formatPost(post, req.user.id),
    });
  } catch (error) {
    for (const asset of uploadedAssets) {
      await deleteFromCloudinary(asset.publicId, asset.mediaType);
    }
    return next(error);
  }
};

const getHomeFeed = async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePagination(req.query, 10, 30);

    const following = await prisma.follow.findMany({
      where: { followerId: req.user.id },
      select: { followingId: true },
    });

    const authorIds = [req.user.id, ...following.map((f) => f.followingId)];

    const where = {
      authorId: { in: authorIds },
      author: { isActive: true },
    };

    const [posts, total] = await Promise.all([
      prisma.post.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: buildPostInclude(req.user.id),
      }),
      prisma.post.count({ where }),
    ]);

    return res.status(200).json({
      success: true,
      posts: posts.map((p) => formatPost(p, req.user.id)),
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

const getExplorePosts = async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePagination(req.query, 18, 40);
    const sort = req.query.sort === "trending" ? "trending" : "recent";
    const q = sanitizeString(req.query.q || "", 80);

    const where = {
      author: { isActive: true },
      ...(q
        ? {
            OR: [
              { caption: { contains: q, mode: "insensitive" } },
              { location: { contains: q, mode: "insensitive" } },
              { author: { username: { contains: q, mode: "insensitive" } } },
              { author: { fullName: { contains: q, mode: "insensitive" } } },
            ],
          }
        : {}),
    };

    const orderBy =
      sort === "trending"
        ? [
            { likes: { _count: "desc" } },
            { comments: { _count: "desc" } },
            { createdAt: "desc" },
          ]
        : [{ createdAt: "desc" }];

    const [posts, total] = await Promise.all([
      prisma.post.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        include: buildPostInclude(req.user?.id),
      }),
      prisma.post.count({ where }),
    ]);

    return res.status(200).json({
      success: true,
      posts: posts.map((p) => formatPost(p, req.user?.id)),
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

const getUserPosts = async (req, res, next) => {
  try {
    const userId = req.params.userId;
    if (!isValidUuid(userId)) {
      return res.status(400).json({ success: false, message: "Invalid user ID." });
    }

    const { page, limit, skip } = parsePagination(req.query, 18, 40);

    const [posts, total] = await Promise.all([
      prisma.post.findMany({
        where: { authorId: userId, author: { isActive: true } },
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: buildPostInclude(req.user?.id),
      }),
      prisma.post.count({
        where: { authorId: userId, author: { isActive: true } },
      }),
    ]);

    return res.status(200).json({
      success: true,
      posts: posts.map((p) => formatPost(p, req.user?.id)),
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

const getSavedPosts = async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePagination(req.query, 18, 40);

    const [saved, total] = await Promise.all([
      prisma.savedPost.findMany({
        where: {
          userId: req.user.id,
          post: { author: { isActive: true } },
        },
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          post: {
            include: buildPostInclude(req.user.id),
          },
        },
      }),
      prisma.savedPost.count({
        where: {
          userId: req.user.id,
          post: { author: { isActive: true } },
        },
      }),
    ]);

    return res.status(200).json({
      success: true,
      posts: saved.map((s) => formatPost(s.post, req.user.id)),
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

const getPostByIdOrSlug = async (req, res, next) => {
  try {
    const key = sanitizeString(req.params.idOrSlug, 80);
    const where = isValidUuid(key) ? { id: key } : { shareSlug: key };

    const post = await prisma.post.findFirst({
      where: {
        ...where,
        author: { isActive: true },
      },
      include: {
        ...buildPostInclude(req.user?.id),
        comments: {
          orderBy: { createdAt: "asc" },
          include: {
            author: {
              select: {
                id: true,
                username: true,
                fullName: true,
                avatarUrl: true,
              },
            },
          },
        },
      },
    });

    if (!post) {
      return res.status(404).json({
        success: false,
        message: "Post not found.",
      });
    }

    const formatted = formatPost(post, req.user?.id);
    formatted.comments = post.comments.map((c) => ({
      ...c,
      isOwner: Boolean(req.user && c.authorId === req.user.id),
    }));

    return res.status(200).json({
      success: true,
      post: formatted,
    });
  } catch (error) {
    return next(error);
  }
};

const updatePost = async (req, res, next) => {
  try {
    const postId = req.params.id;
    if (!isValidUuid(postId)) {
      return res.status(400).json({ success: false, message: "Invalid post ID." });
    }

    const existing = await prisma.post.findUnique({
      where: { id: postId },
      select: { id: true, authorId: true },
    });

    if (!existing) {
      return res.status(404).json({ success: false, message: "Post not found." });
    }

    if (existing.authorId !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: "You can only edit your own posts.",
      });
    }

    const data = {};
    if (req.body?.caption !== undefined) {
      data.caption = sanitizeString(req.body.caption, 2200) || null;
    }
    if (req.body?.location !== undefined) {
      data.location = sanitizeString(req.body.location, 120) || null;
    }

    const updated = await prisma.post.update({
      where: { id: postId },
      data,
      include: buildPostInclude(req.user.id),
    });

    return res.status(200).json({
      success: true,
      message: "Post updated.",
      post: formatPost(updated, req.user.id),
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

    const existing = await prisma.post.findUnique({
      where: { id: postId },
      include: { media: true },
    });

    if (!existing) {
      return res.status(404).json({ success: false, message: "Post not found." });
    }

    if (existing.authorId !== req.user.id && req.user.role !== "ADMIN") {
      return res.status(403).json({
        success: false,
        message: "You do not have permission to delete this post.",
      });
    }

    for (const item of existing.media) {
      await deleteFromCloudinary(item.publicId, item.mediaType);
    }

    await prisma.post.delete({ where: { id: postId } });

    return res.status(200).json({
      success: true,
      message: "Post deleted successfully.",
    });
  } catch (error) {
    return next(error);
  }
};

const likePost = async (req, res, next) => {
  try {
    const postId = req.params.id;
    if (!isValidUuid(postId)) {
      return res.status(400).json({ success: false, message: "Invalid post ID." });
    }

    const post = await prisma.post.findUnique({
      where: { id: postId },
      select: { id: true, authorId: true },
    });

    if (!post) {
      return res.status(404).json({ success: false, message: "Post not found." });
    }

    const existing = await prisma.like.findUnique({
      where: {
        postId_userId: { postId, userId: req.user.id },
      },
    });

    if (!existing) {
      await prisma.like.create({
        data: { postId, userId: req.user.id },
      });

      await createNotification({
        recipientId: post.authorId,
        actorId: req.user.id,
        type: "LIKE",
        postId,
      });
    }

    const likesCount = await prisma.like.count({ where: { postId } });

    return res.status(200).json({
      success: true,
      isLiked: true,
      likesCount,
    });
  } catch (error) {
    return next(error);
  }
};

const unlikePost = async (req, res, next) => {
  try {
    const postId = req.params.id;
    if (!isValidUuid(postId)) {
      return res.status(400).json({ success: false, message: "Invalid post ID." });
    }

    await prisma.like.deleteMany({
      where: { postId, userId: req.user.id },
    });

    const likesCount = await prisma.like.count({ where: { postId } });

    return res.status(200).json({
      success: true,
      isLiked: false,
      likesCount,
    });
  } catch (error) {
    return next(error);
  }
};

const savePost = async (req, res, next) => {
  try {
    const postId = req.params.id;
    if (!isValidUuid(postId)) {
      return res.status(400).json({ success: false, message: "Invalid post ID." });
    }

    const post = await prisma.post.findUnique({
      where: { id: postId },
      select: { id: true },
    });

    if (!post) {
      return res.status(404).json({ success: false, message: "Post not found." });
    }

    await prisma.savedPost.upsert({
      where: { postId_userId: { postId, userId: req.user.id } },
      create: { postId, userId: req.user.id },
      update: {},
    });

    return res.status(200).json({
      success: true,
      isSaved: true,
      message: "Post saved.",
    });
  } catch (error) {
    return next(error);
  }
};

const unsavePost = async (req, res, next) => {
  try {
    const postId = req.params.id;
    if (!isValidUuid(postId)) {
      return res.status(400).json({ success: false, message: "Invalid post ID." });
    }

    await prisma.savedPost.deleteMany({
      where: { postId, userId: req.user.id },
    });

    return res.status(200).json({
      success: true,
      isSaved: false,
      message: "Post removed from saved.",
    });
  } catch (error) {
    return next(error);
  }
};

const getComments = async (req, res, next) => {
  try {
    const postId = req.params.id;
    if (!isValidUuid(postId)) {
      return res.status(400).json({ success: false, message: "Invalid post ID." });
    }

    const { page, limit, skip } = parsePagination(req.query, 30, 100);

    const [comments, total] = await Promise.all([
      prisma.comment.findMany({
        where: { postId, author: { isActive: true } },
        skip,
        take: limit,
        orderBy: { createdAt: "asc" },
        include: {
          author: {
            select: {
              id: true,
              username: true,
              fullName: true,
              avatarUrl: true,
            },
          },
        },
      }),
      prisma.comment.count({ where: { postId, author: { isActive: true } } }),
    ]);

    return res.status(200).json({
      success: true,
      comments: comments.map((c) => ({
        ...c,
        isOwner: Boolean(req.user && c.authorId === req.user.id),
      })),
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

const addComment = async (req, res, next) => {
  try {
    const postId = req.params.id;
    if (!isValidUuid(postId)) {
      return res.status(400).json({ success: false, message: "Invalid post ID." });
    }

    const content = sanitizeString(req.body?.content || "", 1000);
    if (!content) {
      return res.status(400).json({
        success: false,
        message: "Comment text cannot be empty.",
      });
    }

    const post = await prisma.post.findUnique({
      where: { id: postId },
      select: { id: true, authorId: true },
    });

    if (!post) {
      return res.status(404).json({ success: false, message: "Post not found." });
    }

    const comment = await prisma.comment.create({
      data: {
        postId,
        authorId: req.user.id,
        content,
      },
      include: {
        author: {
          select: {
            id: true,
            username: true,
            fullName: true,
            avatarUrl: true,
          },
        },
      },
    });

    await createNotification({
      recipientId: post.authorId,
      actorId: req.user.id,
      type: "COMMENT",
      postId,
      commentId: comment.id,
      message: content.slice(0, 140),
    });

    const commentsCount = await prisma.comment.count({ where: { postId } });

    return res.status(201).json({
      success: true,
      message: "Comment added.",
      comment: { ...comment, isOwner: true },
      commentsCount,
    });
  } catch (error) {
    return next(error);
  }
};

const deleteComment = async (req, res, next) => {
  try {
    const { postId, commentId } = req.params;
    if (!isValidUuid(postId) || !isValidUuid(commentId)) {
      return res.status(400).json({ success: false, message: "Invalid identifier." });
    }

    const comment = await prisma.comment.findUnique({
      where: { id: commentId },
      include: { post: { select: { authorId: true } } },
    });

    if (!comment || comment.postId !== postId) {
      return res.status(404).json({ success: false, message: "Comment not found." });
    }

    const canDelete =
      comment.authorId === req.user.id ||
      comment.post.authorId === req.user.id ||
      req.user.role === "ADMIN";

    if (!canDelete) {
      return res.status(403).json({
        success: false,
        message: "You do not have permission to delete this comment.",
      });
    }

    await prisma.comment.delete({ where: { id: commentId } });
    const commentsCount = await prisma.comment.count({ where: { postId } });

    return res.status(200).json({
      success: true,
      message: "Comment deleted.",
      commentsCount,
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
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
};
