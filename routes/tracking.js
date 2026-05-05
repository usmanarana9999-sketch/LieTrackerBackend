const express = require('express');
const Screenshot = require('../models/Screenshot');
const TrackingEntry = require('../models/TrackingEntry');
const User = require('../models/User');
const { getAuthenticatedUser } = require('../utils/auth');
const { clearSummaryCache, withCachedSummary } = require('../services/summaryCache');
const { normalizeIdentifier, clampNumber, getPaginationParams } = require('../utils/common');
const { getDateRangeForRecentDays, getDateBoundsFromQuery, getDayKey } = require('../utils/date');
const {
  buildResolvedActiveDurationExpression,
  buildResolvedInactiveDurationExpression,
  buildUserScopedQuery,
  buildUserLookupQuery,
} = require('../utils/tracking');

const router = express.Router();

router.post('/', async (req, res) => {
  try {
    const entries = Array.isArray(req.body.entries) ? req.body.entries : [];
    if (!entries.length) {
      return res.status(400).json({ success: false, message: 'No tracking entries provided' });
    }

    const authUser = await getAuthenticatedUser(req);
    const requestUserEmail = authUser?.email
      ? String(authUser.email).toLowerCase()
      : normalizeIdentifier(req.body.userEmail) || 'unknown';

    const mappedEntries = await Promise.all(entries.map(async (entry) => {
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
        if (inactiveDuration >= activeDuration) {
          inactiveDuration = Math.max(0, inactiveDuration - overflow);
        } else {
          activeDuration = Math.max(0, activeDuration - overflow);
        }
      }
      activeDuration = Math.min(activeDuration, duration);
      inactiveDuration = Math.min(inactiveDuration, duration);

      const trackedDuration = activeDuration + inactiveDuration;
      const productivityScore = trackedDuration
        ? Number(((activeDuration / trackedDuration) * 100).toFixed(2))
        : Math.max(0, Number(entry.productivityScore) || 0);

      let userId = authUser?._id;
      let username = authUser?.username || 'unknown';

      if (!userId && requestUserEmail && requestUserEmail !== 'unknown') {
        const matchedUser = await User.findOne({ email: requestUserEmail }).select('_id username').lean();
        if (matchedUser) {
          userId = matchedUser._id;
          username = matchedUser.username;
        }
      }

      return {
        userId: userId || null,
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
        username,
        timestamp: entry.timestamp ? new Date(entry.timestamp) : new Date(),
      };
    }));

    const saved = await TrackingEntry.insertMany(mappedEntries);
    clearSummaryCache();
    if (authUser) {
      await User.findByIdAndUpdate(authUser._id, { lastSeenAt: new Date() });
    }
    res.json({ success: true, inserted: saved.length });
  } catch (error) {
    console.error('[Backend] Tracking save error:', error);
    res.status(500).json({ success: false, message: 'Unable to save tracking data' });
  }
});

