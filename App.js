import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  Vibration,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  Bell,
  Calendar,
  CheckCircle2,
  ChevronRight,
  CloudSun,
  Droplets,
  Flame,
  HelpCircle,
  History,
  Home,
  Info,
  Lock,
  Palette,
  Plus,
  Settings,
  Target,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react-native';

let Notifications = null;
try {
  // eslint-disable-next-line global-require
  const mod = require('expo-notifications');
  Notifications = mod && mod.default ? mod.default : mod;
} catch (_err) {
  Notifications = null;
}

let AsyncStorage = null;
try {
  // eslint-disable-next-line global-require
  const mod = require('@react-native-async-storage/async-storage');
  AsyncStorage = mod && mod.default ? mod.default : mod;
} catch (_err) {
  AsyncStorage = null;
}

let Location = null;
try {
  // eslint-disable-next-line global-require
  const mod = require('expo-location');
  Location = mod && mod.default ? mod.default : mod;
} catch (_err) {
  Location = null;
}

const CUP_ML = 250;
const PAUSE_MINUTES_PER_CUP = 20;
const ONE_MINUTE_SEC = 60;
const FIVE_MINUTES_MS = 5 * 60 * 1000;
const VIBRATION_CHANNEL_ID = 'tubig-time-vibration-v11';

// Strong sustained vibration pattern (~15s burst per OS notification, ~60s continuous in foreground)
const BACKGROUND_VIBRATION_PATTERN = [
  0, 1500, 400, 1500, 400, 1500, 400, 1500, 400, 1500, 400, 1500, 400, 1500,
];
const FOREGROUND_VIBRATION_PATTERN = [
  0, 3000, 2000, 3000, 2000, 3000, 2000, 3000, 2000, 3000, 2000, 3000, 2000,
  3000, 2000, 3000, 2000, 3000, 2000, 3000, 2000, 3000, 2000, 3000,
];

const LOCAL_STATE_KEY = '@tubig_time_persisted_state_v2';
const DEVICE_ID_KEY = '@tubig_time_device_id_v1';

const DEFAULT_LATITUDE = 6.9214;
const DEFAULT_LONGITUDE = 122.079;

const CUP_ML_REFERENCE = [
  { cups: 1, ml: 250 },
  { cups: 2, ml: 500 },
  { cups: 3, ml: 750 },
  { cups: 4, ml: 1000 },
  { cups: 5, ml: 1250 },
  { cups: 6, ml: 1500 },
  { cups: 7, ml: 1750 },
  { cups: 8, ml: 2000 },
  { cups: 9, ml: 2250 },
  { cups: 10, ml: 2500 },
];

const ALARM_SOUND_OPTIONS = [
  {
    id: 'default_alarm',
    name: 'Classic Alarm',
    subtitle: 'Alarm tone + 1m vibe',
    channelId: 'tubig-time-alarm-classic-v11',
  },
  {
    id: 'morning_chime',
    name: 'Morning Chime',
    subtitle: 'Chime + 1m vibe',
    channelId: 'tubig-time-alarm-chime-v11',
  },
  {
    id: 'urgent_bell',
    name: 'Urgent Alarm Bell',
    subtitle: 'Bell + 1m vibe',
    channelId: 'tubig-time-alarm-bell-v11',
  },
  {
    id: 'gentle_wake',
    name: 'Gentle Radar',
    subtitle: 'Radar + 1m vibe',
    channelId: 'tubig-time-alarm-radar-v11',
  },
  {
    id: 'silent',
    name: 'Silent (Vibrate Only)',
    subtitle: 'Vibrate only',
    channelId: VIBRATION_CHANNEL_ID,
  },
];

const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL || 'https://tubig.onrender.com';

const THEMES = {
  softAqua: {
    id: 'softAqua',
    name: 'Soft Aqua',
    subtitle: 'Fresh & Bright',
    bg: '#EEF7FB',
    surface: '#FFFFFF',
    surfaceAlt: '#E2F2F8',
    text: '#0F293A',
    subtext: '#4B6B7E',
    primary: '#0284C7',
    primarySoft: '#E0F2FE',
    accent: '#0EA5E9',
    border: '#CBE3EE',
    danger: '#DC2626',
    dangerSoft: '#FEE2E2',
    success: '#059669',
    successSoft: '#D1FAE5',
    warning: '#D97706',
    warningSoft: '#FEF3C7',
    navBg: '#FFFFFF',
  },
  deepOcean: {
    id: 'deepOcean',
    name: 'Deep Ocean',
    subtitle: 'Chill Dark Water',
    bg: '#071521',
    surface: '#0E2233',
    surfaceAlt: '#153149',
    text: '#F0F9FF',
    subtext: '#8FB3C9',
    primary: '#38BDF8',
    primarySoft: '#133148',
    accent: '#0EA5E9',
    border: '#1E3F5A',
    danger: '#F87171',
    dangerSoft: '#3B161C',
    success: '#34D399',
    successSoft: '#10342A',
    warning: '#FBBF24',
    warningSoft: '#3A2B10',
    navBg: '#0A1A28',
  },
};

const memoryFallbackStore = {};

function showAlertMessage(message) {
  try {
    if (typeof globalThis !== 'undefined' && typeof globalThis.alert === 'function') {
      globalThis.alert(message);
    }
  } catch (_err) {
    // Silent fallback
  }
}

async function readLocalState(key) {
  try {
    if (AsyncStorage && typeof AsyncStorage.getItem === 'function') {
      const raw = await AsyncStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        memoryFallbackStore[key] = parsed;
        return parsed;
      }
    }
  } catch (_err) {
    // Fallback to memory store
  }
  return memoryFallbackStore[key] || null;
}

async function writeLocalState(key, value) {
  memoryFallbackStore[key] = value;
  try {
    if (AsyncStorage && typeof AsyncStorage.setItem === 'function') {
      await AsyncStorage.setItem(key, JSON.stringify(value));
    }
  } catch (_err) {
    // Silent fallback
  }
}

async function getStableDeviceId() {
  const saved = await readLocalState(DEVICE_ID_KEY);
  if (typeof saved === 'string' && saved.trim()) {
    return saved.trim();
  }
  const fallbackId = `tubig_${Platform.OS}_primary_user`;
  await writeLocalState(DEVICE_ID_KEY, fallbackId);
  return fallbackId;
}

function getTodayKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getYesterdayKey() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatDateLabel(date = new Date()) {
  return date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatTimeLabel(date = new Date()) {
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function formatSecondsToClock(totalSec) {
  const safe = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

function computeRecommendedCupsFromTemp(tempC, humidityPct) {
  const safeTemp = Number.isFinite(tempC) ? tempC : 28;
  const safeHumidity = Number.isFinite(humidityPct) ? humidityPct : 70;
  let cups = 8;
  if (safeTemp >= 34) {
    cups = 10;
  } else if (safeTemp >= 30) {
    cups = 9;
  } else if (safeTemp >= 25) {
    cups = 8;
  } else {
    cups = 7;
  }
  if (safeHumidity >= 80 && cups < 10) {
    cups += 1;
  }
  return Math.min(10, Math.max(6, cups));
}

function describeWeatherFromCurrent(tempC, apparentTempC) {
  const feels = Number.isFinite(apparentTempC) ? apparentTempC : tempC;
  if (feels >= 33) {
    return {
      title: 'Hot & Humid',
      summary: `Current ${tempC}°C.`,
    };
  }
  if (feels >= 27) {
    return {
      title: 'Warm Breeze',
      summary: `Current ${tempC}°C.`,
    };
  }
  return {
    title: 'Mild Weather',
    summary: `Current ${tempC}°C.`,
  };
}

function stopVibrationAlert() {
  if (Platform.OS === 'web') return;
  try {
    if (Vibration && typeof Vibration.cancel === 'function') {
      Vibration.cancel();
    }
  } catch (_err) {
    // Silent fallback
  }
}

function triggerStrongVibration({ enabled }) {
  if (Platform.OS === 'web') return;
  if (!enabled) return;

  try {
    if (Vibration && typeof Vibration.vibrate === 'function') {
      if (Platform.OS === 'android') {
        Vibration.vibrate(FOREGROUND_VIBRATION_PATTERN, false);
      } else {
        Vibration.vibrate([0, 3000, 1500, 3000], false);
      }
    }
  } catch (_err) {
    // Silent fallback
  }
}

function getSelectedAlarmOption(soundId) {
  return (
    ALARM_SOUND_OPTIONS.find((item) => item.id === soundId) || ALARM_SOUND_OPTIONS[0]
  );
}

function mapThemeModeToKey(themeMode) {
  return themeMode === 'deepOcean' || themeMode === 'dark' ? 'deepOcean' : 'softAqua';
}

function mapKeyToThemeMode(themeKey) {
  return themeKey === 'deepOcean' ? 'deepOcean' : 'aqua';
}

async function initNotificationSystem() {
  if (!Notifications || Platform.OS === 'web') return;
  try {
    if (typeof Notifications.setNotificationHandler === 'function') {
      Notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: true,
          shouldSetBadge: false,
        }),
      });
    }

    if (
      Platform.OS === 'android' &&
      Notifications.AndroidImportance &&
      typeof Notifications.setNotificationChannelAsync === 'function'
    ) {
      await Notifications.setNotificationChannelAsync(VIBRATION_CHANNEL_ID, {
        name: 'Tubig Time Vibration v11',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: BACKGROUND_VIBRATION_PATTERN,
        enableVibrate: true,
        sound: null,
        lockscreenVisibility: Notifications.AndroidNotificationVisibility?.PUBLIC ?? 1,
        bypassDnd: true,
      });

      for (const option of ALARM_SOUND_OPTIONS) {
        if (option.id === 'silent') continue;
        await Notifications.setNotificationChannelAsync(option.channelId, {
          name: `Tubig Time - ${option.name} v11`,
          importance: Notifications.AndroidImportance.MAX,
          sound: 'default',
          vibrationPattern: BACKGROUND_VIBRATION_PATTERN,
          enableVibrate: true,
          lockscreenVisibility: Notifications.AndroidNotificationVisibility?.PUBLIC ?? 1,
          bypassDnd: true,
          audioAttributes: {
            usage: Notifications.AndroidAudioUsage?.ALARM ?? 4,
            contentType: Notifications.AndroidAudioContentType?.SONIFICATION ?? 4,
          },
        });
      }
    }

    if (
      typeof Notifications.getPermissionsAsync === 'function' &&
      typeof Notifications.requestPermissionsAsync === 'function'
    ) {
      const perms = await Notifications.getPermissionsAsync();
      if (perms && perms.status !== 'granted') {
        await Notifications.requestPermissionsAsync();
      }
    }
  } catch (_err) {
    // Fallback when running in unsupported environment
  }
}

async function fireImmediateAlarmNotification(soundOption, isMutedMode) {
  if (!Notifications || Platform.OS === 'web') return;
  try {
    if (typeof Notifications.scheduleNotificationAsync !== 'function') return;
    const useSilentChannel = isMutedMode || soundOption.id === 'silent';
    const targetChannelId = useSilentChannel
      ? VIBRATION_CHANNEL_ID
      : soundOption.channelId;

    await Notifications.scheduleNotificationAsync({
      content: {
        title: `Tubig Time (${soundOption.name})`,
        body: 'Time is up! Drink water and log a cup now.',
        sound: useSilentChannel ? false : 'default',
        priority: Notifications.AndroidNotificationPriority?.MAX ?? 'max',
        vibrate: BACKGROUND_VIBRATION_PATTERN,
        ...(Platform.OS === 'android' ? { channelId: targetChannelId } : {}),
      },
      trigger: null,
    });
  } catch (_err) {
    // Safe fallback
  }
}

