const express = require('express');
const multer = require('multer');
const cloudinary = require('../config/cloudinary');
const Screenshot = require('../models/Screenshot');

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
  },
  fileFilter: (req, file, callback) => {
    if (!file.mimetype || !file.mimetype.startsWith('image/')) {
      callback(new multer.MulterError('LIMIT_UNEXPECTED_FILE', 'screenshot'));
      return;
    }

    callback(null, true);
  },
});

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

router.post('/', (req, res) => {
  upload.single('screenshot')(req, res, async (uploadError) => {
    if (uploadError instanceof multer.MulterError) {
      if (uploadError.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({
          success: false,
          message: 'Screenshot file is too large. Maximum allowed size is 5MB.',
        });
      }

      return res.status(400).json({
        success: false,
        message: 'Invalid screenshot upload request.',
      });
    }

    if (uploadError) {
      console.error('[Backend] Multer upload error:', uploadError);
      return res.status(500).json({ success: false, message: 'Unable to process screenshot upload' });
    }

    try {
      const { userId, deviceId, timestamp } = req.body;
      const normalizedUserId = String(userId || '').trim();
      const normalizedDeviceId = String(deviceId || '').trim();

      if (!req.file) {
        return res.status(400).json({ success: false, message: 'Screenshot file is required' });
      }

      if (!normalizedUserId || !normalizedDeviceId) {
        return res.status(400).json({ success: false, message: 'userId and deviceId are required' });
      }

      const uploaded = await uploadToCloudinary({
        buffer: req.file.buffer,
        userId: normalizedUserId,
      });

      const screenshot = await Screenshot.create({
        userId: normalizedUserId,
        deviceId: normalizedDeviceId,
        imageUrl: uploaded.secure_url,
        publicId: uploaded.public_id,
        timestamp: timestamp ? new Date(timestamp) : new Date(),
      });

      return res.status(201).json({ success: true, data: screenshot });
    } catch (error) {
      console.error('[Backend] Screenshot upload error:', error);
      return res.status(500).json({ success: false, message: 'Unable to upload screenshot' });
    }
  });
});

router.get('/:userId', async (req, res) => {
  try {
    const { userId } = req.params;
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);

    const screenshots = await Screenshot.find({ userId: String(userId).trim() })
      .sort({ timestamp: -1 })
      .limit(limit)
      .lean();

    res.json({ success: true, data: screenshots });
  } catch (error) {
    console.error('[Backend] Get screenshots error:', error);
    res.status(500).json({ success: false, message: 'Unable to fetch screenshots' });
  }
});

module.exports = router;
