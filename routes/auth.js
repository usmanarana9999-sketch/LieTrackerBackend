const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { createRateLimiter } = require('../middleware/rateLimit');
const { createAuthToken } = require('../utils/auth');
const { JWT_SECRET } = require('../config/constants');

const router = express.Router();
const authRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 30,
  message: 'Too many authentication attempts. Please try again later.',
});

router.post('/signup', authRateLimit, async (req, res) => {
  try {
    const { username, email, password } = req.body;

    if (!username || !email || !password) {
      return res.status(400).json({ success: false, message: 'Please provide username, email and password' });
    }

    if (password.length < 6) {
      return res.status(400).json({ success: false, message: 'Password must be at least 6 characters' });
    }

    const existingUser = await User.findOne({ $or: [{ email }, { username }] });
    if (existingUser) {
      return res.status(400).json({ success: false, message: 'User with this email or username already exists' });
    }

    const user = new User({ username, email, password });
    await user.save();

    const token = createAuthToken(user);
    res.status(201).json({ success: true, message: 'User created successfully', token, user: { id: user._id, username: user.username, email: user.email } });
  } catch (error) {
    console.error('[Backend] Signup error:', error);
    res.status(500).json({ success: false, message: 'Server error during signup' });
  }
});

router.post('/login', authRateLimit, async (req, res) => {
  try {
    const { username, email, password } = req.body;
    const normalizedUsername = String(username || '').trim();
    const normalizedEmail = String(email || '').trim().toLowerCase();

    if ((!normalizedUsername && !normalizedEmail) || !password) {
      return res.status(400).json({ success: false, message: 'Please provide username and password' });
    }

    const user = normalizedUsername
      ? await User.findOne({ username: normalizedUsername })
      : await User.findOne({ email: normalizedEmail });

    if (!user) {
      return res.status(401).json({ success: false, message: 'Invalid credentials' });
    }

    const isValid = await user.comparePassword(password);
    if (!isValid) {
      return res.status(401).json({ success: false, message: 'Invalid credentials' });
    }

    const token = createAuthToken(user);
    res.json({ success: true, token, user: { id: user._id, username: user.username, email: user.email } });
  } catch (error) {
    console.error('[Backend] Login error:', error);
    res.status(500).json({ success: false, message: 'Server error during login' });
  }
});

router.get('/verify', async (req, res) => {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.substring(7) : null;

    if (!token) {
      return res.status(401).json({ success: false, message: 'Authentication token missing' });
    }

    const decoded = jwt.verify(token, JWT_SECRET);
    res.json({ success: true, data: decoded });
  } catch (error) {
    console.error('[Backend] Auth verify error:', error);
    res.status(401).json({ success: false, message: 'Invalid or expired token' });
  }
});

module.exports = router;
