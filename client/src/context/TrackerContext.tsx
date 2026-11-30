import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  PostureDetector,
  SENSOR_SAMPLE_INTERVAL_SEC,
  tickClock,
  type ActivityClock,
  type DetectorEvent,
  type SensorEventInput,
  type SessionSource,
  type WorkSessionDto
} from "@fitcheck/shared";
import { api, ApiError, errorMessage } from "../lib/api";
import { SensorConnection, isSerialSupported } from "../lib/serial";
import { CameraPresence } from "../lib/camera";
import { showBrowserNotification } from "../lib/notify";
import { useAuth } from "./AuthContext";
import { useRealtime } from "./RealtimeContext";
import { useToast } from "./ToastContext";

export type SensorStatus = "idle" | "connecting" | "connected" | "lost" | "unsupported";

export interface SensorView {
  status: SensorStatus;
  distanceCm: number | null;
  present: boolean;
  slouching: boolean;
  message: string | null;
}

interface TrackerValue {
  session: WorkSessionDto | null;
  clock: ActivityClock;
  present: boolean;
  presenceSource: SessionSource;
  sensor: SensorView;
  cameraActive: boolean;
  cameraStream: MediaStream | null;
  cameraResult: { present: boolean; at: number } | null;
  breakDue: boolean;
  slouchSince: number | null;
  slouchCountToday: number;
  autoStart: boolean;
  setAutoStart: (value: boolean) => void;
  startSession: () => Promise<void>;
  stopSession: () => Promise<void>;
  connectSensor: () => Promise<void>;
  disconnectSensor: () => Promise<void>;
  startCamera: () => Promise<void>;
  stopCamera: () => void;
  takeBreak: () => Promise<void>;
  snoozeBreak: () => void;
}

const EMPTY_CLOCK: ActivityClock = { activeSeconds: 0, idleSeconds: 0, continuousActiveSeconds: 0, awaySeconds: 0 };
const HEARTBEAT_MS = 30000;
const FLUSH_MS = 15000;
const SNOOZE_MS = 5 * 60 * 1000;
const AUTO_STOP_AWAY_SEC = 30 * 60;
const CAMERA_STALE_MS = 30000;
const SLOUCH_TIP_WINDOW_MS = 30 * 60 * 1000;
const SLOUCH_TIP_COUNT = 3;

const TrackerContext = createContext<TrackerValue | null>(null);

function readAutoStart(): boolean {
  try {
    return localStorage.getItem("fitcheck.autostart") !== "false";
  } catch {
    return true;
  }
}

