require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

if (!process.env.MONGODB_URI) {
  console.warn('Warning: MONGODB_URI is not set in .env');
} else {
  mongoose
    .connect(process.env.MONGODB_URI)
    .then(() => console.log('Connected to MongoDB'))
    .catch((err) => console.error('MongoDB connection error:', err));
}

const waterLogSchema = new mongoose.Schema({
  id: { type: String, required: true },
  timestamp: { type: Number, required: true },
  amount: { type: Number, required: true },
  mode: { type: String, enum: ['weather', 'custom'], default: 'weather' },
  time: { type: String, required: true },
  date: { type: String, required: true },
  dateKey: { type: String, required: true },
});

const checklistItemSchema = new mongoose.Schema({
  id: { type: String, required: true },
  label: { type: String, required: true },
  targetMl: { type: Number, required: true },
  targetDate: { type: String, required: true },
  createdAt: { type: Number, default: 0 },
  status: { type: String, enum: ['Drank', 'Not Yet'], default: 'Not Yet' },
});

const userHydrationSchema = new mongoose.Schema(
  {
    deviceId: { type: String, required: true, unique: true },
    activeDateKey: { type: String, required: true },
    dailyGoal: { type: Number, default: 2000 },
    isCustomGoalActive: { type: Boolean, default: false },
    dailyIntake: { type: Number, default: 0 },
    weatherIntake: { type: Number, default: 0 },
    customIntake: { type: Number, default: 0 },
    vibrationIntervalSeconds: { type: Number, default: 60 },
    remindersEnabled: { type: Boolean, default: true },
    themeMode: { type: String, default: 'aqua' },
    history: [waterLogSchema],
    goalChecklist: [checklistItemSchema],
  },
  { timestamps: true }
);

const UserHydration = mongoose.model('UserHydration', userHydrationSchema);

app.get('/api/health', (req, res) => {
  res.json({ ok: true, service: 'Tubig Time API' });
});

app.get('/api/hydration/:deviceId', async (req, res) => {
  try {
    const record = await UserHydration.findOne({ deviceId: req.params.deviceId });
    if (!record) {
      return res.status(404).json({ message: 'No cloud record found' });
    }
    res.json(record);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/hydration/:deviceId/sync', async (req, res) => {
  try {
    const {
      activeDateKey,
      dailyGoal,
      isCustomGoalActive,
      dailyIntake,
      weatherIntake,
      customIntake,
      vibrationIntervalSeconds,
      remindersEnabled,
      themeMode,
      history,
      goalChecklist,
    } = req.body || {};

    const updateFields = { deviceId: req.params.deviceId };
    if (typeof activeDateKey === 'string') updateFields.activeDateKey = activeDateKey;
    if (typeof dailyGoal === 'number') updateFields.dailyGoal = dailyGoal;
    if (typeof isCustomGoalActive === 'boolean') updateFields.isCustomGoalActive = isCustomGoalActive;
    if (typeof dailyIntake === 'number') updateFields.dailyIntake = dailyIntake;
    if (typeof weatherIntake === 'number') updateFields.weatherIntake = weatherIntake;
    if (typeof customIntake === 'number') updateFields.customIntake = customIntake;
    if (typeof vibrationIntervalSeconds === 'number') {
      updateFields.vibrationIntervalSeconds = vibrationIntervalSeconds;
    }
    if (typeof remindersEnabled === 'boolean') updateFields.remindersEnabled = remindersEnabled;
    if (typeof themeMode === 'string') updateFields.themeMode = themeMode;
    if (Array.isArray(history)) updateFields.history = history;
    if (Array.isArray(goalChecklist)) updateFields.goalChecklist = goalChecklist;

    const updated = await UserHydration.findOneAndUpdate(
      { deviceId: req.params.deviceId },
      { $set: updateFields },
      { new: true, upsert: true, runValidators: true }
    );
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Tubig Time API running on port ${PORT}`);
});