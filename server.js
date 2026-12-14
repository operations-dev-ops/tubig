const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');

const app = express();

app.use(cors());
app.use(express.json({ limit: '2mb' }));

function getCurrentDateKey() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function isFiniteNonNegativeNumber(val) {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0;
}

function normalizeChecklistStatus(status) {
  if (status === 'Drank') return 'Drank';
  if (status === 'Not Drunk' || status === 'Not Yet') return 'Not Drunk';
  return 'Not Drunk';
}

const waterLogSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, trim: true },
    timestamp: { type: Number, required: true },
    amount: { type: Number, required: true, min: 0 },
    cups: { type: Number, default: 0, min: 0 },
    mode: { type: String, enum: ['weather', 'custom'], default: 'weather' },
    time: { type: String, required: true, trim: true },
    date: { type: String, required: true, trim: true },
    dateKey: { type: String, required: true, trim: true },
  },
  { _id: false }
);

const checklistItemSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, trim: true },
    label: { type: String, required: true, trim: true },
    targetMl: { type: Number, required: true, min: 1 },
    targetDate: { type: String, required: true, trim: true },
    dateKey: { type: String, default: getCurrentDateKey, trim: true },
    createdAt: { type: Number, default: 0 },
    status: { type: String, enum: ['Drank', 'Not Drunk', 'Not Yet'], default: 'Not Drunk' },
    isPastLocked: { type: Boolean, default: false },
  },
  { _id: false }
);

const userHydrationSchema = new mongoose.Schema(
  {
    deviceId: { type: String, required: true, unique: true, trim: true },
    activeDateKey: { type: String, required: true, default: getCurrentDateKey },
    dailyGoal: { type: Number, default: 2000, min: 0 },
    isCustomGoalActive: { type: Boolean, default: false },
    dailyIntake: { type: Number, default: 0, min: 0 },
    weatherIntake: { type: Number, default: 0, min: 0 },
    customIntake: { type: Number, default: 0, min: 0 },
    vibrationIntervalSeconds: { type: Number, default: 60, min: 10 },
    remindersEnabled: { type: Boolean, default: true },
    themeMode: { type: String, default: 'aqua', trim: true },
    history: { type: [waterLogSchema], default: [] },
    goalChecklist: { type: [checklistItemSchema], default: [] },
  },
  { timestamps: true }
);

const UserHydration = mongoose.model('UserHydration', userHydrationSchema);

async function connectDatabase() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.warn('MONGODB_URI is missing in environment variables.');
    return;
  }

  try {
    await mongoose.connect(uri);
    console.log('Connected to MongoDB');
  } catch (err) {
    console.error('MongoDB connection error:', err.message);
  }
}

app.get('/', (req, res) => {
  res.json({
    ok: true,
    service: 'Tubig_time API',
    dbConnected: mongoose.connection.readyState === 1,
    healthEndpoint: '/api/health',
  });
});

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    service: 'Tubig_time API',
    dbConnected: mongoose.connection.readyState === 1,
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/hydration/:deviceId', async (req, res) => {
  try {
    const deviceId = String(req.params.deviceId || '').trim();
    if (!deviceId) {
      return res.status(400).json({ message: 'deviceId is required' });
    }

    const doc = await UserHydration.findOne({ deviceId }).lean();
    if (!doc) {
      return res.status(404).json({ message: 'No cloud record found for this deviceId' });
    }

    return res.json(doc);
  } catch (err) {
    return res.status(500).json({ message: 'Failed to fetch hydration record', error: err.message });
  }
});

app.put('/api/hydration/:deviceId/sync', async (req, res) => {
  try {
    const deviceId = String(req.params.deviceId || '').trim();
    if (!deviceId) {
      return res.status(400).json({ message: 'deviceId is required' });
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};

    const updateData = {
      deviceId,
      activeDateKey:
        typeof body.activeDateKey === 'string' && body.activeDateKey.trim()
          ? body.activeDateKey.trim()
          : getCurrentDateKey(),
    };

    if (isFiniteNonNegativeNumber(body.dailyGoal)) {
      updateData.dailyGoal = body.dailyGoal;
    }
    if (typeof body.isCustomGoalActive === 'boolean') {
      updateData.isCustomGoalActive = body.isCustomGoalActive;
    }
    if (isFiniteNonNegativeNumber(body.dailyIntake)) {
      updateData.dailyIntake = body.dailyIntake;
    }
    if (isFiniteNonNegativeNumber(body.weatherIntake)) {
      updateData.weatherIntake = body.weatherIntake;
    }
    if (isFiniteNonNegativeNumber(body.customIntake)) {
      updateData.customIntake = body.customIntake;
    }
    if (
      typeof body.vibrationIntervalSeconds === 'number' &&
      Number.isFinite(body.vibrationIntervalSeconds) &&
      body.vibrationIntervalSeconds >= 10
    ) {
      updateData.vibrationIntervalSeconds = Math.round(body.vibrationIntervalSeconds);
    }
    if (typeof body.remindersEnabled === 'boolean') {
      updateData.remindersEnabled = body.remindersEnabled;
    }
    if (typeof body.themeMode === 'string' && body.themeMode.trim()) {
      updateData.themeMode = body.themeMode.trim();
    }
    if (Array.isArray(body.history)) {
      updateData.history = body.history.map((item) => ({
        ...item,
        cups:
          typeof item.cups === 'number' && Number.isFinite(item.cups)
            ? item.cups
            : Number((Number(item.amount || 0) / 250).toFixed(2)),
      }));
    }
    if (Array.isArray(body.goalChecklist)) {
      updateData.goalChecklist = body.goalChecklist.map((item) => ({
        ...item,
        status: normalizeChecklistStatus(item.status),
      }));
    }

    const synced = await UserHydration.findOneAndUpdate(
      { deviceId },
      { $set: updateData },
      {
        new: true,
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert: true,
      }
    );

    return res.json(synced);
  } catch (err) {
    return res.status(500).json({ message: 'Failed to sync hydration record', error: err.message });
  }
});

app.delete('/api/hydration/:deviceId', async (req, res) => {
  try {
    const deviceId = String(req.params.deviceId || '').trim();
    if (!deviceId) {
      return res.status(400).json({ message: 'deviceId is required' });
    }

    const deleted = await UserHydration.findOneAndDelete({ deviceId });
    if (!deleted) {
      return res.status(404).json({ message: 'No cloud record found to delete' });
    }

    return res.json({ ok: true, deletedDeviceId: deviceId });
  } catch (err) {
    return res.status(500).json({ message: 'Failed to delete hydration record', error: err.message });
  }
});

const PORT = Number(process.env.PORT) || 5000;

async function startServer() {
  await connectDatabase();
  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Tubig_time backend running on port ${PORT}`);
  });

  async function shutdown(signal) {
    console.log(`Received ${signal}. Closing server...`);
    server.close(async () => {
      try {
        await mongoose.connection.close();
        console.log('MongoDB connection closed.');
      } finally {
        process.exit(0);
      }
    });
  }

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer();