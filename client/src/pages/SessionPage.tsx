import { useTracker } from "../context/TrackerContext";
import { useAuth } from "../context/AuthContext";
import { formatDuration } from "../lib/format";
import { DistanceGauge } from "../components/DistanceGauge";
import { QuickLog } from "../components/QuickLog";
import { isSerialSupported } from "../lib/serial";
import { CameraPreview } from "../components/CameraPreview";

export function SessionPage() {
  const tracker = useTracker();
  const { user } = useAuth();
  const s = user!.settings;
  const untilBreak = Math.max(0, s.workMinutes * 60 - tracker.clock.continuousActiveSeconds);
  const progress = Math.min(100, (tracker.clock.continuousActiveSeconds / (s.workMinutes * 60)) * 100);
  const sensorOn = tracker.sensor.status === "connected";

  const sourceLabel = {
    SENSOR: "Distance sensor",
    CAMERA: "Camera (fallback)",
    MANUAL: "Manual"
  }[tracker.presenceSource];

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Work session</h1>
          <p className="muted">Track your desk time, posture and breaks.</p>
        </div>
        {tracker.session ? (
          <button className="btn btn-danger" onClick={() => void tracker.stopSession()}>
            Stop session
          </button>
        ) : (
          <button className="btn btn-primary" onClick={() => void tracker.startSession()}>
            Start session
          </button>
        )}
      </div>

      <div className="grid grid-2">
        <div className="card session-card">
          <div className="session-status">
            <span className={`dot ${tracker.session ? (tracker.present ? "dot-live" : "dot-idle") : ""}`} />
            {tracker.session ? (tracker.present ? "You're at your desk" : "You're away") : "Not tracking"}
          </div>
          <div className="big-timer">{formatDuration(tracker.clock.activeSeconds)}</div>
          <p className="muted">Active time this session, idle {formatDuration(tracker.clock.idleSeconds)}</p>
          <div className="progress" aria-label="Time until next break">
            <div className={`progress-fill ${progress >= 100 ? "bad" : ""}`} style={{ width: `${progress}%` }} />
          </div>
          <p className="small">
            {tracker.session
              ? progress >= 100
                ? "Break time! Stand up and stretch."
                : `Next break in ${formatDuration(untilBreak)}`
              : `Breaks every ${s.workMinutes} minutes for ${s.breakMinutes} minutes.`}
          </p>
          <div className="meta-row">
            <span className="pill">Presence: {sourceLabel}</span>
            <span className="pill">Slouch alerts: {tracker.slouchCountToday}</span>
          </div>
          {tracker.session && <QuickLog />}
        </div>

        <div className="card">
          <div className="card-header">
            <h3>Distance sensor</h3>
            <span className={`pill ${sensorOn ? "pill-good" : tracker.sensor.status === "lost" ? "pill-warn" : ""}`}>
              {
                {
                  idle: "Not connected",
                  connecting: "Connecting...",
                  connected: "Connected",
                  lost: "Paused",
                  unsupported: "Not supported"
                }[tracker.sensor.status]
              }
            </span>
          </div>
          {tracker.sensor.status === "unsupported" || !isSerialSupported() ? (
            <p className="muted">
              Your browser can't read USB sensors. Open FitCheck in desktop Chrome or Edge to use slouch detection. Everything else still works here.
            </p>
          ) : (
            <>
              <DistanceGauge distance={tracker.sensor.distanceCm} threshold={s.slouchThresholdCm} max={s.presenceMaxCm} />
              <p className={`posture-state ${tracker.sensor.slouching ? "bad" : sensorOn && tracker.sensor.present ? "good" : ""}`}>
                {!sensorOn
                  ? "Plug in the FitCheck sensor and press Connect."
                  : !tracker.sensor.present
                    ? "Nobody in front of the sensor."
                    : tracker.sensor.slouching
                      ? "Too close: sit back!"
                      : "Good distance"}
              </p>
              {tracker.sensor.message && <p className="form-error">{tracker.sensor.message}</p>}
              <div className="row">
                {sensorOn ? (
                  <button className="btn btn-ghost" onClick={() => void tracker.disconnectSensor()}>
                    Disconnect
                  </button>
                ) : (
                  <button className="btn btn-primary" disabled={tracker.sensor.status === "connecting"} onClick={() => void tracker.connectSensor()}>
                    {tracker.sensor.status === "lost" ? "Reconnect sensor" : "Connect sensor"}
                  </button>
                )}
              </div>
              <label className="switch-row">
                <input type="checkbox" checked={tracker.autoStart} onChange={(e) => tracker.setAutoStart(e.target.checked)} />
                <span>Start a session automatically when I sit down</span>
              </label>
            </>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <h3>Camera presence (fallback)</h3>
            <span className={`pill ${tracker.cameraActive ? "pill-good" : ""}`}>{tracker.cameraActive ? "On" : "Off"}</span>
          </div>
          <p className="muted small">
            Use this only if your chair confuses the distance sensor. Frames are checked for a face in memory and thrown away right after. Only
            "present" or "away" is saved. The preview below is shown only on your screen.
          </p>
          {tracker.cameraActive && <CameraPreview stream={tracker.cameraStream} result={tracker.cameraResult} />}
          {!s.cameraConsent ? (
            <p className="small">Camera use is off. You can allow it in Settings at any time.</p>
          ) : tracker.cameraActive ? (
            <button className="btn btn-ghost" onClick={tracker.stopCamera}>
              Turn camera off
            </button>
          ) : (
            <button className="btn" disabled={sensorOn} onClick={() => void tracker.startCamera()}>
              {sensorOn ? "Sensor is handling presence" : "Use camera for presence"}
            </button>
          )}
        </div>

        <div className="card">
          <h3>How it works</h3>
          <ol className="steps">
            <li>Plug the Arduino sensor into USB and place it on top of your monitor, facing you.</li>
            <li>Press Connect sensor and pick the Arduino port.</li>
            <li>If you stay closer than {s.slouchThresholdCm} cm for {s.slouchDurationSec} seconds, you'll get a posture alert.</li>
            <li>Without a sensor, sessions run in manual mode. Start and stop them yourself.</li>
          </ol>
        </div>
      </div>
    </div>
  );
}