async function scheduleBackgroundHydrationAlerts(
  targetEpochMs,
  buzzIntervalSec,
  enabled,
  isGoalFull,
  soundOption,
  isMutedMode
) {
  if (!Notifications || Platform.OS === 'web') return;
  try {
    if (typeof Notifications.cancelAllScheduledNotificationsAsync === 'function') {
      await Notifications.cancelAllScheduledNotificationsAsync();
    }
    if (!enabled || isGoalFull || typeof Notifications.scheduleNotificationAsync !== 'function') {
      return;
    }

    const baseEpoch =
      typeof targetEpochMs === 'number' && targetEpochMs > Date.now()
        ? targetEpochMs
        : Date.now() + 3000;
    const safeBuzzMs = Math.max(15, Math.round(buzzIntervalSec)) * 1000;
    const useSilentChannel = isMutedMode || soundOption.id === 'silent';
    const targetChannelId = useSilentChannel
      ? VIBRATION_CHANNEL_ID
      : soundOption.channelId;

    const androidChannelProps =
      Platform.OS === 'android' ? { channelId: targetChannelId } : {};

    const dateTriggerType = Notifications.SchedulableTriggerInputTypes?.DATE;

    // Schedule 12 exact-timestamp background notifications so Android wakes up and vibrates even with screen OFF
    for (let i = 0; i < 12; i += 1) {
      const fireDate = new Date(baseEpoch + i * safeBuzzMs);
      await Notifications.scheduleNotificationAsync({
        content: {
          title: i === 0 ? `Tubig Time (${soundOption.name})` : 'Tubig Time Reminder',
          body:
            i === 0
              ? 'Time is up! Drink water and log a cup to stop vibration.'
              : `Reminder #${i + 1}: Open Tubig Time and log a cup to stop vibration.`,
          sound: useSilentChannel ? false : 'default',
          priority: Notifications.AndroidNotificationPriority?.MAX ?? 'max',
          vibrate: BACKGROUND_VIBRATION_PATTERN,
          ...androidChannelProps,
        },
        trigger: dateTriggerType
          ? { type: dateTriggerType, date: fireDate, allowWhileIdle: true }
          : { date: fireDate },
      });
    }
  } catch (_err) {
    // Safe fallback
  }
}

async function clearScheduledHydrationAlerts() {
  if (!Notifications || Platform.OS === 'web') return;
  try {
    if (typeof Notifications.cancelAllScheduledNotificationsAsync === 'function') {
      await Notifications.cancelAllScheduledNotificationsAsync();
    }
  } catch (_err) {
    // Silent fallback
  }
}

async function fetchCurrentOpenMeteo(latitude, longitude) {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature&timezone=auto&_=${Date.now()}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error('Open-Meteo request failed');
  }
  const json = await res.json();
  const current = json && json.current ? json.current : null;
  if (!current || typeof current.temperature_2m !== 'number') {
    throw new Error('Invalid Open-Meteo current payload');
  }

  const tempC = Number(current.temperature_2m.toFixed(1));
  const humidityPct =
    typeof current.relative_humidity_2m === 'number'
      ? current.relative_humidity_2m
      : 70;
  const apparentTempC =
    typeof current.apparent_temperature === 'number'
      ? current.apparent_temperature
      : tempC;
  const cups = computeRecommendedCupsFromTemp(tempC, humidityPct);
  const desc = describeWeatherFromCurrent(tempC, apparentTempC);

  return {
    dateKey: getTodayKey(),
    tempC,
    humidityPct,
    apparentTempC,
    cups,
    ml: cups * CUP_ML,
    title: desc.title,
    summary: desc.summary,
  };
}

