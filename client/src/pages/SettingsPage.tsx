import { useEffect, useState, type FormEvent } from "react";
import { DEFAULT_SETTINGS, SETTINGS_LIMITS, type UserSettings } from "@fitcheck/shared";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useTracker } from "../context/TrackerContext";
import { api, errorMessage } from "../lib/api";
import { notificationPermission, requestNotificationPermission } from "../lib/notify";

type NumericKey = keyof typeof SETTINGS_LIMITS;

const FIELDS: { key: NumericKey; label: string; unit: string; help: string }[] = [
  { key: "workMinutes", label: "Break reminder after", unit: "min", help: "How long you can sit before FitCheck suggests a break." },
  { key: "breakMinutes", label: "Break length", unit: "min", help: "Time away from the desk that counts as a full break." },
  { key: "slouchThresholdCm", label: "Too close to screen", unit: "cm", help: "Closer than this counts as slouching or leaning in." },
  { key: "slouchDurationSec", label: "Alert after", unit: "sec", help: "How long you have to stay too close before an alert." },
  { key: "presenceMaxCm", label: "Presence range", unit: "cm", help: "Farther than this means you've left the desk." },
  { key: "idleTimeoutSec", label: "Idle after", unit: "sec", help: "Time away before your session counts as idle." },
  { key: "alertCooldownSec", label: "Quiet time between alerts", unit: "sec", help: "Stops repeated posture notifications." }
];

export function SettingsPage() {
  const { user, updateSettings, setUser, logout } = useAuth();
  const tracker = useTracker();
  const toast = useToast();
  const [form, setForm] = useState<UserSettings>(user!.settings);
  const [name, setName] = useState(user!.displayName);
  const [permission, setPermission] = useState(notificationPermission());
  const [deletePassword, setDeletePassword] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => setForm(user!.settings), [user]);

  function set<K extends keyof UserSettings>(key: K, value: UserSettings[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      if (name.trim() !== user!.displayName) setUser(await api.updateProfile(name.trim()));
      await updateSettings(form);
      toast("success", "Settings saved");
    } catch (err) {
      toast("error", "Couldn't save settings", errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function toggleCamera(value: boolean) {
    try {
      await updateSettings({ cameraConsent: value });
      set("cameraConsent", value);
      if (!value) tracker.stopCamera();
      toast("success", value ? "Camera presence allowed" : "Camera turned off", value ? undefined : "Sessions without the sensor are now manual.");
    } catch (err) {
      toast("error", "Couldn't update camera setting", errorMessage(err));
    }
  }

  async function enableNotifications() {
    setPermission(await requestNotificationPermission());
  }

  function calibrate() {
    const d = tracker.sensor.distanceCm;
    if (d === null) return;
    const threshold = Math.max(SETTINGS_LIMITS.slouchThresholdCm[0], Math.min(SETTINGS_LIMITS.slouchThresholdCm[1], Math.round(d * 0.85)));
    set("slouchThresholdCm", threshold);
    toast("info", `Threshold set to ${threshold} cm`, "Press Save to keep it.");
  }

  async function exportData() {
    try {
      const data = await api.exportData();
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = "fitcheck-export.json";
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast("error", "Export failed", errorMessage(err));
    }
  }

  async function deleteAccount() {
    if (!window.confirm("Delete your account and all your data permanently?")) return;
    try {
      await api.deleteAccount(deletePassword);
      logout();
    } catch (err) {
      toast("error", "Couldn't delete the account", errorMessage(err));
    }
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Settings</h1>
          <p className="muted">Tune reminders and posture detection to fit you.</p>
        </div>
      </div>
      <form className="card" onSubmit={save}>
        <h3>Profile</h3>
        <label className="field">
          <span>Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required />
        </label>
        <p className="muted small">Signed in as {user!.email}</p>

        <h3>Reminders and posture</h3>
        <div className="settings-grid">
          {FIELDS.map((f) => (
            <label key={f.key} className="field">
              <span>
                {f.label} ({f.unit})
              </span>
              <input
                type="number"
                min={SETTINGS_LIMITS[f.key][0]}
                max={SETTINGS_LIMITS[f.key][1]}
                value={form[f.key]}
                onChange={(e) => set(f.key, Number(e.target.value))}
                required
              />
              <small className="muted">{f.help}</small>
            </label>
          ))}
        </div>
        <div className="row">
          <button type="button" className="btn" onClick={calibrate} disabled={tracker.sensor.distanceCm === null}>
            Calibrate from my current position
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setForm((f) => ({ ...f, ...DEFAULT_SETTINGS, cameraConsent: f.cameraConsent, tzOffsetMinutes: f.tzOffsetMinutes }))}
          >
            Reset to recommended
          </button>
        </div>
        <p className="muted small">
          To calibrate, sit up straight in your normal position with the sensor connected. The threshold is set a little closer than where you are now.
        </p>

        <h3>Notifications</h3>
        <label className="switch-row">
          <input type="checkbox" checked={form.notificationsEnabled} onChange={(e) => set("notificationsEnabled", e.target.checked)} />
          <span>Show browser notifications for breaks and posture</span>
        </label>
        {permission === "default" && (
          <button type="button" className="btn btn-small" onClick={() => void enableNotifications()}>
            Allow notifications in this browser
          </button>
        )}
        {permission === "denied" && <p className="muted small">Notifications are blocked in your browser settings. In-app alerts still work.</p>}
        <label className="switch-row">
          <input type="checkbox" checked={form.weeklyEmail} onChange={(e) => set("weeklyEmail", e.target.checked)} />
          <span>Email me my weekly report</span>
        </label>

        <div className="form-footer">
          <button className="btn btn-primary" disabled={saving}>
            {saving ? "Saving..." : "Save settings"}
          </button>
        </div>
      </form>

      <div className="card">
        <h3>Privacy</h3>
        <label className="switch-row">
          <input type="checkbox" checked={user!.settings.cameraConsent} onChange={(e) => void toggleCamera(e.target.checked)} />
          <span>Allow the camera to detect if I'm at my desk (fallback only)</span>
        </label>
        <p className="muted small">
          Camera frames are never stored. They are checked in memory and deleted right away. Only "present" or "away" is saved. Mood notes and
          assistant chats are encrypted. All your logs are deleted automatically after 90 days.
        </p>
        <div className="row">
          <button className="btn" onClick={() => void exportData()}>
            Download my data
          </button>
        </div>
      </div>

      <div className="card danger-zone">
        <h3>Delete account</h3>
        <p className="muted small">This permanently removes your account and all your data.</p>
        <div className="row">
          <input type="password" placeholder="Confirm with your password" value={deletePassword} onChange={(e) => setDeletePassword(e.target.value)} aria-label="Password" />
          <button className="btn btn-danger" disabled={!deletePassword} onClick={() => void deleteAccount()}>
            Delete account
          </button>
        </div>
      </div>
    </div>
  );
}
