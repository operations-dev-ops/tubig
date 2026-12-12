import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  Vibration,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import {
  AlertCircle,
  ArrowLeft,
  Award,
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
  Vibrate,
  X,
} from 'lucide-react-native';

let Notifications = null;
try {
  // Optional dependency: enables OS-scheduled alerts when app is closed in native/EAS builds
  // eslint-disable-next-line global-require
  Notifications = require('expo-notifications');
} catch (_err) {
  Notifications = null;
}

const CUP_ML = 250;
const PAUSE_MINUTES_PER_CUP = 20;
const FIVE_MINUTES_MS = 5 * 60 * 1000;
const VIBRATION_CHANNEL_ID = 'tubig-time-vibration-v1';
const VIBRATION_PATTERN = [0, 700, 250, 700, 250, 800];

const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL ||
  (Platform.OS === 'android' ? 'http://10.0.2.2:5000' : 'http://localhost:5000');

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

function stopVibrationAlert() {
  if (Platform.OS === 'web') return;
  try {
    Vibration.cancel();
  } catch (_err) {
    // Silent fallback
  }
}

function triggerStrongVibration({ hasDrunk, enabled }) {
  if (Platform.OS === 'web') return;
  // Vibrate only when user has NOT drunk yet and vibration reminders are enabled
  if (hasDrunk || !enabled) {
    stopVibrationAlert();
    return;
  }

  stopVibrationAlert();
  if (Platform.OS === 'android') {
    Vibration.vibrate(VIBRATION_PATTERN, false);
  } else {
    Vibration.vibrate([0, 600, 200, 600], false);
  }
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
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
      }),
    });

    if (Platform.OS === 'android' && Notifications.AndroidImportance) {
      await Notifications.setNotificationChannelAsync(VIBRATION_CHANNEL_ID, {
        name: 'Tubig Time Vibration Reminders',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: VIBRATION_PATTERN,
        enableVibrate: true,
        sound: null,
      });
    }

    const perms = await Notifications.getPermissionsAsync();
    if (perms.status !== 'granted') {
      await Notifications.requestPermissionsAsync();
    }
  } catch (_err) {
    // Fallback when running in unsupported environment (e.g. Expo Go)
  }
}

async function scheduleBackgroundHydrationAlerts(
  delaySeconds,
  buzzIntervalSec,
  enabled,
  hasDrunkToday
) {
  if (!Notifications || Platform.OS === 'web') return;
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
    if (!enabled || hasDrunkToday) return;

    const safeDelaySec = Math.max(5, Math.round(delaySeconds));
    const safeBuzzSec = Math.max(10, Math.round(buzzIntervalSec));

    const androidChannelProps =
      Platform.OS === 'android' ? { channelId: VIBRATION_CHANNEL_ID } : {};

    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Tubig Time',
        body: "You haven't drunk water yet! Drink 1 cup (250 ml) to stop vibration reminders.",
        ...androidChannelProps,
      },
      trigger: {
        seconds: safeDelaySec,
        repeats: false,
      },
    });

    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Tubig Time Reminder',
        body: `Still haven't drunk water. Vibrating every ${safeBuzzSec}s and escalating every 5m.`,
        ...androidChannelProps,
      },
      trigger: {
        seconds: safeDelaySec + Math.max(safeBuzzSec, 300),
        repeats: false,
      },
    });
  } catch (_err) {
    // Fallback when scheduled notifications are unsupported in Expo Go
  }
}

async function clearScheduledHydrationAlerts() {
  if (!Notifications || Platform.OS === 'web') return;
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
  } catch (_err) {
    // Silent fallback
  }
}