export default function App() {
  const [deviceId, setDeviceId] = useState(`tubig_${Platform.OS}_primary_user`);
  const [screen, setScreen] = useState('home');
  const [themeKey, setThemeKey] = useState('softAqua');
  const t = THEMES[themeKey];

  const [lockedWeather, setLockedWeather] = useState(() => ({
    dateKey: getTodayKey(),
    tempC: 28,
    humidityPct: 72,
    apparentTempC: 30,
    cups: 8,
    ml: 8 * CUP_ML,
    title: 'Warm Breeze',
    summary: 'Current 28°C.',
  }));

  const weatherTempC = lockedWeather.tempC;
  const weatherCups = lockedWeather.cups;
  const weatherMl = lockedWeather.ml;

  const [activeTargetMode, setActiveTargetMode] = useState('weather');
  const [customTargetCups, setCustomTargetCups] = useState(8);

  const [drinkUnit, setDrinkUnit] = useState('cups');
  const [drinkInput, setDrinkInput] = useState('');
  const [drinkError, setDrinkError] = useState('');

  const [targetUnit, setTargetUnit] = useState('cups');
  const [targetInput, setTargetInput] = useState('');
  const [checklistTab, setChecklistTab] = useState('all');

  const todayKey = getTodayKey();
  const yesterdayKey = getYesterdayKey();

  const [checklistItems, setChecklistItems] = useState([
    {
      id: 'chk-today-1',
      label: 'Today hydration target (8 cups)',
      targetMl: 8 * CUP_ML,
      targetDate: 'Today',
      dateKey: todayKey,
      createdAt: Date.now() - 3600 * 1000,
      status: 'Not Drunk',
      isPastLocked: false,
    },
    {
      id: 'chk-past-1',
      label: 'Yesterday hydration target',
      targetMl: 8 * CUP_ML,
      targetDate: 'Yesterday',
      dateKey: yesterdayKey,
      createdAt: Date.now() - 86400 * 1000,
      status: 'Not Drunk',
      isPastLocked: true,
    },
  ]);

  const [logs, setLogs] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [selectionMode, setSelectionMode] = useState(false);

  const [vibrationEnabled, setVibrationEnabled] = useState(true);
  const [selectedSoundId, setSelectedSoundId] = useState('default_alarm');
  const [phoneMutedMode, setPhoneMutedMode] = useState(false);
  const [buzzIntervalSec, setBuzzIntervalSec] = useState(ONE_MINUTE_SEC);
  const [buzzInput, setBuzzInput] = useState(String(ONE_MINUTE_SEC));
  const [pauseEndAtMs, setPauseEndAtMs] = useState(0);
  const [pauseRemainingSec, setPauseRemainingSec] = useState(0);
  const [timerExpiredAlertActive, setTimerExpiredAlertActive] = useState(false);

  const [themeModalVisible, setThemeModalVisible] = useState(false);
  const [soundModalVisible, setSoundModalVisible] = useState(false);
  const [helpModalItem, setHelpModalItem] = useState(null);

  const lastEscalationFiveMinRef = useRef(0);
  const hasLoadedInitialStateRef = useRef(false);

  const selectedSoundOption = useMemo(
    () => getSelectedAlarmOption(selectedSoundId),
    [selectedSoundId]
  );

  useEffect(() => {
    initNotificationSystem();
  }, []);

  const todayLogs = useMemo(
    () => logs.filter((item) => item.dateKey === getTodayKey()),
    [logs]
  );

  const totalMlToday = useMemo(
    () => todayLogs.reduce((sum, item) => sum + Number(item.amount || 0), 0),
    [todayLogs]
  );

  const hasDrunkToday = totalMlToday > 0;

  const weatherIntakeToday = useMemo(
    () =>
      todayLogs
        .filter((item) => item.mode === 'weather')
        .reduce((sum, item) => sum + Number(item.amount || 0), 0),
    [todayLogs]
  );

  const customIntakeToday = useMemo(
    () =>
      todayLogs
        .filter((item) => item.mode === 'custom')
        .reduce((sum, item) => sum + Number(item.amount || 0), 0),
    [todayLogs]
  );

  const cupsDrunkToday = useMemo(
    () => Number((totalMlToday / CUP_ML).toFixed(2)),
    [totalMlToday]
  );

  const displayCupsCount = useMemo(
    () => Math.floor(totalMlToday / CUP_ML),
    [totalMlToday]
  );

  const latestTodayChecklistTargetMl = useMemo(() => {
    const currentDay = getTodayKey();
    const todayOnly = checklistItems
      .filter((item) => item.dateKey === currentDay)
      .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
    if (todayOnly.length === 0) {
      return Math.max(CUP_ML, customTargetCups * CUP_ML);
    }
    return Math.max(CUP_ML, Number(todayOnly[0].targetMl || CUP_ML));
  }, [checklistItems, customTargetCups]);

  const activeGoalMl = useMemo(() => {
    if (activeTargetMode === 'weather') return weatherMl;
    if (activeTargetMode === 'custom') return Math.max(CUP_ML, customTargetCups * CUP_ML);
    return latestTodayChecklistTargetMl;
  }, [activeTargetMode, weatherMl, customTargetCups, latestTodayChecklistTargetMl]);

  const activeGoalCups = useMemo(
    () => Math.max(1, Math.round(activeGoalMl / CUP_ML)),
    [activeGoalMl]
  );

  const progressRatio = Math.min(1, totalMlToday / Math.max(1, activeGoalMl));
  const progressPercent = Math.round(progressRatio * 100);
  const goalCompleted = totalMlToday >= activeGoalMl && activeGoalMl > 0;

  // Vibrate ONLY when the timer has expired (or no cup logged yet) and pauseRemainingSec is 0
  const shouldKeepVibrating =
    vibrationEnabled &&
    !goalCompleted &&
    pauseRemainingSec === 0 &&
    timerExpiredAlertActive;

  const emitNeedWaterAlert = useCallback(async () => {
    if (goalCompleted || !vibrationEnabled) {
      return;
    }

    const useVibrationOnly = phoneMutedMode || selectedSoundOption.id === 'silent';

    triggerStrongVibration({ enabled: true });

    await fireImmediateAlarmNotification(selectedSoundOption, useVibrationOnly);
    showAlertMessage(
      !hasDrunkToday
        ? `Need Water! (${selectedSoundOption.name} + ~1m Vibe) Log a cup to stop vibration.`
        : `Time is up! (${selectedSoundOption.name} + ~1m Vibe) Log a cup to stop vibration.`
    );
  }, [goalCompleted, hasDrunkToday, vibrationEnabled, phoneMutedMode, selectedSoundOption]);

  const syncToBackend = useCallback(
    async (payloadOverride = {}) => {
      try {
        const targetDeviceId = payloadOverride.deviceId || deviceId;
        const nextHistory = payloadOverride.history ?? logs;
        const nextChecklist = payloadOverride.goalChecklist ?? checklistItems;
        const nextGoalMl = payloadOverride.dailyGoal ?? activeGoalMl;
        const nextCustomActive =
          payloadOverride.isCustomGoalActive ?? activeTargetMode !== 'weather';
        const nextDailyIntake = payloadOverride.dailyIntake ?? totalMlToday;
        const nextWeatherIntake = payloadOverride.weatherIntake ?? weatherIntakeToday;
        const nextCustomIntake = payloadOverride.customIntake ?? customIntakeToday;
        const nextBuzzSec =
          payloadOverride.vibrationIntervalSeconds ?? buzzIntervalSec;
        const nextRemindersEnabled =
          payloadOverride.remindersEnabled ?? vibrationEnabled;
        const nextThemeMode =
          payloadOverride.themeMode ?? mapKeyToThemeMode(themeKey);

        const currentDay = getTodayKey();
        const normalizedChecklist = nextChecklist.map((item) => {
          const isToday = item.dateKey === currentDay;
          const status =
            isToday && nextDailyIntake >= Number(item.targetMl || CUP_ML)
              ? 'Drank'
              : 'Not Yet';
          return {
            id: String(item.id),
            label: String(item.label || 'Today target'),
            targetMl: Math.max(1, Number(item.targetMl || CUP_ML)),
            targetDate: isToday ? 'Today' : String(item.targetDate || item.dateKey || 'Past Day'),
            createdAt: Number(item.createdAt || Date.now()),
            status,
          };
        });

        await fetch(
          `${API_BASE_URL}/api/hydration/${encodeURIComponent(targetDeviceId)}/sync`,
          {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              activeDateKey: currentDay,
              activeTargetMode,
              dailyGoal: nextGoalMl,
              isCustomGoalActive: nextCustomActive,
              dailyIntake: nextDailyIntake,
              weatherIntake: nextWeatherIntake,
              customIntake: nextCustomIntake,
              vibrationIntervalSeconds: nextBuzzSec,
              remindersEnabled: nextRemindersEnabled,
              themeMode: nextThemeMode,
              history: nextHistory,
              goalChecklist: normalizedChecklist,
            }),
          }
        );
      } catch (_err) {
        // Keep local data safe when offline or Render is waking up
      }
    },
    [
      activeGoalMl,
      activeTargetMode,
      buzzIntervalSec,
      checklistItems,
      customIntakeToday,
      deviceId,
      logs,
      themeKey,
      totalMlToday,
      vibrationEnabled,
      weatherIntakeToday,
    ]
  );

  useEffect(() => {
    if (!hasLoadedInitialStateRef.current) return;
    writeLocalState(LOCAL_STATE_KEY, {
      themeKey,
      lockedWeather,
      activeTargetMode,
      customTargetCups,
      checklistItems,
      logs,
      vibrationEnabled,
      selectedSoundId,
      phoneMutedMode,
      buzzIntervalSec,
      pauseEndAtMs,
      pauseRemainingSec,
      timerExpiredAlertActive,
      savedAt: Date.now(),
    });
  }, [
    themeKey,
    lockedWeather,
    activeTargetMode,
    customTargetCups,
    checklistItems,
    logs,
    vibrationEnabled,
    selectedSoundId,
    phoneMutedMode,
    buzzIntervalSec,
    pauseEndAtMs,
    pauseRemainingSec,
    timerExpiredAlertActive,
  ]);

  // Keep exact-date OS notifications scheduled for screen-off & out-of-app vibration
  useEffect(() => {
    if (!hasLoadedInitialStateRef.current) return;
    if (!vibrationEnabled || goalCompleted) {
      clearScheduledHydrationAlerts();
      return;
    }

    const targetEpoch =
      pauseEndAtMs > Date.now()
        ? pauseEndAtMs
        : pauseRemainingSec > 0
        ? Date.now() + pauseRemainingSec * 1000
        : Date.now() + 3000;

    scheduleBackgroundHydrationAlerts(
      targetEpoch,
      buzzIntervalSec,
      true,
      goalCompleted,
      selectedSoundOption,
      phoneMutedMode
    );
  }, [
    vibrationEnabled,
    goalCompleted,
    pauseEndAtMs,
    pauseRemainingSec,
    buzzIntervalSec,
    selectedSoundOption,
    phoneMutedMode,
  ]);

  useEffect(() => {
    let active = true;

    async function hydrateAndFetchWeather() {
      const currentDay = getTodayKey();
      const resolvedDeviceId = await getStableDeviceId();
      if (active) {
        setDeviceId(resolvedDeviceId);
      }

      const localSaved = await readLocalState(LOCAL_STATE_KEY);
      let hasLocalLogs = false;
      let hasLocalChecklist = false;
      let resolvedWeather = null;

      if (localSaved) {
        if (localSaved.themeKey && THEMES[localSaved.themeKey]) {
          setThemeKey(localSaved.themeKey);
        }
        if (localSaved.selectedSoundId) {
          setSelectedSoundId(localSaved.selectedSoundId);
        }
        if (typeof localSaved.phoneMutedMode === 'boolean') {
          setPhoneMutedMode(localSaved.phoneMutedMode);
        }
        if (typeof localSaved.buzzIntervalSec === 'number') {
          setBuzzIntervalSec(localSaved.buzzIntervalSec);
          setBuzzInput(String(localSaved.buzzIntervalSec));
        }
        if (typeof localSaved.vibrationEnabled === 'boolean') {
          setVibrationEnabled(localSaved.vibrationEnabled);
        }
        if (localSaved.activeTargetMode) {
          setActiveTargetMode(localSaved.activeTargetMode);
        }
        if (typeof localSaved.customTargetCups === 'number') {
          setCustomTargetCups(localSaved.customTargetCups);
        }
        if (Array.isArray(localSaved.logs) && localSaved.logs.length > 0) {
          hasLocalLogs = true;
          setLogs(localSaved.logs);
        }
        if (Array.isArray(localSaved.checklistItems) && localSaved.checklistItems.length > 0) {
          hasLocalChecklist = true;
          setChecklistItems(localSaved.checklistItems);
        }

        if (typeof localSaved.pauseEndAtMs === 'number' && localSaved.pauseEndAtMs > 0) {
          const remainingAfterElapsed = Math.max(
            0,
            Math.ceil((localSaved.pauseEndAtMs - Date.now()) / 1000)
          );
          if (remainingAfterElapsed > 0) {
            setPauseEndAtMs(localSaved.pauseEndAtMs);
            setPauseRemainingSec(remainingAfterElapsed);
            setTimerExpiredAlertActive(false);
          } else {
            setPauseEndAtMs(0);
            setPauseRemainingSec(0);
            setTimerExpiredAlertActive(localSaved.vibrationEnabled !== false);
          }
        } else if (typeof localSaved.pauseRemainingSec === 'number' && localSaved.pauseRemainingSec > 0) {
          const elapsedSec = localSaved.savedAt
            ? Math.floor((Date.now() - Number(localSaved.savedAt)) / 1000)
            : 0;
          const remainingAfterElapsed = Math.max(
            0,
            Number(localSaved.pauseRemainingSec) - elapsedSec
          );
          if (remainingAfterElapsed > 0) {
            setPauseEndAtMs(Date.now() + remainingAfterElapsed * 1000);
            setPauseRemainingSec(remainingAfterElapsed);
            setTimerExpiredAlertActive(false);
          } else {
            setPauseEndAtMs(0);
            setPauseRemainingSec(0);
            setTimerExpiredAlertActive(localSaved.vibrationEnabled !== false);
          }
        } else if (typeof localSaved.timerExpiredAlertActive === 'boolean') {
          setTimerExpiredAlertActive(localSaved.timerExpiredAlertActive);
        }

        if (
          localSaved.lockedWeather &&
          localSaved.lockedWeather.dateKey === currentDay &&
          typeof localSaved.lockedWeather.tempC === 'number'
        ) {
          const cleanSummary = `Current ${localSaved.lockedWeather.tempC}°C.`;
          const normalizedWeather = {
            ...localSaved.lockedWeather,
            summary: cleanSummary,
          };
          resolvedWeather = normalizedWeather;
          setLockedWeather(normalizedWeather);
        }
      }

      if (!resolvedWeather && typeof fetch === 'function') {
        let lat = DEFAULT_LATITUDE;
        let lon = DEFAULT_LONGITUDE;
        try {
          if (Location && typeof Location.requestForegroundPermissionsAsync === 'function') {
            const perm = await Location.requestForegroundPermissionsAsync();
            if (
              perm &&
              perm.status === 'granted' &&
              typeof Location.getCurrentPositionAsync === 'function'
            ) {
              const pos = await Location.getCurrentPositionAsync({});
              if (pos && pos.coords) {
                lat = pos.coords.latitude;
                lon = pos.coords.longitude;
              }
            }
          }
        } catch (_locErr) {
          // Use default coordinates
        }

        try {
          const fetchedWeather = await fetchCurrentOpenMeteo(lat, lon);
          if (active) {
            setLockedWeather(fetchedWeather);
          }
        } catch (_wErr) {
          // Keep default locked weather if offline
        }
      }

      try {
        if (typeof fetch === 'function') {
          const res = await fetch(
            `${API_BASE_URL}/api/hydration/${encodeURIComponent(resolvedDeviceId)}`
          );
          if (res && res.ok) {
            const data = await res.json();
            if (active && data) {
              if (!localSaved?.themeKey && typeof data.themeMode === 'string') {
                setThemeKey(mapThemeModeToKey(data.themeMode));
              }
              if (!hasLocalLogs && Array.isArray(data.history) && data.history.length > 0) {
                const restoredLogs = data.history.map((item) => ({
                  ...item,
                  cups: Number((Number(item.amount || 0) / CUP_ML).toFixed(2)),
                  dateKey: item.dateKey || currentDay,
                }));
                setLogs(restoredLogs);
              }
              if (
                !hasLocalChecklist &&
                Array.isArray(data.goalChecklist) &&
                data.goalChecklist.length > 0
              ) {
                setChecklistItems(data.goalChecklist);
              }
            }
          }
        }
      } catch (_apiErr) {
        // Silent fallback
      }

      if (active) {
        hasLoadedInitialStateRef.current = true;
      }
    }

    hydrateAndFetchWeather();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (goalCompleted) {
      setPauseEndAtMs(0);
      setPauseRemainingSec(0);
      setTimerExpiredAlertActive(false);
      stopVibrationAlert();
      clearScheduledHydrationAlerts();
    }
  }, [goalCompleted]);

  useEffect(() => {
    if (!AppState || typeof AppState.addEventListener !== 'function') return undefined;
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background' || nextState === 'inactive') {
        if (vibrationEnabled && !goalCompleted) {
          const targetEpoch =
            pauseEndAtMs > Date.now()
              ? pauseEndAtMs
              : pauseRemainingSec > 0
              ? Date.now() + pauseRemainingSec * 1000
              : Date.now() + 2000;
          scheduleBackgroundHydrationAlerts(
            targetEpoch,
            buzzIntervalSec,
            true,
            goalCompleted,
            selectedSoundOption,
            phoneMutedMode
          );
        }
      } else if (nextState === 'active') {
        const remainingNow =
          pauseEndAtMs > Date.now()
            ? Math.ceil((pauseEndAtMs - Date.now()) / 1000)
            : 0;
        setPauseRemainingSec(remainingNow);

        if (remainingNow > 0) {
          // Do NOT vibrate on app open while cup timer still has remaining seconds
          setTimerExpiredAlertActive(false);
          stopVibrationAlert();
        } else if (pauseEndAtMs > 0 && !goalCompleted && vibrationEnabled) {
          // Timer expired while app was closed or in background
          setPauseEndAtMs(0);
          setTimerExpiredAlertActive(true);
          triggerStrongVibration({ enabled: true });
        }
      }
    });
    return () => {
      if (sub && typeof sub.remove === 'function') {
        sub.remove();
      }
    };
  }, [
    vibrationEnabled,
    goalCompleted,
    pauseEndAtMs,
    pauseRemainingSec,
    buzzIntervalSec,
    selectedSoundOption,
    phoneMutedMode,
  ]);

  useEffect(() => {
    if (pauseRemainingSec <= 0 || goalCompleted) return;

    const timer = setInterval(() => {
      setPauseRemainingSec((prev) => {
        if (prev <= 1) {
          setPauseEndAtMs(0);
          if (!goalCompleted && vibrationEnabled) {
            setTimerExpiredAlertActive(true);
            lastEscalationFiveMinRef.current = Date.now();
            emitNeedWaterAlert();
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [pauseRemainingSec, goalCompleted, vibrationEnabled, emitNeedWaterAlert]);

  useEffect(() => {
    if (!shouldKeepVibrating) {
      return;
    }

    triggerStrongVibration({ enabled: true });

    const intervalMs = Math.max(10, buzzIntervalSec) * 1000;
    const buzzLoop = setInterval(() => {
      if (goalCompleted || !vibrationEnabled) {
        return;
      }

      triggerStrongVibration({ enabled: true });

      const now = Date.now();
      if (now - lastEscalationFiveMinRef.current >= FIVE_MINUTES_MS) {
        lastEscalationFiveMinRef.current = now;
        setTimeout(() => {
          if (!goalCompleted && vibrationEnabled && shouldKeepVibrating) {
            triggerStrongVibration({ enabled: true });
          }
        }, 1200);
      }
    }, intervalMs);

    return () => clearInterval(buzzLoop);
  }, [shouldKeepVibrating, buzzIntervalSec, goalCompleted, vibrationEnabled]);

  function openDrinkScreen() {
    setDrinkError('');
    setDrinkInput('');
    setScreen('drink');
  }

  function addWaterLog(amountCups) {
    if (goalCompleted) {
      showAlertMessage('Target Reached: Cups Drunk has already reached the daily limit.');
      return;
    }

    if (!Number.isFinite(amountCups) || amountCups <= 0) {
      setDrinkError('Enter a valid positive number.');
      return;
    }

    const remainingMlAllowed = Math.max(0, activeGoalMl - totalMlToday);
    const requestedMl = Math.round(amountCups * CUP_ML);
    const addedMl = Math.min(requestedMl, remainingMlAllowed);

    if (addedMl <= 0) {
      showAlertMessage('Target Reached: You have already reached your Cups Drunk limit.');
      return;
    }

    const effectiveCups = Number((addedMl / CUP_ML).toFixed(2));
    const now = new Date();
    const addedSeconds = Math.round(effectiveCups * PAUSE_MINUTES_PER_CUP * 60);
    const mode = activeTargetMode === 'weather' ? 'weather' : 'custom';

    const newEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: now.getTime(),
      amount: addedMl,
      cups: effectiveCups,
      mode,
      time: formatTimeLabel(now),
      date: formatDateLabel(now),
      dateKey: getTodayKey(),
    };

    const nextLogs = [newEntry, ...logs];
    const nextTodayMl = nextLogs
      .filter((item) => item.dateKey === getTodayKey())
      .reduce((sum, item) => sum + Number(item.amount || 0), 0);

    const reachedGoalNow = nextTodayMl >= activeGoalMl;
    const baseRemainingSec =
      pauseEndAtMs > Date.now()
        ? Math.ceil((pauseEndAtMs - Date.now()) / 1000)
        : pauseRemainingSec;
    const nextPauseSec = reachedGoalNow ? 0 : baseRemainingSec + addedSeconds;
    const nextPauseEnd = reachedGoalNow ? 0 : Date.now() + nextPauseSec * 1000;

    stopVibrationAlert();
    clearScheduledHydrationAlerts();
    setLogs(nextLogs);
    setPauseEndAtMs(nextPauseEnd);
    setPauseRemainingSec(nextPauseSec);
    setTimerExpiredAlertActive(false);
    lastEscalationFiveMinRef.current = 0;
    setDrinkError('');
    setDrinkInput('');
    setScreen('home');

    if (!reachedGoalNow && vibrationEnabled && nextPauseEnd > 0) {
      scheduleBackgroundHydrationAlerts(
        nextPauseEnd,
        buzzIntervalSec,
        true,
        false,
        selectedSoundOption,
        phoneMutedMode
      );
    }

    syncToBackend({
      history: nextLogs,
      dailyIntake: nextTodayMl,
      weatherIntake:
        mode === 'weather' ? weatherIntakeToday + addedMl : weatherIntakeToday,
      customIntake:
        mode === 'custom' ? customIntakeToday + addedMl : customIntakeToday,
    });
  }

  function handleSaveCustomDrink() {
    if (goalCompleted) {
      setDrinkError('Daily Cups Drunk limit has already been reached.');
      return;
    }
    const raw = drinkInput.trim();
    if (!raw) {
      setDrinkError('Please enter a water amount first.');
      return;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setDrinkError('Invalid input. Enter a number greater than 0.');
      return;
    }

    const cupsValue = drinkUnit === 'cups' ? parsed : parsed / CUP_ML;
    if (cupsValue > 40) {
      setDrinkError('Amount is too high. Enter a realistic intake value.');
      return;
    }

    addWaterLog(cupsValue);
  }

  function handleSaveTarget() {
    if (goalCompleted) {
      showAlertMessage(
        'Limit Reached: Cups Drunk is already full/reached. You cannot add another target right now.'
      );
      return;
    }

    const raw = targetInput.trim();
    const parsed = Number(raw);
    if (!raw || !Number.isFinite(parsed) || parsed <= 0) {
      showAlertMessage('Invalid Target: Enter a valid number of cups or ml.');
      return;
    }

    const cupsVal =
      targetUnit === 'cups' ? parsed : Math.max(1, Math.round(parsed / CUP_ML));
    const targetMlVal = cupsVal * CUP_ML;
    const currentDay = getTodayKey();
    const metAlready = totalMlToday >= targetMlVal;

    setCustomTargetCups(cupsVal);
    setActiveTargetMode('checklist');

    const newTask = {
      id: `chk-${Date.now()}`,
      label: `Today target (${cupsVal} ${cupsVal === 1 ? 'cup' : 'cups'})`,
      targetMl: targetMlVal,
      targetDate: 'Today',
      dateKey: currentDay,
      createdAt: Date.now(),
      status: metAlready ? 'Drank' : 'Not Drunk',
      isPastLocked: false,
    };

    const nextChecklist = [newTask, ...checklistItems];
    setChecklistItems(nextChecklist);
    setTargetInput('');

    syncToBackend({
      dailyGoal: targetMlVal,
      isCustomGoalActive: true,
      goalChecklist: nextChecklist,
    });

    showAlertMessage(
      `Target Updated: Checklist target is now ${cupsVal} ${
        cupsVal === 1 ? 'cup' : 'cups'
      } (${targetMlVal} ml) for Today.`
    );
  }

  function toggleSelectLog(id) {
    setSelectedIds((prev) => {
      const exists = prev.includes(id);
      const next = exists ? prev.filter((item) => item !== id) : [...prev, id];
      setSelectionMode(next.length > 0);
      return next;
    });
  }

  function handleSelectAllLogs() {
    if (selectedIds.length === logs.length && logs.length > 0) {
      setSelectedIds([]);
      setSelectionMode(false);
    } else {
      setSelectedIds(logs.map((item) => item.id));
      setSelectionMode(true);
    }
  }

  function handleDeleteSelectedLogs() {
    if (selectedIds.length === 0) return;

    const deletedEntries = logs.filter((item) => selectedIds.includes(item.id));
    const deletedSeconds = deletedEntries.reduce((sum, item) => {
      const mlVal = Number(item.amount || 0);
      const cupsVal =
        typeof item.cups === 'number' && item.cups > 0 ? item.cups : mlVal / CUP_ML;
      return sum + Math.round(cupsVal * PAUSE_MINUTES_PER_CUP * 60);
    }, 0);

    const nextLogs = logs.filter((item) => !selectedIds.includes(item.id));
    const nextTodayLogs = nextLogs.filter((item) => item.dateKey === getTodayKey());
    const nextTodayMl = nextTodayLogs.reduce(
      (sum, item) => sum + Number(item.amount || 0),
      0
    );
    const nextWeatherMl = nextTodayLogs
      .filter((item) => item.mode === 'weather')
      .reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const nextCustomMl = nextTodayLogs
      .filter((item) => item.mode === 'custom')
      .reduce((sum, item) => sum + Number(item.amount || 0), 0);

    const currentRemaining =
      pauseEndAtMs > Date.now()
        ? Math.ceil((pauseEndAtMs - Date.now()) / 1000)
        : pauseRemainingSec;
    const nextPauseSec = Math.max(0, currentRemaining - deletedSeconds);
    const nextPauseEnd = nextPauseSec > 0 ? Date.now() + nextPauseSec * 1000 : 0;

    setLogs(nextLogs);
    setSelectedIds([]);
    setSelectionMode(false);
    setPauseEndAtMs(nextPauseEnd);
    setPauseRemainingSec(nextPauseSec);

    const stillGoalFull = nextTodayMl >= activeGoalMl && activeGoalMl > 0;

    if (!stillGoalFull && vibrationEnabled && nextPauseSec === 0) {
      setTimerExpiredAlertActive(true);
      triggerStrongVibration({ enabled: true });
    } else if (!stillGoalFull && vibrationEnabled && nextPauseEnd > 0) {
      setTimerExpiredAlertActive(false);
      scheduleBackgroundHydrationAlerts(
        nextPauseEnd,
        buzzIntervalSec,
        true,
        false,
        selectedSoundOption,
        phoneMutedMode
      );
    } else if (stillGoalFull) {
      setTimerExpiredAlertActive(false);
      stopVibrationAlert();
      clearScheduledHydrationAlerts();
    }

    syncToBackend({
      history: nextLogs,
      dailyIntake: nextTodayMl,
      weatherIntake: nextWeatherMl,
      customIntake: nextCustomMl,
    });
  }

  function handleSaveBuzzInterval() {
    const parsed = Number(buzzInput.trim());
    if (!Number.isFinite(parsed) || parsed < 10) {
      showAlertMessage(
        'Invalid Interval: Enter the interval in seconds (minimum 10s, default 60s = 1 minute).'
      );
      return;
    }
    const cleanSec = Math.round(parsed);
    setBuzzIntervalSec(cleanSec);
    if (vibrationEnabled && !goalCompleted) {
      const targetEpoch =
        pauseEndAtMs > Date.now()
          ? pauseEndAtMs
          : pauseRemainingSec > 0
          ? Date.now() + pauseRemainingSec * 1000
          : Date.now() + 3000;
      scheduleBackgroundHydrationAlerts(
        targetEpoch,
        cleanSec,
        true,
        false,
        selectedSoundOption,
        phoneMutedMode
      );
    }
    syncToBackend({
      vibrationIntervalSeconds: cleanSec,
      remindersEnabled: vibrationEnabled,
      alarmSoundId: selectedSoundId,
    });
    showAlertMessage(`Saved: Repeat interval updated to ${cleanSec} seconds.`);
  }

  async function handleSelectAlarmSound(option) {
    setSelectedSoundId(option.id);
    setSoundModalVisible(false);

    if (vibrationEnabled && !goalCompleted) {
      triggerStrongVibration({ enabled: true });
    }
    if (option.id !== 'silent') {
      await fireImmediateAlarmNotification(option, false);
    }

    if (vibrationEnabled && !goalCompleted) {
      const targetEpoch =
        pauseEndAtMs > Date.now()
          ? pauseEndAtMs
          : pauseRemainingSec > 0
          ? Date.now() + pauseRemainingSec * 1000
          : Date.now() + 3000;
      scheduleBackgroundHydrationAlerts(
        targetEpoch,
        buzzIntervalSec,
        true,
        false,
        option,
        phoneMutedMode
      );
    }

    syncToBackend({ alarmSoundId: option.id });
  }

  const motivationState = useMemo(() => {
    if (goalCompleted) {
      return {
        badge: 'GOAL FULL / REACHED',
        title: 'Great job! You reached your daily water goal.',
        body: `You completed ${activeGoalCups} cups (${activeGoalMl} ml) for Today. Timer stopped and further additions are locked.`,
        tone: 'success',
      };
    }
    if (displayCupsCount === 0) {
      return {
        badge: 'NOT DRUNK YET',
        title: 'You have not drunk any water today.',
        body: 'Drink water to start your progress and activate your 20-minute timer.',
        tone: 'danger',
      };
    }
    if (displayCupsCount === 1) {
      return {
        badge: '1 CUP LOGGED',
        title: 'Good start! Keep going with your first cup.',
        body: 'Vibration stays silent during the 20-minute countdown and triggers once time expires.',
        tone: 'info',
      };
    }
    if (displayCupsCount <= 3) {
      return {
        badge: `${displayCupsCount} CUPS LOGGED`,
        title: `Nice pace! You have logged ${displayCupsCount} cups today.`,
        body: 'Stay consistent and drink steadily throughout the day.',
        tone: 'info',
      };
    }
    return {
      badge: `${displayCupsCount} CUPS LOGGED`,
      title: `Keep going! You have logged ${displayCupsCount} cups.`,
      body: `You are moving closer to your ${activeGoalCups}-cup target for Today.`,
      tone: 'info',
    };
  }, [goalCompleted, displayCupsCount, activeGoalCups, activeGoalMl]);

  const filteredChecklist = useMemo(() => {
    const currentDay = getTodayKey();
    if (checklistTab === 'today') {
      return checklistItems.filter((item) => item.dateKey === currentDay);
    }
    if (checklistTab === 'past') {
      return checklistItems.filter((item) => item.dateKey !== currentDay);
    }
    return checklistItems;
  }, [checklistItems, checklistTab]);

  const activeModeLabel =
    activeTargetMode === 'weather'
      ? 'Weather Target'
      : activeTargetMode === 'custom'
      ? 'Cup Target'
      : 'Target Checklist';

  const motivationBg =
    motivationState.tone === 'danger'
      ? t.dangerSoft
      : motivationState.tone === 'success'
      ? t.successSoft
      : t.surfaceAlt;

  const motivationBorder =
    motivationState.tone === 'danger'
      ? t.danger
      : motivationState.tone === 'success'
      ? t.success
      : t.border;

  const motivationColor =
    motivationState.tone === 'danger'
      ? t.danger
      : motivationState.tone === 'success'
      ? t.success
      : t.primary;

  return (
    <SafeAreaProvider>
      <SafeAreaView
        style={[styles.root, { backgroundColor: t.bg }]}
        edges={['top', 'bottom']}
      >
        <StatusBar style={themeKey === 'deepOcean' ? 'light' : 'dark'} />

        {screen === 'home' && (
          <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
            <View style={styles.topHeader}>
              <View>
                <Text style={[styles.appTitle, { color: t.text }]}>TUBIG TIME</Text>
                <Text style={[styles.appSubtitle, { color: t.subtext }]}>
                  Stay cool, drink your cups
                </Text>
              </View>
            </View>

            <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
              <View style={styles.rowBetween}>
                <View style={styles.rowGap}>
                  <CloudSun size={20} color={t.primary} />
                  <Text style={[styles.sectionEyebrow, { color: t.subtext }]}>
                    CURRENT WEATHER (LOCKED TODAY)
                  </Text>
                </View>
                <Text style={[styles.tempText, { color: t.primary }]}>{weatherTempC}°C</Text>
              </View>

              <Text style={[styles.weatherTitle, { color: t.text }]}>{lockedWeather.title}</Text>
              <Text style={[styles.bodyText, { color: t.subtext }]}>
                {lockedWeather.summary} Recommended: {weatherCups} cups ({weatherMl} ml).
              </Text>

              {pauseRemainingSec > 0 && !goalCompleted && (
                <View style={[styles.timerPill, { backgroundColor: t.primarySoft, borderColor: t.border }]}>
                  <Bell size={16} color={t.primary} />
                  <Text style={[styles.timerPillText, { color: t.text }]}>
                    Next reminder in {formatSecondsToClock(pauseRemainingSec)} ({selectedSoundOption.name})
                  </Text>
                </View>
              )}

              {shouldKeepVibrating && (
                <View style={[styles.timerPill, { backgroundColor: t.dangerSoft, borderColor: t.danger }]}>
                  <AlertCircle size={16} color={t.danger} />
                  <Text style={[styles.timerPillText, { color: t.danger }]}>
                    Time is up! Vibrating (~1m) + {selectedSoundOption.name} until you log a cup.
                  </Text>
                </View>
              )}
            </View>

            <View style={styles.actionRow}>
              <TouchableOpacity
                style={[
                  styles.actionTile,
                  { backgroundColor: goalCompleted ? t.success : t.primary },
                ]}
                onPress={openDrinkScreen}
                activeOpacity={0.85}
              >
                <Droplets size={24} color="#FFFFFF" />
                <Text style={styles.actionTileTitle}>
                  {goalCompleted ? 'Goal Full' : 'Drink Water'}
                </Text>
                <Text style={styles.actionTileSub}>
                  {goalCompleted ? 'Limit reached' : '+20m pause per cup'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.actionTile,
                  { backgroundColor: t.surface, borderColor: t.border, borderWidth: 1 },
                ]}
                onPress={() => setScreen('target')}
                activeOpacity={0.85}
              >
                <Target size={24} color={t.primary} />
                <Text style={[styles.actionTileDarkTitle, { color: t.text }]}>Cup Target</Text>
                <Text style={[styles.actionTileDarkSub, { color: t.subtext }]}>
                  Target & daily checklist
                </Text>
              </TouchableOpacity>
            </View>

            <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
              <View style={styles.rowBetween}>
                <View style={styles.rowGap}>
                  <Calendar size={18} color={t.primary} />
                  <Text style={[styles.cardHeading, { color: t.text }]}>Today</Text>
                </View>
                <TouchableOpacity onPress={() => setScreen('history')} style={styles.rowGapSmall}>
                  <History size={16} color={t.primary} />
                  <Text style={[styles.linkText, { color: t.primary }]}>History</Text>
                </TouchableOpacity>
              </View>

              <View style={[styles.progressMetaRow, { marginTop: 12 }]}>
                <View style={styles.rowGap}>
                  <Text style={[styles.statLabel, { color: t.text }]}>Cups Drunk</Text>
                  <View style={[styles.modeBadge, { backgroundColor: t.primarySoft }]}>
                    <Text style={[styles.modeBadgeText, { color: t.primary }]}>{activeModeLabel}</Text>
                  </View>
                </View>
                <Text style={[styles.percentText, { color: t.primary }]}>{progressPercent}%</Text>
              </View>

              <Text style={[styles.bigStat, { color: t.text }]}>
                {cupsDrunkToday}{' '}
                <Text style={[styles.bigStatSub, { color: t.subtext }]}>
                  / {activeGoalCups} cups ({totalMlToday} ml / {activeGoalMl} ml)
                </Text>
              </Text>

              <View style={[styles.progressTrack, { backgroundColor: t.surfaceAlt }]}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${progressPercent}%`,
                      backgroundColor: goalCompleted ? t.success : t.primary,
                    },
                  ]}
                />
              </View>

              <View
                style={[
                  styles.motivationBox,
                  { backgroundColor: motivationBg, borderColor: motivationBorder },
                ]}
              >
                <View style={styles.rowGap}>
                  {goalCompleted ? (
                    <Award size={18} color={motivationColor} />
                  ) : (
                    <Flame size={18} color={motivationColor} />
                  )}
                  <Text style={[styles.motivationBadge, { color: motivationColor }]}>
                    {motivationState.badge}
                  </Text>
                </View>
                <Text style={[styles.motivationTitle, { color: t.text }]}>{motivationState.title}</Text>
                <Text style={[styles.bodyText, { color: t.subtext }]}>{motivationState.body}</Text>
              </View>
            </View>
          </ScrollView>
        )}

        {screen === 'drink' && (
          <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
            <View style={styles.subHeader}>
              <TouchableOpacity
                onPress={() => setScreen('home')}
                style={[styles.iconBtn, { backgroundColor: t.surface, borderColor: t.border }]}
                accessibilityLabel="Back"
              >
                <ArrowLeft size={20} color={t.text} />
              </TouchableOpacity>
              <Text style={[styles.subHeaderTitle, { color: t.text }]}>Drink Water</Text>
              <View style={styles.iconSpacer} />
            </View>

            <Text style={[styles.bodyText, { color: t.subtext, marginBottom: 14 }]}>
              Every 1 cup (250 ml) adds +20 minutes to the reminder timer (2 cups = +40m, 3 cups = +60m).
            </Text>

            {goalCompleted ? (
              <View style={[styles.card, { backgroundColor: t.successSoft, borderColor: t.success }]}>
                <Text style={[styles.cardHeading, { color: t.success }]}>Cups Drunk Limit Reached</Text>
                <Text style={[styles.bodyText, { color: t.text, marginTop: 4 }]}>
                  You have already reached {activeGoalCups} cups ({activeGoalMl} ml). Adding more is disabled until a log is deleted or tomorrow starts.
                </Text>
              </View>
            ) : (
              <>
                <View style={styles.actionRow}>
                  <TouchableOpacity
                    style={[styles.presetCard, { backgroundColor: t.surface, borderColor: t.primary }]}
                    onPress={() => addWaterLog(1)}
                  >
                    <Droplets size={22} color={t.primary} />
                    <Text style={[styles.presetTitle, { color: t.text }]}>1 Cup (250 ml)</Text>
                    <Text style={[styles.presetSub, { color: t.subtext }]}>+20m timer</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.presetCard, { backgroundColor: t.surface, borderColor: t.primary }]}
                    onPress={() => addWaterLog(2)}
                  >
                    <Droplets size={22} color={t.primary} />
                    <Text style={[styles.presetTitle, { color: t.text }]}>2 Cups (500 ml)</Text>
                    <Text style={[styles.presetSub, { color: t.subtext }]}>+40m timer</Text>
                  </TouchableOpacity>
                </View>

                <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
                  <Text style={[styles.cardHeading, { color: t.text, marginBottom: 10 }]}>
                    Choose unit to log
                  </Text>

                  <View style={styles.segmentRow}>
                    <TouchableOpacity
                      style={[
                        styles.segmentBtn,
                        { backgroundColor: drinkUnit === 'cups' ? t.primary : t.surfaceAlt },
                      ]}
                      onPress={() => {
                        setDrinkUnit('cups');
                        setDrinkError('');
                      }}
                    >
                      <Text
                        style={[
                          styles.segmentText,
                          { color: drinkUnit === 'cups' ? '#FFFFFF' : t.text },
                        ]}
                      >
                        Cups (1 cup = 250 ml)
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.segmentBtn,
                        { backgroundColor: drinkUnit === 'ml' ? t.primary : t.surfaceAlt },
                      ]}
                      onPress={() => {
                        setDrinkUnit('ml');
                        setDrinkError('');
                      }}
                    >
                      <Text
                        style={[
                          styles.segmentText,
                          { color: drinkUnit === 'ml' ? '#FFFFFF' : t.text },
                        ]}
                      >
                        ml (Milliliters)
                      </Text>
                    </TouchableOpacity>
                  </View>

                  <Text style={[styles.inputLabel, { color: t.subtext }]}>
                    {drinkUnit === 'cups' ? 'Number of cups (e.g., 1, 2, 3)' : 'Amount in ml (e.g., 250, 500)'}
                  </Text>
                  <TextInput
                    value={drinkInput}
                    onChangeText={(val) => {
                      setDrinkInput(val);
                      if (drinkError) setDrinkError('');
                    }}
                    keyboardType="decimal-pad"
                    placeholder={drinkUnit === 'cups' ? 'e.g. 1, 2, or 3' : 'e.g. 250 or 500'}
                    placeholderTextColor={t.subtext}
                    style={[
                      styles.inputBox,
                      {
                        color: t.text,
                        backgroundColor: t.bg,
                        borderColor: drinkError ? t.danger : t.border,
                      },
                    ]}
                  />

                  {drinkError ? (
                    <View style={[styles.errorBanner, { backgroundColor: t.dangerSoft }]}>
                      <AlertCircle size={16} color={t.danger} />
                      <Text style={[styles.errorText, { color: t.danger }]}>{drinkError}</Text>
                    </View>
                  ) : null}

                  <TouchableOpacity
                    style={[styles.primaryBtn, { backgroundColor: t.primary }]}
                    onPress={handleSaveCustomDrink}
                  >
                    <Text style={styles.primaryBtnText}>Save Intake</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </ScrollView>
        )}

        {screen === 'target' && (
          <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
            <View style={styles.subHeader}>
              <TouchableOpacity
                onPress={() => setScreen('home')}
                style={[styles.iconBtn, { backgroundColor: t.surface, borderColor: t.border }]}
                accessibilityLabel="Back"
              >
                <ArrowLeft size={20} color={t.text} />
              </TouchableOpacity>
              <Text style={[styles.subHeaderTitle, { color: t.text }]}>Cup Target</Text>
              <View style={styles.iconSpacer} />
            </View>

            <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
              <Text style={[styles.cardHeading, { color: t.text }]}>Active Today Target</Text>
              <Text style={[styles.bodyText, { color: t.subtext, marginTop: 4 }]}>
                Today Goal: {activeGoalCups} cups ({activeGoalMl} ml) • Drunk Today: {cupsDrunkToday} cups
              </Text>

              <View style={styles.modeChoiceRow}>
                <TouchableOpacity
                  style={[
                    styles.modeChoiceBtn,
                    {
                      backgroundColor: activeTargetMode === 'weather' ? t.primary : t.surfaceAlt,
                      borderColor: activeTargetMode === 'weather' ? t.primary : t.border,
                    },
                  ]}
                  onPress={() => {
                    if (goalCompleted) {
                      showAlertMessage('Limit Reached: Cups Drunk is already full.');
                      return;
                    }
                    setActiveTargetMode('weather');
                    syncToBackend({
                      dailyGoal: weatherMl,
                      isCustomGoalActive: false,
                    });
                  }}
                >
                  <Text
                    style={[
                      styles.modeChoiceText,
                      { color: activeTargetMode === 'weather' ? '#FFFFFF' : t.text },
                    ]}
                  >
                    Use Weather ({weatherCups} cups)
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.modeChoiceBtn,
                    {
                      backgroundColor: activeTargetMode === 'checklist' ? t.primary : t.surfaceAlt,
                      borderColor: activeTargetMode === 'checklist' ? t.primary : t.border,
                    },
                  ]}
                  onPress={() => {
                    if (goalCompleted) {
                      showAlertMessage('Limit Reached: Cups Drunk is already full.');
                      return;
                    }
                    setActiveTargetMode('checklist');
                    syncToBackend({
                      dailyGoal: latestTodayChecklistTargetMl,
                      isCustomGoalActive: true,
                    });
                  }}
                >
                  <Text
                    style={[
                      styles.modeChoiceText,
                      { color: activeTargetMode === 'checklist' ? '#FFFFFF' : t.text },
                    ]}
                  >
                    Use Target Checklist
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
              <Text style={[styles.cardHeading, { color: t.text, marginBottom: 10 }]}>
                Set Target for Today Only
              </Text>

              {goalCompleted ? (
                <Text style={[styles.bodyText, { color: t.success }]}>
                  Cups Drunk limit reached ({activeGoalCups} cups). Adding a new target is locked.
                </Text>
              ) : (
                <>
                  <View style={styles.segmentRow}>
                    <TouchableOpacity
                      style={[
                        styles.segmentBtn,
                        { backgroundColor: targetUnit === 'cups' ? t.primary : t.surfaceAlt },
                      ]}
                      onPress={() => setTargetUnit('cups')}
                    >
                      <Text
                        style={[
                          styles.segmentText,
                          { color: targetUnit === 'cups' ? '#FFFFFF' : t.text },
                        ]}
                      >
                        Cups (1 cup = 250 ml)
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.segmentBtn,
                        { backgroundColor: targetUnit === 'ml' ? t.primary : t.surfaceAlt },
                      ]}
                      onPress={() => setTargetUnit('ml')}
                    >
                      <Text
                        style={[
                          styles.segmentText,
                          { color: targetUnit === 'ml' ? '#FFFFFF' : t.text },
                        ]}
                      >
                        ml (Milliliters)
                      </Text>
                    </TouchableOpacity>
                  </View>

                  <TextInput
                    value={targetInput}
                    onChangeText={setTargetInput}
                    keyboardType="number-pad"
                    placeholder={targetUnit === 'cups' ? 'e.g. 1, 2, or 10' : 'e.g. 250 or 2000'}
                    placeholderTextColor={t.subtext}
                    style={[
                      styles.inputBox,
                      { color: t.text, backgroundColor: t.bg, borderColor: t.border, marginTop: 10 },
                    ]}
                  />

                  <TouchableOpacity
                    style={[styles.primaryBtn, { backgroundColor: t.primary }]}
                    onPress={handleSaveTarget}
                  >
                    <Text style={styles.primaryBtnText}>Save Target to Checklist</Text>
                  </TouchableOpacity>
                </>
              )}
            </View>

            <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
              <Text style={[styles.cardHeading, { color: t.text }]}>Target Checklist</Text>

              <View style={styles.filterRow}>
                {['all', 'today', 'past'].map((tab) => {
                  const active = checklistTab === tab;
                  return (
                    <TouchableOpacity
                      key={tab}
                      style={[
                        styles.filterChip,
                        { backgroundColor: active ? t.primary : t.surfaceAlt },
                      ]}
                      onPress={() => setChecklistTab(tab)}
                    >
                      <Text
                        style={[
                          styles.filterChipText,
                          { color: active ? '#FFFFFF' : t.text },
                        ]}
                      >
                        {tab === 'all' ? 'All' : tab === 'today' ? 'Today' : 'Past'}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {filteredChecklist.length === 0 ? (
                <Text style={[styles.bodyText, { color: t.subtext, marginTop: 10 }]}>
                  No checklist items in this view.
                </Text>
              ) : (
                filteredChecklist.map((item) => {
                  const isPastItem = item.dateKey !== getTodayKey();
                  const isDone = !isPastItem && totalMlToday >= item.targetMl;
                  const cupsVal = Math.round((item.targetMl || CUP_ML) / CUP_ML);
                  const statusLabel = isPastItem
                    ? 'Not Drunk'
                    : isDone
                    ? 'Drank'
                    : 'Not Drunk';

                  return (
                    <View
                      key={item.id}
                      style={[
                        styles.checklistRow,
                        {
                          borderColor: t.border,
                          backgroundColor: isPastItem ? t.surfaceAlt : t.bg,
                          opacity: isPastItem ? 0.85 : 1,
                        },
                      ]}
                    >
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <View style={styles.rowGapSmall}>
                          {isPastItem ? <Lock size={14} color={t.subtext} /> : null}
                          <Text style={[styles.statLabel, { color: t.text }]} numberOfLines={1}>
                            {item.label}
                          </Text>
                        </View>
                        <Text style={[styles.smallMeta, { color: t.subtext }]}>
                          {cupsVal} cups ({item.targetMl} ml) • {item.targetDate}
                          {isPastItem ? ' • Past day (locked)' : ''}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.statusPill,
                          {
                            backgroundColor: isPastItem
                              ? t.dangerSoft
                              : isDone
                              ? t.successSoft
                              : t.warningSoft,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.statusPillText,
                            {
                              color: isPastItem
                                ? t.danger
                                : isDone
                                ? t.success
                                : t.warning,
                            },
                          ]}
                        >
                          {statusLabel}
                        </Text>
                      </View>
                    </View>
                  );
                })
              )}
            </View>
          </ScrollView>
        )}

        {screen === 'history' && (
          <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
            <View style={styles.subHeader}>
              <TouchableOpacity
                onPress={() => {
                  setSelectedIds([]);
                  setSelectionMode(false);
                  setScreen('home');
                }}
                style={[styles.iconBtn, { backgroundColor: t.surface, borderColor: t.border }]}
                accessibilityLabel="Back"
              >
                <ArrowLeft size={20} color={t.text} />
              </TouchableOpacity>
              <Text style={[styles.subHeaderTitle, { color: t.text }]}>History</Text>
              <View style={styles.iconSpacer} />
            </View>

            <View style={styles.historyToolbar}>
              <TouchableOpacity
                style={[styles.toolBtn, { backgroundColor: t.surface, borderColor: t.border }]}
                onPress={handleSelectAllLogs}
              >
                <Text style={[styles.toolBtnText, { color: t.primary }]}>
                  {selectedIds.length === logs.length && logs.length > 0 ? 'Deselect All' : 'Select All'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.toolBtn,
                  { backgroundColor: selectedIds.length > 0 ? t.danger : t.surfaceAlt },
                ]}
                disabled={selectedIds.length === 0}
                onPress={handleDeleteSelectedLogs}
              >
                <Trash2 size={15} color={selectedIds.length > 0 ? '#FFFFFF' : t.subtext} />
                <Text
                  style={[
                    styles.toolBtnText,
                    { color: selectedIds.length > 0 ? '#FFFFFF' : t.subtext },
                  ]}
                >
                  Delete ({selectedIds.length})
                </Text>
              </TouchableOpacity>
            </View>

            <Text style={[styles.sectionEyebrow, { color: t.subtext, marginBottom: 8 }]}>
              SAVED LOGS (DELETING REDUCES TIMER)
            </Text>

            {logs.length === 0 ? (
              <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
                <Text style={[styles.bodyText, { color: t.subtext }]}>
                  No water logs recorded yet. Use Drink Water or the + button below.
                </Text>
              </View>
            ) : (
              logs.map((item) => {
                const checked = selectedIds.includes(item.id);
                const mlVal = Number(item.amount || 0);
                const cupsVal = Number((mlVal / CUP_ML).toFixed(2));
                const logPauseMin = Math.round(cupsVal * PAUSE_MINUTES_PER_CUP);
                return (
                  <TouchableOpacity
                    key={item.id}
                    onLongPress={() => toggleSelectLog(item.id)}
                    onPress={() => {
                      if (selectionMode) {
                        toggleSelectLog(item.id);
                      }
                    }}
                    style={[
                      styles.historyItem,
                      {
                        backgroundColor: t.surface,
                        borderColor: checked ? t.primary : t.border,
                      },
                    ]}
                  >
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={[styles.statLabel, { color: t.text }]}>
                        {cupsVal} {cupsVal === 1 ? 'cup' : 'cups'} ({mlVal} ml) • -{logPauseMin}m if deleted
                      </Text>
                      <Text style={[styles.smallMeta, { color: t.subtext }]}>
                        {item.date || 'Today'} • {item.time}
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={() => toggleSelectLog(item.id)}
                      style={[
                        styles.checkboxBox,
                        {
                          borderColor: checked ? t.primary : t.border,
                          backgroundColor: checked ? t.primary : 'transparent',
                        },
                      ]}
                    >
                      {checked ? <CheckCircle2 size={16} color="#FFFFFF" /> : null}
                    </TouchableOpacity>
                  </TouchableOpacity>
                );
              })
            )}
          </ScrollView>
        )}

        {screen === 'settings' && (
          <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
            <View style={styles.subHeader}>
              <TouchableOpacity
                onPress={() => setScreen('home')}
                style={[styles.iconBtn, { backgroundColor: t.surface, borderColor: t.border }]}
                accessibilityLabel="Back"
              >
                <ArrowLeft size={20} color={t.text} />
              </TouchableOpacity>
              <Text style={[styles.subHeaderTitle, { color: t.text }]}>Settings</Text>
              <View style={styles.iconSpacer} />
            </View>

            <TouchableOpacity
              style={[styles.settingRow, { backgroundColor: t.surface, borderColor: t.border }]}
              onPress={() => setThemeModalVisible(true)}
            >
              <View style={styles.rowGapFlex}>
                <Palette size={20} color={t.primary} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.statLabel, { color: t.text }]} numberOfLines={1}>
                    Water Theme
                  </Text>
                  <Text style={[styles.smallMeta, { color: t.subtext }]} numberOfLines={1}>
                    Pick your water theme
                  </Text>
                </View>
              </View>
              <View style={styles.rowGapSmall}>
                <Text style={[styles.linkText, { color: t.primary }]}>{t.name}</Text>
                <ChevronRight size={18} color={t.subtext} />
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.settingRow, { backgroundColor: t.surface, borderColor: t.border }]}
              onPress={() => {
                setBuzzInput(String(buzzIntervalSec));
                setScreen('snooze');
              }}
            >
              <View style={styles.rowGapFlex}>
                <Volume2 size={20} color={t.primary} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.statLabel, { color: t.text }]} numberOfLines={1}>
                    Drink Snooze & Alarm Sound
                  </Text>
                  <Text style={[styles.smallMeta, { color: t.subtext }]} numberOfLines={1}>
                    {selectedSoundOption.name} • Repeat every {buzzIntervalSec}s
                  </Text>
                </View>
              </View>
              <View style={styles.rowGapSmall}>
                <Text style={[styles.linkText, { color: t.primary }]}>{buzzIntervalSec}s</Text>
                <ChevronRight size={18} color={t.subtext} />
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.settingRow, { backgroundColor: t.surface, borderColor: t.border }]}
              onPress={() => setScreen('help')}
            >
              <View style={styles.rowGapFlex}>
                <HelpCircle size={20} color={t.primary} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.statLabel, { color: t.text }]} numberOfLines={1}>
                    Help Center
                  </Text>
                  <Text style={[styles.smallMeta, { color: t.subtext }]} numberOfLines={1}>
                    Guides and common questions
                  </Text>
                </View>
              </View>
              <ChevronRight size={18} color={t.subtext} />
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.settingRow, { backgroundColor: t.surface, borderColor: t.border }]}
              onPress={() => setScreen('about')}
            >
              <View style={styles.rowGapFlex}>
                <Info size={20} color={t.primary} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.statLabel, { color: t.text }]} numberOfLines={1}>
                    About
                  </Text>
                  <Text style={[styles.smallMeta, { color: t.subtext }]} numberOfLines={1}>
                    Measurement & Alert Standards, app info
                  </Text>
                </View>
              </View>
              <ChevronRight size={18} color={t.subtext} />
            </TouchableOpacity>
          </ScrollView>
        )}

        {screen === 'snooze' && (
          <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
            <View style={styles.subHeader}>
              <TouchableOpacity
                onPress={() => setScreen('settings')}
                style={[styles.iconBtn, { backgroundColor: t.surface, borderColor: t.border }]}
                accessibilityLabel="Back"
              >
                <ArrowLeft size={20} color={t.text} />
              </TouchableOpacity>
              <Text style={[styles.subHeaderTitle, { color: t.text }]}>Drink Snooze & Alarm</Text>
              <View style={styles.iconSpacer} />
            </View>

            <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1, minWidth: 0, paddingRight: 12 }}>
                  <Text style={[styles.cardHeading, { color: t.text }]}>Hydration Alarm & Vibration</Text>
                  <Text style={[styles.bodyText, { color: t.subtext, marginTop: 4 }]}>
                    Stays silent while your cup timer counts down, then vibrates even with screen off or outside the app once time expires.
                  </Text>
                </View>
                <Switch
                  value={vibrationEnabled}
                  onValueChange={(val) => {
                    setVibrationEnabled(val);
                    if (!val || goalCompleted) {
                      setTimerExpiredAlertActive(false);
                      stopVibrationAlert();
                      clearScheduledHydrationAlerts();
                    } else {
                      const targetEpoch =
                        pauseEndAtMs > Date.now()
                          ? pauseEndAtMs
                          : pauseRemainingSec > 0
                          ? Date.now() + pauseRemainingSec * 1000
                          : Date.now() + 3000;
                      scheduleBackgroundHydrationAlerts(
                        targetEpoch,
                        buzzIntervalSec,
                        true,
                        false,
                        selectedSoundOption,
                        phoneMutedMode
                      );
                    }
                    syncToBackend({ remindersEnabled: val });
                  }}
                  trackColor={{ false: t.border, true: t.primary }}
                />
              </View>

              <TouchableOpacity
                style={[
                  styles.soundPickerBox,
                  { backgroundColor: t.surfaceAlt, borderColor: t.border, marginTop: 14 },
                ]}
                onPress={() => setSoundModalVisible(true)}
              >
                <View style={styles.rowGapFlex}>
                  <Bell size={20} color={t.primary} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[styles.statLabel, { color: t.text }]} numberOfLines={1}>
                      Alarm Sound Choice
                    </Text>
                    <Text
                      style={[styles.smallMeta, { color: t.subtext }]}
                      numberOfLines={1}
                      ellipsizeMode="tail"
                    >
                      {`${selectedSoundOption.name} — ${selectedSoundOption.subtitle}`}
                    </Text>
                  </View>
                </View>
                <ChevronRight size={18} color={t.primary} />
              </TouchableOpacity>

              <View
                style={[
                  styles.rowBetween,
                  {
                    marginTop: 14,
                    paddingTop: 14,
                    borderTopWidth: 1,
                    borderTopColor: t.border,
                  },
                ]}
              >
                <View style={{ flex: 1, minWidth: 0, paddingRight: 12 }}>
                  <View style={styles.rowGapSmall}>
                    {phoneMutedMode ? (
                      <VolumeX size={16} color={t.warning} />
                    ) : (
                      <Volume2 size={16} color={t.primary} />
                    )}
                    <Text style={[styles.statLabel, { color: t.text }]} numberOfLines={1}>
                      Phone Muted / Vibrate-Only Mode
                    </Text>
                  </View>
                  <Text style={[styles.smallMeta, { color: t.subtext }]}>
                    Vibration stays active; turn ON to suppress notification sound.
                  </Text>
                </View>
                <Switch
                  value={phoneMutedMode}
                  onValueChange={(val) => {
                    setPhoneMutedMode(val);
                  }}
                  trackColor={{ false: t.border, true: t.primary }}
                />
              </View>

              {pauseRemainingSec > 0 && !goalCompleted && (
                <View style={[styles.timerPill, { backgroundColor: t.primarySoft, borderColor: t.border }]}>
                  <Text style={[styles.timerPillText, { color: t.text }]}>
                    Active pause remaining: {formatSecondsToClock(pauseRemainingSec)}
                  </Text>
                </View>
              )}

              <Text style={[styles.inputLabel, { color: t.subtext, marginTop: 14 }]}>
                Repeat every (seconds, default 60s = 1 minute)
              </Text>
              <TextInput
                value={buzzInput}
                onChangeText={setBuzzInput}
                keyboardType="number-pad"
                placeholder="60"
                placeholderTextColor={t.subtext}
                style={[
                  styles.inputBox,
                  { color: t.text, backgroundColor: t.bg, borderColor: t.border },
                ]}
              />

              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: t.primary }]}
                onPress={handleSaveBuzzInterval}
              >
                <Text style={styles.primaryBtnText}>Save Interval & Sound</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        )}

        {screen === 'help' && (
          <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
            <View style={styles.subHeader}>
              <TouchableOpacity
                onPress={() => setScreen('settings')}
                style={[styles.iconBtn, { backgroundColor: t.surface, borderColor: t.border }]}
                accessibilityLabel="Back"
              >
                <ArrowLeft size={20} color={t.text} />
              </TouchableOpacity>
              <Text style={[styles.subHeaderTitle, { color: t.text }]}>Help Center</Text>
              <View style={styles.iconSpacer} />
            </View>

            {[
              {
                title: 'Saving Entries, Back & Reopen Persistence',
                summary: 'Your logged cups, targets, timer, and settings stay saved.',
                detail:
                  'Entries such as 1 cup or 2 cups are saved automatically in local storage and synced to MongoDB. Going back, switching screens, or closing and reopening the app keeps your recorded data instead of wiping it out.',
              },
              {
                title: 'Vibration Triggers Only When Cup Timer Expires',
                summary: 'Silent during countdown; vibrates even with screen off once time expires.',
                detail:
                  'Logging a cup adds +20 minutes of silent countdown time. Reopening the app while time remains will not trigger vibration. Once the countdown reaches 0, vibration and alert notifications trigger even when the screen is off or you are outside the app—stopping only when you log a cup or reach your daily target.',
              },
              {
                title: 'Current Weather (Locked for the Day)',
                summary: 'Fetches current Open-Meteo weather and stays fixed for the day.',
                detail:
                  'The app reads current temperature from Open-Meteo and locks today’s detected weather recommendation so it does not keep refreshing unpredictably.',
              },
              {
                title: 'Cups Drunk Limit, Checklist & Deleting Logs',
                summary: 'Adding stops at limit; checklist updates target; deleting reduces timer.',
                detail:
                  'Once Cups Drunk reaches the daily limit, adding more is locked in both Weather and Target Checklist, and the timer stops. Adding a new checklist target updates the checklist target in Cup Target. Deleting history logs reduces the remaining timer based on the deleted cups.',
              },
            ].map((guide) => (
              <TouchableOpacity
                key={guide.title}
                style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}
                onPress={() => setHelpModalItem(guide)}
              >
                <View style={styles.rowBetween}>
                  <Text style={[styles.cardHeading, { color: t.text, flex: 1, paddingRight: 8 }]}>
                    {guide.title}
                  </Text>
                  <ChevronRight size={18} color={t.primary} />
                </View>
                <Text style={[styles.bodyText, { color: t.subtext, marginTop: 6 }]}>{guide.summary}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}

        {screen === 'about' && (
          <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
            <View style={styles.subHeader}>
              <TouchableOpacity
                onPress={() => setScreen('settings')}
                style={[styles.iconBtn, { backgroundColor: t.surface, borderColor: t.border }]}
                accessibilityLabel="Back"
              >
                <ArrowLeft size={20} color={t.text} />
              </TouchableOpacity>
              <Text style={[styles.subHeaderTitle, { color: t.text }]}>About</Text>
              <View style={styles.iconSpacer} />
            </View>

            <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
              <Text style={[styles.cardHeading, { color: t.text }]}>Tubig Time</Text>
              <Text style={[styles.bodyText, { color: t.subtext, marginTop: 6 }]}>
                Daily hydration tracker with locked current Open-Meteo weather targets, persistent
                intake logs, selectable alarm clock sounds, exact-timer background vibration alerts even when
                the screen is off, and Cups Drunk limit controls.
              </Text>
            </View>

            <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
              <Text style={[styles.cardHeading, { color: t.text }]}>
                Measurement & Alert Standards
              </Text>
              <Text style={[styles.bodyText, { color: t.subtext, marginTop: 6, marginBottom: 8 }]}>
                • +20 minutes pause added per 1 cup (250 ml) logged{'\n'}• Deleting history logs
                subtracts their corresponding pause time{'\n'}• Vibration triggers only after the cup timer expires and works even with screen off or outside the app{'\n'}• Stops automatically once you log a cup or reach your daily target
              </Text>

              <Text style={[styles.statLabel, { color: t.text, marginTop: 4, marginBottom: 6 }]}>
                Cups to Milliliters (ml) Reference
              </Text>
              {CUP_ML_REFERENCE.map((row) => (
                <View
                  key={row.cups}
                  style={[styles.refRow, { borderBottomColor: t.border }]}
                >
                  <Text style={[styles.bodyText, { color: t.text }]}>
                    {row.cups} {row.cups === 1 ? 'cup' : 'cups'}
                  </Text>
                  <Text style={[styles.statLabel, { color: t.primary }]}>{row.ml} ml</Text>
                </View>
              ))}
            </View>
          </ScrollView>
        )}

        <Modal
          visible={soundModalVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setSoundModalVisible(false)}
        >
          <View style={styles.modalBackdrop}>
            <View style={[styles.modalCard, { backgroundColor: t.surface, borderColor: t.border }]}>
              <View style={styles.rowBetween}>
                <Text style={[styles.cardHeading, { color: t.text }]}>Choose Alarm Sound</Text>
                <TouchableOpacity onPress={() => setSoundModalVisible(false)}>
                  <X size={20} color={t.subtext} />
                </TouchableOpacity>
              </View>
              <Text style={[styles.smallMeta, { color: t.subtext, marginTop: 4, marginBottom: 6 }]}>
                Tap a sound to select and preview:
              </Text>

              {ALARM_SOUND_OPTIONS.map((option) => {
                const isSelected = selectedSoundId === option.id;
                return (
                  <TouchableOpacity
                    key={option.id}
                    style={[
                      styles.themeOptionBtn,
                      {
                        backgroundColor: isSelected ? t.primary : t.surfaceAlt,
                      },
                    ]}
                    onPress={() => handleSelectAlarmSound(option)}
                  >
                    <View style={styles.rowBetween}>
                      <Text
                        style={[
                          styles.themeOptionTitle,
                          { color: isSelected ? '#FFFFFF' : t.text, flex: 1, paddingRight: 8 },
                        ]}
                        numberOfLines={1}
                      >
                        {option.name}
                      </Text>
                      {isSelected ? <CheckCircle2 size={18} color="#FFFFFF" /> : null}
                    </View>
                    <Text
                      style={[
                        styles.themeOptionSub,
                        { color: isSelected ? '#E0F2FE' : t.subtext },
                      ]}
                      numberOfLines={1}
                    >
                      {option.subtitle}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </Modal>

        <Modal
          visible={themeModalVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setThemeModalVisible(false)}
        >
          <View style={styles.modalBackdrop}>
            <View style={[styles.modalCard, { backgroundColor: t.surface, borderColor: t.border }]}>
              <View style={styles.rowBetween}>
                <Text style={[styles.cardHeading, { color: t.text }]}>Water Theme</Text>
                <TouchableOpacity onPress={() => setThemeModalVisible(false)}>
                  <X size={20} color={t.subtext} />
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={[
                  styles.themeOptionBtn,
                  { backgroundColor: themeKey === 'softAqua' ? t.primary : t.surfaceAlt },
                ]}
                onPress={() => {
                  setThemeKey('softAqua');
                  setThemeModalVisible(false);
                  syncToBackend({ themeMode: 'aqua' });
                }}
              >
                <Text
                  style={[
                    styles.themeOptionTitle,
                    { color: themeKey === 'softAqua' ? '#FFFFFF' : t.text },
                  ]}
                >
                  Soft Aqua
                </Text>
                <Text
                  style={[
                    styles.themeOptionSub,
                    { color: themeKey === 'softAqua' ? '#E0F2FE' : t.subtext },
                  ]}
                >
                  Fresh & Bright
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.themeOptionBtn,
                  { backgroundColor: themeKey === 'deepOcean' ? t.primary : t.surfaceAlt },
                ]}
                onPress={() => {
                  setThemeKey('deepOcean');
                  setThemeModalVisible(false);
                  syncToBackend({ themeMode: 'deepOcean' });
                }}
              >
                <Text
                  style={[
                    styles.themeOptionTitle,
                    { color: themeKey === 'deepOcean' ? '#FFFFFF' : t.text },
                  ]}
                >
                  Deep Ocean
                </Text>
                <Text
                  style={[
                    styles.themeOptionSub,
                    { color: themeKey === 'deepOcean' ? '#E0F2FE' : t.subtext },
                  ]}
                >
                  Chill Dark Water
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        <Modal
          visible={Boolean(helpModalItem)}
          transparent
          animationType="fade"
          onRequestClose={() => setHelpModalItem(null)}
        >
          <View style={styles.modalBackdrop}>
            <View style={[styles.modalCard, { backgroundColor: t.surface, borderColor: t.border }]}>
              <View style={styles.rowBetween}>
                <Text style={[styles.cardHeading, { color: t.text, flex: 1, paddingRight: 8 }]}>
                  {helpModalItem?.title}
                </Text>
                <TouchableOpacity onPress={() => setHelpModalItem(null)}>
                  <X size={20} color={t.subtext} />
                </TouchableOpacity>
              </View>
              <Text style={[styles.bodyText, { color: t.subtext, marginTop: 10 }]}>
                {helpModalItem?.detail}
              </Text>
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: t.primary, marginTop: 16 }]}
                onPress={() => setHelpModalItem(null)}
              >
                <Text style={styles.primaryBtnText}>Close</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        <View style={[styles.bottomBar, { backgroundColor: t.navBg, borderColor: t.border }]}>
          <TouchableOpacity
            style={styles.navItem}
            onPress={() => setScreen('home')}
            accessibilityLabel="Home"
          >
            <Home size={20} color={screen === 'home' ? t.primary : t.subtext} />
            <Text
              style={[
                styles.navLabel,
                { color: screen === 'home' ? t.primary : t.subtext },
              ]}
            >
              Home
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.fabBtn, { backgroundColor: goalCompleted ? t.success : t.primary }]}
            onPress={openDrinkScreen}
            accessibilityLabel="Add Water"
          >
            <Plus size={26} color="#FFFFFF" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.navItem}
            onPress={() => setScreen('settings')}
            accessibilityLabel="Settings"
          >
            <Settings size={20} color={screen === 'settings' ? t.primary : t.subtext} />
            <Text
              style={[
                styles.navLabel,
                { color: screen === 'settings' ? t.primary : t.subtext },
              ]}
            >
              Settings
            </Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 96,
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  appTitle: {
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  appSubtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  subHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  subHeaderTitle: {
    fontSize: 19,
    fontWeight: '700',
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconSpacer: {
    width: 40,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginBottom: 14,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowGap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rowGapFlex: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  rowGapSmall: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  sectionEyebrow: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  tempText: {
    fontSize: 18,
    fontWeight: '800',
  },
  weatherTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginTop: 8,
  },
  bodyText: {
    fontSize: 14,
    lineHeight: 20,
  },
  timerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 12,
  },
  timerPillText: {
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 14,
  },
  actionTile: {
    flex: 1,
    borderRadius: 16,
    padding: 16,
    gap: 6,
  },
  actionTileTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  actionTileSub: {
    color: '#E0F2FE',
    fontSize: 12,
  },
  actionTileDarkTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  actionTileDarkSub: {
    fontSize: 12,
  },
  cardHeading: {
    fontSize: 16,
    fontWeight: '700',
  },
  linkText: {
    fontSize: 14,
    fontWeight: '700',
  },
  progressMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statLabel: {
    fontSize: 15,
    fontWeight: '700',
  },
  modeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  modeBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  percentText: {
    fontSize: 15,
    fontWeight: '800',
  },
  bigStat: {
    fontSize: 26,
    fontWeight: '800',
    marginTop: 6,
  },
  bigStatSub: {
    fontSize: 14,
    fontWeight: '500',
  },
  progressTrack: {
    height: 10,
    borderRadius: 999,
    overflow: 'hidden',
    marginTop: 10,
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  motivationBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    marginTop: 14,
    gap: 4,
  },
  motivationBadge: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  motivationTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginTop: 2,
  },
  presetCard: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1.5,
    padding: 14,
    gap: 4,
  },
  presetTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  presetSub: {
    fontSize: 12,
  },
  segmentRow: {
    flexDirection: 'row',
    gap: 8,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 10,
    alignItems: 'center',
  },
  segmentText: {
    fontSize: 12,
    fontWeight: '700',
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '600',
    marginTop: 12,
    marginBottom: 6,
  },
  inputBox: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 15,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    marginTop: 10,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  primaryBtn: {
    marginTop: 12,
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  modeChoiceRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  modeChoiceBtn: {
    flex: 1,
    paddingVertical: 11,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  modeChoiceText: {
    fontSize: 13,
    fontWeight: '700',
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
    marginBottom: 8,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  checklistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 8,
    gap: 10,
  },
  smallMeta: {
    fontSize: 12,
    marginTop: 2,
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  statusPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  historyToolbar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 14,
  },
  toolBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    flex: 1,
  },
  toolBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  historyItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 10,
  },
  checkboxBox: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 15,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 10,
    gap: 10,
  },
  soundPickerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    gap: 10,
  },
  refRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 7,
    borderBottomWidth: 1,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 18,
  },
  themeOptionBtn: {
    padding: 14,
    borderRadius: 12,
    marginTop: 10,
  },
  themeOptionTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  themeOptionSub: {
    fontSize: 12,
    marginTop: 2,
  },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 72,
    borderTopWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 16,
  },
  navItem: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    minWidth: 64,
  },
  navLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  fabBtn: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -22,
  },
});