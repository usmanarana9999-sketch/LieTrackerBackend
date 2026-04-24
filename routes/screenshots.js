const express = require('express');
const multer = require('multer');
const cloudinary = require('../config/cloudinary');
const Screenshot = require('../models/Screenshot');

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024,
  },
});

function uploadToCloudinary(buffer) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: 'monitask',
        resource_type: 'image',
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

router.post('/', upload.single('screenshot'), async (req, res) => {
  try {
    const { userId, deviceId, timestamp } = req.body;

    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Screenshot file is required' });
    }

    if (!userId || !deviceId) {
      return res.status(400).json({ success: false, message: 'userId and deviceId are required' });
    }

    const uploaded = await uploadToCloudinary(req.file.buffer);
    const screenshot = await Screenshot.create({
      userId: String(userId).trim(),
      deviceId: String(deviceId).trim(),
      imageUrl: uploaded.secure_url,
      publicId: uploaded.public_id,
      timestamp: timestamp ? new Date(timestamp) : new Date(),
    });

    res.status(201).json({ success: true, data: screenshot });
  } catch (error) {
    console.error('[Backend] Screenshot upload error:', error);
    res.status(500).json({ success: false, message: 'Unable to upload screenshot' });
  }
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
