"use strict";

const multer = require("multer");
const { AppError } = require("./error.middleware");

const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

const ALLOWED_MEDIA_TYPES = new Set([
  ...ALLOWED_IMAGE_TYPES,
  "video/mp4",
  "video/webm",
  "video/quicktime",
]);

const storage = multer.memoryStorage();

const imageUpload = multer({
  storage,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB
    files: 1,
  },
  fileFilter(req, file, cb) {
    if (!ALLOWED_IMAGE_TYPES.has(file.mimetype)) {
      return cb(
        new AppError(
          "Unsupported image format. Allowed types: JPG, PNG, WebP, GIF.",
          400
        )
      );
    }
    cb(null, true);
  },
});

const mediaUpload = multer({
  storage,
  limits: {
    fileSize: 25 * 1024 * 1024, // 25 MB per file
    files: 10,
  },
  fileFilter(req, file, cb) {
    if (!ALLOWED_MEDIA_TYPES.has(file.mimetype)) {
      return cb(
        new AppError(
          "Unsupported media format. Allowed: JPG, PNG, WebP, GIF, MP4, WebM, MOV.",
          400
        )
      );
    }
    cb(null, true);
  },
});

module.exports = {
  imageUpload,
  mediaUpload,
  ALLOWED_IMAGE_TYPES,
  ALLOWED_MEDIA_TYPES,
};
