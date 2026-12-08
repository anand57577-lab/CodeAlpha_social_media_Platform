"use strict";

const prisma = require("../config/prisma");
const {
  uploadBufferToCloudinary,
  deleteFromCloudinary,
} = require("../services/cloudinary.service");
const { createNotification } = require("../services/notification.service");
const {
  sanitizeString,
  isValidUsername,
  isValidHttpUrl,
  isValidUuid,
  parsePagination,
  PUBLIC_USER_SELECT,
} = require("../utils/validation");

const getProfile = async (req, res, next) => {
  try {
    const identifier = sanitizeString(req.params.username, 100);
    const where = isValidUuid(identifier)
      ? { id: identifier }
      : { username: identifier.toLowerCase() };

    const user = await prisma.user.findFirst({
      where: { ...where, isActive: true },
      select: {
        ...PUBLIC_USER_SELECT,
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
        _count: {
          select: {
            posts: true,
            followers: true,
            following: true,
          },
        },
      },
    });

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User profile not found.",
      });
    }

    let isFollowing = false;
    let isFollowedBy = false;
    if (req.user && req.user.id !== user.id) {
      const [followRel, reverseRel] = await Promise.all([
        prisma.follow.findUnique({
          where: {
            followerId_followingId: {
              followerId: req.user.id,
              followingId: user.id,
            },
          },
        }),
        prisma.follow.findUnique({
          where: {
            followerId_followingId: {
              followerId: user.id,
              followingId: req.user.id,
            },
          },
        }),
      ]);
      isFollowing = Boolean(followRel);
      isFollowedBy = Boolean(reverseRel);
    }

    return res.status(200).json({
      success: true,
      profile: {
        id: user.id,
        fullName: user.fullName,
        username: user.username,
        avatarUrl: user.avatarUrl,
        bio: user.bio,
        createdAt: user.createdAt,
        headline: user.profile?.headline || null,
        website: user.profile?.website || null,
        location: user.profile?.location || null,
        coverUrl: user.profile?.coverUrl || null,
        isPrivate: Boolean(user.profile?.isPrivate),
        isOwnProfile: Boolean(req.user && req.user.id === user.id),
        isFollowing,
        isFollowedBy,
        stats: {
          posts: user._count.posts,
          followers: user._count.followers,
          following: user._count.following,
        },
      },
    });
  } catch (error) {
    return next(error);
  }
};

const updateMyProfile = async (req, res, next) => {
  try {
    const body = req.body || {};
    const userUpdates = {};
    const profileUpdates = {};

    if (body.fullName !== undefined) {
      const fullName = sanitizeString(body.fullName, 100);
      if (fullName.length < 2) {
        return res.status(400).json({
          success: false,
          message: "Full name must be at least 2 characters.",
        });
      }
      userUpdates.fullName = fullName;
    }

    if (body.username !== undefined) {
      const username = sanitizeString(body.username, 30).toLowerCase();
      if (!isValidUsername(username)) {
        return res.status(400).json({
          success: false,
          message:
            "Username must be 3–30 characters (lowercase letters, numbers, or underscores).",
        });
      }
      if (username !== req.user.username) {
        const taken = await prisma.user.findUnique({
          where: { username },
          select: { id: true },
        });
        if (taken) {
          return res.status(409).json({
            success: false,
            message: "This username is already taken.",
          });
        }
        userUpdates.username = username;
      }
    }

    if (body.bio !== undefined) {
      userUpdates.bio = sanitizeString(body.bio, 250) || null;
    }

    if (body.headline !== undefined) {
      profileUpdates.headline = sanitizeString(body.headline, 120) || null;
    }

    if (body.location !== undefined) {
      profileUpdates.location = sanitizeString(body.location, 100) || null;
    }

    if (body.website !== undefined) {
      const rawWebsite = sanitizeString(body.website, 255);
      if (rawWebsite) {
        const normalizedUrl = /^https?:\/\//i.test(rawWebsite)
          ? rawWebsite
          : `https://${rawWebsite}`;
        if (!isValidHttpUrl(normalizedUrl)) {
          return res.status(400).json({
            success: false,
            message: "Please enter a valid website URL.",
          });
        }
        profileUpdates.website = normalizedUrl;
      } else {
        profileUpdates.website = null;
      }
    }

    const updatedUser = await prisma.user.update({
      where: { id: req.user.id },
      data: {
        ...userUpdates,
        profile: {
          upsert: {
            create: profileUpdates,
            update: profileUpdates,
          },
        },
      },
      select: {
        ...PUBLIC_USER_SELECT,
        email: true,
        profile: {
          select: {
            headline: true,
            website: true,
            location: true,
            coverUrl: true,
            isPrivate: true,
          },
        },
        _count: {
          select: {
            posts: true,
            followers: true,
            following: true,
          },
        },
      },
    });

    return res.status(200).json({
      success: true,
      message: "Profile updated successfully.",
      user: updatedUser,
    });
  } catch (error) {
    return next(error);
  }
};

