const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

function loadEnvironment() {
  const primaryEnvPath = path.join(__dirname, '.env');
  const fallbackEnvPath = path.join(__dirname, '.env.example');

  if (fs.existsSync(primaryEnvPath)) {
    dotenv.config({ path: primaryEnvPath });
    console.log('[Backend] Environment loaded from .env');
    return;
  }

  if (fs.existsSync(fallbackEnvPath)) {
    dotenv.config({ path: fallbackEnvPath });
    console.warn('[Backend] Environment loaded from .env.example because .env was not found');
    return;
  }

  dotenv.config();
  console.warn('[Backend] No .env file found in backend directory');
}

loadEnvironment();

const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const screenshotsRouter = require('./routes/screenshots');
const { getCloudinaryConfigStatus } = require('./config/cloudinary');

const app = express();
const JWT_SECRET = process.env.JWT_SECRET || 'your-super-secret-key-change-in-production';
const MONGO_URI = process.env.MONGO_URI || 'mongodb+srv://foodzyAdmin:7Fm7KQh5dtbkhyrG@cluster0.f0puutl.mongodb.net/FoodzyDB?retryWrites=true&w=majority';
const cloudinaryConfigStatus = getCloudinaryConfigStatus();

if (cloudinaryConfigStatus.missing.length) {
  console.error('[Backend] Cloudinary configuration missing:', cloudinaryConfigStatus.missing.join(', '));
} else {
  console.log('[Backend] Cloudinary configuration loaded');
}

app.set('trust proxy', 1);
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ limit: '10mb', extended: true }));

mongoose.connect(MONGO_URI)
  .then(async () => {
    console.log('[Backend] Connected to MongoDB');
    await seedTestUser();
  })
  .catch(err => console.error('[Backend] MongoDB connection error:', err));

const userSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true, trim: true, minlength: 3 },
  email: { type: String, required: true, unique: true, trim: true, lowercase: true },
  password: { type: String, required: true, minlength: 6 },
  lastSeenAt: { type: Date, default: null },
  lastScreenshotAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
});

userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 10);
  next();
});

userSchema.methods.comparePassword = async function (candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

const User = mongoose.model('User', userSchema);

const trackingSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  deviceId: { type: String, trim: true, default: 'unknown-device' },
  app: { type: String, required: true, trim: true },
  title: { type: String, required: true, trim: true },
  url: { type: String, trim: true, default: null },
  duration: { type: Number, required: true, min: 0 },
  activeDuration: { type: Number, default: 0, min: 0 },
  inactiveDuration: { type: Number, default: 0, min: 0 },
  keystrokes: { type: Number, default: 0, min: 0 },
  mouseClicks: { type: Number, default: 0, min: 0 },
  mouseMovements: { type: Number, default: 0, min: 0 },
  activityEvents: { type: Number, default: 0, min: 0 },
  activityFrequency: { type: Number, default: 0, min: 0 },
  productivityScore: { type: Number, default: 0, min: 0 },
  classification: { type: String, trim: true, enum: ['active', 'idle'], default: 'active' },
  sessionId: { type: String, trim: true, default: null },
  userEmail: { type: String, trim: true, lowercase: true, default: 'unknown' },
  timestamp: { type: Date, required: true },
  createdAt: { type: Date, default: Date.now },
});

const TrackingEntry = mongoose.model('TrackingEntry', trackingSchema);

async function seedTestUser() {
  try {
    const email = 'usman1@zikzak.site';
    const username = 'usman1';
    const password = '@@6upaRustam2917';

    const existingUser = await User.findOne({ email: email.toLowerCase() });
    if (!existingUser) {
      const user = new User({ username, email, password });
      await user.save();
      console.log('[Backend] Seeded test user:', email);
    } else {
      console.log('[Backend] Test user already exists:', email);
    }
  } catch (error) {
    console.error('[Backend] Seed user error:', error);
  }
}