export function TrackerProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { socket } = useRealtime();
  const toast = useToast();
  const settings = user!.settings;

  const [session, setSession] = useState<WorkSessionDto | null>(null);
  const [clock, setClock] = useState<ActivityClock>(EMPTY_CLOCK);
  const [sensor, setSensor] = useState<SensorView>({
    status: isSerialSupported() ? "idle" : "unsupported",
    distanceCm: null,
    present: false,
    slouching: false,
    message: null
  });
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [cameraResult, setCameraResult] = useState<{ present: boolean; at: number } | null>(null);
  const [breakDue, setBreakDue] = useState(false);
  const [slouchSince, setSlouchSince] = useState<number | null>(null);
  const [slouchCountToday, setSlouchCountToday] = useState(0);
  const [present, setPresent] = useState(true);
  const [autoStart, setAutoStartState] = useState(readAutoStart);

  const settingsRef = useRef(settings);
  const sessionRef = useRef<WorkSessionDto | null>(null);
  const clockRef = useRef<ActivityClock>(EMPTY_CLOCK);
  const pendingRef = useRef({ active: 0, idle: 0 });
  const queueRef = useRef<SensorEventInput[]>([]);
  const detectorRef = useRef(new PostureDetector(settings));
  const connectionRef = useRef<SensorConnection | null>(null);
  const cameraRef = useRef<CameraPresence | null>(null);
  const cameraPresenceRef = useRef<{ present: boolean; at: number } | null>(null);
  const lastSampleRef = useRef(0);
  const lastSlouchAlertRef = useRef(0);
  const slouchHistoryRef = useRef<number[]>([]);
  const lastSlouchTipRef = useRef(0);
  const socketRef = useRef(socket);
  socketRef.current = socket;
  const breakNotifiedRef = useRef(false);
  const snoozeUntilRef = useRef(0);
  const startingRef = useRef(false);
  const autoStartRef = useRef(autoStart);
  const sensorConnectedRef = useRef(false);

  useEffect(() => {
    settingsRef.current = settings;
    detectorRef.current.updateConfig(settings);
  }, [settings]);

  const setAutoStart = useCallback((value: boolean) => {
    autoStartRef.current = value;
    setAutoStartState(value);
    try {
      localStorage.setItem("fitcheck.autostart", String(value));
    } catch {
      return;
    }
  }, []);

  const presenceSource = useCallback((): SessionSource => {
    if (sensorConnectedRef.current) return "SENSOR";
    if (cameraRef.current?.active) return "CAMERA";
    return "MANUAL";
  }, []);

  const queue = useCallback((event: Omit<SensorEventInput, "sessionId">) => {
    queueRef.current.push({ ...event, sessionId: sessionRef.current?.id });
    if (queueRef.current.length > 1000) queueRef.current.splice(0, queueRef.current.length - 1000);
  }, []);

  const flushEvents = useCallback(async () => {
    if (queueRef.current.length === 0) return;
    const batch = queueRef.current.splice(0, 500);
    try {
      await api.sendSensorEvents(batch);
    } catch (err) {
      if (err instanceof ApiError && err.status >= 400 && err.status < 500) return;
      queueRef.current.unshift(...batch);
    }
  }, []);

  const flushHeartbeat = useCallback(async () => {
    const s = sessionRef.current;
    if (!s) return;
    const { active, idle } = pendingRef.current;
    pendingRef.current = { active: 0, idle: 0 };
    try {
      const updated = await api.heartbeat(s.id, {
        activeDelta: Math.min(600, Math.round(active)),
        idleDelta: Math.min(600, Math.round(idle)),
        source: presenceSource()
      });
      if (sessionRef.current?.id === updated.id) {
        sessionRef.current = updated;
        setSession(updated);
      }
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.status === 409)) {
        sessionRef.current = null;
        setSession(null);
        toast("info", "Your session was closed", "It was inactive for too long. Start a new one when you're back.");
        return;
      }
      pendingRef.current.active += active;
      pendingRef.current.idle += idle;
    }
  }, [presenceSource, toast]);

  const startSession = useCallback(async () => {
    if (sessionRef.current || startingRef.current) return;
    startingRef.current = true;
    try {
      const s = await api.startSession(presenceSource());
      sessionRef.current = s;
      setSession(s);
      clockRef.current = { activeSeconds: s.activeSeconds, idleSeconds: s.idleSeconds, continuousActiveSeconds: 0, awaySeconds: 0 };
      setClock(clockRef.current);
      pendingRef.current = { active: 0, idle: 0 };
      breakNotifiedRef.current = false;
      setBreakDue(false);
    } catch (err) {
      toast("error", "Couldn't start the session", errorMessage(err));
    } finally {
      startingRef.current = false;
    }
  }, [presenceSource, toast]);

  const stopSession = useCallback(async () => {
    const s = sessionRef.current;
    if (!s) return;
    const { active, idle } = pendingRef.current;
    pendingRef.current = { active: 0, idle: 0 };
    sessionRef.current = null;
    setSession(null);
    setBreakDue(false);
    setSlouchSince(null);
    for (const e of detectorRef.current.reset(Date.now())) handleEventRef.current(e);
    try {
      await api.stopSession(s.id, { activeDelta: Math.min(600, Math.round(active)), idleDelta: Math.min(600, Math.round(idle)) });
      await flushEvents();
      toast("success", "Session saved", `You worked for ${Math.round((clockRef.current.activeSeconds) / 60)} minutes.`);
    } catch (err) {
      toast("error", "Couldn't save the session", errorMessage(err));
    }
    clockRef.current = EMPTY_CLOCK;
    setClock(EMPTY_CLOCK);
  }, [flushEvents, toast]);

  const handleEvent = useCallback(
    (event: DetectorEvent) => {
      const at = new Date(event.at).toISOString();
      if (event.type === "slouch_start") {
        if (!sessionRef.current) return;
        setSlouchSince(event.at);
        setSlouchCountToday((c) => c + 1);
        const cooldown = settingsRef.current.alertCooldownSec * 1000;
        if (event.at - lastSlouchAlertRef.current >= cooldown) {
          lastSlouchAlertRef.current = event.at;
          toast("warning", "You're sitting too close to the screen", "Sit back and straighten up.");
          if (settingsRef.current.notificationsEnabled) {
            showBrowserNotification("Posture check", "You're sitting too close to the screen. Sit back and straighten up.", "slouch");
          }
        }
        const history = slouchHistoryRef.current.filter((t) => event.at - t < SLOUCH_TIP_WINDOW_MS);
        history.push(event.at);
        slouchHistoryRef.current = history;
        if (history.length >= SLOUCH_TIP_COUNT && event.at - lastSlouchTipRef.current > SLOUCH_TIP_WINDOW_MS) {
          lastSlouchTipRef.current = event.at;
          socketRef.current?.send({ type: "tip", reason: "slouch" });
        }
      } else if (event.type === "slouch_end") {
        setSlouchSince(null);
        if (event.durationSec > 0) queue({ kind: "SLOUCH", occurredAt: at, durationSec: event.durationSec, distanceCm: event.minDistanceCm });
      } else if (event.type === "present") {
        if (!sessionRef.current && autoStartRef.current && sensorConnectedRef.current) void startSession();
      }
    },
    [queue, startSession, toast]
  );

  const handleEventRef = useRef(handleEvent);
  handleEventRef.current = handleEvent;

  const onReading = useCallback(
    (distance: number | null, at: number) => {
      const events = detectorRef.current.feed(distance, at);
      events.forEach((e) => handleEventRef.current(e));
      const state = detectorRef.current.getState();
      if (state.filteredCm !== null && at - lastSampleRef.current >= SENSOR_SAMPLE_INTERVAL_SEC * 1000 && sessionRef.current) {
        lastSampleRef.current = at;
        queue({ kind: "READING", occurredAt: new Date(at).toISOString(), distanceCm: Math.round(state.filteredCm * 10) / 10 });
      }
      setSensor((s) => ({
        ...s,
        distanceCm: state.filteredCm === null ? null : Math.round(state.filteredCm),
        present: state.present,
        slouching: state.slouching
      }));
    },
    [queue]
  );

  const startCamera = useCallback(async () => {
    if (!settingsRef.current.cameraConsent) {
      toast("info", "Camera is turned off", "Allow camera presence detection in Settings first.");
      return;
    }
    if (cameraRef.current?.active) return;
    const cam = new CameraPresence((dataUrl) => {
      api.sendFrame(dataUrl, sessionRef.current?.id).catch(() => undefined);
    });
    try {
      await cam.start();
      cameraRef.current = cam;
      cameraPresenceRef.current = null;
      setCameraResult(null);
      setCameraStream(cam.mediaStream);
      setCameraActive(true);
    } catch (err) {
      cam.stop();
      toast("error", "Couldn't start the camera", errorMessage(err));
    }
  }, [toast]);

  const stopCamera = useCallback(() => {
    cameraRef.current?.stop();
    cameraRef.current = null;
    cameraPresenceRef.current = null;
    setCameraStream(null);
    setCameraResult(null);
    setCameraActive(false);
  }, []);

  const onSensorLost = useCallback(
    (reason: string) => {
      sensorConnectedRef.current = false;
      connectionRef.current = null;
      for (const e of detectorRef.current.reset(Date.now())) handleEventRef.current(e);
      queue({ kind: "DISCONNECT", occurredAt: new Date().toISOString() });
      setSensor((s) => ({ ...s, status: "lost", distanceCm: null, present: false, slouching: false, message: reason }));
      setSlouchSince(null);
      toast("warning", "Slouch detection paused", `${reason} Your session keeps running.`);
      if (settingsRef.current.notificationsEnabled) {
        showBrowserNotification("Slouch detection paused", `${reason} Your session keeps running.`, "sensor");
      }
      if (settingsRef.current.cameraConsent && sessionRef.current) void startCamera();
    },
    [queue, startCamera, toast]
  );

  const connectSensor = useCallback(async () => {
    if (!isSerialSupported()) {
      setSensor((s) => ({ ...s, status: "unsupported" }));
      return;
    }
    if (connectionRef.current) return;
    setSensor((s) => ({ ...s, status: "connecting", message: null }));
    const connection = new SensorConnection({ onReading, onDisconnect: onSensorLost });
    try {
      await connection.connect();
      connectionRef.current = connection;
      sensorConnectedRef.current = true;
      queue({ kind: "CONNECT", occurredAt: new Date().toISOString() });
      setSensor((s) => ({ ...s, status: "connected", message: null }));
      if (cameraRef.current?.active) stopCamera();
      toast("success", "Sensor connected", "Slouch detection is active.");
    } catch (err) {
      const cancelled = err instanceof DOMException && err.name === "NotFoundError";
      setSensor((s) => ({ ...s, status: "idle", message: cancelled ? null : errorMessage(err) }));
      if (!cancelled) toast("error", "Couldn't connect to the sensor", errorMessage(err));
    }
  }, [onReading, onSensorLost, queue, stopCamera, toast]);

  const disconnectSensor = useCallback(async () => {
    const connection = connectionRef.current;
    connectionRef.current = null;
    sensorConnectedRef.current = false;
    await connection?.disconnect();
    for (const e of detectorRef.current.reset(Date.now())) handleEventRef.current(e);
    queue({ kind: "DISCONNECT", occurredAt: new Date().toISOString() });
    setSensor((s) => ({ ...s, status: "idle", distanceCm: null, present: false, slouching: false, message: null }));
    setSlouchSince(null);
  }, [queue]);

  const takeBreak = useCallback(async () => {
    clockRef.current = { ...clockRef.current, continuousActiveSeconds: 0 };
    setClock(clockRef.current);
    breakNotifiedRef.current = false;
    setBreakDue(false);
    try {
      const res = await api.logActivity("BREAK");
      toast("success", `Break logged: +${res.activity.points} points`, "Stand up, stretch and rest your eyes.");
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 429)) toast("error", "Couldn't log the break", errorMessage(err));
    }
    socketRef.current?.send({ type: "tip", reason: "break" });
  }, [toast]);

  const snoozeBreak = useCallback(() => {
    snoozeUntilRef.current = Date.now() + SNOOZE_MS;
    breakNotifiedRef.current = false;
    setBreakDue(false);
  }, []);

  useEffect(() => {
    if (!socket) return;
    return socket.subscribe((m) => {
      if (m.type === "presence" && cameraRef.current?.active) {
        const result = { present: m.present, at: Date.now() };
        cameraPresenceRef.current = result;
        setCameraResult(result);
      }
    });
  }, [socket]);

  useEffect(() => {
    if (!settings.cameraConsent && cameraRef.current) stopCamera();
  }, [settings.cameraConsent, stopCamera]);

  useEffect(() => {
    let cancelled = false;
    api
      .activeSession()
      .then((s) => {
        if (cancelled || !s) return;
        sessionRef.current = s;
        setSession(s);
        clockRef.current = { activeSeconds: s.activeSeconds, idleSeconds: s.idleSeconds, continuousActiveSeconds: 0, awaySeconds: 0 };
        setClock(clockRef.current);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const tick = window.setInterval(() => {
      if (connectionRef.current) onReading(null, Date.now());
      if (!sessionRef.current) return;
      let isPresent = true;
      if (sensorConnectedRef.current) isPresent = detectorRef.current.getState().present;
      else if (cameraRef.current?.active) {
        const cam = cameraPresenceRef.current;
        isPresent = !cam || Date.now() - cam.at > CAMERA_STALE_MS ? true : cam.present;
      }
      setPresent(isPresent);
      const prev = clockRef.current;
      const result = tickClock(prev, isPresent, 1, settingsRef.current);
      pendingRef.current.active += result.clock.activeSeconds - prev.activeSeconds;
      pendingRef.current.idle += result.clock.idleSeconds - prev.idleSeconds;
      clockRef.current = result.clock;
      setClock(result.clock);

      if (result.autoBreak) {
        breakNotifiedRef.current = false;
        setBreakDue(false);
        api
          .logActivity("BREAK")
          .then((res) => toast("success", `Break detected: +${res.activity.points} points`, "Welcome back!"))
          .catch(() => undefined);
      }
      if (result.breakDue && !breakNotifiedRef.current && Date.now() >= snoozeUntilRef.current) {
        breakNotifiedRef.current = true;
        setBreakDue(true);
        if (settingsRef.current.notificationsEnabled) {
          showBrowserNotification(
            "Time for a break",
            `You've been sitting for ${settingsRef.current.workMinutes} minutes. Stand up and stretch for ${settingsRef.current.breakMinutes} minutes.`,
            "break"
          );
        }
      }
      if (result.clock.awaySeconds >= AUTO_STOP_AWAY_SEC) {
        void stopSession();
      }
    }, 1000);
    const beat = window.setInterval(() => void flushHeartbeat(), HEARTBEAT_MS);
    const flush = window.setInterval(() => void flushEvents(), FLUSH_MS);
    return () => {
      window.clearInterval(tick);
      window.clearInterval(beat);
      window.clearInterval(flush);
    };
  }, [flushEvents, flushHeartbeat, onReading, stopSession, toast]);

  useEffect(() => {
    return () => {
      void connectionRef.current?.disconnect();
      cameraRef.current?.stop();
    };
  }, []);

  const value = useMemo<TrackerValue>(
    () => ({
      session,
      clock,
      present,
      presenceSource: sensor.status === "connected" ? "SENSOR" : cameraActive ? "CAMERA" : "MANUAL",
      sensor,
      cameraActive,
      cameraStream,
      cameraResult,
      breakDue,
      slouchSince,
      slouchCountToday,
      autoStart,
      setAutoStart,
      startSession,
      stopSession,
      connectSensor,
      disconnectSensor,
      startCamera,
      stopCamera,
      takeBreak,
      snoozeBreak
    }),
    [session, clock, present, sensor, cameraActive, cameraStream, cameraResult, breakDue, slouchSince, slouchCountToday, autoStart, setAutoStart, startSession, stopSession, connectSensor, disconnectSensor, startCamera, stopCamera, takeBreak, snoozeBreak]
  );

  return <TrackerContext.Provider value={value}>{children}</TrackerContext.Provider>;
}

export function useTracker(): TrackerValue {
  const ctx = useContext(TrackerContext);
  if (!ctx) throw new Error("useTracker must be used inside TrackerProvider");
  return ctx;
}