const uploadAvatar = async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "Please select an image file to upload.",
      });
    }

    const existing = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: { avatarPublicId: true },
    });

    const uploaded = await uploadBufferToCloudinary(req.file.buffer, {
      folder: "aura/avatars",
      resourceType: "image",
    });

    const updated = await prisma.user.update({
      where: { id: req.user.id },
      data: {
        avatarUrl: uploaded.url,
        avatarPublicId: uploaded.publicId,
      },
      select: PUBLIC_USER_SELECT,
    });

    if (existing?.avatarPublicId) {
      await deleteFromCloudinary(existing.avatarPublicId, "IMAGE");
    }

    return res.status(200).json({
      success: true,
      message: "Profile picture updated.",
      avatarUrl: updated.avatarUrl,
      user: updated,
    });
  } catch (error) {
    return next(error);
  }
};

const removeAvatar = async (req, res, next) => {
  try {
    const existing = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: { avatarPublicId: true },
    });

    await prisma.user.update({
      where: { id: req.user.id },
      data: {
        avatarUrl: null,
        avatarPublicId: null,
      },
    });

    if (existing?.avatarPublicId) {
      await deleteFromCloudinary(existing.avatarPublicId, "IMAGE");
    }

    return res.status(200).json({
      success: true,
      message: "Profile picture removed.",
    });
  } catch (error) {
    return next(error);
  }
};

const uploadCover = async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "Please select a cover image to upload.",
      });
    }

    const existingProfile = await prisma.profile.findUnique({
      where: { userId: req.user.id },
      select: { coverPublicId: true },
    });

    const uploaded = await uploadBufferToCloudinary(req.file.buffer, {
      folder: "aura/covers",
      resourceType: "image",
    });

    const profile = await prisma.profile.upsert({
      where: { userId: req.user.id },
      create: {
        userId: req.user.id,
        coverUrl: uploaded.url,
        coverPublicId: uploaded.publicId,
      },
      update: {
        coverUrl: uploaded.url,
        coverPublicId: uploaded.publicId,
      },
    });

    if (existingProfile?.coverPublicId) {
      await deleteFromCloudinary(existingProfile.coverPublicId, "IMAGE");
    }

    return res.status(200).json({
      success: true,
      message: "Cover image updated.",
      coverUrl: profile.coverUrl,
    });
  } catch (error) {
    return next(error);
  }
};

const removeCover = async (req, res, next) => {
  try {
    const existingProfile = await prisma.profile.findUnique({
      where: { userId: req.user.id },
      select: { coverPublicId: true },
    });

    await prisma.profile.upsert({
      where: { userId: req.user.id },
      create: {
        userId: req.user.id,
        coverUrl: null,
        coverPublicId: null,
      },
      update: {
        coverUrl: null,
        coverPublicId: null,
      },
    });

    if (existingProfile?.coverPublicId) {
      await deleteFromCloudinary(existingProfile.coverPublicId, "IMAGE");
    }

    return res.status(200).json({
      success: true,
      message: "Cover image removed.",
    });
  } catch (error) {
    return next(error);
  }
};

const followUser = async (req, res, next) => {
  try {
    const targetId = req.params.userId;
    if (!isValidUuid(targetId)) {
      return res.status(400).json({ success: false, message: "Invalid user ID." });
    }

    if (targetId === req.user.id) {
      return res.status(400).json({
        success: false,
        message: "You cannot follow yourself.",
      });
    }

    const target = await prisma.user.findFirst({
      where: { id: targetId, isActive: true },
      select: { id: true },
    });

    if (!target) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    const existing = await prisma.follow.findUnique({
      where: {
        followerId_followingId: {
          followerId: req.user.id,
          followingId: targetId,
        },
      },
    });

    if (!existing) {
      await prisma.follow.create({
        data: {
          followerId: req.user.id,
          followingId: targetId,
        },
      });

      await createNotification({
        recipientId: targetId,
        actorId: req.user.id,
        type: "FOLLOW",
      });
    }

    const followerCount = await prisma.follow.count({
      where: { followingId: targetId },
    });

    return res.status(200).json({
      success: true,
      isFollowing: true,
      followerCount,
      message: existing ? "Already following this user." : "Followed user.",
    });
  } catch (error) {
    return next(error);
  }
};

const unfollowUser = async (req, res, next) => {
  try {
    const targetId = req.params.userId;
    if (!isValidUuid(targetId)) {
      return res.status(400).json({ success: false, message: "Invalid user ID." });
    }

    await prisma.follow.deleteMany({
      where: {
        followerId: req.user.id,
        followingId: targetId,
      },
    });

    const followerCount = await prisma.follow.count({
      where: { followingId: targetId },
    });

    return res.status(200).json({
      success: true,
      isFollowing: false,
      followerCount,
      message: "Unfollowed user.",
    });
  } catch (error) {
    return next(error);
  }
};

