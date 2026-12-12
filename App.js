import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  TextInput,
  ScrollView,
  Alert,
  Vibration,
  StatusBar,
  BackHandler,
  Modal,
  Platform,
  AppState,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as Haptics from 'expo-haptics';
import * as Notifications from 'expo-notifications';
import { Audio } from 'expo-av';
import Svg, { Path, Circle, Line } from 'react-native-svg';

const GLASS_ML = 250;
const SNOOZE_MINUTES_PER_GLASS = 20;
const ALARM_VIBRATION_DURATION_MS = 60 * 1000;
const ALARM_REPEAT_GAP_MS = 5 * 60 * 1000;
const ALARM_CYCLE_MS = ALARM_VIBRATION_DURATION_MS + ALARM_REPEAT_GAP_MS;

const ALARM_SOUND_ONLY_CHANNEL_ID = 'tubig-alarm-sound-only-v11';
const ALARM_VIBRATE_ONLY_CHANNEL_ID = 'tubig-alarm-vibrate-only-v11';
const ALARM_NOTIFICATION_IDS_KEY = '@tubig_alarm_notif_ids';
const ALARM_SOUND_URL = 'https://actions.google.com/sounds/v1/alarms/alarm_clock.ogg';

// Safe short repeating pattern for Android Vibration
const SAFE_PULSE_PATTERN = [0, 700, 300];

const API_BASE_URL = 'http://192.168.254.104:5000/api';

class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, errorMessage: String(error?.message || error || 'Unknown error') };
  }

  componentDidCatch(error, info) {
    console.log('App crashed caught by ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <View style={errorStyles.container}>
          <Text style={errorStyles.title}>Tubig Time Recovery</Text>
          <Text style={errorStyles.body}>
            May na-detect na error sa pag-load ng app: {this.state.errorMessage}
          </Text>
          <TouchableOpacity
            style={errorStyles.btn}
            onPress={() => this.setState({ hasError: false, errorMessage: '' })}
          >
            <Text style={errorStyles.btnText}>Reload App</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return this.props.children;
  }
}

const errorStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#EAF8FC',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  title: {
    fontSize: 20,
    fontWeight: '900',
    color: '#083344',
    marginBottom: 10,
  },
  body: {
    fontSize: 13,
    color: '#3B6E80',
    textAlign: 'center',
    marginBottom: 18,
  },
  btn: {
    backgroundColor: '#0284C7',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 14,
  },
  btnText: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
});

const parsePositiveInt = (rawText) => {
  const trimmed = String(rawText ?? '').trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const num = Number(trimmed);
  if (!Number.isSafeInteger(num) || num <= 0) return null;
  return num;
};

