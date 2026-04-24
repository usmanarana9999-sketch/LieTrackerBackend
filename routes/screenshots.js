const express = require('express');
const cloudinary = require('../config/cloudinary');
const Screenshot = require('../models/Screenshot');
const { screenshotUpload } = require('../config/multer');
const { handleMulterError } = require('../middleware/uploadErrorHandler');

const router = express.Router();

function uploadToCloudinary({ buffer, userId }) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: `monitask/screenshots/${userId}`,
        resource_type: 'image',
        format: 'webp',
        quality: 'auto',
      },
      (error, result) => {
        if (error) {
          reject(error);
          return;
        }

        resolve(result);
      }
    );

    stream.end(buffer);
  });
}

function logScreenshotRequest(req, res, next) {
  console.log('[Backend] Screenshot upload body:', req.body);
  console.log('[Backend] Screenshot upload file:', req.file ? {
    fieldname: req.file.fieldname,
    originalname: req.file.originalname,
    mimetype: req.file.mimetype,
    size: req.file.size,
  } : null);
  next();
}

function validateScreenshotRequest(req, res, next) {
  const normalizedUserId = String(req.body.userId || '').trim();
  const normalizedDeviceId = String(req.body.deviceId || '').trim();

  if (!req.file) {
    res.status(400).json({ success: false, message: 'Screenshot file missing' });
    return;
  }

  if (!normalizedUserId || !normalizedDeviceId) {
    res.status(400).json({ success: false, message: 'Missing required fields' });
    return;
  }

  req.screenshotMeta = {
    userId: normalizedUserId,
    deviceId: normalizedDeviceId,
    timestamp: req.body.timestamp,
  };
  next();
}

async function createScreenshot(req, res, next) {
  try {
    const { userId, deviceId, timestamp } = req.screenshotMeta;
    const uploaded = await uploadToCloudinary({
      buffer: req.file.buffer,
      userId,
    });

    const screenshot = await Screenshot.create({
      userId,
      deviceId,
      imageUrl: uploaded.secure_url,
      publicId: uploaded.public_id,
      timestamp: timestamp ? new Date(timestamp) : new Date(),
    });

    res.status(201).json({
      success: true,
      data: {
        id: screenshot._id,
        userId: screenshot.userId,
        deviceId: screenshot.deviceId,
        imageUrl: screenshot.imageUrl,
        timestamp: screenshot.timestamp,
        createdAt: screenshot.createdAt,
      },
    });
  } catch (error) {
    next(error);
  }
}

router.post(
  '/',
  screenshotUpload.single('screenshot'),
  logScreenshotRequest,
  validateScreenshotRequest,
  createScreenshot,
  handleMulterError
);

router.get('/:userId', async (req, res) => {
  try {
    const { userId } = req.params;
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);

    const screenshots = await Screenshot.find({ userId: String(userId).trim() })
      .select('userId deviceId imageUrl timestamp createdAt')
      .sort({ timestamp: -1 })
      .limit(limit)
      .lean();

    res.json({ success: true, data: screenshots });
  } catch (error) {
    console.error('[Backend] Get screenshots error:', error);
    res.status(500).json({ success: false, message: 'Unable to fetch screenshots' });
  }
});

router.use(handleMulterError);

module.exports = router;
