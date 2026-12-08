"use strict";

const prisma = require("../config/prisma");

async function createNotification({
  recipientId,
  actorId,
  type,
  postId = null,
  commentId = null,
  storyId = null,
  message = null,
}) {
  if (!recipientId || !actorId || recipientId === actorId) {
    return null;
  }

  try {
    return await prisma.notification.create({
      data: {
        recipientId,
        actorId,
        type,
        postId,
        commentId,
        storyId,
        message,
      },
    });
  } catch (error) {
    console.error("Failed to create notification:", error.message);
    return null;
  }
}

module.exports = { createNotification };