const getLocalDateKey = (dateObj = new Date()) => {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const formatDisplayDate = (dateKey) => {
  if (!dateKey) return '';
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  const dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  return dt.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
};

const formatAlarmClockTime = (timestampMs = Date.now()) => {
  const dt = new Date(timestampMs);
  return dt.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
};

const formatGlassesCount = (mlAmount) => {
  const numMl = Number(mlAmount || 0);
  if (numMl <= 0) return '0 cups';
  const rawGlasses = numMl / GLASS_ML;
  const rounded = Math.round(rawGlasses * 100) / 100;
  const displayNum = Number.isInteger(rounded) ? rounded : parseFloat(rounded.toFixed(2));
  return `${displayNum} ${displayNum === 1 ? 'cup' : 'cups'}`;
};

const DropletIcon = ({ color = '#0284C7', size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"
      stroke={color}
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill={color === '#FFFFFF' ? 'rgba(255,255,255,0.28)' : 'none'}
    />
  </Svg>
);

const RefreshIcon = ({ color = '#083344', size = 15 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M21 12a9 9 0 0 0-15.5-6.36L3 8"
      stroke={color}
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path
      d="M3 3v5h5"
      stroke={color}
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path
      d="M3 12a9 9 0 0 0 15.5 6.36L21 16"
      stroke={color}
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path
      d="M21 21v-5h-5"
      stroke={color}
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const SunIcon = ({ color = '#FFFFFF', size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx={12} cy={12} r={4.5} stroke={color} strokeWidth={2.2} />
    <Line x1={12} y1={2} x2={12} y2={5} stroke={color} strokeWidth={2.2} strokeLinecap="round" />
    <Line x1={12} y1={19} x2={12} y2={22} stroke={color} strokeWidth={2.2} strokeLinecap="round" />
    <Line x1={2} y1={12} x2={5} y2={12} stroke={color} strokeWidth={2.2} strokeLinecap="round" />
    <Line x1={19} y1={12} x2={22} y2={12} stroke={color} strokeWidth={2.2} strokeLinecap="round" />
    <Line x1={4.93} y1={4.93} x2={7.05} y2={7.05} stroke={color} strokeWidth={2.2} strokeLinecap="round" />
    <Line x1={16.95} y1={16.95} x2={19.07} y2={19.07} stroke={color} strokeWidth={2.2} strokeLinecap="round" />
    <Line x1={16.95} y1={7.05} x2={19.07} y2={4.93} stroke={color} strokeWidth={2.2} strokeLinecap="round" />
    <Line x1={4.93} y1={19.07} x2={7.05} y2={16.95} stroke={color} strokeWidth={2.2} strokeLinecap="round" />
  </Svg>
);

const ClockIcon = ({ color = '#FFFFFF', size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx={12} cy={12} r={9} stroke={color} strokeWidth={2.2} />
    <Path
      d="M12 7v5l3.5 2"
      stroke={color}
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const GearIcon = ({ color = '#0284C7', size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Circle cx={12} cy={12} r={3} stroke={color} strokeWidth={2} />
  </Svg>
);

const InfoIcon = ({ color = '#0284C7', size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx={12} cy={12} r={9} stroke={color} strokeWidth={2.2} />
    <Line x1={12} y1={16} x2={12} y2={11} stroke={color} strokeWidth={2.2} strokeLinecap="round" />
    <Circle cx={12} cy={7.5} r={1.2} fill={color} />
  </Svg>
);

const HelpCircleIcon = ({ color = '#0D9488', size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx={12} cy={12} r={9} stroke={color} strokeWidth={2.2} />
    <Path
      d="M9.5 9a2.5 2.5 0 0 1 4.8 1c0 1.7-2.3 2.2-2.3 3.8"
      stroke={color}
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Circle cx={12} cy={17} r={1.2} fill={color} />
  </Svg>
);

const PlusIcon = ({ color = '#FFFFFF', size = 24 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Line x1={12} y1={5} x2={12} y2={19} stroke={color} strokeWidth={2.6} strokeLinecap="round" />
    <Line x1={5} y1={12} x2={19} y2={12} stroke={color} strokeWidth={2.6} strokeLinecap="round" />
  </Svg>
);

const BackArrowIcon = ({ color = '#083344', size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M19 12H5M12 19l-7-7 7-7"
      stroke={color}
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

function TubigTimeMain() {
  const [isAppReady, setIsAppReady] = useState(false);
  const [deviceId, setDeviceId] = useState(null);
  const [cloudStatus, setCloudStatus] = useState('Local Only');
  const [dailyScreen, setDailyScreen] = useState('Home');
  const [activeDateKey, setActiveDateKey] = useState(getLocalDateKey());
  const [weatherIntake, setWeatherIntake] = useState(0);
  const [customIntake, setCustomIntake] = useState(0);
  const [dailyGoal, setDailyGoal] = useState(2000);
  const [isCustomGoalActive, setIsCustomGoalActive] = useState(false);
  const [drinkUnit, setDrinkUnit] = useState('cups');
  const [drinkCustomInput, setDrinkCustomInput] = useState('');
  const [goalUnit, setGoalUnit] = useState('cups');
  const [goalCustomInput, setGoalCustomInput] = useState('');
  const [history, setHistory] = useState([]);
  const [selectedHistoryIds, setSelectedHistoryIds] = useState([]);
  const [isHistorySelectionMode, setIsHistorySelectionMode] = useState(false);
  const [goalChecklist, setGoalChecklist] = useState([]);
  const [checklistFilter, setChecklistFilter] = useState('all');
  const [temperature, setTemperature] = useState(null);
  const [weatherConditionLabel, setWeatherConditionLabel] = useState('Checking Weather');
  const [recommendedGlasses, setRecommendedGlasses] = useState(8);
  const [recommendedGoalMl, setRecommendedGoalMl] = useState(2000);
  const [hydrationGuidelineText, setHydrationGuidelineText] = useState(
    'Checking local temperature for your daily cups...'
  );
  const [remindersEnabled, setRemindersEnabled] = useState(true);
  const [isDeviceMuted, setIsDeviceMuted] = useState(false);
  const [nextAlarmTimeLabel, setNextAlarmTimeLabel] = useState('');
  const [snoozeUntil, setSnoozeUntil] = useState(null);
  const [snoozeMinutesApplied, setSnoozeMinutesApplied] = useState(0);
  const [remainingSnoozeSec, setRemainingSnoozeSec] = useState(0);
  const [themeMode, setThemeMode] = useState('aqua');
  const [modalType, setModalType] = useState(null);
  const [confirmDialog, setConfirmDialog] = useState({
    visible: false,
    title: '',
    message: '',
    onConfirm: null,
  });

  const watcherIntervalRef = useRef(null);
  const stopVibrationTimeoutRef = useRef(null);
  const snoozeTimeoutRef = useRef(null);
  const vibrationEndsAtRef = useRef(0);
  const nextVibrationAtRef = useRef(0);
  const shouldAlarmRunRef = useRef(false);
  const initialOsAlarmScheduledRef = useRef(false);
  const alarmSoundRef = useRef(null);
  const isMountedRef = useRef(true);
  const isDeviceMutedRef = useRef(false);

  const safeSetState = (fn) => {
    if (isMountedRef.current) fn();
  };

  /**
   * Checks whether the phone is currently muted / in silent or vibrate-only mode.
   * Returns true if muted (vibrate only), false if unmuted (sound only).
   */
  const detectDeviceMutedState = async () => {
    try {
      // 1. Optional native system volume/ringer check if installed
      try {
        const SystemSetting = require('react-native-system-setting')?.default;
        if (SystemSetting) {
          if (typeof SystemSetting.getRingerMode === 'function') {
            const ringerMode = await SystemSetting.getRingerMode();
            // Android AudioManager: 0 = RINGER_MODE_SILENT, 1 = RINGER_MODE_VIBRATE, 2 = RINGER_MODE_NORMAL
            if (ringerMode === 0 || ringerMode === 1) {
              isDeviceMutedRef.current = true;
              safeSetState(() => setIsDeviceMuted(true));
              return true;
            }
            if (ringerMode === 2) {
              isDeviceMutedRef.current = false;
              safeSetState(() => setIsDeviceMuted(false));
              return false;
            }
          }
          if (typeof SystemSetting.getVolume === 'function') {
            const ringVol = await SystemSetting.getVolume('ring');
            const mediaVol = await SystemSetting.getVolume('music');
            if (Number(ringVol) <= 0 || Number(mediaVol) <= 0) {
              isDeviceMutedRef.current = true;
              safeSetState(() => setIsDeviceMuted(true));
              return true;
            }
          }
        }
      } catch (e) {
        // Fallback when react-native-system-setting is not linked
      }

      // 2. Fallback: Use expo-av silent switch behavior (playsInSilentModeIOS: false)
      // When playsInSilentModeIOS is false, the OS mutes audio automatically if hardware silent/mute is active.
      if (Audio && typeof Audio.setAudioModeAsync === 'function') {
        await Audio.setAudioModeAsync({
          allowsRecordingIOS: false,
          staysActiveInBackground: true,
          playsInSilentModeIOS: false,
          shouldDuckAndroid: true,
          playThroughEarpieceAndroid: false,
        }).catch(() => {});
      }

      return isDeviceMutedRef.current;
    } catch (e) {
      return isDeviceMutedRef.current;
    }
  };

  const stopAlarmSound = async () => {
    try {
      if (alarmSoundRef.current) {
        const soundInstance = alarmSoundRef.current;
        alarmSoundRef.current = null;
        await soundInstance.stopAsync().catch(() => {});
        await soundInstance.unloadAsync().catch(() => {});
      }
    } catch (e) {
      console.log('Alarm sound stop error:', e);
    }
  };

  /**
   * Plays ONLY sound when device is NOT muted (ensures Vibration is cancelled).
   */
  const startSoundOnlyAlarm = async () => {
    try {
      // Guarantee vibration does NOT run alongside sound
      try {
        Vibration.cancel();
      } catch (e) {}

      await stopAlarmSound();

      if (Audio && typeof Audio.setAudioModeAsync === 'function') {
        await Audio.setAudioModeAsync({
          allowsRecordingIOS: false,
          staysActiveInBackground: true,
          playsInSilentModeIOS: false, // Respect device mute switch
          shouldDuckAndroid: false,
          playThroughEarpieceAndroid: false,
        }).catch(() => {});
      }

      if (Audio && Audio.Sound && typeof Audio.Sound.createAsync === 'function') {
        const { sound } = await Audio.Sound.createAsync(
          { uri: ALARM_SOUND_URL },
          { shouldPlay: true, isLooping: true, volume: 1.0 }
        );
        if (isMountedRef.current && shouldAlarmRunRef.current && !isDeviceMutedRef.current) {
          alarmSoundRef.current = sound;
        } else {
          await sound.stopAsync().catch(() => {});
          await sound.unloadAsync().catch(() => {});
        }
      }
    } catch (e) {
      console.log('Alarm sound play error:', e);
    }
  };

  /**
   * Runs ONLY vibration when device IS muted (ensures Sound is stopped).
   */
  const startVibrationOnlyAlarm = async () => {
    try {
      // Guarantee sound does NOT run alongside vibration
      await stopAlarmSound();
      Vibration.cancel();
      Haptics.notificationAsync?.(Haptics.NotificationFeedbackType.Warning)?.catch(() => {});
      Vibration.vibrate(SAFE_PULSE_PATTERN, true);
    } catch (e) {
      console.log('Vibration alarm error:', e);
    }
  };

  /**
   * Triggers either Sound ONLY (if unmuted) OR Vibration ONLY (if muted).
   */
  const triggerExclusiveAlertBurst = async () => {
    const muted = await detectDeviceMutedState();
    if (muted) {
      await startVibrationOnlyAlarm();
    } else {
      await startSoundOnlyAlarm();
    }
  };

  const setupNotificationChannelAndPermissions = async () => {
    try {
      if (Notifications?.setNotificationHandler) {
        Notifications.setNotificationHandler({
          handleNotification: async () => {
            const muted = isDeviceMutedRef.current;
            return {
              shouldShowAlert: true,
              shouldShowBanner: true,
              shouldShowList: true,
              shouldPlaySound: !muted,
              shouldSetBadge: false,
            };
          },
        });
      }

      if (Platform.OS === 'android' && Notifications?.setNotificationChannelAsync) {
        // Channel 1: Sound ONLY (when phone is NOT muted)
        await Notifications.setNotificationChannelAsync(ALARM_SOUND_ONLY_CHANNEL_ID, {
          name: 'Tubig Time Sound Alert (Unmuted)',
          importance: Notifications.AndroidImportance?.MAX ?? 5,
          enableVibrate: false,
          vibrationPattern: [0],
          sound: 'default',
          lockscreenVisibility: Notifications.AndroidNotificationVisibility?.PUBLIC ?? 1,
        }).catch((err) => console.log('Sound channel warning:', err));

        // Channel 2: Vibration ONLY (when phone IS muted)
        await Notifications.setNotificationChannelAsync(ALARM_VIBRATE_ONLY_CHANNEL_ID, {
          name: 'Tubig Time Vibration Alert (Muted)',
          importance: Notifications.AndroidImportance?.MAX ?? 5,
          enableVibrate: true,
          vibrationPattern: SAFE_PULSE_PATTERN,
          sound: null,
          lockscreenVisibility: Notifications.AndroidNotificationVisibility?.PUBLIC ?? 1,
        }).catch((err) => console.log('Vibrate channel warning:', err));
      }

      if (Notifications?.getPermissionsAsync && Notifications?.requestPermissionsAsync) {
        const { status } = await Notifications.getPermissionsAsync();
        if (status !== 'granted') {
          await Notifications.requestPermissionsAsync().catch(() => {});
        }
      }
    } catch (e) {
      console.log('Notification setup error:', e);
    }
  };

  const cancelScheduledAlarmNotification = async () => {
    try {
      const savedIdsRaw = await AsyncStorage.getItem(ALARM_NOTIFICATION_IDS_KEY);
      if (savedIdsRaw) {
        const ids = JSON.parse(savedIdsRaw);
        if (Array.isArray(ids) && Notifications?.cancelScheduledNotificationAsync) {
          for (const id of ids) {
            await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
          }
        }
        await AsyncStorage.removeItem(ALARM_NOTIFICATION_IDS_KEY);
      }
      if (Notifications?.cancelAllScheduledNotificationsAsync) {
        await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});
      }
      safeSetState(() => setNextAlarmTimeLabel(''));
    } catch (e) {
      console.log('Cancel notification error:', e);
    }
  };

  const scheduleBackgroundAlarmBatch = async (firstAlarmTimestampMs) => {
    try {
      if (!Notifications?.scheduleNotificationAsync) return;
      await cancelScheduledAlarmNotification();
      const muted = await detectDeviceMutedState();
      const firstClockLabel = formatAlarmClockTime(firstAlarmTimestampMs);
      safeSetState(() => setNextAlarmTimeLabel(firstClockLabel));
      const scheduledIds = [];
      const totalBatchCount = 12;

      const timeIntervalType =
        Notifications?.SchedulableTriggerInputTypes?.TIME_INTERVAL ?? 'timeInterval';

      const activeChannelId = muted
        ? ALARM_VIBRATE_ONLY_CHANNEL_ID
        : ALARM_SOUND_ONLY_CHANNEL_ID;

      for (let i = 0; i < totalBatchCount; i++) {
        const triggerTimeMs = firstAlarmTimestampMs + i * ALARM_CYCLE_MS;
        const delaySec = Math.max(5, Math.floor((triggerTimeMs - Date.now()) / 1000));
        const alarmClockLabel = formatAlarmClockTime(triggerTimeMs);
        const content = {
          title: `Time to drink water! (${alarmClockLabel})`,
          body: 'You need to drink 1 cup (250 ml) of water. Open Tubig Time and log your cup to stop the alarm.',
          sound: muted ? null : 'default',
          vibrate: muted ? SAFE_PULSE_PATTERN : [],
          data: {
            alarmTime: alarmClockLabel,
            scheduledAt: triggerTimeMs,
          },
        };
        if (Notifications.AndroidNotificationPriority?.MAX) {
          content.priority = Notifications.AndroidNotificationPriority.MAX;
        }
        const trigger =
          Platform.OS === 'android'
            ? {
                type: timeIntervalType,
                seconds: delaySec,
                repeats: false,
                channelId: activeChannelId,
              }
            : {
                type: timeIntervalType,
                seconds: delaySec,
                repeats: false,
              };

        const notifId = await Notifications.scheduleNotificationAsync({
          content,
          trigger,
        }).catch((err) => {
          console.log('Single notif schedule warning:', err);
          return null;
        });
        if (notifId) scheduledIds.push(notifId);
      }
      await AsyncStorage.setItem(ALARM_NOTIFICATION_IDS_KEY, JSON.stringify(scheduledIds));
    } catch (e) {
      console.log('Schedule batch notification error:', e);
    }
  };

  const getOrCreateDeviceId = async () => {
    let id = await AsyncStorage.getItem('@tubig_device_id');
    if (!id) {
      id = `tubig-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      await AsyncStorage.setItem('@tubig_device_id', id);
    }
    safeSetState(() => setDeviceId(id));
    return id;
  };

  const syncToBackend = async (overrides = {}) => {
    try {
      const id = deviceId || (await getOrCreateDeviceId());
      const todayKey = getLocalDateKey();
      const effectiveCustom = overrides.isCustomGoalActive ?? isCustomGoalActive;
      const effectiveWeatherIntake = overrides.weatherIntake ?? weatherIntake;
      const effectiveCustomIntake = overrides.customIntake ?? customIntake;
      const activeModeIntake = effectiveCustom ? effectiveCustomIntake : effectiveWeatherIntake;
      const payload = {
        activeDateKey: overrides.activeDateKey ?? todayKey,
        dailyGoal: overrides.dailyGoal ?? dailyGoal,
        isCustomGoalActive: effectiveCustom,
        dailyIntake: overrides.dailyIntake ?? activeModeIntake,
        weatherIntake: effectiveWeatherIntake,
        customIntake: effectiveCustomIntake,
        vibrationIntervalSeconds: 60,
        remindersEnabled: overrides.remindersEnabled ?? remindersEnabled,
        themeMode: overrides.themeMode ?? themeMode,
        history: overrides.history ?? history,
        goalChecklist: overrides.goalChecklist ?? goalChecklist,
      };
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timeoutId = controller ? setTimeout(() => controller.abort(), 3500) : null;
      const res = await fetch(`${API_BASE_URL}/hydration/${encodeURIComponent(id)}/sync`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (timeoutId) clearTimeout(timeoutId);
      if (res.ok) {
        safeSetState(() => setCloudStatus('Cloud Synced'));
      } else {
        safeSetState(() => setCloudStatus('Offline (Saved Locally)'));
      }
    } catch (e) {
      safeSetState(() => setCloudStatus('Offline (Saved Locally)'));
    }
  };

  const openConfirmModal = (title, message, onConfirm) => {
    setConfirmDialog({
      visible: true,
      title,
      message,
      onConfirm,
    });
  };

  const closeConfirmModal = () => {
    setConfirmDialog({
      visible: false,
      title: '',
      message: '',
      onConfirm: null,
    });
  };

  const exitHistorySelectionMode = () => {
    setIsHistorySelectionMode(false);
    setSelectedHistoryIds([]);
  };

  useEffect(() => {
    if (dailyScreen !== 'History' && isHistorySelectionMode) {
      exitHistorySelectionMode();
    }
  }, [dailyScreen]);

  useEffect(() => {
    const backAction = () => {
      if (confirmDialog.visible) {
        closeConfirmModal();
        return true;
      }
      if (modalType) {
        setModalType(null);
        return true;
      }
      if (dailyScreen === 'History' && isHistorySelectionMode) {
        exitHistorySelectionMode();
        return true;
      }
      if (dailyScreen !== 'Home') {
        if (dailyScreen === 'About' || dailyScreen === 'HelpCenter') {
          setDailyScreen('Settings');
        } else {
          setDailyScreen('Home');
        }
        return true;
      }
      return false;
    };
    const backHandler = BackHandler.addEventListener('hardwareBackPress', backAction);
    return () => backHandler.remove();
  }, [dailyScreen, modalType, confirmDialog.visible, isHistorySelectionMode]);

  useEffect(() => {
    isMountedRef.current = true;
    const initApp = async () => {
      try {
        await detectDeviceMutedState();
        await setupNotificationChannelAndPermissions();
        await loadSavedDataAndCheckDate();
        await checkWeatherAndSetupHeatAlert();
      } catch (e) {
        console.log('Init sequence error:', e);
      } finally {
        safeSetState(() => setIsAppReady(true));
      }
    };
    initApp();

    let notifReceivedSub = null;
    try {
      if (Notifications?.addNotificationReceivedListener) {
        notifReceivedSub = Notifications.addNotificationReceivedListener(() => {
          if (shouldAlarmRunRef.current) {
            triggerExclusiveAlertBurst();
          }
        });
      }
    } catch (e) {}

    const appStateSub = AppState.addEventListener('change', async (nextState) => {
      if (nextState === 'active') {
        const prevMuted = isDeviceMutedRef.current;
        const currMuted = await detectDeviceMutedState();
        // If mute state changed while burst is active, switch immediately between sound-only and vibrate-only
        if (prevMuted !== currMuted && vibrationEndsAtRef.current > Date.now() && shouldAlarmRunRef.current) {
          await triggerExclusiveAlertBurst();
        }
        evaluateAlarmClockTick();
      }
    });

    return () => {
      isMountedRef.current = false;
      notifReceivedSub?.remove?.();
      appStateSub.remove();
      clearAllTimers();
    };
  }, []);

  useEffect(() => {
    const dayWatcher = setInterval(async () => {
      const latestKey = getLocalDateKey();
      if (latestKey !== activeDateKey) {
        initialOsAlarmScheduledRef.current = false;
        setActiveDateKey(latestKey);
        setWeatherIntake(0);
        setCustomIntake(0);
        setIsCustomGoalActive(false);
        setSnoozeUntil(null);
        setSnoozeMinutesApplied(0);
        setRemainingSnoozeSec(0);
        stopVibrationEngine();
        await cancelScheduledAlarmNotification();
        await AsyncStorage.setItem('@weather_intake', '0');
        await AsyncStorage.setItem('@custom_intake', '0');
        await AsyncStorage.setItem('@daily_intake', '0');
        await AsyncStorage.setItem('@last_saved_date_key', latestKey);
        await AsyncStorage.removeItem('@custom_goal_date_key');
        await AsyncStorage.removeItem('@snooze_until');
        await syncToBackend({
          activeDateKey: latestKey,
          dailyIntake: 0,
          weatherIntake: 0,
          customIntake: 0,
          isCustomGoalActive: false,
        });
        await checkWeatherAndSetupHeatAlert();
      }
    }, 30000);
    return () => clearInterval(dayWatcher);
  }, [activeDateKey]);

  useEffect(() => {
    if (!snoozeUntil) {
      setRemainingSnoozeSec(0);
      return;
    }
    const updateRemaining = () => {
      const diffSec = Math.max(0, Math.ceil((snoozeUntil - Date.now()) / 1000));
      setRemainingSnoozeSec(diffSec);
      if (diffSec <= 0) {
        setSnoozeUntil(null);
        setSnoozeMinutesApplied(0);
        AsyncStorage.removeItem('@snooze_until').catch(() => {});
      }
    };
    updateRemaining();
    const ticker = setInterval(updateRemaining, 1000);
    return () => clearInterval(ticker);
  }, [snoozeUntil]);

  const activeIntake = isCustomGoalActive ? customIntake : weatherIntake;
  const activeTotalGoal = isCustomGoalActive
    ? goalChecklist
        .filter((item) => item.targetDate === activeDateKey)
        .reduce((sum, item) => sum + Number(item.targetMl || 0), 0) || dailyGoal
    : recommendedGoalMl;

  useEffect(() => {
    if (!isAppReady) return;
    const isGoalReached = activeIntake >= activeTotalGoal;
    const isSnoozed = snoozeUntil !== null && Date.now() < snoozeUntil;
    const active = Boolean(remindersEnabled && !isGoalReached && !isSnoozed);
    shouldAlarmRunRef.current = active;
    if (!active) {
      stopVibrationEngine();
      if (!remindersEnabled || isGoalReached) {
        initialOsAlarmScheduledRef.current = false;
        cancelScheduledAlarmNotification();
      }
      return;
    }
    ensureAlarmWatcherStarted();
    if (!initialOsAlarmScheduledRef.current) {
      initialOsAlarmScheduledRef.current = true;
      scheduleBackgroundAlarmBatch(Date.now() + ALARM_REPEAT_GAP_MS);
    }
    if (nextVibrationAtRef.current === 0 && vibrationEndsAtRef.current === 0) {
      beginExactOneMinuteBurst();
    }
  }, [isAppReady, remindersEnabled, activeIntake, activeTotalGoal, snoozeUntil]);

  const stopVibrationEngine = () => {
    if (stopVibrationTimeoutRef.current) {
      clearTimeout(stopVibrationTimeoutRef.current);
      stopVibrationTimeoutRef.current = null;
    }
    vibrationEndsAtRef.current = 0;
    nextVibrationAtRef.current = 0;
    try {
      Vibration.cancel();
    } catch (e) {}
    stopAlarmSound();
  };

  const clearAllTimers = () => {
    if (watcherIntervalRef.current) {
      clearInterval(watcherIntervalRef.current);
      watcherIntervalRef.current = null;
    }
    if (snoozeTimeoutRef.current) {
      clearTimeout(snoozeTimeoutRef.current);
      snoozeTimeoutRef.current = null;
    }
    stopVibrationEngine();
  };

  const beginExactOneMinuteBurst = () => {
    if (!shouldAlarmRunRef.current) return;
    if (stopVibrationTimeoutRef.current) {
      clearTimeout(stopVibrationTimeoutRef.current);
      stopVibrationTimeoutRef.current = null;
    }
    const now = Date.now();
    vibrationEndsAtRef.current = now + ALARM_VIBRATION_DURATION_MS;
    nextVibrationAtRef.current = vibrationEndsAtRef.current + ALARM_REPEAT_GAP_MS;
    scheduleBackgroundAlarmBatch(nextVibrationAtRef.current);

    // Run Sound ONLY (if unmuted) OR Vibration ONLY (if muted)
    triggerExclusiveAlertBurst();

    stopVibrationTimeoutRef.current = setTimeout(() => {
      try {
        Vibration.cancel();
      } catch (e) {}
      stopAlarmSound();
      vibrationEndsAtRef.current = 0;
      stopVibrationTimeoutRef.current = null;
    }, ALARM_VIBRATION_DURATION_MS);
  };

  const evaluateAlarmClockTick = () => {
    const now = Date.now();
    if (!shouldAlarmRunRef.current) {
      if (vibrationEndsAtRef.current > 0) {
        try {
          Vibration.cancel();
        } catch (e) {}
        stopAlarmSound();
        vibrationEndsAtRef.current = 0;
      }
      return;
    }
    if (vibrationEndsAtRef.current > 0 && now >= vibrationEndsAtRef.current) {
      try {
        Vibration.cancel();
      } catch (e) {}
      stopAlarmSound();
      vibrationEndsAtRef.current = 0;
      if (stopVibrationTimeoutRef.current) {
        clearTimeout(stopVibrationTimeoutRef.current);
        stopVibrationTimeoutRef.current = null;
      }
    }
    if (
      vibrationEndsAtRef.current === 0 &&
      nextVibrationAtRef.current > 0 &&
      now >= nextVibrationAtRef.current
    ) {
      beginExactOneMinuteBurst();
    }
  };

  const ensureAlarmWatcherStarted = () => {
    if (watcherIntervalRef.current) return;
    watcherIntervalRef.current = setInterval(evaluateAlarmClockTick, 500);
  };

  const syncChecklistWithIntake = async (list, currentCustomIntakeMl, dailyDateKey) => {
    const safeList = Array.isArray(list) ? list : [];
    let remainingPoolMl = Math.max(0, Number(currentCustomIntakeMl || 0));
    const todaySorted = safeList
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => item.targetDate === dailyDateKey)
      .sort(
        (a, b) =>
          Number(a.item.createdAt || a.item.id || 0) -
          Number(b.item.createdAt || b.item.id || 0)
      );
    const statusByIndex = {};
    for (const { item, idx } of todaySorted) {
      const targetMlNum = Number(item.targetMl || 0);
      if (targetMlNum > 0 && remainingPoolMl >= targetMlNum) {
        statusByIndex[idx] = 'Drank';
        remainingPoolMl -= targetMlNum;
      } else {
        statusByIndex[idx] = 'Not Yet';
      }
    }
    const updated = safeList.map((item, idx) => {
      if (item.targetDate === dailyDateKey) {
        return { ...item, status: statusByIndex[idx] || 'Not Yet' };
      }
      return { ...item, status: item.status === 'Drank' ? 'Drank' : 'Not Yet' };
    });
    safeSetState(() => setGoalChecklist(updated));
    await AsyncStorage.setItem('@goal_checklist', JSON.stringify(updated)).catch(() => {});
    return updated;
  };

  const loadSavedDataAndCheckDate = async () => {
    try {
      const id = await getOrCreateDeviceId();
      const todayKey = getLocalDateKey();
      safeSetState(() => setActiveDateKey(todayKey));

      let cloudRecord = null;
      try {
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timeoutId = controller ? setTimeout(() => controller.abort(), 3000) : null;
        const res = await fetch(`${API_BASE_URL}/hydration/${encodeURIComponent(id)}`, {
          ...(controller ? { signal: controller.signal } : {}),
        });
        if (timeoutId) clearTimeout(timeoutId);
        if (res.ok) {
          cloudRecord = await res.json();
          safeSetState(() => setCloudStatus('Cloud Synced'));
        }
      } catch (err) {
        safeSetState(() => setCloudStatus('Offline (Saved Locally)'));
      }

      if (cloudRecord && typeof cloudRecord === 'object') {
        const parsedGoal = Number(cloudRecord.dailyGoal) || 2000;
        const parsedHistory = Array.isArray(cloudRecord.history) ? cloudRecord.history : [];
        const parsedChecklist = Array.isArray(cloudRecord.goalChecklist)
          ? cloudRecord.goalChecklist
          : [];
        const isSameDay = cloudRecord.activeDateKey === todayKey;
        const savedWIntake = isSameDay
          ? Number(
              cloudRecord.weatherIntake ??
                (!cloudRecord.isCustomGoalActive ? cloudRecord.dailyIntake : 0)
            ) || 0
          : 0;
        const savedCIntake = isSameDay
          ? Number(
              cloudRecord.customIntake ??
                (cloudRecord.isCustomGoalActive ? cloudRecord.dailyIntake : 0)
            ) || 0
          : 0;
        const theme = cloudRecord.themeMode === 'ocean' ? 'ocean' : 'aqua';
        const remEnabled =
          typeof cloudRecord.remindersEnabled === 'boolean'
            ? cloudRecord.remindersEnabled
            : true;
        const customActive = isSameDay ? Boolean(cloudRecord.isCustomGoalActive) : false;

        safeSetState(() => {
          setDailyGoal(parsedGoal);
          setHistory(parsedHistory);
          setWeatherIntake(savedWIntake);
          setCustomIntake(savedCIntake);
          setThemeMode(theme);
          setRemindersEnabled(remEnabled);
          setIsCustomGoalActive(customActive);
        });

        await AsyncStorage.setItem('@daily_goal', String(parsedGoal));
        await AsyncStorage.setItem('@water_history', JSON.stringify(parsedHistory));
        await AsyncStorage.setItem('@weather_intake', String(savedWIntake));
        await AsyncStorage.setItem('@custom_intake', String(savedCIntake));
        await AsyncStorage.setItem('@daily_intake', String(customActive ? savedCIntake : savedWIntake));
        await AsyncStorage.setItem('@last_saved_date_key', todayKey);
        await AsyncStorage.setItem('@theme_mode', theme);
        await syncChecklistWithIntake(parsedChecklist, savedCIntake, todayKey);
        return;
      }

      const savedGoal = await AsyncStorage.getItem('@daily_goal');
      const savedHistory = await AsyncStorage.getItem('@water_history');
      const savedTheme = await AsyncStorage.getItem('@theme_mode');
      const savedChecklist = await AsyncStorage.getItem('@goal_checklist');
      const lastSavedDateKey = await AsyncStorage.getItem('@last_saved_date_key');
      const savedCustomGoalKey = await AsyncStorage.getItem('@custom_goal_date_key');
      const savedSnoozeUntil = await AsyncStorage.getItem('@snooze_until');

      let parsedGoal = 2000;
      if (savedGoal) {
        parsedGoal = parseInt(savedGoal, 10) || 2000;
        safeSetState(() => setDailyGoal(parsedGoal));
      }
      if (savedHistory) {
        try {
          const parsedH = JSON.parse(savedHistory);
          if (Array.isArray(parsedH)) safeSetState(() => setHistory(parsedH));
        } catch (e) {}
      }
      if (savedTheme === 'aqua' || savedTheme === 'ocean') {
        safeSetState(() => setThemeMode(savedTheme));
      }

      let activeWIntake = 0;
      let activeCIntake = 0;
      if (lastSavedDateKey !== todayKey) {
        safeSetState(() => {
          setWeatherIntake(0);
          setCustomIntake(0);
        });
        await AsyncStorage.setItem('@weather_intake', '0');
        await AsyncStorage.setItem('@custom_intake', '0');
        await AsyncStorage.setItem('@daily_intake', '0');
        await AsyncStorage.setItem('@last_saved_date_key', todayKey);
        await AsyncStorage.removeItem('@custom_goal_date_key');
      } else {
        const rawW = await AsyncStorage.getItem('@weather_intake');
        const rawC = await AsyncStorage.getItem('@custom_intake');
        const rawLegacy = await AsyncStorage.getItem('@daily_intake');
        const isCustomToday = savedCustomGoalKey === todayKey;
        activeWIntake =
          rawW !== null
            ? parseInt(rawW, 10) || 0
            : !isCustomToday
            ? parseInt(rawLegacy || '0', 10) || 0
            : 0;
        activeCIntake =
          rawC !== null
            ? parseInt(rawC, 10) || 0
            : isCustomToday
            ? parseInt(rawLegacy || '0', 10) || 0
            : 0;
        safeSetState(() => {
          setWeatherIntake(activeWIntake);
          setCustomIntake(activeCIntake);
        });
      }

      let parsedList = [];
      if (savedChecklist) {
        try {
          const parsedC = JSON.parse(savedChecklist);
          if (Array.isArray(parsedC)) parsedList = parsedC;
        } catch (e) {}
      }
      const todayItems = parsedList.filter((item) => item.targetDate === todayKey);
      const isCustomToday = savedCustomGoalKey === todayKey && todayItems.length > 0;
      if (isCustomToday) {
        const totalTodayCustomMl = todayItems.reduce(
          (sum, item) => sum + Number(item.targetMl || 0),
          0
        );
        safeSetState(() => {
          setDailyGoal(totalTodayCustomMl);
          setIsCustomGoalActive(true);
        });
        await AsyncStorage.setItem('@daily_goal', String(totalTodayCustomMl));
      } else {
        safeSetState(() => setIsCustomGoalActive(false));
        await AsyncStorage.removeItem('@custom_goal_date_key');
      }

      await syncChecklistWithIntake(parsedList, activeCIntake, todayKey);

      if (savedSnoozeUntil) {
        const parsedUntil = parseInt(savedSnoozeUntil, 10);
        if (!isNaN(parsedUntil) && parsedUntil > Date.now()) {
          const minsLeft = Math.ceil((parsedUntil - Date.now()) / 60000);
          safeSetState(() => {
            setSnoozeUntil(parsedUntil);
            setSnoozeMinutesApplied(minsLeft);
          });
          const currIntake = isCustomToday ? activeCIntake : activeWIntake;
          const currGoal = isCustomToday
            ? todayItems.reduce((sum, item) => sum + Number(item.targetMl || 0), 0)
            : parsedGoal;
          if (currIntake < currGoal) {
            await scheduleBackgroundAlarmBatch(parsedUntil);
          }
        } else {
          await AsyncStorage.removeItem('@snooze_until');
        }
      }
    } catch (e) {
      console.log('Error loading data', e);
    }
  };

  const applyTemperatureHydrationRules = async (rawTemp) => {
    const temp = Math.round(Number(rawTemp) * 10) / 10;
    let targetGlasses = 8;
    let conditionText = 'Mild & Pleasant';
    let instruction = '';
    if (temp >= 38) {
      targetGlasses = 15;
      conditionText = 'Extreme Heat';
      instruction = `Extreme heat (${temp}°C): ${targetGlasses} cups (${targetGlasses * GLASS_ML} ml) is ideal today.`;
    } else if (temp >= 35) {
      targetGlasses = 13;
      conditionText = 'Very Hot';
      instruction = `Very hot (${temp}°C): ${targetGlasses} cups (${targetGlasses * GLASS_ML} ml) is recommended today.`;
    } else if (temp >= 31) {
      targetGlasses = 11;
      conditionText = 'Hot Weather';
      instruction = `Hot today (${temp}°C): ${targetGlasses} cups (${targetGlasses * GLASS_ML} ml) is right on target.`;
    } else if (temp >= 27) {
      targetGlasses = 9;
      conditionText = 'Warm Weather';
      instruction = `Warm today (${temp}°C): ${targetGlasses} cups (${targetGlasses * GLASS_ML} ml) is a great fit today.`;
    } else if (temp >= 20) {
      targetGlasses = 8;
      conditionText = 'Mild & Pleasant';
      instruction = `Pleasant weather (${temp}°C): ${targetGlasses} cups (${targetGlasses * GLASS_ML} ml) is recommended.`;
    } else {
      targetGlasses = 7;
      conditionText = 'Cool Weather';
      instruction = `Cool weather (${temp}°C): ${targetGlasses} cups (${targetGlasses * GLASS_ML} ml) is plenty today.`;
    }

    const targetMl = targetGlasses * GLASS_ML;
    safeSetState(() => {
      setTemperature(temp);
      setWeatherConditionLabel(conditionText);
      setRecommendedGlasses(targetGlasses);
      setRecommendedGoalMl(targetMl);
      setHydrationGuidelineText(instruction);
    });

    const hasCustomGoalToday = await AsyncStorage.getItem('@custom_goal_date_key');
    if (hasCustomGoalToday !== getLocalDateKey()) {
      safeSetState(() => {
        setIsCustomGoalActive(false);
        setDailyGoal(targetMl);
      });
      await AsyncStorage.setItem('@daily_goal', targetMl.toString());
    } else {
      safeSetState(() => setIsCustomGoalActive(true));
    }
  };

  const checkWeatherAndSetupHeatAlert = async () => {
    try {
      if (!Location?.requestForegroundPermissionsAsync) {
        await applyTemperatureHydrationRules(25);
        return;
      }
      const perm = await Location.requestForegroundPermissionsAsync().catch(() => null);
      if (!perm || perm.status !== 'granted') {
        await applyTemperatureHydrationRules(25);
        return;
      }
      let location = null;
      if (typeof Location.getLastKnownPositionAsync === 'function') {
        location = await Location.getLastKnownPositionAsync({}).catch(() => null);
      }
      if (!location && typeof Location.getCurrentPositionAsync === 'function') {
        location = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy?.Balanced ?? 3,
        }).catch(() => null);
      }
      if (!location?.coords) {
        await applyTemperatureHydrationRules(25);
        return;
      }
      const { latitude, longitude } = location.coords;
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature&timezone=auto&_=${Date.now()}`;
      const response = await fetch(url);
      if (!response.ok) {
        await applyTemperatureHydrationRules(25);
        return;
      }
      const data = await response.json();
      if (data && data.current && typeof data.current.temperature_2m === 'number') {
        await applyTemperatureHydrationRules(data.current.temperature_2m);
      } else {
        await applyTemperatureHydrationRules(25);
      }
    } catch (error) {
      console.log('Weather Check Error:', error);
      await applyTemperatureHydrationRules(25);
    }
  };

  const applyDrinkSnooze = async (amountMl, nextTotalIntake, currentGoalMl) => {
    const addedMins = Math.round((amountMl / GLASS_ML) * SNOOZE_MINUTES_PER_GLASS);
    if (addedMins < 1) return { addedMins: 0, totalMins: 0 };
    const addedMs = addedMins * 60 * 1000;
    const now = Date.now();
    const baseUntil = snoozeUntil !== null && snoozeUntil > now ? snoozeUntil : now;
    const targetUntil = baseUntil + addedMs;
    const totalRemainingMs = targetUntil - now;
    const totalMins = Math.ceil(totalRemainingMs / 60000);
    stopVibrationEngine();
    setSnoozeUntil(targetUntil);
    setSnoozeMinutesApplied(totalMins);
    setRemainingSnoozeSec(Math.ceil(totalRemainingMs / 1000));
    await AsyncStorage.setItem('@snooze_until', targetUntil.toString());
    if (remindersEnabled && nextTotalIntake < currentGoalMl) {
      await scheduleBackgroundAlarmBatch(targetUntil);
    } else {
      await cancelScheduledAlarmNotification();
    }
    if (snoozeTimeoutRef.current) {
      clearTimeout(snoozeTimeoutRef.current);
    }
    snoozeTimeoutRef.current = setTimeout(async () => {
      safeSetState(() => {
        setSnoozeUntil(null);
        setSnoozeMinutesApplied(0);
      });
      await AsyncStorage.removeItem('@snooze_until').catch(() => {});
      if (shouldAlarmRunRef.current) {
        beginExactOneMinuteBurst();
      }
    }, totalRemainingMs);
    return { addedMins, totalMins };
  };

  const handleCancelSnooze = async () => {
    if (snoozeTimeoutRef.current) {
      clearTimeout(snoozeTimeoutRef.current);
      snoozeTimeoutRef.current = null;
    }
    setSnoozeUntil(null);
    setSnoozeMinutesApplied(0);
    setRemainingSnoozeSec(0);
    await AsyncStorage.removeItem('@snooze_until');
    await cancelScheduledAlarmNotification();
    if (shouldAlarmRunRef.current) {
      beginExactOneMinuteBurst();
    }
    Alert.alert(
      'Snooze Cancelled',
      isDeviceMutedRef.current
        ? '1-minute vibration alert (phone muted) every 5 minutes is active again.'
        : '1-minute sound alert (phone unmuted) every 5 minutes is active again.'
    );
  };

  const trimSnoozeForRemovedDrink = async (amountMl, nextIntakeAfterTrim, currentGoalMl) => {
    if (!snoozeUntil || snoozeUntil <= Date.now()) return 0;
    const removedMins = Math.round((amountMl / GLASS_ML) * SNOOZE_MINUTES_PER_GLASS);
    if (removedMins <= 0) return 0;
    const nextUntil = snoozeUntil - removedMins * 60 * 1000;
    if (nextUntil <= Date.now()) {
      if (snoozeTimeoutRef.current) {
        clearTimeout(snoozeTimeoutRef.current);
        snoozeTimeoutRef.current = null;
      }
      setSnoozeUntil(null);
      setSnoozeMinutesApplied(0);
      setRemainingSnoozeSec(0);
      await AsyncStorage.removeItem('@snooze_until');
      await cancelScheduledAlarmNotification();
    } else {
      setSnoozeUntil(nextUntil);
      const minsLeft = Math.ceil((nextUntil - Date.now()) / 60000);
      setSnoozeMinutesApplied(minsLeft);
      setRemainingSnoozeSec(Math.ceil((nextUntil - Date.now()) / 1000));
      await AsyncStorage.setItem('@snooze_until', nextUntil.toString());
      if (remindersEnabled && nextIntakeAfterTrim < currentGoalMl) {
        await scheduleBackgroundAlarmBatch(nextUntil);
      } else {
        await cancelScheduledAlarmNotification();
      }
    }
    return removedMins;
  };

  const handleRecordIntake = async (amount) => {
    if (activeIntake >= activeTotalGoal) {
      Alert.alert(
        isCustomGoalActive ? 'Cup Target Completed' : 'Weather Target Completed',
        isCustomGoalActive
          ? 'You have already completed your custom Cup Target for today. Add a new target in Cup Target if you need more.'
          : 'You have already completed today’s Weather Target. You can no longer add water unless you set a Custom Cup Target.'
      );
      return;
    }
    const total = activeIntake + amount;
    const todayKey = getLocalDateKey();
    const todayStr = new Date().toLocaleDateString();
    const cupsLabel = formatGlassesCount(amount);
    const nowTs = Date.now();
    const newLog = {
      id: nowTs.toString(),
      timestamp: nowTs,
      amount,
      mode: isCustomGoalActive ? 'custom' : 'weather',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      date: todayStr,
      dateKey: todayKey,
    };
    const updatedHistory = [newLog, ...history];
    stopVibrationEngine();
    let nextWIntake = weatherIntake;
    let nextCIntake = customIntake;
    if (isCustomGoalActive) {
      nextCIntake = total;
      setCustomIntake(total);
      await AsyncStorage.setItem('@custom_intake', total.toString());
    } else {
      nextWIntake = total;
      setWeatherIntake(total);
      await AsyncStorage.setItem('@weather_intake', total.toString());
    }
    setHistory(updatedHistory);
    await AsyncStorage.setItem('@daily_intake', total.toString());
    await AsyncStorage.setItem('@water_history', JSON.stringify(updatedHistory));
    await AsyncStorage.setItem('@last_saved_date_key', todayKey);
    const updatedChecklist = await syncChecklistWithIntake(goalChecklist, nextCIntake, todayKey);
    await syncToBackend({
      dailyIntake: total,
      weatherIntake: nextWIntake,
      customIntake: nextCIntake,
      history: updatedHistory,
      goalChecklist: updatedChecklist,
    });
    const { addedMins, totalMins } = await applyDrinkSnooze(amount, total, activeTotalGoal);
    const snoozeMsg =
      addedMins > 0
        ? `\n\n+${addedMins} mins added (${cupsLabel}). Total pause: ${totalMins} mins.`
        : '';
    if (total > activeTotalGoal) {
      Alert.alert(
        'Target Exceeded',
        `Your intake (${formatGlassesCount(total)} / ${total} ml) exceeded today's ${formatGlassesCount(activeTotalGoal)} (${activeTotalGoal} ml) target. Adding more water is now locked.${snoozeMsg}`
      );
    } else if (total === activeTotalGoal) {
      Alert.alert(
        'Target Completed',
        `You completed your ${formatGlassesCount(activeTotalGoal)} (${activeTotalGoal} ml) target today! Adding more water is now locked.${snoozeMsg}`
      );
    } else {
      Alert.alert('Logged', `Added ${cupsLabel} (${amount} ml).${snoozeMsg}`);
    }
    setDailyScreen('Home');
  };

  const handleLongPressHistoryItem = (id) => {
    Haptics.impactAsync?.(Haptics.ImpactFeedbackStyle.Medium)?.catch(() => {});
    const strId = String(id);
    if (!isHistorySelectionMode) {
      setIsHistorySelectionMode(true);
      setSelectedHistoryIds([strId]);
    } else {
      toggleHistorySelection(strId);
    }
  };

  const toggleHistorySelection = (id) => {
    const strId = String(id);
    setSelectedHistoryIds((prev) => {
      const exists = prev.includes(strId);
      const next = exists ? prev.filter((item) => item !== strId) : [...prev, strId];
      if (next.length === 0) {
        setIsHistorySelectionMode(false);
      }
      return next;
    });
  };

  const handleToggleSelectAllHistory = () => {
    if (selectedHistoryIds.length === history.length) {
      setSelectedHistoryIds([]);
    } else {
      setSelectedHistoryIds(history.map((item) => String(item.id)));
    }
  };

  const performDeleteSelectedHistoryItems = async () => {
    if (selectedHistoryIds.length === 0) return;
    const todayKey = getLocalDateKey();
    const selectedSet = new Set(selectedHistoryIds.map(String));
    const itemsToRemove = history.filter((item) => selectedSet.has(String(item.id)));
    const remainingHistory = history.filter((item) => !selectedSet.has(String(item.id)));
    setHistory(remainingHistory);
    await AsyncStorage.setItem('@water_history', JSON.stringify(remainingHistory));
    let nextWIntake = weatherIntake;
    let nextCIntake = customIntake;
    let updatedChecklist = goalChecklist;
    let trimmedMins = 0;
    if (remainingHistory.length === 0) {
      nextWIntake = 0;
      nextCIntake = 0;
      setWeatherIntake(0);
      setCustomIntake(0);
      setSnoozeUntil(null);
      setSnoozeMinutesApplied(0);
      setRemainingSnoozeSec(0);
      stopVibrationEngine();
      await cancelScheduledAlarmNotification();
      await AsyncStorage.setItem('@weather_intake', '0');
      await AsyncStorage.setItem('@custom_intake', '0');
      await AsyncStorage.setItem('@daily_intake', '0');
      await AsyncStorage.removeItem('@snooze_until');
      updatedChecklist = await syncChecklistWithIntake(goalChecklist, 0, todayKey);
    } else {
      let removedWeatherMl = 0;
      let removedCustomMl = 0;
      for (const entry of itemsToRemove) {
        const entryDateKey = entry.dateKey || todayKey;
        if (entryDateKey === todayKey) {
          const amt = Number(entry.amount || 0);
          if (entry.mode === 'custom') {
            removedCustomMl += amt;
          } else if (entry.mode === 'weather') {
            removedWeatherMl += amt;
          } else {
            if (isCustomGoalActive) removedCustomMl += amt;
            else removedWeatherMl += amt;
          }
        }
      }
      if (removedWeatherMl > 0) {
        nextWIntake = Math.max(0, weatherIntake - removedWeatherMl);
        setWeatherIntake(nextWIntake);
        await AsyncStorage.setItem('@weather_intake', String(nextWIntake));
      }
      if (removedCustomMl > 0) {
        nextCIntake = Math.max(0, customIntake - removedCustomMl);
        setCustomIntake(nextCIntake);
        await AsyncStorage.setItem('@custom_intake', String(nextCIntake));
        updatedChecklist = await syncChecklistWithIntake(goalChecklist, nextCIntake, todayKey);
      }
      const activeRemovedMl = isCustomGoalActive ? removedCustomMl : removedWeatherMl;
      const nextActiveIntake = isCustomGoalActive ? nextCIntake : nextWIntake;
      await AsyncStorage.setItem('@daily_intake', String(nextActiveIntake));
      if (activeRemovedMl > 0) {
        trimmedMins = await trimSnoozeForRemovedDrink(activeRemovedMl, nextActiveIntake, activeTotalGoal);
      }
    }
    const nextActive = isCustomGoalActive ? nextCIntake : nextWIntake;
    await syncToBackend({
      dailyIntake: nextActive,
      weatherIntake: nextWIntake,
      customIntake: nextCIntake,
      history: remainingHistory,
      goalChecklist: updatedChecklist,
    });
    exitHistorySelectionMode();
    if (trimmedMins > 0) {
      Alert.alert(
        'Records Deleted',
        `Removed selected entries and trimmed ${trimmedMins}m from your snooze timer.`
      );
    }
  };

  const handleDeleteSelectedHistory = () => {
    const count = selectedHistoryIds.length;
    if (count === 0) return;
    const isAll = count === history.length;
    openConfirmModal(
      isAll ? 'Delete All History' : `Delete ${count} Record${count > 1 ? 's' : ''}`,
      isAll
        ? 'Delete all recorded water entries? This will also reset today’s logged intake to 0 ml.'
        : `Are you sure you want to delete ${count} selected water record${count > 1 ? 's' : ''}?`,
      performDeleteSelectedHistoryItems
    );
  };

  const handleSaveGoal = async (newGoalMl) => {
    try {
      const todayKey = getLocalDateKey();
      const nowTs = Date.now();
      await AsyncStorage.setItem('@last_saved_date_key', todayKey);
      await AsyncStorage.setItem('@custom_goal_date_key', todayKey);
      const cupsText = formatGlassesCount(newGoalMl);
      const newChecklistItem = {
        id: nowTs.toString(),
        label: `Drink ${cupsText} (${newGoalMl} ml)`,
        targetMl: newGoalMl,
        targetDate: todayKey,
        createdAt: nowTs,
        status: 'Not Yet',
      };
      const rawUpdatedChecklist = [newChecklistItem, ...goalChecklist];
      const updatedChecklist = await syncChecklistWithIntake(
        rawUpdatedChecklist,
        customIntake,
        todayKey
      );
      const totalTodayCustomMl = updatedChecklist
        .filter((item) => item.targetDate === todayKey)
        .reduce((sum, item) => sum + Number(item.targetMl || 0), 0);
      setIsCustomGoalActive(true);
      setDailyGoal(totalTodayCustomMl);
      await AsyncStorage.setItem('@daily_goal', totalTodayCustomMl.toString());
      await AsyncStorage.setItem('@daily_intake', customIntake.toString());
      await syncToBackend({
        dailyGoal: totalTodayCustomMl,
        dailyIntake: customIntake,
        isCustomGoalActive: true,
        goalChecklist: updatedChecklist,
      });
      const savedItem = updatedChecklist.find((item) => item.id === newChecklistItem.id);
      const isDrankNow = savedItem && savedItem.status === 'Drank';
      Alert.alert(
        'Target Saved',
        isDrankNow
          ? `Added ${cupsText} (${newGoalMl} ml) target — marked Drank from your existing logged cups.`
          : `Added ${cupsText} (${newGoalMl} ml) target for ${formatDisplayDate(todayKey)} — marked Not Yet until you drink for this target.`
      );
    } catch (e) {
      console.log(e);
    }
  };

  const handleUseWeatherRecommendedGoal = async () => {
    try {
      await AsyncStorage.removeItem('@custom_goal_date_key');
      setIsCustomGoalActive(false);
      setDailyGoal(recommendedGoalMl);
      await AsyncStorage.setItem('@daily_goal', String(recommendedGoalMl));
      await AsyncStorage.setItem('@daily_intake', String(weatherIntake));
      await syncToBackend({
        dailyGoal: recommendedGoalMl,
        dailyIntake: weatherIntake,
        isCustomGoalActive: false,
      });
      const isWeatherDone = weatherIntake >= recommendedGoalMl;
      Alert.alert(
        'Weather Target Active',
        isWeatherDone
          ? `Switched to Weather Target (${recommendedGlasses} cups / ${recommendedGoalMl} ml). You already completed this target (${formatGlassesCount(weatherIntake)} / ${weatherIntake} ml), so adding water is locked.`
          : `Switched to Weather Target: ${recommendedGlasses} cups (${recommendedGoalMl} ml). Current progress: ${formatGlassesCount(weatherIntake)} (${weatherIntake} ml).`
      );
    } catch (e) {
      console.log(e);
    }
  };

  const handleUseCupTargetMode = async () => {
    try {
      const todayKey = getLocalDateKey();
      const todayItems = goalChecklist.filter((item) => item.targetDate === todayKey);
      if (todayItems.length === 0) {
        Alert.alert(
          'No Cup Target Today',
          'You have no saved Cup Target for today yet. Add a target below first.'
        );
        return;
      }
      const totalTodayCustomMl = todayItems.reduce(
        (sum, item) => sum + Number(item.targetMl || 0),
        0
      );
      await AsyncStorage.setItem('@custom_goal_date_key', todayKey);
      setIsCustomGoalActive(true);
      setDailyGoal(totalTodayCustomMl);
      await AsyncStorage.setItem('@daily_goal', String(totalTodayCustomMl));
      await AsyncStorage.setItem('@daily_intake', String(customIntake));
      await syncToBackend({
        dailyGoal: totalTodayCustomMl,
        dailyIntake: customIntake,
        isCustomGoalActive: true,
      });
      Alert.alert(
        'Cup Target Active',
        `Switched back to Cup Target (${formatGlassesCount(totalTodayCustomMl)} / ${totalTodayCustomMl} ml). Dashboard Cups Drunk restored to ${formatGlassesCount(customIntake)} (${customIntake} ml).`
      );
    } catch (e) {
      console.log(e);
    }
  };

  const performDeleteChecklistItem = async (id) => {
    try {
      const todayKey = getLocalDateKey();
      const filtered = goalChecklist.filter((item) => String(item.id) !== String(id));
      const updated = await syncChecklistWithIntake(filtered, customIntake, todayKey);
      const remainingTodayItems = updated.filter((item) => item.targetDate === todayKey);
      let nextGoal = recommendedGoalMl;
      let nextCustom = false;
      if (remainingTodayItems.length > 0 && isCustomGoalActive) {
        nextGoal = remainingTodayItems.reduce(
          (sum, item) => sum + Number(item.targetMl || 0),
          0
        );
        nextCustom = true;
        setIsCustomGoalActive(true);
        setDailyGoal(nextGoal);
        await AsyncStorage.setItem('@daily_goal', String(nextGoal));
        await AsyncStorage.setItem('@custom_goal_date_key', todayKey);
      } else {
        await AsyncStorage.removeItem('@custom_goal_date_key');
        setIsCustomGoalActive(false);
        setDailyGoal(recommendedGoalMl);
        await AsyncStorage.setItem('@daily_goal', String(recommendedGoalMl));
      }
      const nextActiveIntake = nextCustom ? customIntake : weatherIntake;
      await AsyncStorage.setItem('@daily_intake', String(nextActiveIntake));
      await syncToBackend({
        dailyGoal: nextGoal,
        dailyIntake: nextActiveIntake,
        isCustomGoalActive: nextCustom,
        goalChecklist: updated,
      });
    } catch (e) {
      console.log('Error deleting checklist item:', e);
    }
  };

  const handleDeleteChecklistItem = (id) => {
    openConfirmModal(
      'Delete Target',
      'Are you sure you want to remove this target item?',
      () => performDeleteChecklistItem(id)
    );
  };

  const handleResetTodayIntake = () => {
    openConfirmModal(
      "Reset Today's Cups",
      'Reset today’s logged cups and active snooze timer back to 0?',
      async () => {
        const todayKey = getLocalDateKey();
        initialOsAlarmScheduledRef.current = false;
        setWeatherIntake(0);
        setCustomIntake(0);
        setSnoozeUntil(null);
        setSnoozeMinutesApplied(0);
        setRemainingSnoozeSec(0);
        stopVibrationEngine();
        await cancelScheduledAlarmNotification();
        await AsyncStorage.setItem('@weather_intake', '0');
        await AsyncStorage.setItem('@custom_intake', '0');
        await AsyncStorage.setItem('@daily_intake', '0');
        await AsyncStorage.removeItem('@snooze_until');
        const updatedChecklist = await syncChecklistWithIntake(goalChecklist, 0, todayKey);
        await syncToBackend({
          dailyIntake: 0,
          weatherIntake: 0,
          customIntake: 0,
          goalChecklist: updatedChecklist,
        });
      }
    );
  };

  const toggleTheme = async (mode) => {
    setThemeMode(mode);
    await AsyncStorage.setItem('@theme_mode', mode);
    await syncToBackend({ themeMode: mode });
  };

  const formatCountdown = (totalSec) => {
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    if (hrs > 0) {
      return `${hrs}h ${mins}m ${secs < 10 ? '0' : ''}${secs}s`;
    }
    return `${mins}m ${secs < 10 ? '0' : ''}${secs}s`;
  };

  const todayKey = getLocalDateKey();
  const totalGlassesGoal = Math.max(1, Math.ceil(activeTotalGoal / GLASS_ML));
  const dailyGlasses = Math.floor(activeIntake / GLASS_ML);
  const progressPercent =
    activeTotalGoal > 0 ? Math.min(Math.round((activeIntake / activeTotalGoal) * 100), 100) : 0;
  const isGoalComplete = activeIntake >= activeTotalGoal;
  const isOverHydrated = activeIntake > activeTotalGoal;
  const isSnoozedNow = snoozeUntil !== null && remainingSnoozeSec > 0;
  const isOcean = themeMode === 'ocean';
  const dailyBg = isOcean ? '#072227' : '#EAF8FC';
  const cardBg = isOcean ? '#0E343B' : '#FFFFFF';
  const surfaceSoftBg = isOcean ? '#09282E' : '#DDF3FA';
  const textColor = isOcean ? '#F0FDFA' : '#083344';
  const subTextColor = isOcean ? '#86C5CF' : '#3B6E80';
  const borderColor = isOcean ? '#1B525C' : '#BAE6FD';
  const navBg = isOcean ? '#09282E' : '#FFFFFF';

  const getBottomMotivationAndAlert = () => {
    if (activeIntake > activeTotalGoal) {
      const extraMl = activeIntake - activeTotalGoal;
      return {
        badge: 'TARGET EXCEEDED',
        title: 'Target completed & exceeded',
        message: `You are ${formatGlassesCount(extraMl)} (${extraMl} ml) past today's ${isCustomGoalActive ? 'Cup Target' : 'Weather Target'}. Adding more water is locked.`,
        accentColor: '#D97706',
        bgTint: isOcean ? '#3B2308' : '#FFFBEB',
        borderTint: '#F59E0B',
        actionLabel: null,
        onAction: null,
      };
    }
    if (activeIntake >= activeTotalGoal) {
      return {
        badge: 'GOAL COMPLETE • LOCKED',
        title: isCustomGoalActive
          ? "You've completed today's Cup Target!"
          : "You've completed today's Weather Target!",
        message: isCustomGoalActive
          ? 'Great job! All your Cup Targets for today are marked Drank. Add a new target in Cup Target if you wish to log more.'
          : 'Great job hitting your Weather Target! Adding more water is now locked unless you switch to or add a Custom Cup Target.',
        accentColor: '#059669',
        bgTint: isOcean ? '#093830' : '#ECFDF5',
        borderTint: '#10B981',
        actionLabel: null,
        onAction: null,
      };
    }
    if (activeIntake <= 0) {
      return {
        badge: 'HYDRATION ALERT',
        title: 'No cups logged yet today',
        message:
          "You haven't logged any water yet in this target mode. Log 1 cup (250 ml) to stay cool and get your hydration progress started.",
        accentColor: '#DC2626',
        bgTint: isOcean ? '#3B1219' : '#FEF2F2',
        borderTint: '#F87171',
        actionLabel: null,
        onAction: null,
      };
    }
    if (dailyGlasses >= 3) {
      return {
        badge: 'MOTIVATION • 3+ CUPS',
        title: `Awesome! You've had ${dailyGlasses} cups`,
        message:
          'Strong hydration momentum! Keeping up this steady pace helps you stay refreshed, focused, and closer to your daily goal.',
        accentColor: '#0D9488',
        bgTint: isOcean ? '#0B3538' : '#F0FDFA',
        borderTint: '#2DD4BF',
        actionLabel: null,
        onAction: null,
      };
    }
    if (dailyGlasses >= 2) {
      return {
        badge: 'MOTIVATION • 2 CUPS',
        title: "Nice! You've reached 2 cups",
        message:
          "Great start—your hydration habit is building up! Just 1 more cup will bring you to 3 cups for the day.",
        accentColor: '#0284C7',
        bgTint: isOcean ? '#0B2D3D' : '#F0F9FF',
        borderTint: '#38BDF8',
        actionLabel: null,
        onAction: null,
      };
    }
    return {
      badge: 'KEEP GOING',
      title: `You've had ${formatGlassesCount(activeIntake)} so far`,
      message:
        'You have a solid start! Add 1 to 2 more cups to keep your energy and hydration on track today.',
      accentColor: '#0284C7',
      bgTint: isOcean ? '#0B2D3D' : '#F0F9FF',
      borderTint: '#7DD3FC',
      actionLabel: null,
      onAction: null,
    };
  };

  const bottomStatus = getBottomMotivationAndAlert();

  const renderUnitSelector = (selectedUnit, onSelectUnit) => (
    <View style={[styles.unitToggleContainer, { backgroundColor: surfaceSoftBg, borderColor }]}>
      <TouchableOpacity
        activeOpacity={0.85}
        style={[
          styles.unitToggleBtn,
          selectedUnit === 'cups' && { backgroundColor: '#0284C7' },
        ]}
        onPress={() => onSelectUnit('cups')}
      >
        <Text
          style={[
            styles.unitToggleText,
            { color: selectedUnit === 'cups' ? '#FFFFFF' : textColor },
          ]}
        >
          Cups (1 cup = 250 ml)
        </Text>
      </TouchableOpacity>
      <TouchableOpacity
        activeOpacity={0.85}
        style={[
          styles.unitToggleBtn,
          selectedUnit === 'ml' && { backgroundColor: '#0284C7' },
        ]}
        onPress={() => onSelectUnit('ml')}
      >
        <Text
          style={[
            styles.unitToggleText,
            { color: selectedUnit === 'ml' ? '#FFFFFF' : textColor },
          ]}
        >
          ml (Milliliters)
        </Text>
      </TouchableOpacity>
    </View>
  );

  const renderHome = () => (
    <ScrollView
      style={styles.flexScroll}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={true}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.headerContainer}>
        <View style={styles.brandRow}>
          <View style={{ marginRight: 8 }}>
            <DropletIcon color="#0284C7" size={22} />
          </View>
          <Text style={[styles.appTitle, { color: textColor }]}>TUBIG TIME</Text>
        </View>
      </View>
      <View
        style={[
          styles.weatherCard,
          isOverHydrated
            ? styles.weatherCardSunHot
            : isGoalComplete
            ? styles.weatherCardDone
            : temperature !== null && temperature >= 31
            ? styles.weatherCardSunHot
            : temperature !== null && temperature >= 27
            ? styles.weatherCardWarm
            : styles.weatherCardCoolFresh,
        ]}
      >
        <View style={styles.weatherTopRow}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <Text style={styles.weatherEyebrow}>DAILY WEATHER</Text>
            <Text style={styles.weatherHeading}>{weatherConditionLabel}</Text>
          </View>
          <View style={styles.tempBubble}>
            <Text style={styles.tempBubbleVal}>
              {temperature !== null ? `${temperature}°C` : '--°C'}
            </Text>
          </View>
        </View>
        <Text style={styles.weatherBodyCopy}>
          {isGoalComplete
            ? isCustomGoalActive
              ? 'All custom cup targets completed for today!'
              : 'Weather hydration target completed for today!'
            : hydrationGuidelineText}
        </Text>
        <TouchableOpacity
          activeOpacity={0.85}
          style={styles.exactGlassBanner}
          onPress={() => setDailyScreen('SetGoal')}
        >
          <View style={{ marginRight: 8 }}>
            <DropletIcon color="#FFFFFF" size={16} />
          </View>
          <Text style={styles.exactGlassBannerText}>
            {isGoalComplete
              ? `Completed: ${dailyGlasses} Cups (${activeIntake} ml)`
              : `Weather Advice: ${recommendedGlasses} Cups (${recommendedGoalMl} ml)`}
          </Text>
        </TouchableOpacity>
      </View>
      <View style={styles.quickCardsRow}>
        <TouchableOpacity
          activeOpacity={0.85}
          style={[
            styles.quickCardAqua,
            styles.softShadow,
            isGoalComplete && { opacity: 0.65 },
          ]}
          onPress={() => {
            if (isGoalComplete) {
              Alert.alert(
                isCustomGoalActive ? 'Cup Target Completed' : 'Weather Target Completed',
                isCustomGoalActive
                  ? 'You have completed your Cup Target for today. Add a new target in Cup Target if you want to log more.'
                  : 'You have completed your Weather Target for today. Adding more water is locked unless you set a Custom Cup Target.'
              );
            } else {
              setDailyScreen('Record');
            }
          }}
        >
          <View style={styles.cardIconCircle}>
            <PlusIcon color="#FFFFFF" size={20} />
          </View>
          <Text style={styles.quickCardTitle}>
            {isGoalComplete ? 'Target Done' : 'Drink Water'}
          </Text>
          <Text style={styles.quickCardSub}>
            {isGoalComplete ? 'Adding water locked' : '+20m pause per cup'}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          activeOpacity={0.85}
          style={[styles.quickCardTeal, styles.softShadow]}
          onPress={() => setDailyScreen('SetGoal')}
        >
          <View style={styles.cardIconCircle}>
            <SunIcon color="#FFFFFF" size={20} />
          </View>
          <Text style={styles.quickCardTitle}>Cup Target</Text>
          <Text style={styles.quickCardSub}>Target & daily checklist</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.sectionHeaderRow}>
        <Text style={[styles.sectionTitle, { color: textColor }]}>Today</Text>
        <TouchableOpacity onPress={() => setDailyScreen('History')} style={styles.historyLinkRow}>
          <Text style={styles.linkText}>History ›</Text>
        </TouchableOpacity>
      </View>
      <View style={[styles.card, { backgroundColor: cardBg, borderColor }]}>
        <View style={styles.rowBetween}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={[styles.cardTitle, { color: textColor }]}>Cups Drunk</Text>
            <View
              style={[
                styles.goalModePill,
                {
                  backgroundColor: isCustomGoalActive ? '#CCFBF1' : '#E0F2FE',
                  borderColor: isCustomGoalActive ? '#14B8A6' : '#0284C7',
                },
              ]}
            >
              <Text
                style={[
                  styles.goalModePillText,
                  { color: isCustomGoalActive ? '#0F766E' : '#0369A1' },
                ]}
              >
                {isCustomGoalActive ? 'Cup Target' : 'Weather Target'}
              </Text>
            </View>
          </View>
          <Text style={styles.percentBadge}>{progressPercent}%</Text>
        </View>
        <View style={styles.meterBigRow}>
          <Text style={styles.meterDaily}>{dailyGlasses}</Text>
          <Text style={[styles.meterGoal, { color: subTextColor }]}>
            / {totalGlassesGoal} cups ({activeIntake} ml / {activeTotalGoal} ml)
          </Text>
        </View>
        <View style={[styles.progressTrack, { backgroundColor: surfaceSoftBg }]}>
          <View style={[styles.progressFill, { width: `${progressPercent}%` }]} />
        </View>
      </View>
      <View
        style={[
          styles.bottomMotivationCard,
          {
            backgroundColor: bottomStatus.bgTint,
            borderColor: bottomStatus.borderTint,
          },
        ]}
      >
        <View style={styles.rowBetween}>
          <View
            style={[
              styles.motivationBadge,
              { backgroundColor: bottomStatus.accentColor },
            ]}
          >
            <Text style={styles.motivationBadgeText}>{bottomStatus.badge}</Text>
          </View>
          <DropletIcon color={bottomStatus.accentColor} size={18} />
        </View>
        <Text style={[styles.motivationTitle, { color: textColor }]}>
          {bottomStatus.title}
        </Text>
        <Text style={[styles.motivationBody, { color: subTextColor }]}>
          {bottomStatus.message}
        </Text>
        {bottomStatus.actionLabel && bottomStatus.onAction && (
          <TouchableOpacity
            activeOpacity={0.85}
            style={[
              styles.motivationActionBtn,
              { backgroundColor: bottomStatus.accentColor },
            ]}
            onPress={bottomStatus.onAction}
          >
            <Text style={styles.motivationActionText}>{bottomStatus.actionLabel}</Text>
          </TouchableOpacity>
        )}
      </View>
    </ScrollView>
  );

  const renderScreenHeader = (
    title,
    targetBackScreen = 'Home',
    rightElement = null,
    customBackAction = null
  ) => (
    <View style={styles.screenHeaderRow}>
      <TouchableOpacity
        activeOpacity={0.8}
        style={[styles.backBtn, { backgroundColor: cardBg, borderColor }]}
        onPress={customBackAction || (() => setDailyScreen(targetBackScreen))}
      >
        <BackArrowIcon color={textColor} size={18} />
      </TouchableOpacity>
      <Text style={[styles.screenTitle, { color: textColor, flex: 1 }]}>{title}</Text>
      {rightElement}
    </View>
  );

  const renderRecord = () => {
    const parsedDrinkRaw = parsePositiveInt(drinkCustomInput);
    const computedDrinkMl =
      parsedDrinkRaw !== null
        ? drinkUnit === 'cups'
          ? parsedDrinkRaw * GLASS_ML
          : parsedDrinkRaw
        : null;
    const computedDrinkSnoozeMins =
      computedDrinkMl !== null
        ? Math.round((computedDrinkMl / GLASS_ML) * SNOOZE_MINUTES_PER_GLASS)
        : 0;
    return (
      <ScrollView
        style={[styles.flexScroll, { backgroundColor: dailyBg }]}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={true}
        keyboardShouldPersistTaps="handled"
      >
        {renderScreenHeader('Drink Water', 'Home')}
        {isGoalComplete ? (
          <View style={[styles.card, { backgroundColor: cardBg, borderColor: '#10B981' }]}>
            <Text style={[styles.cardTitle, { color: '#059669', marginBottom: 6 }]}>
              Daily Target Completed
            </Text>
            <Text style={[styles.helperText, { color: subTextColor, marginBottom: 12 }]}>
              {isCustomGoalActive
                ? 'You have already completed today’s Cup Target. Add another target in Cup Target if you wish to log more water.'
                : 'You have already completed today’s Weather Target. Adding more water is locked unless you switch to or add a Custom Cup Target.'}
            </Text>
            <TouchableOpacity
              activeOpacity={0.85}
              style={styles.tealBtn}
              onPress={() => setDailyScreen('SetGoal')}
            >
              <Text style={styles.primaryBtnText}>Go to Cup Target</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            <Text style={[styles.helperText, { color: subTextColor }]}>
              Every cup (250 ml) adds +20 minutes to your pause timer (1 cup = +20m, 2 cups = +40m, 3 cups = +60m).
            </Text>
            <View style={styles.presetRow}>
              <TouchableOpacity
                activeOpacity={0.85}
                style={[styles.glassChoiceCard, { backgroundColor: cardBg, borderColor: '#0284C7' }]}
                onPress={() => handleRecordIntake(250)}
              >
                <View style={{ marginBottom: 8 }}>
                  <DropletIcon color="#0284C7" size={26} />
                </View>
                <Text style={styles.choiceMain}>1 Cup (250 ml)</Text>
                <Text style={[styles.choiceSnooze, { color: subTextColor }]}>+20m pause</Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.85}
                style={[styles.glassChoiceCard, { backgroundColor: cardBg, borderColor: '#0D9488' }]}
                onPress={() => handleRecordIntake(500)}
              >
                <View style={{ flexDirection: 'row', marginBottom: 8 }}>
                  <DropletIcon color="#0D9488" size={24} />
                  <View style={{ width: 6 }} />
                  <DropletIcon color="#0D9488" size={24} />
                </View>
                <Text style={[styles.choiceMain, { color: '#0D9488' }]}>2 Cups (500 ml)</Text>
                <Text style={[styles.choiceSnooze, { color: subTextColor }]}>+40m pause</Text>
              </TouchableOpacity>
            </View>
            <View style={[styles.card, { backgroundColor: cardBg, borderColor }]}>
              <Text style={[styles.inputLabel, { color: textColor }]}>
                Choose unit to log:
              </Text>
              {renderUnitSelector(drinkUnit, (unit) => {
                setDrinkUnit(unit);
                setDrinkCustomInput('');
              })}
              <Text style={[styles.inputLabel, { color: textColor }]}>
                {drinkUnit === 'cups'
                  ? 'Number of cups (1 cup = 250 ml)'
                  : 'Amount in ml (250 ml = 1 cup)'}
              </Text>
              <TextInput
                style={[
                  styles.input,
                  {
                    backgroundColor: surfaceSoftBg,
                    color: textColor,
                    borderColor,
                    marginBottom: computedDrinkMl !== null ? 8 : 12,
                  },
                ]}
                placeholder={drinkUnit === 'cups' ? 'e.g. 1, 2, or 3' : 'e.g. 250 or 500'}
                placeholderTextColor={subTextColor}
                keyboardType="number-pad"
                value={drinkCustomInput}
                onChangeText={(txt) => setDrinkCustomInput(txt.replace(/[^0-9]/g, ''))}
              />
              {computedDrinkMl !== null && (
                <View style={[styles.glassPreviewBox, { backgroundColor: surfaceSoftBg, borderColor }]}>
                  <DropletIcon color="#0284C7" size={16} />
                  <Text style={[styles.glassPreviewText, { color: textColor, flex: 1 }]}>
                    Equivalent:{' '}
                    <Text style={styles.glassPreviewHighlight}>
                      {drinkUnit === 'cups'
                        ? `${computedDrinkMl} ml`
                        : formatGlassesCount(computedDrinkMl)}
                    </Text>
                    {computedDrinkSnoozeMins > 0 ? ` (+${computedDrinkSnoozeMins}m pause)` : ''}
                  </Text>
                </View>
              )}
              <TouchableOpacity
                activeOpacity={0.85}
                style={styles.primaryBtn}
                onPress={() => {
                  if (computedDrinkMl !== null && computedDrinkMl > 0) {
                    handleRecordIntake(computedDrinkMl);
                    setDrinkCustomInput('');
                  } else {
                    Alert.alert(
                      'Invalid Amount',
                      drinkUnit === 'cups'
                        ? 'Type a valid whole number of cups greater than 0.'
                        : 'Type a valid whole ml number greater than 0.'
                    );
                  }
                }}
              >
                <Text style={styles.primaryBtnText}>
                  {drinkUnit === 'cups' ? 'Save Cups' : 'Save Drink'}
                </Text>
              </TouchableOpacity>
            </View>
          </>
        )}
      </ScrollView>
    );
  };

  const renderGoal = () => {
    const parsedGoalRaw = parsePositiveInt(goalCustomInput);
    const computedGoalMl =
      parsedGoalRaw !== null
        ? goalUnit === 'cups'
          ? parsedGoalRaw * GLASS_ML
          : parsedGoalRaw
        : null;
    const hasValidGoalPreview = computedGoalMl !== null && computedGoalMl > 0;
    const previewConvertedText = hasValidGoalPreview
      ? goalUnit === 'cups'
        ? `${computedGoalMl} ml (${formatGlassesCount(computedGoalMl)})`
        : `${formatGlassesCount(computedGoalMl)} (${computedGoalMl} ml)`
      : '';
    const filteredChecklist = goalChecklist.filter((item) => {
      if (checklistFilter === 'today') return item.targetDate === todayKey;
      if (checklistFilter === 'past') return item.targetDate < todayKey;
      return true;
    });
    const hasTodayCupTargets = goalChecklist.some((item) => item.targetDate === todayKey);

    return (
      <ScrollView
        style={[styles.flexScroll, { backgroundColor: dailyBg }]}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={true}
        keyboardShouldPersistTaps="handled"
      >
        {renderScreenHeader('Cup Target', 'Home')}
        <View style={[styles.card, { backgroundColor: cardBg, borderColor }]}>
          <View style={[styles.rowBetween, { marginBottom: 8 }]}>
            <Text style={[styles.cardTitle, { color: textColor }]}>Active Daily Target</Text>
            <View
              style={[
                styles.goalModePill,
                {
                  backgroundColor: isCustomGoalActive ? '#CCFBF1' : '#E0F2FE',
                  borderColor: isCustomGoalActive ? '#14B8A6' : '#0284C7',
                },
              ]}
            >
              <Text
                style={[
                  styles.goalModePillText,
                  { color: isCustomGoalActive ? '#0F766E' : '#0369A1' },
                ]}
              >
                {isCustomGoalActive ? 'Cup Target' : 'Weather Target'}
              </Text>
            </View>
          </View>
          <Text style={[styles.helperText, { color: subTextColor, marginBottom: 10 }]}>
            Daily Goal: {formatGlassesCount(activeTotalGoal)} ({activeTotalGoal} ml) • Cups Drunk Today: {formatGlassesCount(activeIntake)} ({activeIntake} ml)
          </Text>
          <View style={{ gap: 8 }}>
            <TouchableOpacity
              activeOpacity={0.85}
              style={[
                styles.secondaryOutlineBtn,
                {
                  backgroundColor: !isCustomGoalActive ? '#0284C7' : surfaceSoftBg,
                  borderColor: '#0284C7',
                },
              ]}
              onPress={handleUseWeatherRecommendedGoal}
            >
              <Text
                style={[
                  styles.secondaryOutlineBtnText,
                  { color: !isCustomGoalActive ? '#FFFFFF' : '#0284C7' },
                ]}
              >
                Use Weather Recommendation ({recommendedGlasses} cups / {recommendedGoalMl} ml)
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.85}
              style={[
                styles.secondaryOutlineBtn,
                {
                  backgroundColor: isCustomGoalActive ? '#0D9488' : surfaceSoftBg,
                  borderColor: '#0D9488',
                  opacity: hasTodayCupTargets ? 1 : 0.6,
                },
              ]}
              onPress={handleUseCupTargetMode}
            >
              <Text
                style={[
                  styles.secondaryOutlineBtnText,
                  { color: isCustomGoalActive ? '#FFFFFF' : '#0D9488' },
                ]}
              >
                Use Cup Target ({formatGlassesCount(customIntake)} drunk today)
              </Text>
            </TouchableOpacity>
          </View>
        </View>
        <View style={[styles.card, { backgroundColor: cardBg, borderColor }]}>
          <Text style={[styles.inputLabel, { color: textColor }]}>
            Choose unit for today ({formatDisplayDate(todayKey)}):
          </Text>
          {renderUnitSelector(goalUnit, (unit) => {
            setGoalUnit(unit);
            setGoalCustomInput('');
          })}
          <Text style={[styles.inputLabel, { color: textColor }]}>
            {goalUnit === 'cups'
              ? `Target number of cups (1 cup = ${GLASS_ML} ml)`
              : `Target amount in ml (1 cup = ${GLASS_ML} ml)`}
          </Text>
          <TextInput
            style={[
              styles.input,
              {
                backgroundColor: surfaceSoftBg,
                color: textColor,
                borderColor,
                marginBottom: hasValidGoalPreview ? 8 : 12,
              },
            ]}
            placeholder={goalUnit === 'cups' ? 'e.g. 1, 2, or 10' : 'e.g. 250 or 2500'}
            placeholderTextColor={subTextColor}
            keyboardType="number-pad"
            value={goalCustomInput}
            onChangeText={(txt) => setGoalCustomInput(txt.replace(/[^0-9]/g, ''))}
          />
          {hasValidGoalPreview && (
            <View style={[styles.glassPreviewBox, { backgroundColor: surfaceSoftBg, borderColor }]}>
              <DropletIcon color="#0284C7" size={16} />
              <Text style={[styles.glassPreviewText, { color: textColor }]}>
                Equivalent: <Text style={styles.glassPreviewHighlight}>{previewConvertedText}</Text>
              </Text>
            </View>
          )}
          <TouchableOpacity
            activeOpacity={0.85}
            style={styles.tealBtn}
            onPress={() => {
              if (hasValidGoalPreview) {
                handleSaveGoal(computedGoalMl);
                setGoalCustomInput('');
              } else {
                Alert.alert(
                  'Invalid Target',
                  goalUnit === 'cups'
                    ? 'Type a valid whole number of cups greater than 0.'
                    : 'Type a valid whole ml target greater than 0.'
                );
              }
            }}
          >
            <Text style={styles.primaryBtnText}>Save Target to Checklist</Text>
          </TouchableOpacity>
        </View>
        <View style={[styles.card, { backgroundColor: cardBg, borderColor }]}>
          <View style={[styles.rowBetween, { marginBottom: 10 }]}>
            <Text style={[styles.cardTitle, { color: textColor }]}>Target Checklist</Text>
            <View style={styles.filterTabsRow}>
              {[
                { key: 'all', label: 'All' },
                { key: 'today', label: 'Today' },
                { key: 'past', label: 'Past' },
              ].map((tab) => {
                const active = checklistFilter === tab.key;
                return (
                  <TouchableOpacity
                    key={tab.key}
                    style={[
                      styles.filterTabBtn,
                      {
                        backgroundColor: active ? '#0284C7' : surfaceSoftBg,
                        borderColor,
                      },
                    ]}
                    onPress={() => setChecklistFilter(tab.key)}
                  >
                    <Text
                      style={{
                        color: active ? '#FFFFFF' : textColor,
                        fontSize: 11,
                        fontWeight: '800',
                      }}
                    >
                      {tab.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
          {filteredChecklist.length === 0 ? (
            <Text style={[styles.helperText, { color: subTextColor, marginBottom: 0 }]}>
              No target items found in this view.
            </Text>
          ) : (
            filteredChecklist.map((item) => {
              const isDrank = item.status === 'Drank';
              const isPastDate = item.targetDate < todayKey;
              const badgeBg = isDrank ? '#16A34A' : '#DC2626';
              const badgeLabel = isDrank ? 'Drank' : isPastDate ? 'Not Yet (Closed)' : 'Not Yet';
              const displayLabel =
                item.label.includes('cup') || item.label.includes('glass')
                  ? item.label
                  : `${item.label} (${formatGlassesCount(item.targetMl)})`;
              return (
                <View
                  key={item.id}
                  style={[styles.checklistRow, { backgroundColor: surfaceSoftBg, borderColor }]}
                >
                  <View style={{ flex: 1, marginRight: 10 }}>
                    <Text
                      style={[
                        styles.checklistText,
                        { color: textColor },
                        isDrank && styles.doneText,
                      ]}
                    >
                      {displayLabel}
                    </Text>
                    <Text style={[styles.checklistDateText, { color: subTextColor }]}>
                      Date: {formatDisplayDate(item.targetDate)}
                    </Text>
                    <View style={[styles.statusChip, { backgroundColor: badgeBg }]}>
                      <Text style={styles.statusChipText}>{badgeLabel}</Text>
                    </View>
                  </View>
                  <TouchableOpacity
                    style={styles.removeBtn}
                    onPress={() => handleDeleteChecklistItem(item.id)}
                  >
                    <Text style={styles.removeBtnText}>Delete</Text>
                  </TouchableOpacity>
                </View>
              );
            })
          )}
        </View>
      </ScrollView>
    );
  };

  const renderHistory = () => {
    const groupedHistory = history.reduce((acc, item) => {
      if (!acc[item.date]) acc[item.date] = [];
      acc[item.date].push(item);
      return acc;
    }, {});
    const todayStr = new Date().toLocaleDateString();
    const isAllSelected = history.length > 0 && selectedHistoryIds.length === history.length;

    return (
      <View style={[styles.screenContainer, { backgroundColor: dailyBg }]}>
        {renderScreenHeader(
          isHistorySelectionMode ? `${selectedHistoryIds.length} Selected` : 'History',
          'Home',
          isHistorySelectionMode && history.length > 0 ? (
            <View style={styles.historyActionHeaderRow}>
              <TouchableOpacity
                activeOpacity={0.8}
                style={[styles.selectAllBtn, { backgroundColor: surfaceSoftBg, borderColor: '#0284C7' }]}
                onPress={handleToggleSelectAllHistory}
              >
                <Text style={styles.selectAllBtnText}>
                  {isAllSelected ? 'Deselect All' : 'Select All'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.8}
                style={[
                  styles.removeBtn,
                  selectedHistoryIds.length === 0 && { opacity: 0.45 },
                ]}
                disabled={selectedHistoryIds.length === 0}
                onPress={handleDeleteSelectedHistory}
              >
                <Text style={styles.removeBtnText}>
                  Delete ({selectedHistoryIds.length})
                </Text>
              </TouchableOpacity>
            </View>
          ) : null,
          isHistorySelectionMode ? exitHistorySelectionMode : null
        )}
        {history.length > 0 && (
          <Text style={[styles.helperText, { color: subTextColor, marginBottom: 10 }]}>
            {isHistorySelectionMode
              ? 'Tap items to select individually, or use Select All above.'
              : 'Long press any water record to select and delete.'}
          </Text>
        )}
        <ScrollView
          style={styles.flexScroll}
          contentContainerStyle={styles.listScrollContent}
          showsVerticalScrollIndicator={true}
          keyboardShouldPersistTaps="handled"
        >
          {Object.keys(groupedHistory).length === 0 ? (
            <View style={[styles.card, { backgroundColor: cardBg, borderColor }]}>
              <Text style={[styles.helperText, { color: subTextColor, textAlign: 'center', marginBottom: 0 }]}>
                No drinks logged yet.
              </Text>
            </View>
          ) : (
            Object.keys(groupedHistory).map((date) => (
              <View key={date} style={{ marginBottom: 14 }}>
                <Text style={styles.dateHeading}>
                  {date === todayStr ? 'Today' : `Date: ${date}`}
                </Text>
                {groupedHistory[date].map((item) => {
                  const isSelected = selectedHistoryIds.includes(String(item.id));
                  const modeLabel =
                    item.mode === 'custom'
                      ? 'Cup Target'
                      : item.mode === 'weather'
                      ? 'Weather Target'
                      : 'Logged';
                  return (
                    <TouchableOpacity
                      key={item.id}
                      activeOpacity={0.85}
                      delayLongPress={250}
                      onLongPress={() => handleLongPressHistoryItem(item.id)}
                      onPress={() => {
                        if (isHistorySelectionMode) {
                          toggleHistorySelection(item.id);
                        }
                      }}
                      style={[
                        styles.historyRowCard,
                        {
                          backgroundColor: isSelected ? surfaceSoftBg : cardBg,
                          borderColor: isSelected ? '#0284C7' : borderColor,
                          borderWidth: isSelected ? 2 : 1,
                        },
                      ]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.historyTitle, { color: textColor }]}>
                          {formatGlassesCount(item.amount)} ({item.amount} ml)
                        </Text>
                        <Text style={[styles.checklistDateText, { color: subTextColor, marginBottom: 0 }]}>
                          {item.time} • {modeLabel}
                        </Text>
                      </View>
                      {isHistorySelectionMode && (
                        <View
                          style={[
                            styles.selectionCircle,
                            {
                              backgroundColor: isSelected ? '#0284C7' : 'transparent',
                              borderColor: isSelected ? '#0284C7' : subTextColor,
                            },
                          ]}
                        >
                          {isSelected && <Text style={styles.selectionCheck}>✓</Text>}
                        </View>
                      )}
                    </TouchableOpacity>
                  );
                })}
              </View>
            ))
          )}
        </ScrollView>
      </View>
    );
  };

  const renderReminders = () => (
    <ScrollView
      style={[styles.flexScroll, { backgroundColor: dailyBg }]}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={true}
      keyboardShouldPersistTaps="handled"
    >
      {renderScreenHeader('Drink Snooze', 'Settings')}
      <View style={[styles.card, { backgroundColor: cardBg, borderColor }]}>
        <View style={styles.rowBetween}>
          <Text style={[styles.cardTitle, { color: textColor }]}>Smart Alert Mode</Text>
          <TouchableOpacity
            style={[
              styles.pillToggle,
              { backgroundColor: remindersEnabled ? '#0D9488' : '#64748B' },
            ]}
            onPress={async () => {
              const nextVal = !remindersEnabled;
              setRemindersEnabled(nextVal);
              if (!nextVal) {
                initialOsAlarmScheduledRef.current = false;
                stopVibrationEngine();
                await cancelScheduledAlarmNotification();
              }
              await syncToBackend({ remindersEnabled: nextVal });
            }}
          >
            <Text style={styles.pillToggleText}>{remindersEnabled ? 'ON' : 'OFF'}</Text>
          </TouchableOpacity>
        </View>
        <Text style={[styles.helperText, { color: subTextColor, marginTop: 8, marginBottom: 4 }]}>
          Active Output: {isDeviceMuted ? 'Vibration Only (Phone Muted)' : 'Sound Only (Phone Unmuted)'}
        </Text>
        {nextAlarmTimeLabel ? (
          <View style={[styles.activeSnoozeBox, { backgroundColor: surfaceSoftBg, borderColor, marginTop: 8, marginBottom: isSnoozedNow ? 8 : 0 }]}>
            <Text style={[styles.activeSnoozeText, { color: textColor }]}>
              Next Alarm Time: {nextAlarmTimeLabel}
            </Text>
          </View>
        ) : null}
        {isSnoozedNow && (
          <View style={[styles.activeSnoozeBox, { backgroundColor: surfaceSoftBg, borderColor, marginTop: nextAlarmTimeLabel ? 0 : 8 }]}>
            <View style={styles.rowBetween}>
              <Text style={[styles.activeSnoozeText, { color: textColor, flex: 1 }]}>
                Paused ({snoozeMinutesApplied}m total) • Alarm in {formatCountdown(remainingSnoozeSec)}
              </Text>
              <TouchableOpacity style={styles.removeBtn} onPress={handleCancelSnooze}>
                <Text style={styles.removeBtnText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>
    </ScrollView>
  );

  const renderAbout = () => (
    <ScrollView
      style={[styles.flexScroll, { backgroundColor: dailyBg }]}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={true}
      keyboardShouldPersistTaps="handled"
    >
      {renderScreenHeader('About', 'Settings')}
      <View style={[styles.card, { backgroundColor: cardBg, borderColor }]}>
        <Text style={[styles.cardTitle, { color: textColor, marginBottom: 8 }]}>
          About Tubig Time
        </Text>
        <Text style={[styles.helperText, { color: subTextColor, marginBottom: 10 }]}>
          Tubig Time is a smart daily hydration tracker that adjusts your recommended cup intake based on real-time local temperature and supports custom First-Come, First-Served (FIFO) cup target queues. Every standard cup equals 250 ml.
        </Text>
        <Text style={[styles.helperText, { color: subTextColor, marginBottom: 0 }]}>
          Storage Status: {cloudStatus} • Device ID: {deviceId || 'Initializing...'}
        </Text>
      </View>
      <View style={[styles.card, { backgroundColor: cardBg, borderColor }]}>
        <Text style={[styles.cardTitle, { color: textColor, marginBottom: 6 }]}>
          Core Features & Standards
        </Text>
        <Text style={[styles.helperText, { color: subTextColor, marginBottom: 0 }]}>
          • 1 Cup = 250 ml standard measurement{'\n'}
          • Smart Exclusive Alarm: Sound only when phone is unmuted; Vibration only when phone is muted (1 minute active burst, 5 minutes interval){'\n'}
          • Smart Snooze: +20 minutes pause per cup logged{'\n'}
          • Dual Target Modes: Weather Recommendation & Custom Cup Target with independent progress tracking
        </Text>
      </View>
    </ScrollView>
  );

  const renderHelpCenter = () => (
    <ScrollView
      style={[styles.flexScroll, { backgroundColor: dailyBg }]}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={true}
      keyboardShouldPersistTaps="handled"
    >
      {renderScreenHeader('Help Center', 'Settings')}
      <View style={[styles.card, { backgroundColor: cardBg, borderColor }]}>
        <Text style={[styles.cardTitle, { color: textColor, marginBottom: 6 }]}>
          1. Weather Target vs. Cup Target Modes
        </Text>
        <Text style={[styles.helperText, { color: subTextColor, marginBottom: 0 }]}>
          In Cup Target, you can freely switch between "Use Weather Recommendation" and "Use Cup Target". When you finish your Weather Target, adding more water is locked so you do not over-drink—unless you switch to or add a Custom Cup Target. Switching back to "Use Cup Target" restores your Cup Target progress on the dashboard without needing to re-enter your goal.
        </Text>
      </View>
      <View style={[styles.card, { backgroundColor: cardBg, borderColor }]}>
        <Text style={[styles.cardTitle, { color: textColor, marginBottom: 6 }]}>
          2. First-Come, First-Served (FIFO) Checklist & Daily Cutoff
        </Text>
        <Text style={[styles.helperText, { color: subTextColor, marginBottom: 0 }]}>
          When you add multiple goals in Cup Target, logged water fills targets in order of creation. Newly added targets remain Not Yet until you drink enough to cover them, and once a day ends at midnight, past checklist items are closed and can no longer be marked Drank.
        </Text>
      </View>
      <View style={[styles.card, { backgroundColor: cardBg, borderColor }]}>
        <Text style={[styles.cardTitle, { color: textColor, marginBottom: 6 }]}>
          3. Deleting History Records
        </Text>
        <Text style={[styles.helperText, { color: subTextColor, marginBottom: 0 }]}>
          Long press any record in History to select and delete it. Only the cups removed from that specific date and mode are deducted, so only the corresponding checklist item on that date reverts to Not Yet without affecting other items.
        </Text>
      </View>
      <View style={[styles.card, { backgroundColor: cardBg, borderColor }]}>
        <Text style={[styles.cardTitle, { color: textColor, marginBottom: 6 }]}>
          4. Mute-Aware Sound & Vibration Alarms
        </Text>
        <Text style={[styles.helperText, { color: subTextColor, marginBottom: 0 }]}>
          Tubig Time plays sound only when your phone ringer is unmuted, and switches to vibration only when your phone is muted or in silent mode.
        </Text>
      </View>
    </ScrollView>
  );

  const renderSettings = () => (
    <ScrollView
      style={[styles.flexScroll, { backgroundColor: dailyBg }]}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={true}
      keyboardShouldPersistTaps="handled"
    >
      {renderScreenHeader('Settings', 'Home')}
      <TouchableOpacity
        style={[styles.settingRow, { backgroundColor: cardBg, borderColor }]}
        onPress={() => setModalType('theme')}
      >
        <View style={styles.settingLeftRow}>
          <View style={{ marginRight: 12 }}>
            <DropletIcon color="#0284C7" size={20} />
          </View>
          <View>
            <Text style={[styles.settingLabel, { color: textColor }]}>Water Theme</Text>
            <Text style={[styles.settingSub, { color: subTextColor }]}>
              Pick your water vibe
            </Text>
          </View>
        </View>
        <View style={styles.settingRightRow}>
          <Text style={[styles.settingVal, { color: subTextColor }]}>
            {themeMode === 'aqua' ? 'Soft Aqua' : 'Deep Ocean'}
          </Text>
          <Text style={{ color: subTextColor, fontWeight: '700' }}>›</Text>
        </View>
      </TouchableOpacity>
      <TouchableOpacity
        style={[styles.settingRow, { backgroundColor: cardBg, borderColor }]}
        onPress={() => setDailyScreen('Reminders')}
      >
        <View style={styles.settingLeftRow}>
          <View style={{ marginRight: 12 }}>
            <ClockIcon color="#0D9488" size={20} />
          </View>
          <View>
            <Text style={[styles.settingLabel, { color: textColor }]}>Drink Snooze</Text>
            <Text style={[styles.settingSub, { color: subTextColor }]}>
              +20m added per cup logged
            </Text>
          </View>
        </View>
        <View style={styles.settingRightRow}>
          <Text style={[styles.settingVal, { color: subTextColor }]}>
            {remindersEnabled ? '1m / 5m' : 'Off'}
          </Text>
          <Text style={{ color: subTextColor, fontWeight: '700' }}>›</Text>
        </View>
      </TouchableOpacity>
      <TouchableOpacity
        style={[styles.settingRow, { backgroundColor: cardBg, borderColor }]}
        onPress={handleResetTodayIntake}
      >
        <View style={styles.settingLeftRow}>
          <View style={{ marginRight: 12 }}>
            <RefreshIcon color="#0284C7" size={18} />
          </View>
          <View>
            <Text style={[styles.settingLabel, { color: textColor }]}>Reset Today's Cups</Text>
            <Text style={[styles.settingSub, { color: subTextColor }]}>
              Start fresh at 0 cups
            </Text>
          </View>
        </View>
        <Text style={[styles.settingVal, { color: '#0284C7' }]}>Reset</Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={[styles.settingRow, { backgroundColor: cardBg, borderColor }]}
        onPress={() => setDailyScreen('HelpCenter')}
      >
        <View style={styles.settingLeftRow}>
          <View style={{ marginRight: 12 }}>
            <HelpCircleIcon color="#0D9488" size={20} />
          </View>
          <View>
            <Text style={[styles.settingLabel, { color: textColor }]}>Help Center</Text>
            <Text style={[styles.settingSub, { color: subTextColor }]}>
              Guides and common questions
            </Text>
          </View>
        </View>
        <Text style={{ color: subTextColor, fontWeight: '700' }}>›</Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={[styles.settingRow, { backgroundColor: cardBg, borderColor }]}
        onPress={() => setDailyScreen('About')}
      >
        <View style={styles.settingLeftRow}>
          <View style={{ marginRight: 12 }}>
            <InfoIcon color="#0284C7" size={20} />
          </View>
          <View>
            <Text style={[styles.settingLabel, { color: textColor }]}>About</Text>
            <Text style={[styles.settingSub, { color: subTextColor }]}>
              Application details and standards
            </Text>
          </View>
        </View>
        <Text style={{ color: subTextColor, fontWeight: '700' }}>›</Text>
      </TouchableOpacity>
      <Modal visible={modalType !== null} animationType="fade" transparent>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: cardBg, borderColor }]}>
            <Text style={[styles.cardTitle, { color: textColor, marginBottom: 12 }]}>
              Water Theme
            </Text>
            <TouchableOpacity
              style={[
                styles.choiceOption,
                {
                  backgroundColor: themeMode === 'aqua' ? '#0284C7' : surfaceSoftBg,
                  borderColor,
                },
              ]}
              onPress={() => {
                toggleTheme('aqua');
                setModalType(null);
              }}
            >
              <Text
                style={{
                  color: themeMode === 'aqua' ? '#FFFFFF' : textColor,
                  fontWeight: '700',
                }}
              >
                Soft Aqua (Fresh & Bright)
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.choiceOption,
                {
                  backgroundColor: themeMode === 'ocean' ? '#0D9488' : surfaceSoftBg,
                  borderColor,
                },
              ]}
              onPress={() => {
                toggleTheme('ocean');
                setModalType(null);
              }}
            >
              <Text
                style={{
                  color: themeMode === 'ocean' ? '#FFFFFF' : textColor,
                  fontWeight: '700',
                }}
              >
                Deep Ocean (Chill Dark Water)
              </Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.closeModalBtn} onPress={() => setModalType(null)}>
              <Text style={styles.primaryBtnText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );

  return (
    <SafeAreaProvider>
      <SafeAreaView
        edges={['top', 'left', 'right']}
        style={[styles.mainContainer, { backgroundColor: dailyBg }]}
      >
        <StatusBar
          barStyle={isOcean ? 'light-content' : 'dark-content'}
          backgroundColor={dailyBg}
        />
        <View style={styles.screenViewport}>
          {dailyScreen === 'Home' && renderHome()}
          {dailyScreen === 'Record' && renderRecord()}
          {dailyScreen === 'SetGoal' && renderGoal()}
          {dailyScreen === 'History' && renderHistory()}
          {dailyScreen === 'Reminders' && renderReminders()}
          {dailyScreen === 'Settings' && renderSettings()}
          {dailyScreen === 'About' && renderAbout()}
          {dailyScreen === 'HelpCenter' && renderHelpCenter()}
        </View>
        <Modal visible={confirmDialog.visible} animationType="fade" transparent>
          <View style={styles.modalBackdrop}>
            <View style={[styles.modalCard, { backgroundColor: cardBg, borderColor }]}>
              <Text style={[styles.cardTitle, { color: textColor, marginBottom: 8 }]}>
                {confirmDialog.title}
              </Text>
              <Text style={[styles.helperText, { color: subTextColor, marginBottom: 16 }]}>
                {confirmDialog.message}
              </Text>
              <View style={styles.confirmButtonsRow}>
                <TouchableOpacity
                  style={[styles.confirmNoBtn, { backgroundColor: surfaceSoftBg, borderColor }]}
                  onPress={closeConfirmModal}
                >
                  <Text style={[styles.confirmNoText, { color: textColor }]}>No</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.confirmYesBtn}
                  onPress={async () => {
                    const action = confirmDialog.onConfirm;
                    closeConfirmModal();
                    if (action) await action();
                  }}
                >
                  <Text style={styles.confirmYesText}>Yes</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
        <View style={[styles.bottomNav, { backgroundColor: navBg, borderTopColor: borderColor }]}>
          <TouchableOpacity style={styles.navBtn} onPress={() => setDailyScreen('Home')}>
            <DropletIcon
              color={dailyScreen === 'Home' ? '#0284C7' : subTextColor}
              size={20}
            />
            <Text
              style={[
                styles.navLabel,
                { color: dailyScreen === 'Home' ? '#0284C7' : subTextColor },
              ]}
            >
              Home
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            activeOpacity={0.85}
            style={styles.centerDropBtnWrap}
            onPress={() => {
              if (isGoalComplete) {
                Alert.alert(
                  isCustomGoalActive ? 'Cup Target Completed' : 'Weather Target Completed',
                  isCustomGoalActive
                    ? 'You have completed your Cup Target for today. Add a new target in Cup Target if you want to log more.'
                    : 'You have completed your Weather Target for today. Adding more water is locked unless you set a Custom Cup Target.'
                );
              } else {
                setDailyScreen('Record');
              }
            }}
          >
            <View style={[styles.centerDropBtn, isGoalComplete && { backgroundColor: '#64748B' }]}>
              <PlusIcon color="#FFFFFF" size={26} />
            </View>
          </TouchableOpacity>
          <TouchableOpacity style={styles.navBtn} onPress={() => setDailyScreen('Settings')}>
            <GearIcon
              color={
                dailyScreen === 'Settings' ||
                dailyScreen === 'About' ||
                dailyScreen === 'HelpCenter'
                  ? '#0284C7'
                  : subTextColor
              }
              size={20}
            />
            <Text
              style={[
                styles.navLabel,
                {
                  color:
                    dailyScreen === 'Settings' ||
                    dailyScreen === 'About' ||
                    dailyScreen === 'HelpCenter'
                      ? '#0284C7'
                      : subTextColor,
                },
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

export default function App() {
  return (
    <AppErrorBoundary>
      <TubigTimeMain />
    </AppErrorBoundary>
  );
}

const styles = StyleSheet.create({
  mainContainer: {
    flex: 1,
  },
  screenViewport: {
    flex: 1,
  },
  flexScroll: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 120,
  },
  listScrollContent: {
    flexGrow: 1,
    paddingBottom: 108,
  },
  screenContainer: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 12,
  },
  headerContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 14,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  appTitle: {
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  weatherCard: {
    borderRadius: 26,
    padding: 18,
    marginBottom: 14,
  },
  weatherCardCoolFresh: {
    backgroundColor: '#0284C7',
  },
  weatherCardWarm: {
    backgroundColor: '#0D9488',
  },
  weatherCardSunHot: {
    backgroundColor: '#D97706',
  },
  weatherCardDone: {
    backgroundColor: '#059669',
  },
  weatherTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  weatherEyebrow: {
    color: 'rgba(255,255,255,0.82)',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  weatherHeading: {
    color: '#FFFFFF',
    fontSize: 19,
    fontWeight: '800',
    marginTop: 2,
  },
  tempBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.22)',
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
  },
  tempBubbleVal: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '900',
  },
  weatherBodyCopy: {
    color: '#F0F9FF',
    fontSize: 13,
    lineHeight: 19,
    marginTop: 12,
    marginBottom: 12,
  },
  exactGlassBanner: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: 16,
    paddingVertical: 11,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exactGlassBannerText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  quickCardsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  quickCardAqua: {
    width: '48.3%',
    backgroundColor: '#0EA5E9',
    borderRadius: 24,
    padding: 16,
  },
  quickCardTeal: {
    width: '48.3%',
    backgroundColor: '#14B8A6',
    borderRadius: 24,
    padding: 16,
  },
  cardIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.22)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
  },
  quickCardTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  quickCardSub: {
    color: 'rgba(255,255,255,0.92)',
    fontSize: 11,
    marginTop: 3,
    fontWeight: '600',
  },
  softShadow: {
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.16,
    shadowRadius: 8,
    elevation: 3,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  historyLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  linkText: {
    color: '#0284C7',
    fontSize: 13,
    fontWeight: '700',
  },
  card: {
    borderRadius: 22,
    padding: 16,
    borderWidth: 1,
    marginBottom: 12,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  goalModePill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  goalModePillText: {
    fontSize: 10,
    fontWeight: '800',
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  percentBadge: {
    color: '#0284C7',
    fontSize: 15,
    fontWeight: '900',
  },
  meterBigRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginTop: 10,
    marginBottom: 10,
  },
  meterDaily: {
    color: '#0284C7',
    fontSize: 32,
    fontWeight: '900',
    marginRight: 6,
  },
  meterGoal: {
    fontSize: 13,
    fontWeight: '600',
  },
  progressTrack: {
    height: 12,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#0EA5E9',
    borderRadius: 999,
  },
  bottomMotivationCard: {
    borderRadius: 22,
    borderWidth: 1.5,
    padding: 16,
    marginBottom: 8,
  },
  motivationBadge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  motivationBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  motivationTitle: {
    fontSize: 16,
    fontWeight: '800',
    marginTop: 10,
    marginBottom: 4,
  },
  motivationBody: {
    fontSize: 13,
    lineHeight: 19,
  },
  motivationActionBtn: {
    marginTop: 12,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 14,
    alignItems: 'center',
    alignSelf: 'flex-start',
  },
  motivationActionText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  screenHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 16,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  screenTitle: {
    fontSize: 20,
    fontWeight: '800',
  },
  helperText: {
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 14,
  },
  presetRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  glassChoiceCard: {
    width: '48.3%',
    borderRadius: 22,
    borderWidth: 2,
    padding: 16,
    alignItems: 'center',
  },
  choiceMain: {
    color: '#0284C7',
    fontSize: 15,
    fontWeight: '800',
  },
  choiceSnooze: {
    fontSize: 12,
    fontWeight: '700',
    marginTop: 4,
  },
  unitToggleContainer: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 14,
    padding: 4,
    marginBottom: 12,
    gap: 6,
  },
  unitToggleBtn: {
    flex: 1,
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderRadius: 10,
    alignItems: 'center',
  },
  unitToggleText: {
    fontSize: 12,
    fontWeight: '800',
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 8,
  },
  input: {
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    marginBottom: 12,
  },
  glassPreviewBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
    gap: 8,
  },
  glassPreviewText: {
    fontSize: 13,
    fontWeight: '700',
  },
  glassPreviewHighlight: {
    color: '#0284C7',
    fontWeight: '900',
  },
  secondaryOutlineBtn: {
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  secondaryOutlineBtnText: {
    color: '#0284C7',
    fontSize: 12,
    fontWeight: '800',
  },
  primaryBtn: {
    backgroundColor: '#0284C7',
    borderRadius: 16,
    paddingVertical: 13,
    alignItems: 'center',
  },
  tealBtn: {
    backgroundColor: '#0D9488',
    borderRadius: 16,
    paddingVertical: 13,
    alignItems: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  dateHeading: {
    color: '#0284C7',
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 8,
  },
  historyActionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  selectAllBtn: {
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 12,
  },
  selectAllBtnText: {
    color: '#0284C7',
    fontSize: 12,
    fontWeight: '800',
  },
  historyRowCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderRadius: 18,
    padding: 14,
    marginBottom: 8,
  },
  historyTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  selectionCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 10,
  },
  selectionCheck: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '900',
  },
  pillToggle: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
  },
  pillToggleText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  activeSnoozeBox: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 10,
    marginTop: 4,
  },
  activeSnoozeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  filterTabsRow: {
    flexDirection: 'row',
    gap: 6,
  },
  filterTabBtn: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  checklistRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    marginBottom: 8,
  },
  checklistText: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 2,
  },
  checklistDateText: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
  },
  doneText: {
    textDecorationLine: 'line-through',
    opacity: 0.75,
  },
  statusChip: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  statusChipText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  removeBtn: {
    backgroundColor: '#EF4444',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  removeBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  settingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
    marginBottom: 10,
  },
  settingLeftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  settingRightRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  settingLabel: {
    fontSize: 15,
    fontWeight: '700',
  },
  settingSub: {
    fontSize: 12,
    marginTop: 2,
  },
  settingVal: {
    fontSize: 13,
    fontWeight: '700',
    marginRight: 4,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    borderWidth: 1,
    borderRadius: 24,
    padding: 20,
  },
  confirmButtonsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
  },
  confirmNoBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
  },
  confirmNoText: {
    fontSize: 14,
    fontWeight: '800',
  },
  confirmYesBtn: {
    flex: 1,
    backgroundColor: '#EF4444',
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
  },
  confirmYesText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  choiceOption: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    alignItems: 'center',
  },
  closeModalBtn: {
    backgroundColor: '#64748B',
    borderRadius: 14,
    paddingVertical: 11,
    alignItems: 'center',
    marginTop: 6,
  },
  bottomNav: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 74,
    borderTopWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  navBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 72,
  },
  navLabel: {
    fontSize: 11,
    fontWeight: '700',
    marginTop: 4,
  },
  centerDropBtnWrap: {
    top: -16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerDropBtn: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#0EA5E9',
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 5,
  },
});