export default function App() {
  const [deviceId] = useState(() => `tubig_${Platform.OS}_device`);
  const [screen, setScreen] = useState('home');
  const [themeKey, setThemeKey] = useState('softAqua');
  const t = THEMES[themeKey];

  // Weather & Daily Target Mode
  const weatherTempC = 28;
  const weatherCups = 9;
  const weatherMl = weatherCups * CUP_ML;

  // 'weather' | 'custom' | 'checklist'
  const [activeTargetMode, setActiveTargetMode] = useState('weather');
  const [customTargetCups, setCustomTargetCups] = useState(8);

  // Drink Water form state
  const [drinkUnit, setDrinkUnit] = useState('cups');
  const [drinkInput, setDrinkInput] = useState('');
  const [drinkError, setDrinkError] = useState('');

  // Cup Target form state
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

  // History logs for Today
  const [logs, setLogs] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [selectionMode, setSelectionMode] = useState(false);

  // Drink Snooze / Vibration state
  const [vibrationEnabled, setVibrationEnabled] = useState(true);
  const [buzzIntervalSec, setBuzzIntervalSec] = useState(60);
  const [buzzInput, setBuzzInput] = useState('60');
  const [pauseRemainingSec, setPauseRemainingSec] = useState(0);
  const [awaitingDrinkAlert, setAwaitingDrinkAlert] = useState(false);

  // Modals
  const [themeModalVisible, setThemeModalVisible] = useState(false);
  const [helpModalItem, setHelpModalItem] = useState(null);

  const lastEscalationFiveMinRef = useRef(0);

  useEffect(() => {
    initNotificationSystem();
    return () => {
      stopVibrationAlert();
    };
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

  const emitNeedWaterAlert = useCallback(async () => {
    if (hasDrunkToday || !vibrationEnabled) {
      stopVibrationAlert();
      return;
    }

    triggerStrongVibration({ hasDrunk: false, enabled: true });
    alert('Need Water! You still have not drunk water today. Drink 1 cup (250 ml) now.');

    if (Notifications && Platform.OS !== 'web') {
      try {
        const androidChannelProps =
          Platform.OS === 'android' ? { channelId: VIBRATION_CHANNEL_ID } : {};
        await Notifications.scheduleNotificationAsync({
          content: {
            title: 'Need Water!',
            body: 'You still have not drunk water today. Drink 1 cup (250 ml) now.',
            ...androidChannelProps,
          },
          trigger: {
            seconds: 1,
            repeats: false,
          },
        });
      } catch (_err) {
        // Silent fallback in unsupported environments
      }
    }
  }, [hasDrunkToday, vibrationEnabled]);

  const syncToBackend = useCallback(
    async (payloadOverride = {}) => {
      try {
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
          const isPast = !isToday;
          const status =
            isToday && nextDailyIntake >= Number(item.targetMl || CUP_ML)
              ? 'Drank'
              : 'Not Drunk';
          return {
            id: String(item.id),
            label: String(item.label || 'Today target'),
            targetMl: Math.max(1, Number(item.targetMl || CUP_ML)),
            targetDate: isToday ? 'Today' : String(item.targetDate || item.dateKey || 'Past Day'),
            dateKey: String(item.dateKey || currentDay),
            createdAt: Number(item.createdAt || Date.now()),
            status,
            isPastLocked: isPast,
          };
        });

        await fetch(
          `${API_BASE_URL}/api/hydration/${encodeURIComponent(deviceId)}/sync`,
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
        // Silent fallback when backend is unreachable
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

  // Fetch saved state from MongoDB backend on mount
  useEffect(() => {
    let active = true;

    async function loadFromBackend() {
      try {
        const res = await fetch(
          `${API_BASE_URL}/api/hydration/${encodeURIComponent(deviceId)}`
        );
        if (!res.ok) return;
        const data = await res.json();
        if (!active || !data) return;

        if (typeof data.themeMode === 'string') {
          setThemeKey(mapThemeModeToKey(data.themeMode));
        }
        if (typeof data.vibrationIntervalSeconds === 'number') {
          setBuzzIntervalSec(data.vibrationIntervalSeconds);
          setBuzzInput(String(data.vibrationIntervalSeconds));
        }
        if (typeof data.remindersEnabled === 'boolean') {
          setVibrationEnabled(data.remindersEnabled);
        }
        if (
          data.activeTargetMode === 'weather' ||
          data.activeTargetMode === 'custom' ||
          data.activeTargetMode === 'checklist'
        ) {
          setActiveTargetMode(data.activeTargetMode);
        } else if (typeof data.isCustomGoalActive === 'boolean') {
          setActiveTargetMode(data.isCustomGoalActive ? 'custom' : 'weather');
        }
        if (typeof data.dailyGoal === 'number' && data.dailyGoal > 0) {
          setCustomTargetCups(Math.max(1, Math.round(data.dailyGoal / CUP_ML)));
        }
        if (Array.isArray(data.history)) {
          setLogs(data.history);
        }
        if (Array.isArray(data.goalChecklist) && data.goalChecklist.length > 0) {
          const currentDay = getTodayKey();
          const mapped = data.goalChecklist.map((item, idx) => {
            const itemDateKey =
              item.dateKey || (item.targetDate === 'Today' ? currentDay : getYesterdayKey());
            const isPast = itemDateKey !== currentDay;
            return {
              id: item.id || `chk-cloud-${idx}`,
              label: item.label || 'Hydration target',
              targetMl: Number(item.targetMl || CUP_ML),
              targetDate: isPast ? item.targetDate || itemDateKey : 'Today',
              dateKey: itemDateKey,
              createdAt: Number(item.createdAt || Date.now() - idx * 1000),
              status: item.status === 'Drank' && !isPast ? 'Drank' : 'Not Drunk',
              isPastLocked: isPast,
            };
          });
          setChecklistItems(mapped);
        }
      } catch (_err) {
        // Silent fallback
      }
    }

    loadFromBackend();
    return () => {
      active = false;
    };
  }, [deviceId]);

  // Stop vibration immediately if user has already drunk water
  useEffect(() => {
    if (hasDrunkToday) {
      setAwaitingDrinkAlert(false);
      stopVibrationAlert();
      clearScheduledHydrationAlerts();
    }
  }, [hasDrunkToday]);

  // Countdown tick for active pause timer
  useEffect(() => {
    if (pauseRemainingSec <= 0) return;

    const timer = setInterval(() => {
      setPauseRemainingSec((prev) => {
        if (prev <= 1) {
          if (!hasDrunkToday && vibrationEnabled) {
            setAwaitingDrinkAlert(true);
            lastEscalationFiveMinRef.current = Date.now();
            emitNeedWaterAlert();
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [pauseRemainingSec, vibrationEnabled, hasDrunkToday, emitNeedWaterAlert]);

  // Repeat vibration + alert every `buzzIntervalSec` + every 5 minutes only if still not drunk
  useEffect(() => {
    if (!vibrationEnabled || !awaitingDrinkAlert || hasDrunkToday) {
      stopVibrationAlert();
      return;
    }

    const intervalMs = Math.max(10, buzzIntervalSec) * 1000;
    const buzzLoop = setInterval(() => {
      if (hasDrunkToday || !vibrationEnabled) {
        stopVibrationAlert();
        return;
      }

      emitNeedWaterAlert();

      const now = Date.now();
      if (now - lastEscalationFiveMinRef.current >= FIVE_MINUTES_MS) {
        lastEscalationFiveMinRef.current = now;
        setTimeout(() => {
          if (!hasDrunkToday && vibrationEnabled) {
            emitNeedWaterAlert();
          }
        }, 1200);
      }
    }, intervalMs);

    return () => clearInterval(buzzLoop);
  }, [vibrationEnabled, awaitingDrinkAlert, buzzIntervalSec, hasDrunkToday, emitNeedWaterAlert]);

  function openDrinkScreen() {
    setDrinkError('');
    setDrinkInput('');
    setScreen('drink');
  }

  function addWaterLog(amountCups) {
    if (!Number.isFinite(amountCups) || amountCups <= 0) {
      setDrinkError('Enter a valid positive number.');
      return;
    }

    const now = new Date();
    const addedMl = Math.round(amountCups * CUP_ML);
    const addedSeconds = Math.round(amountCups * PAUSE_MINUTES_PER_CUP * 60);
    const mode = activeTargetMode === 'weather' ? 'weather' : 'custom';

    const newEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: now.getTime(),
      amount: addedMl,
      cups: amountCups,
      mode,
      time: formatTimeLabel(now),
      date: formatDateLabel(now),
      dateKey: getTodayKey(),
    };

    const nextLogs = [newEntry, ...logs];
    const nextTodayMl = nextLogs
      .filter((item) => item.dateKey === getTodayKey())
      .reduce((sum, item) => sum + Number(item.amount || 0), 0);

    const nextPauseSec = pauseRemainingSec + addedSeconds;
    const nextHasDrunk = nextTodayMl > 0;

    stopVibrationAlert();
    clearScheduledHydrationAlerts();
    setLogs(nextLogs);
    setPauseRemainingSec(nextPauseSec);
    setAwaitingDrinkAlert(false);
    lastEscalationFiveMinRef.current = 0;
    setDrinkError('');
    setDrinkInput('');
    setScreen('home');

    scheduleBackgroundHydrationAlerts(
      nextPauseSec,
      buzzIntervalSec,
      vibrationEnabled,
      nextHasDrunk
    );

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
    const raw = targetInput.trim();
    const parsed = Number(raw);
    if (!raw || !Number.isFinite(parsed) || parsed <= 0) {
      alert('Invalid Target: Enter a valid number of cups or ml.');
      return;
    }

    const cupsVal =
      targetUnit === 'cups' ? parsed : Math.max(1, Math.round(parsed / CUP_ML));
    const targetMlVal = cupsVal * CUP_ML;
    const currentDay = getTodayKey();
    const metAlready = totalMlToday >= targetMlVal;

    setCustomTargetCups(cupsVal);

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
      isCustomGoalActive: activeTargetMode !== 'weather',
      goalChecklist: nextChecklist,
    });

    alert(
      metAlready
        ? `Target Saved: Saved ${cupsVal} cup target for Today. Status: Drank.`
        : `Target Saved: Saved ${cupsVal} cup target for Today. Status: Not Drunk.`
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

    setLogs(nextLogs);
    setSelectedIds([]);
    setSelectionMode(false);

    if (nextTodayMl <= 0) {
      stopVibrationAlert();
      if (vibrationEnabled && pauseRemainingSec > 0) {
        scheduleBackgroundHydrationAlerts(
          pauseRemainingSec,
          buzzIntervalSec,
          true,
          false
        );
      }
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
      alert(
        'Invalid Interval: Enter the interval in seconds (minimum 10s, e.g. 60s).'
      );
      return;
    }
    const cleanSec = Math.round(parsed);
    setBuzzIntervalSec(cleanSec);
    if (vibrationEnabled && !hasDrunkToday) {
      emitNeedWaterAlert();
      if (pauseRemainingSec > 0) {
        scheduleBackgroundHydrationAlerts(
          pauseRemainingSec,
          cleanSec,
          true,
          hasDrunkToday
        );
      }
    }
    syncToBackend({
      vibrationIntervalSeconds: cleanSec,
      remindersEnabled: vibrationEnabled,
    });
    alert(`Saved: Interval updated to ${cleanSec} seconds.`);
  }

  const motivationState = useMemo(() => {
    if (goalCompleted) {
      return {
        badge: 'GOAL REACHED',
        title: 'Great job! You reached your daily water goal.',
        body: `You completed ${activeGoalCups} cups (${activeGoalMl} ml) for Today.`,
        tone: 'success',
      };
    }
    if (displayCupsCount === 0) {
      return {
        badge: 'NOT DRUNK YET',
        title: 'You have not drunk any water today.',
        body: 'Drink at least 1 cup (250 ml) to start your progress and stop repeat alerts.',
        tone: 'danger',
      };
    }
    if (displayCupsCount === 1) {
      return {
        badge: '1 CUP LOGGED',
        title: 'Good start! Keep going with your first cup.',
        body: 'Add your next cup after the 20-minute reminder pause finishes.',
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
    <SafeAreaView style={[styles.root, { backgroundColor: t.bg }]}>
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
                <Text style={[styles.sectionEyebrow, { color: t.subtext }]}>DAILY WEATHER</Text>
              </View>
              <Text style={[styles.tempText, { color: t.primary }]}>{weatherTempC}°C</Text>
            </View>

            <Text style={[styles.weatherTitle, { color: t.text }]}>Warm Breeze</Text>
            <Text style={[styles.bodyText, { color: t.subtext }]}>
              Warm today ({weatherTempC}°C): {weatherCups} cups ({weatherMl} ml) recommended.
            </Text>

            {pauseRemainingSec > 0 && (
              <View style={[styles.timerPill, { backgroundColor: t.primarySoft, borderColor: t.border }]}>
                <Vibrate size={16} color={t.primary} />
                <Text style={[styles.timerPillText, { color: t.text }]}>
                  Next reminder in {formatSecondsToClock(pauseRemainingSec)}
                </Text>
              </View>
            )}

            {awaitingDrinkAlert && !hasDrunkToday && (
              <View style={[styles.timerPill, { backgroundColor: t.dangerSoft, borderColor: t.danger }]}>
                <AlertCircle size={16} color={t.danger} />
                <Text style={[styles.timerPillText, { color: t.danger }]}>
                  Haven't drunk yet! Vibrating & alerting every {buzzIntervalSec}s (escalates every 5m).
                </Text>
              </View>
            )}
          </View>

          <View style={styles.actionRow}>
            <TouchableOpacity
              style={[styles.actionTile, { backgroundColor: t.primary }]}
              onPress={openDrinkScreen}
              activeOpacity={0.85}
            >
              <Droplets size={24} color="#FFFFFF" />
              <Text style={styles.actionTileTitle}>Drink Water</Text>
              <Text style={styles.actionTileSub}>+20m pause per cup</Text>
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
                  Use Weather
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
                    <View style={{ flex: 1 }}>
                      <View style={styles.rowGapSmall}>
                        {isPastItem ? <Lock size={14} color={t.subtext} /> : null}
                        <Text style={[styles.statLabel, { color: t.text }]}>{item.label}</Text>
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

          <Text style={[styles.sectionEyebrow, { color: t.subtext, marginBottom: 8 }]}>TODAY</Text>

          {logs.length === 0 ? (
            <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
              <Text style={[styles.bodyText, { color: t.subtext }]}>
                No water logs recorded today. Use Drink Water or the + button below.
              </Text>
            </View>
          ) : (
            logs.map((item) => {
              const checked = selectedIds.includes(item.id);
              const mlVal = Number(item.amount || 0);
              const cupsVal = Number((mlVal / CUP_ML).toFixed(2));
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
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.statLabel, { color: t.text }]}>
                      {cupsVal} {cupsVal === 1 ? 'cup' : 'cups'} ({mlVal} ml)
                    </Text>
                    <Text style={[styles.smallMeta, { color: t.subtext }]}>{item.time}</Text>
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
            <View style={styles.rowGap}>
              <Palette size={20} color={t.primary} />
              <View>
                <Text style={[styles.statLabel, { color: t.text }]}>Water Theme</Text>
                <Text style={[styles.smallMeta, { color: t.subtext }]}>Pick your water theme</Text>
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
            <View style={styles.rowGap}>
              <Vibrate size={20} color={t.primary} />
              <View>
                <Text style={[styles.statLabel, { color: t.text }]}>Drink Snooze</Text>
                <Text style={[styles.smallMeta, { color: t.subtext }]}>
                  +20m per cup • Repeat every {buzzIntervalSec}s & every 5m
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
            <View style={styles.rowGap}>
              <HelpCircle size={20} color={t.primary} />
              <View>
                <Text style={[styles.statLabel, { color: t.text }]}>Help Center</Text>
                <Text style={[styles.smallMeta, { color: t.subtext }]}>Guides and common questions</Text>
              </View>
            </View>
            <ChevronRight size={18} color={t.subtext} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.settingRow, { backgroundColor: t.surface, borderColor: t.border }]}
            onPress={() => setScreen('about')}
          >
            <View style={styles.rowGap}>
              <Info size={20} color={t.primary} />
              <View>
                <Text style={[styles.statLabel, { color: t.text }]}>About</Text>
                <Text style={[styles.smallMeta, { color: t.subtext }]}>App details and standards</Text>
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
            <Text style={[styles.subHeaderTitle, { color: t.text }]}>Drink Snooze</Text>
            <View style={styles.iconSpacer} />
          </View>

          <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <Text style={[styles.cardHeading, { color: t.text }]}>Vibration Alert</Text>
                <Text style={[styles.bodyText, { color: t.subtext, marginTop: 4 }]}>
                  Vibrates and shows an alert when you haven't drunk water yet, repeats at your
                  interval, and escalates every 5 minutes until you log water.
                </Text>
              </View>
              <Switch
                value={vibrationEnabled}
                onValueChange={(val) => {
                  setVibrationEnabled(val);
                  if (!val || hasDrunkToday) {
                    setAwaitingDrinkAlert(false);
                    stopVibrationAlert();
                    clearScheduledHydrationAlerts();
                  } else if (pauseRemainingSec > 0) {
                    scheduleBackgroundHydrationAlerts(
                      pauseRemainingSec,
                      buzzIntervalSec,
                      true,
                      hasDrunkToday
                    );
                  }
                  syncToBackend({ remindersEnabled: val });
                }}
                trackColor={{ false: t.border, true: t.primary }}
              />
            </View>

            {pauseRemainingSec > 0 && (
              <View style={[styles.timerPill, { backgroundColor: t.primarySoft, borderColor: t.border }]}>
                <Text style={[styles.timerPillText, { color: t.text }]}>
                  Active pause remaining: {formatSecondsToClock(pauseRemainingSec)}
                </Text>
              </View>
            )}

            <Text style={[styles.inputLabel, { color: t.subtext, marginTop: 14 }]}>
              Buzz every (seconds, default 60s = 1 minute)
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
              <Text style={styles.primaryBtnText}>Save Interval</Text>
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
              title: 'Timer & Repeat Vibration',
              summary: 'Each 1 cup adds +20 minutes; vibrates and alerts when not drunk yet with 5m escalation.',
              detail:
                'Logging 1 cup adds 20 minutes to the timer and stops vibration once logged. Once the timer ends and you still have not drunk water, the phone vibrates and alerts you to drink water, repeats every configured interval (e.g. 60s), and escalates every 5 minutes until you log a drink.',
            },
            {
              title: 'Today Target & Past Day Checklist',
              summary: 'Latest today target drives Cups Drunk; past day items stay locked as Not Drunk.',
              detail:
                'When Use Target Checklist is selected, Cups Drunk uses your latest today target without stacking older items. Items from past dates remain locked and marked as Not Drunk.',
            },
            {
              title: 'Managing History Logs',
              summary: 'Select one or all logs in History and delete them.',
              detail:
                'On the History screen, tap a checkbox or long-press an entry, use Select All if needed, and tap Delete.',
            },
          ].map((guide) => (
            <TouchableOpacity
              key={guide.title}
              style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}
              onPress={() => setHelpModalItem(guide)}
            >
              <View style={styles.rowBetween}>
                <Text style={[styles.cardHeading, { color: t.text }]}>{guide.title}</Text>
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
              Daily hydration tracker with weather-based targets, today-focused checklists, intake
              history management, Soft Aqua and Deep Ocean themes, silent-safe repeat vibration
              alerts, and MongoDB cloud sync.
            </Text>
          </View>

          <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
            <Text style={[styles.cardHeading, { color: t.text }]}>Measurement & Alert Standards</Text>
            <Text style={[styles.bodyText, { color: t.subtext, marginTop: 6 }]}>
              • 1 Cup = 250 ml{'\n'}• +20 minutes pause added per 1 cup logged{'\n'}• Repeat
              vibration & need-water alert + 5-minute escalation until next drink
            </Text>
          </View>
        </ScrollView>
      )}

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
              <Text style={[styles.cardHeading, { color: t.text }]}>{helpModalItem?.title}</Text>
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
          style={[styles.fabBtn, { backgroundColor: t.primary }]}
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