function createAuthToken(user) {
  return jwt.sign(
    { userId: user._id, username: user.username, email: user.email },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

function extractToken(req) {
  const authHeader = req.headers.authorization || '';
  return authHeader.startsWith('Bearer ') ? authHeader.substring(7) : null;
}

function normalizeIdentifier(value) {
  return String(value || '').trim().toLowerCase();
}

function normalizeObjectId(value) {
  const normalized = String(value || '').trim();
  return normalized || '';
}

function buildUserScopedQuery(identifier) {
  const normalizedIdentifier = normalizeIdentifier(identifier);
  const rawIdentifier = normalizeObjectId(identifier);
  const userScopedQuery = [];

  if (normalizedIdentifier) {
    userScopedQuery.push({ userEmail: normalizedIdentifier });
  }

  if (rawIdentifier && mongoose.Types.ObjectId.isValid(rawIdentifier)) {
    userScopedQuery.push({ userId: new mongoose.Types.ObjectId(rawIdentifier) });
  }

  return userScopedQuery.length > 1 ? { $or: userScopedQuery } : (userScopedQuery[0] || {});
}

function buildUserLookupQuery({ userId, userEmail }) {
  const normalizedUserEmail = normalizeIdentifier(userEmail);
  const normalizedUserId = normalizeObjectId(userId);
  const userLookupQuery = [];

  if (normalizedUserEmail) {
    userLookupQuery.push({ email: normalizedUserEmail });
  }

  if (normalizedUserId && mongoose.Types.ObjectId.isValid(normalizedUserId)) {
    userLookupQuery.push({ _id: new mongoose.Types.ObjectId(normalizedUserId) });
  }

  return userLookupQuery.length > 1 ? { $or: userLookupQuery } : (userLookupQuery[0] || {});
}

async function getAuthenticatedUser(req) {
  const token = extractToken(req);
  if (!token) {
    return null;
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = await User.findById(decoded.userId);
    return user || null;
  } catch (error) {
    return null;
  }
}

app.post('/api/tracking', async (req, res) => {
  try {
    const entries = Array.isArray(req.body.entries) ? req.body.entries : [];
    if (!entries.length) {
      return res.status(400).json({ success: false, message: 'No tracking entries provided' });
    }

    const authUser = await getAuthenticatedUser(req);
    const requestUserEmail = authUser?.email
      ? String(authUser.email).toLowerCase()
      : normalizeIdentifier(req.body.userEmail) || 'unknown';

    const mappedEntries = entries.map((entry) => {
      const duration = Math.max(0, Number(entry.duration) || 0);
      const classification = entry.classification === 'idle' ? 'idle' : 'active';
      let activeDuration = Math.max(0, Number(entry.activeDuration) || 0);
      let inactiveDuration = Math.max(0, Number(entry.inactiveDuration) || 0);

      if (activeDuration === 0 && inactiveDuration === 0 && duration > 0) {
        if (classification === 'idle') {
          inactiveDuration = duration;
        } else {
          activeDuration = duration;
        }
      }

      if (activeDuration + inactiveDuration > duration) {
        const overflow = activeDuration + inactiveDuration - duration;
        inactiveDuration = Math.max(0, inactiveDuration - overflow);
      }

      const trackedDuration = activeDuration + inactiveDuration;
      const productivityScore = trackedDuration
        ? Number(((activeDuration / trackedDuration) * 100).toFixed(2))
        : Math.max(0, Number(entry.productivityScore) || 0);

      return {
        userId: authUser?._id || null,
        deviceId: String(entry.deviceId || 'unknown-device').trim() || 'unknown-device',
        app: entry.app || 'Unknown',
        title: entry.title || 'No title',
        url: entry.url ? String(entry.url).trim() : null,
        duration,
        activeDuration,
        inactiveDuration,
        keystrokes: Math.max(0, Number(entry.keystrokes) || 0),
        mouseClicks: Math.max(0, Number(entry.mouseClicks) || 0),
        mouseMovements: Math.max(0, Number(entry.mouseMovements) || 0),
        activityEvents: Math.max(0, Number(entry.activityEvents) || 0),
        activityFrequency: Math.max(0, Number(entry.activityFrequency) || 0),
        productivityScore,
        classification,
        sessionId: entry.sessionId ? String(entry.sessionId).trim() : null,
        userEmail: requestUserEmail,
        timestamp: entry.timestamp ? new Date(entry.timestamp) : new Date(),
      };
    });

    const saved = await TrackingEntry.insertMany(mappedEntries);
    if (authUser) {
      await User.findByIdAndUpdate(authUser._id, { lastSeenAt: new Date() });
    }
    res.json({ success: true, inserted: saved.length });
  } catch (error) {
    console.error('[Backend] Tracking save error:', error);
    res.status(500).json({ success: false, message: 'Unable to save tracking data' });
  }
});

app.get('/api/users', async (req, res) => {
  try {
    const users = await User.find({}, 'username email createdAt lastSeenAt lastScreenshotAt').sort({ createdAt: -1 });
    res.json({ success: true, data: users });
  } catch (error) {
    console.error('[Backend] Get users error:', error);
    res.status(500).json({ success: false, message: 'Unable to fetch users' });
  }
});

app.post('/api/users', async (req, res) => {
  try {
    const { username, email, password } = req.body;

    if (!username || !email || !password) {
      return res.status(400).json({ success: false, message: 'Please provide username, email and password' });
    }

    if (String(password).length < 6) {
      return res.status(400).json({ success: false, message: 'Password must be at least 6 characters' });
    }

    const normalizedUsername = String(username).trim();
    const normalizedEmail = String(email).trim().toLowerCase();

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
    });

    await user.save();

    res.status(201).json({
      success: true,
      message: 'User created successfully',
      data: {
        id: user._id,
        username: user.username,
        email: user.email,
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

app.get('/api/tracking', async (req, res) => {
  try {
    const entries = await TrackingEntry.find({}).sort({ timestamp: -1 }).lean();
    res.json({ success: true, data: entries });
  } catch (error) {
    console.error('[Backend] Get tracking error:', error);
    res.status(500).json({ success: false, message: 'Unable to fetch tracking data' });
  }
});

app.get('/api/tracking/user/:identifier', async (req, res) => {
  try {
    const entries = await TrackingEntry.find(buildUserScopedQuery(req.params.identifier))
      .sort({ timestamp: -1 })
      .lean();
    res.json({ success: true, data: entries });
  } catch (error) {
    console.error('[Backend] Get user tracking error:', error);
    res.status(500).json({ success: false, message: 'Unable to fetch user tracking data' });
  }
});

app.post('/api/tracking/manual', async (req, res) => {
  try {
    const {
      userId,
      userEmail,
      fromTime,
      toTime,
      date,
      project,
      task,
      taskName,
    } = req.body || {};

    const normalizedUserEmail = normalizeIdentifier(userEmail);
    const normalizedTaskName = String(taskName || '').trim();
    const normalizedProject = String(project || '').trim() || 'Default';
    const normalizedTask = String(task || '').trim() || 'Add New';

    if ((!userId || !String(userId).trim()) && !normalizedUserEmail) {
      return res.status(400).json({ success: false, message: 'A valid user is required.' });
    }

    if (!date || !fromTime || !toTime || !normalizedTaskName) {
      return res.status(400).json({ success: false, message: 'Date, time range, and task name are required.' });
    }

    const startedAt = new Date(`${date}T${fromTime}:00`);
    const endedAt = new Date(`${date}T${toTime}:00`);

    if (Number.isNaN(startedAt.getTime()) || Number.isNaN(endedAt.getTime()) || endedAt <= startedAt) {
      return res.status(400).json({ success: false, message: 'Please provide a valid manual time range.' });
    }

    const duration = endedAt.getTime() - startedAt.getTime();
    const user = await User.findOne(buildUserLookupQuery({
      userId,
      userEmail: normalizedUserEmail,
    })).lean();

    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found for manual time entry.' });
    }

    const manualEntry = await TrackingEntry.create({
      userId: user._id,
      deviceId: 'manual-entry',
      app: normalizedProject,
      title: `${normalizedTask}: ${normalizedTaskName}`,
      url: null,
      duration,
      activeDuration: duration,
      inactiveDuration: 0,
      keystrokes: 0,
      mouseClicks: 0,
      mouseMovements: 0,
      activityEvents: 0,
      activityFrequency: 0,
      productivityScore: 100,
      classification: 'active',
      sessionId: 'manual-entry',
      userEmail: user.email,
      timestamp: startedAt,
    });

    await User.findByIdAndUpdate(user._id, { lastSeenAt: new Date() });

    res.status(201).json({
      success: true,
      data: {
        id: manualEntry._id,
        userId: manualEntry.userId,
        userEmail: manualEntry.userEmail,
        duration: manualEntry.duration,
        activeDuration: manualEntry.activeDuration,
        date,
        fromTime,
        toTime,
        project: normalizedProject,
        task: normalizedTask,
        taskName: normalizedTaskName,
      },
    });
  } catch (error) {
    console.error('[Backend] Manual tracking save error:', error);
    res.status(500).json({ success: false, message: 'Unable to save manual time' });
  }
});

app.use('/api/screenshots', screenshotsRouter);

app.get('/api/tracking/summary', async (req, res) => {
  try {
    const userSummary = await TrackingEntry.aggregate([
      {
        $group: {
          _id: '$userEmail',
          totalDuration: { $sum: '$duration' },
          activeDuration: { $sum: '$activeDuration' },
          inactiveDuration: { $sum: '$inactiveDuration' },
          keystrokes: { $sum: '$keystrokes' },
          mouseClicks: { $sum: '$mouseClicks' },
          mouseMovements: { $sum: '$mouseMovements' },
          activityEvents: { $sum: '$activityEvents' },
          entries: { $sum: 1 },
        },
      },
      {
        $project: {
          userEmail: '$_id',
          totalDuration: 1,
          activeDuration: 1,
          inactiveDuration: 1,
          keystrokes: 1,
          mouseClicks: 1,
          mouseMovements: 1,
          activityEvents: 1,
          entries: 1,
          _id: 0,
        },
      },
      { $sort: { totalDuration: -1 } },
    ]);

    const appSummary = await TrackingEntry.aggregate([
      {
        $group: {
          _id: '$app',
          totalDuration: { $sum: '$duration' },
          activeDuration: { $sum: '$activeDuration' },
          inactiveDuration: { $sum: '$inactiveDuration' },
          entries: { $sum: 1 },
        },
      },
      {
        $project: {
          app: '$_id',
          totalDuration: 1,
          activeDuration: 1,
          inactiveDuration: 1,
          entries: 1,
          _id: 0,
        },
      },
      { $sort: { totalDuration: -1 } },
    ]);

    res.json({ success: true, data: { userSummary, appSummary } });
  } catch (error) {
    console.error('[Backend] Get tracking summary error:', error);
    res.status(500).json({ success: false, message: 'Unable to fetch tracking summary' });
  }
});

app.post('/api/auth/signup', async (req, res) => {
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

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'Please provide email and password' });
    }

    const user = await User.findOne({ email: String(email).toLowerCase() });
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

app.get('/api/auth/verify', async (req, res) => {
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

app.get('/', (req, res) => {
  res.json({
    success: true,
    message: 'Monitask backend is running',
    environment: process.env.NODE_ENV || 'development',
  });
});

const PORT = Number(process.env.PORT) || 5000;
const HOST = '0.0.0.0';

app.listen(PORT, HOST, () => {
  console.log(`[Backend] Monitask backend listening on ${HOST}:${PORT}`);
});
