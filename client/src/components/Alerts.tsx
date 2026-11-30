import { useTracker } from "../context/TrackerContext";
import { useAuth } from "../context/AuthContext";

export function GlobalAlerts() {
  const tracker = useTracker();
  const { user } = useAuth();
  const breakMinutes = user?.settings.breakMinutes ?? 10;
  const workMinutes = user?.settings.workMinutes ?? 50;

  return (
    <>
      {tracker.sensor.status === "lost" && tracker.session && (
        <div className="banner banner-warning" role="alert">
          <span>
            <strong>Slouch detection paused.</strong> {tracker.sensor.message} Everything else keeps working.
          </span>
          <button className="btn btn-small" onClick={() => void tracker.connectSensor()}>
            Reconnect
          </button>
        </div>
      )}
      {tracker.sensor.slouching && tracker.session && (
        <div className="banner banner-danger" role="alert">
          <span>
            <strong>Too close to the screen.</strong> Sit back so your back touches the chair.
          </span>
        </div>
      )}
      {tracker.breakDue && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="break-title">
          <div className="modal">
            <h2 id="break-title">Time for a break</h2>
            <p>
              You've been working for {workMinutes} minutes. Stand up, stretch and look at something far away for {breakMinutes} minutes.
            </p>
            <div className="modal-actions">
              <button className="btn btn-primary" onClick={() => void tracker.takeBreak()}>
                Take a break
              </button>
              <button className="btn btn-ghost" onClick={tracker.snoozeBreak}>
                Remind me in 5 minutes
              </button>
            </div>
            <p className="muted small">Taking a break also sends a break idea to the Assistant page.</p>
          </div>
        </div>
      )}
    </>
  );
}