const getFollowers = async (req, res, next) => {
  try {
    const userId = req.params.userId;
    if (!isValidUuid(userId)) {
      return res.status(400).json({ success: false, message: "Invalid user ID." });
    }

    const { page, limit, skip } = parsePagination(req.query, 20, 50);

    const [rows, total, myFollowing] = await Promise.all([
      prisma.follow.findMany({
        where: { followingId: userId, follower: { isActive: true } },
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          follower: {
            select: {
              ...PUBLIC_USER_SELECT,
              profile: { select: { headline: true } },
            },
          },
        },
      }),
      prisma.follow.count({
        where: { followingId: userId, follower: { isActive: true } },
      }),
      req.user
        ? prisma.follow.findMany({
            where: { followerId: req.user.id },
            select: { followingId: true },
          })
        : Promise.resolve([]),
    ]);

    const myFollowingSet = new Set(myFollowing.map((f) => f.followingId));

    return res.status(200).json({
      success: true,
      users: rows.map((row) => ({
        ...row.follower,
        headline: row.follower.profile?.headline || null,
        isFollowing: myFollowingSet.has(row.follower.id),
        isSelf: req.user ? req.user.id === row.follower.id : false,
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

const getFollowing = async (req, res, next) => {
  try {
    const userId = req.params.userId;
    if (!isValidUuid(userId)) {
      return res.status(400).json({ success: false, message: "Invalid user ID." });
    }

    const { page, limit, skip } = parsePagination(req.query, 20, 50);

    const [rows, total, myFollowing] = await Promise.all([
      prisma.follow.findMany({
        where: { followerId: userId, following: { isActive: true } },
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          following: {
            select: {
              ...PUBLIC_USER_SELECT,
              profile: { select: { headline: true } },
            },
          },
        },
      }),
      prisma.follow.count({
        where: { followerId: userId, following: { isActive: true } },
      }),
      req.user
        ? prisma.follow.findMany({
            where: { followerId: req.user.id },
            select: { followingId: true },
          })
        : Promise.resolve([]),
    ]);

    const myFollowingSet = new Set(myFollowing.map((f) => f.followingId));

    return res.status(200).json({
      success: true,
      users: rows.map((row) => ({
        ...row.following,
        headline: row.following.profile?.headline || null,
        isFollowing: myFollowingSet.has(row.following.id),
        isSelf: req.user ? req.user.id === row.following.id : false,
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

const searchUsers = async (req, res, next) => {
  try {
    const q = sanitizeString(req.query.q || "", 80);
    const { page, limit, skip } = parsePagination(req.query, 15, 30);

    const where = {
      isActive: true,
      role: "USER",
      ...(q
        ? {
            OR: [
              { username: { contains: q, mode: "insensitive" } },
              { fullName: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const [users, total, myFollowing] = await Promise.all([
      prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ followers: { _count: "desc" } }, { createdAt: "desc" }],
        select: {
          ...PUBLIC_USER_SELECT,
          profile: { select: { headline: true } },
          _count: { select: { followers: true, posts: true } },
        },
      }),
      prisma.user.count({ where }),
      req.user
        ? prisma.follow.findMany({
            where: { followerId: req.user.id },
            select: { followingId: true },
          })
        : Promise.resolve([]),
    ]);

    const myFollowingSet = new Set(myFollowing.map((f) => f.followingId));

    return res.status(200).json({
      success: true,
      users: users.map((u) => ({
        id: u.id,
        fullName: u.fullName,
        username: u.username,
        avatarUrl: u.avatarUrl,
        bio: u.bio,
        headline: u.profile?.headline || null,
        followersCount: u._count.followers,
        postsCount: u._count.posts,
        isFollowing: myFollowingSet.has(u.id),
        isSelf: req.user ? req.user.id === u.id : false,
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

const getSuggestedUsers = async (req, res, next) => {
  try {
    const limit = Math.min(15, Math.max(1, Number.parseInt(req.query.limit, 10) || 5));

    const following = await prisma.follow.findMany({
      where: { followerId: req.user.id },
      select: { followingId: true },
    });

    const excludeIds = [req.user.id, ...following.map((f) => f.followingId)];

    const users = await prisma.user.findMany({
      where: {
        id: { notIn: excludeIds },
        isActive: true,
        role: "USER",
      },
      take: limit,
      orderBy: [{ followers: { _count: "desc" } }, { createdAt: "desc" }],
      select: {
        ...PUBLIC_USER_SELECT,
        profile: { select: { headline: true } },
        _count: { select: { followers: true, posts: true } },
      },
    });

    return res.status(200).json({
      success: true,
      users: users.map((u) => ({
        id: u.id,
        fullName: u.fullName,
        username: u.username,
        avatarUrl: u.avatarUrl,
        headline: u.profile?.headline || "Suggested for you",
        followersCount: u._count.followers,
        postsCount: u._count.posts,
        isFollowing: false,
      })),
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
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
};
