"use strict";

const prisma = require("../config/prisma");
const { isValidUuid, parsePagination } = require("../utils/validation");

const listNotifications = async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePagination(req.query, 25, 60);

    const [items, total, unreadCount, myFollowing] = await Promise.all([
      prisma.notification.findMany({
        where: { recipientId: req.user.id },
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          actor: {
            select: {
              id: true,
              username: true,
              fullName: true,
              avatarUrl: true,
            },
          },
          post: {
            select: {
              id: true,
              shareSlug: true,
              media: {
                take: 1,
                orderBy: { order: "asc" },
                select: { url: true, mediaType: true },
              },
            },
          },
        },
      }),
      prisma.notification.count({ where: { recipientId: req.user.id } }),
      prisma.notification.count({
        where: { recipientId: req.user.id, isRead: false },
      }),
      prisma.follow.findMany({
        where: { followerId: req.user.id },
        select: { followingId: true },
      }),
    ]);

    const followingSet = new Set(myFollowing.map((f) => f.followingId));

    return res.status(200).json({
      success: true,
      unreadCount,
      notifications: items.map((n) => ({
        id: n.id,
        type: n.type,
        message: n.message,
        isRead: n.isRead,
        readAt: n.readAt,
        createdAt: n.createdAt,
        actor: {
          ...n.actor,
          isFollowing: followingSet.has(n.actor.id),
        },
        post: n.post
          ? {
              id: n.post.id,
              shareSlug: n.post.shareSlug,
              thumbnailUrl: n.post.media[0]?.url || null,
            }
          : null,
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

const getUnreadCount = async (req, res, next) => {
  try {
    const count = await prisma.notification.count({
      where: { recipientId: req.user.id, isRead: false },
    });

    return res.status(200).json({
      success: true,
      unreadCount: count,
    });
  } catch (error) {
    return next(error);
  }
};

const markAsRead = async (req, res, next) => {
  try {
    const id = req.params.id;
    if (!isValidUuid(id)) {
      return res.status(400).json({ success: false, message: "Invalid notification ID." });
    }

    const updated = await prisma.notification.updateMany({
      where: { id, recipientId: req.user.id },
      data: { isRead: true, readAt: new Date() },
    });

    if (updated.count === 0) {
      return res.status(404).json({
        success: false,
        message: "Notification not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Notification marked as read.",
    });
  } catch (error) {
    return next(error);
  }
};

const markAllAsRead = async (req, res, next) => {
  try {
    await prisma.notification.updateMany({
      where: { recipientId: req.user.id, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });

    return res.status(200).json({
      success: true,
      message: "All notifications marked as read.",
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  listNotifications,
  getUnreadCount,
  markAsRead,
  markAllAsRead,
};
