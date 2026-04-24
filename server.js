const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

const app = express();
const JWT_SECRET = process.env.JWT_SECRET || 'your-super-secret-key-change-in-production';
const MONGO_URI = process.env.MONGO_URI || 'mongodb+srv://foodzyAdmin:7Fm7KQh5dtbkhyrG@cluster0.f0puutl.mongodb.net/FoodzyDB?retryWrites=true&w=majority';
const uploadsDir = path.join(__dirname, 'uploads');
const screenshotsDir = path.join(uploadsDir, 'screenshots');

app.set('trust proxy', 1);
app.use(cors());
app.use(express.json());

if (!fs.existsSync(screenshotsDir)) {
  fs.mkdirSync(screenshotsDir, { recursive: true });
}

app.use('/uploads', express.static(uploadsDir));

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
  userEmail: { type: String, trim: true, lowercase: true, default: 'unknown' },
  timestamp: { type: Date, required: true },
  createdAt: { type: Date, default: Date.now },
});

const TrackingEntry = mongoose.model('TrackingEntry', trackingSchema);

const screenshotSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  userEmail: { type: String, trim: true, lowercase: true, default: 'unknown' },
  app: { type: String, trim: true, default: 'Unknown' },
  title: { type: String, trim: true, default: 'No title' },
  filename: { type: String, required: true, trim: true },
  imagePath: { type: String, required: true, trim: true },
  imageUrl: { type: String, required: true, trim: true },
  timestamp: { type: Date, required: true },
  createdAt: { type: Date, default: Date.now },
});

const Screenshot = mongoose.model('Screenshot', screenshotSchema);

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

function getPublicBaseUrl(req) {
  return `${req.protocol}://${req.get('host')}`;
}

function normalizeIdentifier(value) {
  return String(value || '').trim().toLowerCase();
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

    const mappedEntries = entries.map((entry) => ({
      userId: authUser?._id || null,
      deviceId: String(entry.deviceId || 'unknown-device').trim() || 'unknown-device',
      app: entry.app || 'Unknown',
      title: entry.title || 'No title',
      url: entry.url ? String(entry.url).trim() : null,
      duration: Number(entry.duration) || 0,
      userEmail: requestUserEmail,
      timestamp: entry.timestamp ? new Date(entry.timestamp) : new Date(),
    }));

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

app.post('/api/screenshots', async (req, res) => {
  try {
    const authUser = await getAuthenticatedUser(req);
    const imageBase64 = String(req.body.imageBase64 || '').trim();

    if (!imageBase64) {
      return res.status(400).json({ success: false, message: 'Screenshot image is required' });
    }

    const userEmail = authUser?.email
      ? String(authUser.email).toLowerCase()
      : normalizeIdentifier(req.body.userEmail) || 'unknown';
    const timestamp = req.body.timestamp ? new Date(req.body.timestamp) : new Date();
    const filename = req.body.filename || `screenshot-${Date.now()}.png`;
    const safeUser = userEmail.replace(/[^a-z0-9._-]/gi, '_');
    const userDir = path.join(screenshotsDir, safeUser);

    if (!fs.existsSync(userDir)) {
      fs.mkdirSync(userDir, { recursive: true });
    }

    const filePath = path.join(userDir, filename);
    fs.writeFileSync(filePath, Buffer.from(imageBase64, 'base64'));

    const relativePath = path.relative(uploadsDir, filePath).replace(/\\/g, '/');
    const imageUrl = `${getPublicBaseUrl(req)}/uploads/${relativePath}`;

    const screenshot = await Screenshot.create({
      userId: authUser?._id || null,
      userEmail,
      app: req.body.app || 'Unknown',
      title: req.body.title || 'No title',
      filename,
      imagePath: filePath,
      imageUrl,
      timestamp,
    });

    if (authUser) {
      await User.findByIdAndUpdate(authUser._id, {
        lastSeenAt: new Date(),
        lastScreenshotAt: timestamp,
      });
    }

    res.status(201).json({ success: true, data: screenshot });
  } catch (error) {
    console.error('[Backend] Screenshot save error:', error);
    res.status(500).json({ success: false, message: 'Unable to save screenshot' });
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
    const identifier = normalizeIdentifier(req.params.identifier);
    const entries = await TrackingEntry.find({
      userEmail: identifier,
    }).sort({ timestamp: -1 }).lean();
    res.json({ success: true, data: entries });
  } catch (error) {
    console.error('[Backend] Get user tracking error:', error);
    res.status(500).json({ success: false, message: 'Unable to fetch user tracking data' });
  }
});

app.get('/api/screenshots', async (req, res) => {
  try {
    const screenshots = await Screenshot.find({}).sort({ timestamp: -1 }).lean();
    res.json({ success: true, data: screenshots });
  } catch (error) {
    console.error('[Backend] Get screenshots error:', error);
    res.status(500).json({ success: false, message: 'Unable to fetch screenshots' });
  }
});

app.get('/api/screenshots/user/:identifier', async (req, res) => {
  try {
    const identifier = normalizeIdentifier(req.params.identifier);
    const screenshots = await Screenshot.find({
      userEmail: identifier,
    }).sort({ timestamp: -1 }).lean();
    res.json({ success: true, data: screenshots });
  } catch (error) {
    console.error('[Backend] Get user screenshots error:', error);
    res.status(500).json({ success: false, message: 'Unable to fetch user screenshots' });
  }
});

app.get('/api/tracking/summary', async (req, res) => {
  try {
    const userSummary = await TrackingEntry.aggregate([
      {
        $group: {
          _id: '$userEmail',
          totalDuration: { $sum: '$duration' },
          entries: { $sum: 1 },
        },
      },
      {
        $project: {
          userEmail: '$_id',
          totalDuration: 1,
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
          entries: { $sum: 1 },
        },
      },
      {
        $project: {
          app: '$_id',
          totalDuration: 1,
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