router.get('/', async (req, res) => {
  try {
    const { page, limit, skip } = getPaginationParams(req.query, {
      page: 1,
      limit: 200,
      maxLimit: 1000,
    });
    const [entries, total] = await Promise.all([
      TrackingEntry.find({})
        .sort({ timestamp: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      TrackingEntry.countDocuments({}),
    ]);
    res.json({
      success: true,
      data: entries,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    console.error('[Backend] Get tracking error:', error);
    res.status(500).json({ success: false, message: 'Unable to fetch tracking data' });
  }
});

router.get('/user/:identifier', async (req, res) => {
  try {
    const { page, limit, skip } = getPaginationParams(req.query, {
      page: 1,
      limit: 250,
      maxLimit: 1000,
    });
    const userQuery = buildUserScopedQuery(req.params.identifier);
    const [entries, total] = await Promise.all([
      TrackingEntry.find(userQuery)
        .sort({ timestamp: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      TrackingEntry.countDocuments(userQuery),
    ]);
    res.json({
      success: true,
      data: entries,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    console.error('[Backend] Get user tracking error:', error);
    res.status(500).json({ success: false, message: 'Unable to fetch user tracking data' });
  }
});

router.post('/manual', async (req, res) => {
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
    const inactiveDuration = Math.min(
      duration,
      Math.max(0, Number(req.body.inactiveDuration) || 0)
    );
    const mouseClicks = Math.max(0, Number(req.body.mouseClicks) || 0);
    const mouseMovements = Math.max(0, Number(req.body.mouseMovements) || 0);
    const keystrokes = Math.max(0, Number(req.body.keystrokes) || 0);
    const activeDuration = Math.max(0, duration - inactiveDuration);

    const user = await User.findOne(buildUserLookupQuery({
      userId,
      userEmail: normalizedUserEmail,
    })).lean();

    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found for manual time entry.' });
    }

    const productivityScore = duration > 0 ? Number(((activeDuration / duration) * 100).toFixed(2)) : 0;
    const classification = activeDuration === 0 && inactiveDuration > 0 ? 'idle' : 'active';

    const manualEntry = await TrackingEntry.create({
      userId: user._id,
      deviceId: 'manual-entry',
      app: normalizedProject,
      title: `${normalizedTask}: ${normalizedTaskName}`,
      url: null,
      duration,
      activeDuration,
      inactiveDuration,
      keystrokes,
      mouseClicks,
      mouseMovements,
      activityEvents: 0,
      activityFrequency: 0,
      productivityScore,
      classification,
      sessionId: 'manual-entry',
      userEmail: user.email,
      timestamp: startedAt,
    });

    clearSummaryCache();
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

router.get('/user/:identifier/summary', async (req, res) => {
  try {
    const days = clampNumber(req.query.days, { minimum: 7, maximum: 90, fallback: 31 });
    const cacheKey = `user-summary:${req.params.identifier}:${days}`;
    const summary = await withCachedSummary(cacheKey, async () => {
      const range = getDateRangeForRecentDays(days);
      const resolvedActiveDuration = buildResolvedActiveDurationExpression();
      const resolvedInactiveDuration = buildResolvedInactiveDurationExpression();

      const matchedUser = await User.findOne(buildUserLookupQuery({
        userId: req.params.identifier,
        userEmail: req.params.identifier,
        username: req.params.identifier,
      }))
        .select('_id email username createdAt lastSeenAt lastScreenshotAt')
        .lean();

      if (!matchedUser) {
        return {
          daySummaries: [],
          latestDayKey: null,
          latestClassification: 'idle',
          user: null,
        };
      }

      const userQuery = { userId: matchedUser._id };

      const [daySummaries, latestEntry] = await Promise.all([
        TrackingEntry.aggregate([
          {
            $match: {
              ...userQuery,
              timestamp: {
                $gte: range.rangeStart,
                $lt: range.rangeEnd,
              },
            },
          },
          {
            $group: {
              _id: {
                $dateToString: {
                  format: '%Y-%m-%d',
                  date: '$timestamp',
                  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                },
              },
              duration: { $sum: { $ifNull: ['$duration', 0] } },
              activeDuration: { $sum: resolvedActiveDuration },
              inactiveDuration: { $sum: resolvedInactiveDuration },
              keystrokes: { $sum: { $ifNull: ['$keystrokes', 0] } },
              mouseClicks: { $sum: { $ifNull: ['$mouseClicks', 0] } },
              mouseMovements: { $sum: { $ifNull: ['$mouseMovements', 0] } },
              activityEvents: { $sum: { $ifNull: ['$activityEvents', 0] } },
            },
          },
          {
            $project: {
              _id: 0,
              dayKey: '$_id',
              duration: 1,
              activeDuration: 1,
              inactiveDuration: 1,
              keystrokes: 1,
              mouseClicks: 1,
              mouseMovements: 1,
              activityEvents: 1,
            },
          },
          { $sort: { dayKey: 1 } },
        ]),
        TrackingEntry.findOne(userQuery)
          .sort({ timestamp: -1 })
          .select('timestamp classification')
          .lean(),
      ]);

      const screenshotCounts = matchedUser?._id
        ? await Screenshot.aggregate([
          {
            $match: {
              username: matchedUser.username,
              timestamp: {
                $gte: range.rangeStart,
                $lt: range.rangeEnd,
              },
            },
          },
          {
            $group: {
              _id: {
                $dateToString: {
                  format: '%Y-%m-%d',
                  date: '$timestamp',
                  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                },
              },
              count: { $sum: 1 },
            },
          },
          {
            $project: {
              _id: 0,
              dayKey: '$_id',
              count: 1,
            },
          },
        ])
        : [];

      const screenshotCountByDay = new Map(
        screenshotCounts.map((item) => [item.dayKey, item.count])
      );

      return {
        generatedAt: new Date().toISOString(),
        latestDayKey: latestEntry?.timestamp ? getDayKey(latestEntry.timestamp) : null,
        latestClassification: latestEntry?.classification === 'idle' ? 'idle' : 'active',
        user: matchedUser
          ? {
            id: matchedUser._id,
            username: matchedUser.username,
            email: matchedUser.email,
            createdAt: matchedUser.createdAt,
            lastSeenAt: matchedUser.lastSeenAt,
            lastScreenshotAt: matchedUser.lastScreenshotAt,
          }
          : null,
        daySummaries: daySummaries.map((item) => ({
          ...item,
          screenshotCount: screenshotCountByDay.get(item.dayKey) || 0,
        })),
      };
    });

    res.json({ success: true, data: summary });
  } catch (error) {
    console.error('[Backend] Get user tracking summary error:', error);
    res.status(500).json({ success: false, message: 'Unable to fetch user tracking summary' });
  }
});

router.get('/user/:identifier/activity', async (req, res) => {
  try {
    const limit = clampNumber(req.query.limit, { minimum: 1, maximum: 25, fallback: 7 });
    const date = req.query.date ? String(req.query.date) : getDayKey(new Date());
    const { start, end } = getDateBoundsFromQuery(date);
    const cacheKey = `user-activity:${req.params.identifier}:${date}:${limit}`;
    const activity = await withCachedSummary(cacheKey, async () => {
      const matchedUser = await User.findOne(buildUserLookupQuery({
        userId: req.params.identifier,
        userEmail: req.params.identifier,
        username: req.params.identifier,
      }))
        .select('_id email username')
        .lean();

      if (!matchedUser) {
        return { applications: [], internetUsage: [] };
      }

      const userQuery = { userId: matchedUser._id };
      const matchStage = {
        ...userQuery,
        timestamp: { $gte: start, $lt: end },
      };

      const [applications, internetUsage] = await Promise.all([
        TrackingEntry.aggregate([
          { $match: matchStage },
          {
            $group: {
              _id: '$app',
              duration: { $sum: { $ifNull: ['$duration', 0] } },
            },
          },
          { $sort: { duration: -1, _id: 1 } },
          { $limit: limit },
          {
            $project: {
              _id: 0,
              name: { $ifNull: ['$_id', 'Unknown'] },
              duration: 1,
            },
          },
        ]),
        TrackingEntry.aggregate([
          {
            $match: {
              ...matchStage,
              url: { $type: 'string', $ne: '' },
            },
          },
          {
            $group: {
              _id: '$url',
              duration: { $sum: { $ifNull: ['$duration', 0] } },
            },
          },
          { $sort: { duration: -1, _id: 1 } },
          { $limit: limit },
          {
            $project: {
              _id: 0,
              name: '$_id',
              duration: 1,
            },
          },
        ]),
      ]);

      return {
        generatedAt: new Date().toISOString(),
        date,
        applications,
        internetUsage,
      };
    });

    res.json({ success: true, data: activity });
  } catch (error) {
    console.error('[Backend] Get user activity breakdown error:', error);
    res.status(500).json({ success: false, message: 'Unable to fetch user activity breakdown' });
  }
});

router.get('/summary', async (req, res) => {
  try {
    const summary = await withCachedSummary('tracking-summary', async () => {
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

      return { userSummary, appSummary };
    });

    res.json({ success: true, data: summary });
  } catch (error) {
    console.error('[Backend] Get tracking summary error:', error);
    res.status(500).json({ success: false, message: 'Unable to fetch tracking summary' });
  }
});

module.exports = router;
