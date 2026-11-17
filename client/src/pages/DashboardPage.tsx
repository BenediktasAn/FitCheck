import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { DashboardDto, GamificationDto, MoodEntryDto } from "@fitcheck/shared";
import { api, errorMessage } from "../lib/api";
import { formatMinutes, shortDate, timeAgo } from "../lib/format";
import { CHART, axisProps } from "../lib/chartTheme";
import { StatCard } from "../components/StatCard";
import { QuickLog } from "../components/QuickLog";
import { EmptyState, Spinner } from "../components/Spinner";
import { MOOD_FACES } from "../components/MoodPicker";
import { useAuth } from "../context/AuthContext";
import { useTracker } from "../context/TrackerContext";

export function DashboardPage() {
  const { user } = useAuth();
  const tracker = useTracker();
  const [days, setDays] = useState(7);
  const [data, setData] = useState<DashboardDto | null>(null);
  const [game, setGame] = useState<GamificationDto | null>(null);
  const [mood, setMood] = useState<MoodEntryDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [d, g, m] = await Promise.all([api.dashboard(days), api.gamification(), api.latestMood()]);
      setData(d);
      setGame(g);
      setMood(m);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [days]);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) return <EmptyState title="Couldn't load your dashboard" body={error} action={<button className="btn" onClick={load}>Try again</button>} />;
  if (!data || !game) return <Spinner />;

  const chartData = data.days.map((d) => ({ ...d, label: shortDate(d.date) }));
  const slouchShare = data.totals.activeMinutes ? Math.round((data.totals.slouchMinutes / data.totals.activeMinutes) * 100) : 0;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const moodStale = !mood || Date.now() - new Date(mood.createdAt).getTime() > 4 * 3600000;

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>
            {greeting}, {user?.displayName}
          </h1>
          <p className="muted">Here's how your desk time has been going.</p>
        </div>
        <div className="segmented" role="tablist">
          {[7, 30].map((n) => (
            <button key={n} role="tab" aria-selected={days === n} className={days === n ? "active" : ""} onClick={() => setDays(n)}>
              {n} days
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-2">
        <div className="card highlight-card">
          <h3>Today</h3>
          <div className="today-row">
            <div>
              <span className="muted small">Session</span>
              <strong>{tracker.session ? formatMinutes(tracker.clock.activeSeconds / 60) : "Not started"}</strong>
            </div>
            <div>
              <span className="muted small">Points today</span>
              <strong>{game.todayPoints}</strong>
            </div>
            <div>
              <span className="muted small">Streak</span>
              <strong>
                {game.streaks.overall} day{game.streaks.overall === 1 ? "" : "s"}
              </strong>
            </div>
          </div>
          <QuickLog onLogged={load} kinds={["HYDRATION", "STANDING"]} />
          {!tracker.session && (
            <Link to="/session" className="btn btn-primary">
              Start a work session
            </Link>
          )}
        </div>
        <div className="card">
          <h3>How are you feeling?</h3>
          {mood ? (
            <p className="mood-latest">
              Last mood: <strong>{MOOD_FACES[mood.score]} / 5</strong> ({timeAgo(mood.createdAt)})
            </p>
          ) : (
            <p className="muted">You haven't logged your mood yet.</p>
          )}
          <Link to="/mood" className={`btn ${moodStale ? "btn-primary" : ""}`}>
            {moodStale ? "Check in now" : "Update mood"}
          </Link>
        </div>
      </div>

      <div className="grid grid-4">
        <StatCard label="Active desk time" value={formatMinutes(data.totals.activeMinutes)} hint={`last ${days} days`} />
        <StatCard
          label="Too close to screen"
          value={formatMinutes(data.totals.slouchMinutes)}
          hint={`${slouchShare}% of desk time, ${data.totals.slouchCount} alerts`}
          tone={slouchShare > 20 ? "bad" : slouchShare > 10 ? "warn" : "good"}
        />
        <StatCard
          label="Average mood"
          value={data.totals.averageMood === null ? "–" : `${data.totals.averageMood} / 5`}
          tone={data.totals.averageMood === null ? undefined : data.totals.averageMood >= 3.5 ? "good" : data.totals.averageMood >= 2.5 ? "warn" : "bad"}
        />
        <StatCard label="Breaks / Water / Standing" value={`${data.totals.breaks} / ${data.totals.hydration} / ${data.totals.standing}`} />
      </div>

      <div className="grid grid-2">
        <div className="card chart-card">
          <h3>Desk time and slouching</h3>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={chartData}>
              <CartesianGrid stroke={CHART.grid} vertical={false} />
              <XAxis dataKey="label" {...axisProps} />
              <YAxis {...axisProps} unit="m" width={44} />
              <Tooltip />
              <Legend />
              <Bar dataKey="activeMinutes" name="Active (min)" fill={CHART.active} />
              <Bar dataKey="slouchMinutes" name="Too close (min)" fill={CHART.slouch} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="card chart-card">
          <h3>Mood trend</h3>
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={chartData}>
              <CartesianGrid stroke={CHART.grid} vertical={false} />
              <XAxis dataKey="label" {...axisProps} />
              <YAxis domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} {...axisProps} width={30} />
              <Tooltip />
              <Line type="monotone" dataKey="averageMood" name="Mood" stroke={CHART.mood} strokeWidth={2.5} connectNulls dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div className="card chart-card">
          <h3>Average distance from screen</h3>
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={chartData}>
              <CartesianGrid stroke={CHART.grid} vertical={false} />
              <XAxis dataKey="label" {...axisProps} />
              <YAxis {...axisProps} unit="cm" width={50} />
              <Tooltip />
              <Line type="monotone" dataKey="averageDistanceCm" name="Distance (cm)" stroke={CHART.distance} strokeWidth={2.5} connectNulls dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
          <p className="muted small">Your slouch threshold is {user?.settings.slouchThresholdCm} cm.</p>
        </div>
        <div className="card chart-card">
          <h3>Healthy habits</h3>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={chartData}>
              <CartesianGrid stroke={CHART.grid} vertical={false} />
              <XAxis dataKey="label" {...axisProps} />
              <YAxis allowDecimals={false} {...axisProps} width={30} />
              <Tooltip />
              <Legend />
              <Bar dataKey="hydration" name="Water" stackId="a" fill={CHART.hydration} />
              <Bar dataKey="breaks" name="Breaks" stackId="a" fill={CHART.breaks} />
              <Bar dataKey="standing" name="Standing" stackId="a" fill={CHART.standing} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
