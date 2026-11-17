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
  { to: "/rewards", label: "Rewards" },
  { to: "/reports", label: "Reports" },
  { to: "/settings", label: "Settings" }
];

export function Layout() {
  const { user, logout } = useAuth();
  const { connected } = useRealtime();
  const tracker = useTracker();

  const sensorText =
    tracker.sensor.status === "connected" ? `${tracker.sensor.distanceCm ?? "-"} cm` : tracker.sensor.status === "lost" ? "paused" : "not connected";

  return (
    <div className="page-wrap">
      <header className="header">
        <div className="header-inner">
          <span className="site-title">FitCheck</span>
          <span className="header-user">
            Logged in as <strong>{user?.displayName}</strong> |{" "}
            <button className="link-btn" onClick={logout}>
              Log out
            </button>
          </span>
        </div>
        <nav className="menu">
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => (isActive ? "active" : "")}>
              {item.label}
            </NavLink>
          ))}
        </nav>
      </header>
      <div className="statusbar">
        <span>
          Session:{" "}
          {tracker.session ? (
            <strong>
              {tracker.present ? "working" : "away"} ({formatDuration(tracker.clock.activeSeconds)})
            </strong>
          ) : (
            "none"
          )}
        </span>
        <span>Sensor: {sensorText}</span>
        <span>Server: {connected ? "connected" : "reconnecting..."}</span>
      </div>
      <GlobalAlerts />
      <main className="content">
        <Outlet />
      </main>
      <footer className="footer">FitCheck, Sejong University Software Engineering Project</footer>
    </div>
  );
}
