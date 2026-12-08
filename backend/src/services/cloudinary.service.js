"use strict";

const { getCloudinary } = require("../config/cloudinary");
const { AppError } = require("../middleware/error.middleware");

function uploadBufferToCloudinary(buffer, options = {}) {
  const cloudinary = getCloudinary();
  if (!cloudinary) {
    throw new AppError(
      "Cloudinary media storage is not configured. Configure CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in backend/.env.",
      503,
      "CLOUDINARY_NOT_CONFIGURED"
    );
  }

  const {
    folder = "aura/uploads",
    resourceType = "auto",
    transformation,
  } = options;

  return new Promise((resolve, reject) => {
    const uploadOptions = {
      folder,
      resource_type: resourceType,
    };

    if (transformation) {
      uploadOptions.transformation = transformation;
    }

    const stream = cloudinary.uploader.upload_stream(
      uploadOptions,
      (error, result) => {
        if (error) {
          return reject(
            new AppError(
              `Media upload failed: ${error.message || "Cloudinary error"}`,
              502,
              "CLOUDINARY_UPLOAD_FAILED"
            )
          );
        }
        return resolve({
          url: result.secure_url,
          publicId: result.public_id,
          mediaType: result.resource_type === "video" ? "VIDEO" : "IMAGE",
          width: result.width || null,
          height: result.height || null,
          duration: result.duration || null,
          bytes: result.bytes || null,
        });
      }
    );

    stream.end(buffer);
  });
}

async function deleteFromCloudinary(publicId, mediaType = "IMAGE") {
  if (!publicId || publicId.startsWith("seed_")) {
    return { skipped: true };
  }

  const cloudinary = getCloudinary();
  if (!cloudinary) {
    return { skipped: true, reason: "CLOUDINARY_NOT_CONFIGURED" };
  }

  const resourceType = mediaType === "VIDEO" ? "video" : "image";
  try {
    const result = await cloudinary.uploader.destroy(publicId, {
      resource_type: resourceType,
    });
    return { deleted: result.result === "ok", result };
  } catch (error) {
    console.error("Cloudinary asset cleanup failed:", {
      publicId,
      message: error.message,
    });
    return { deleted: false, error: error.message };
  }
}

module.exports = {
  uploadBufferToCloudinary,
  deleteFromCloudinary,
};
