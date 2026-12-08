"use strict";

const express = require("express");
const {
  listConversations,
  getThread,
  sendMessage,
  deleteMessage,
} = require("../controllers/message.controller");
const { authenticateToken } = require("../middleware/auth.middleware");

const router = express.Router();

router.use(authenticateToken);

router.get("/conversations", listConversations);
router.get("/:userId", getThread);
router.post("/:userId", sendMessage);
router.delete("/:userId/:messageId", deleteMessage);

module.exports = router;
