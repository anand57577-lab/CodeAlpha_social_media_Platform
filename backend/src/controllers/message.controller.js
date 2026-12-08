"use strict";

const prisma = require("../config/prisma");
const {
  sanitizeString,
  isValidUuid,
  PUBLIC_USER_SELECT,
} = require("../utils/validation");

const listConversations = async (req, res, next) => {
  try {
    const messages = await prisma.directMessage.findMany({
      where: {
        deletedForEveryone: false,
        OR: [
          { senderId: req.user.id, deletedForSender: false },
          { recipientId: req.user.id, deletedForRecipient: false },
        ],
      },
      orderBy: { createdAt: "desc" },
      include: {
        sender: { select: PUBLIC_USER_SELECT },
        recipient: { select: PUBLIC_USER_SELECT },
      },
      take: 200,
    });

    const convMap = new Map();
    for (const msg of messages) {
      const peer =
        msg.senderId === req.user.id ? msg.recipient : msg.sender;
      if (!peer.isActive) continue;

      if (!convMap.has(peer.id)) {
        convMap.set(peer.id, {
          user: peer,
          lastMessage: {
            id: msg.id,
            content: msg.content,
            createdAt: msg.createdAt,
            isMine: msg.senderId === req.user.id,
          },
          unreadCount: 0,
        });
      }

      if (msg.recipientId === req.user.id && !msg.isRead) {
        convMap.get(peer.id).unreadCount += 1;
      }
    }

    return res.status(200).json({
      success: true,
      conversations: Array.from(convMap.values()),
    });
  } catch (error) {
    return next(error);
  }
};

const getThread = async (req, res, next) => {
  try {
    const peerId = req.params.userId;
    if (!isValidUuid(peerId)) {
      return res.status(400).json({ success: false, message: "Invalid user ID." });
    }

    const peer = await prisma.user.findFirst({
      where: { id: peerId, isActive: true },
      select: PUBLIC_USER_SELECT,
    });

    if (!peer) {
      return res.status(404).json({ success: false, message: "User not found." });
    }

    await prisma.directMessage.updateMany({
      where: {
        senderId: peerId,
        recipientId: req.user.id,
        isRead: false,
        deletedForRecipient: false,
        deletedForEveryone: false,
      },
      data: { isRead: true },
    });

    const messages = await prisma.directMessage.findMany({
      where: {
        deletedForEveryone: false,
        OR: [
          {
            senderId: req.user.id,
            recipientId: peerId,
            deletedForSender: false,
          },
          {
            senderId: peerId,
            recipientId: req.user.id,
            deletedForRecipient: false,
          },
        ],
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    messages.reverse();

    return res.status(200).json({
      success: true,
      peer,
      messages: messages.map((m) => ({
        id: m.id,
        content: m.content,
        createdAt: m.createdAt,
        isMine: m.senderId === req.user.id,
        isRead: m.isRead,
      })),
    });
  } catch (error) {
    return next(error);
  }
};

const sendMessage = async (req, res, next) => {
  try {
    const peerId = req.params.userId;
    if (!isValidUuid(peerId)) {
      return res.status(400).json({ success: false, message: "Invalid user ID." });
    }
    if (peerId === req.user.id) {
      return res.status(400).json({
        success: false,
        message: "You cannot message yourself.",
      });
    }

    const content = sanitizeString(req.body?.content || "", 2000);
    if (!content) {
      return res.status(400).json({
        success: false,
        message: "Message content cannot be empty.",
      });
    }

    const peer = await prisma.user.findFirst({
      where: { id: peerId, isActive: true },
      select: { id: true },
    });
    if (!peer) {
      return res.status(404).json({ success: false, message: "Recipient not found." });
    }

    const message = await prisma.directMessage.create({
      data: {
        senderId: req.user.id,
        recipientId: peerId,
        content,
      },
    });

    return res.status(201).json({
      success: true,
      message: {
        id: message.id,
        content: message.content,
        createdAt: message.createdAt,
        isMine: true,
        isRead: message.isRead,
      },
    });
  } catch (error) {
    return next(error);
  }
};

const deleteMessage = async (req, res, next) => {
  try {
    const { userId: peerId, messageId } = req.params;
    const deleteFor = req.body?.deleteFor;
    if (!isValidUuid(peerId) || !isValidUuid(messageId)) {
      return res.status(400).json({ success: false, message: "Invalid message ID." });
    }
    if (deleteFor !== "me" && deleteFor !== "everyone") {
      return res.status(400).json({
        success: false,
        message: "Choose whether to delete the message for you or everyone.",
      });
    }

    const message = await prisma.directMessage.findFirst({
      where: {
        id: messageId,
        OR: [
          { senderId: req.user.id, recipientId: peerId },
          { senderId: peerId, recipientId: req.user.id },
        ],
      },
      select: { id: true, senderId: true },
    });
    if (!message) {
      return res.status(404).json({ success: false, message: "Message not found." });
    }
    if (deleteFor === "everyone" && message.senderId !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: "You can only delete your own messages for everyone.",
      });
    }

    const data =
      deleteFor === "everyone"
        ? { deletedForEveryone: true, content: "" }
        : message.senderId === req.user.id
          ? { deletedForSender: true }
          : { deletedForRecipient: true };
    await prisma.directMessage.update({
      where: { id: message.id },
      data,
    });

    return res.status(200).json({ success: true });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  listConversations,
  getThread,
  sendMessage,
  deleteMessage,
};
