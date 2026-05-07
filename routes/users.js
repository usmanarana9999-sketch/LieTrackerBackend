const express = require('express');
const User = require('../models/User');
const { requireDashboardAuthenticatedAdmin } = require('../middleware/requireDashboardAuth');
const { createRateLimiter } = require('../middleware/rateLimit');

const router = express.Router();
const userWriteRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 50,
  message: 'Too many user creation requests. Please try again later.',
});

router.get('/', requireDashboardAuthenticatedAdmin, async (req, res) => {
  try {
    const users = await User.find({}, 'username email department designation createdAt lastSeenAt lastScreenshotAt').sort({ createdAt: -1 });
    res.json({ success: true, data: users });
  } catch (error) {
    console.error('[Backend] Get users error:', error);
    res.status(500).json({ success: false, message: 'Unable to fetch users' });
  }
});

router.post('/', userWriteRateLimit, requireDashboardAuthenticatedAdmin, async (req, res) => {
  try {
    const { username, email, password, department, designation } = req.body;

    if (!username || !email || !password) {
      return res.status(400).json({ success: false, message: 'Please provide username, email and password' });
    }

    if (String(password).length < 6) {
      return res.status(400).json({ success: false, message: 'Password must be at least 6 characters' });
    }

    const normalizedUsername = String(username).trim();
    const normalizedEmail = String(email).trim().toLowerCase();
    const normalizedDepartment = String(department || '').trim();
    const normalizedDesignation = String(designation || '').trim();

    const existingUser = await User.findOne({
      $or: [{ email: normalizedEmail }, { username: normalizedUsername }],
    });

    if (existingUser) {
      return res.status(400).json({ success: false, message: 'User with this email or username already exists' });
    }

    const user = new User({
      username: normalizedUsername,
      email: normalizedEmail,
      password: String(password),
      department: normalizedDepartment,
      designation: normalizedDesignation,
    });

    await user.save();

    res.status(201).json({
      success: true,
      message: 'User created successfully',
      data: {
        id: user._id,
        username: user.username,
        email: user.email,
        department: user.department,
        designation: user.designation,
        createdAt: user.createdAt,
        lastSeenAt: user.lastSeenAt,
        lastScreenshotAt: user.lastScreenshotAt,
      },
    });
  } catch (error) {
    console.error('[Backend] Create user error:', error);
    res.status(500).json({ success: false, message: 'Server error during user creation' });
  }
});

module.exports = router;
