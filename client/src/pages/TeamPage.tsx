import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { TeamDto, TeamInsightsDto } from "@fitcheck/shared";
import { api, errorMessage } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { Spinner } from "../components/Spinner";
import { CHART, axisProps } from "../lib/chartTheme";
import { shortDate } from "../lib/format";

export function TeamPage() {
  const toast = useToast();
  const { refresh } = useAuth();
  const [team, setTeam] = useState<TeamDto | null | undefined>(undefined);
  const [insights, setInsights] = useState<TeamInsightsDto | null>(null);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");

  const load = useCallback(async () => {
    try {
      const t = await api.myTeam();
      setTeam(t);
      setInsights(t ? await api.teamInsights() : null);
    } catch (err) {
      toast("error", "Couldn't load your team", errorMessage(err));
      setTeam(null);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(action: () => Promise<unknown>, success: string) {
    try {
      await action();
      toast("success", success);
      await Promise.all([load(), refresh()]);
    } catch (err) {
      toast("error", "Something went wrong", errorMessage(err));
    }
  }

  function create(e: FormEvent) {
    e.preventDefault();
    void run(() => api.createTeam(name), "Team created");
  }

  function join(e: FormEvent) {
    e.preventDefault();
    void run(() => api.joinTeam(code), "You joined the team");
  }

  if (team === undefined) return <Spinner />;
  const chartData = insights?.days.map((d) => ({ ...d, label: shortDate(d.date) })) ?? [];

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Team Insights</h1>
          <p className="muted">Anonymous, combined trends for your team. Nobody can see another member's personal data.</p>
        </div>
      </div>
      {!team ? (
        <div className="grid grid-2">
          <form className="card" onSubmit={create}>
            <h3>Create a team</h3>
            <label className="field">
              <span>Team name</span>
              <input value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={60} required />
            </label>
            <div>
              <button className="btn btn-primary">Create team</button>
            </div>
          </form>
          <form className="card" onSubmit={join}>
            <h3>Join a team</h3>
            <label className="field">
              <span>Invite code</span>
              <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={8} placeholder="e.g. 7F3A9C21" required />
            </label>
            <div>
              <button className="btn">Join team</button>
            </div>
          </form>
        </div>
      ) : (
        <>
          <div className="card">
            <div className="card-header">
              <h3>{team.name}</h3>
              <button className="btn btn-small" onClick={() => void run(() => api.leaveTeam(), "You left the team")}>
                Leave team
              </button>
            </div>
            <p>
              Members: <strong>{team.memberCount}</strong>. Invite code: <code className="code">{team.joinCode}</code>
            </p>
          </div>
          {insights && !insights.available ? (
            <div className="card">
              <p>
                Team insights appear once at least {insights.minimumMembers} people have joined, so no single person can be identified. Your team
                has {insights.memberCount} so far. Share the invite code above.
              </p>
            </div>
          ) : (
            insights && (
              <div className="grid grid-2">
                <div className="card chart-card">
                  <h3>Average mood (last 14 days)</h3>
                  <ResponsiveContainer width="100%" height={240}>
                    <LineChart data={chartData}>
                      <CartesianGrid stroke={CHART.grid} vertical={false} />
                      <XAxis dataKey="label" {...axisProps} />
                      <YAxis domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} {...axisProps} width={30} />
                      <Tooltip />
                      <Line dataKey="averageMood" name="Mood" stroke={CHART.mood} strokeWidth={2} connectNulls />
                    </LineChart>
                  </ResponsiveContainer>
                  <p className="muted small">Days with fewer than {insights.minimumMembers} mood check-ins are hidden.</p>
                </div>
                <div className="card chart-card">
                  <h3>Average per person per day</h3>
                  <ResponsiveContainer width="100%" height={240}>
                    <BarChart data={chartData}>
                      <CartesianGrid stroke={CHART.grid} vertical={false} />
                      <XAxis dataKey="label" {...axisProps} />
                      <YAxis {...axisProps} unit="m" width={44} />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="averageActiveMinutes" name="Desk time (min)" fill={CHART.active} />
                      <Bar dataKey="averageSlouchMinutes" name="Too close (min)" fill={CHART.slouch} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )
          )}
        </>
      )}
    </div>
  );
}
