"use strict";

const { v2: cloudinary } = require("cloudinary");
const { isCloudinaryConfigured } = require("./env");

let configured = false;

function getCloudinary() {
  if (!isCloudinaryConfigured()) {
    return null;
  }

  if (!configured) {
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME.trim(),
      api_key: process.env.CLOUDINARY_API_KEY.trim(),
      api_secret: process.env.CLOUDINARY_API_SECRET.trim(),
      secure: true,
    });
    configured = true;
  }

  return cloudinary;
}

module.exports = { getCloudinary };
