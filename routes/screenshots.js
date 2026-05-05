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
    console.error('[Backend] Screenshot validation failed: req.file missing');
    res.status(400).json({ success: false, message: 'Screenshot file missing' });
    return;
  }

  if (!normalizedUserId || !normalizedDeviceId) {
    console.error('[Backend] Screenshot validation failed: missing fields', {
      userId: normalizedUserId || null,
      deviceId: normalizedDeviceId || null,
    });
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

    // Lookup user to get username
    const user = await require('../models/User').findById(userId);
    if (!user) {
      res.status(400).json({ success: false, message: 'User not found' });
      return;
    }

    const uploaded = await uploadToCloudinary({
      buffer: req.file.buffer,
      userId,
    });

    const screenshot = await Screenshot.create({
      userId,
      username: user.username,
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
        username: screenshot.username,
        deviceId: screenshot.deviceId,
        imageUrl: screenshot.imageUrl,
        timestamp: screenshot.timestamp,
        createdAt: screenshot.createdAt,
      },
    });
  } catch (error) {
    if (req.file?.buffer) {
      console.error('[Backend] Screenshot upload pipeline error:', {
        message: error.message || String(error),
        code: error.code || null,
        name: error.name || null,
      });
    }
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

router.get('/:username', async (req, res) => {
  try {
    const { username } = req.params;
    const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 200);
    const date = typeof req.query.date === 'string' ? req.query.date.trim() : '';
    const query = { username: String(username).trim() };

    if (date) {
      const start = new Date(`${date}T00:00:00`);
      const end = new Date(start);
      end.setDate(end.getDate() + 1);

      if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime())) {
        query.timestamp = { $gte: start, $lt: end };
      }
    }

    const screenshots = await Screenshot.find(query)
      .select('userId username deviceId imageUrl timestamp createdAt')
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
router.use((error, req, res, next) => {
  console.error('[Backend] Screenshot route error:', error);
  const isCloudinaryFailure = Boolean(req.file && (error.code === 'EACCES' || error.name === 'AggregateError'));
  const isDatabaseFailure = Boolean(error?.name && (
    error.name === 'MongoServerError' ||
    error.name === 'MongooseError' ||
    error.name === 'ValidationError'
  ));

  res.status(500).json({
    success: false,
    message: isCloudinaryFailure
      ? 'Cloudinary upload failed'
      : isDatabaseFailure
        ? 'Screenshot metadata save failed'
        : error.message || 'Unable to upload screenshot',
  });
});

module.exports = router;
