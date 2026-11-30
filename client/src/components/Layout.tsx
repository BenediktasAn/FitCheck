import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useRealtime } from "../context/RealtimeContext";
import { useTracker } from "../context/TrackerContext";
import { formatDuration } from "../lib/format";
import { GlobalAlerts } from "./Alerts";

const NAV = [
  { to: "/", label: "Dashboard", end: true },
  { to: "/session", label: "Work Session" },
  { to: "/mood", label: "Mood" },
  { to: "/chat", label: "Assistant" },
  { to: "/rewards", label: "Rewards" },
  { to: "/reports", label: "Reports" },
  { to: "/team", label: "Team" },
  { to: "/settings", label: "Settings" }
];

export function Layout() {
  const { user, logout } = useAuth();
  const { connected } = useRealtime();
  const tracker = useTracker();

  const sensorText =
    tracker.sensor.status === "connected" ? `${tracker.sensor.distanceCm ?? "-"} cm` : tracker.sensor.status === "lost" ? "Paused" : "Not connected";

  return (
    <div className="page-wrap">
      <header className="header">
        <div className="header-inner">
          <NavLink to="/" className="site-title">
            <span className="site-mark" aria-hidden />
            FitCheck
          </NavLink>
          <nav className="menu">
            {NAV.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => (isActive ? "active" : "")}>
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="header-user">
            <span className="avatar">{user?.displayName.slice(0, 1).toUpperCase()}</span>
            <span className="header-name">{user?.displayName}</span>
            <button className="link-btn" onClick={logout}>
              Log out
            </button>
          </div>
        </div>
      </header>
      <div className="statusbar">
        <div className="statusbar-inner">
          <span>
            <span className={`dot ${tracker.session ? (tracker.present ? "dot-live" : "dot-idle") : ""}`} />
            Session:{" "}
            {tracker.session ? (
              <strong>
                {tracker.present ? "Working" : "Away"} · {formatDuration(tracker.clock.activeSeconds)}
              </strong>
            ) : (
              "Not started"
            )}
          </span>
          <span>
            Sensor: <strong>{sensorText}</strong>
          </span>
          <span className={connected ? "" : "status-warn"}>{connected ? "Connected" : "Reconnecting..."}</span>
        </div>
      </div>
      <GlobalAlerts />
      <main className="content">
        <Outlet />
      </main>
      <footer className="footer">FitCheck · Sejong University Software Engineering Project</footer>
    </div>
  );
}
