import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { WeeklyReportDto } from "@fitcheck/shared";
import { api, errorMessage } from "../lib/api";
import { useToast } from "../context/ToastContext";
import { StatCard } from "../components/StatCard";
import { EmptyState, Spinner } from "../components/Spinner";
import { formatMinutes, shortDate } from "../lib/format";
import { CHART, axisProps } from "../lib/chartTheme";

function delta(current: number, previous: number | undefined, lowerIsBetter = false) {
  if (previous === undefined) return undefined;
  const diff = Math.round(current - previous);
  if (diff === 0) return "same as last week";
  const better = lowerIsBetter ? diff < 0 : diff > 0;
  return <span className={better ? "text-good" : "text-bad"}>{`${diff > 0 ? "+" : ""}${diff} min vs last week`}</span>;
}

export function ReportsPage() {
  const toast = useToast();
  const [reports, setReports] = useState<WeeklyReportDto[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .reports()
      .then((r) => {
        setReports(r);
        setSelected(r[0]?.id ?? null);
      })
      .catch((err) => toast("error", "Couldn't load reports", errorMessage(err)));
  }, [toast]);

  async function generate(week: "current" | "previous") {
    setBusy(true);
    try {
      const report = await api.generateReport(week);
      setReports((prev) => [report, ...(prev ?? []).filter((r) => r.id !== report.id)].sort((a, b) => b.weekStart.localeCompare(a.weekStart)));
      setSelected(report.id);
    } catch (err) {
      toast("error", "Couldn't create the report", errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (!reports) return <Spinner />;
  const report = reports.find((r) => r.id === selected) ?? null;
  const d = report?.data;

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Weekly reports</h1>
          <p className="muted">A new report is created every Monday. You can also make one now.</p>
        </div>
        <div className="row">
          <button className="btn" disabled={busy} onClick={() => void generate("previous")}>
            Last week
          </button>
          <button className="btn btn-primary" disabled={busy} onClick={() => void generate("current")}>
            This week so far
          </button>
        </div>
      </div>
      {reports.length === 0 || !d ? (
        <EmptyState title="No reports yet" body="Create one for this week to see your summary." />
      ) : (
        <>
          <div className="segmented wrap">
            {reports.map((r) => (
              <button key={r.id} className={r.id === selected ? "active" : ""} onClick={() => setSelected(r.id)}>
                Week of {r.weekStart}
              </button>
            ))}
          </div>
          <div className="card">
            <h3>
              {d.weekStart} – {d.weekEnd}
            </h3>
            <ul className="highlights">
              {d.highlights.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          </div>
          <div className="grid grid-4">
            <StatCard label="Desk time" value={formatMinutes(d.totals.activeMinutes)} hint={delta(d.totals.activeMinutes, d.previousWeek?.activeMinutes)} />
            <StatCard
              label="Time too close to screen"
              value={formatMinutes(d.totals.slouchMinutes)}
              hint={delta(d.totals.slouchMinutes, d.previousWeek?.slouchMinutes, true) ?? `${Math.round(d.slouchShare * 100)}% of desk time`}
              tone={d.slouchShare > 0.2 ? "bad" : d.slouchShare > 0.1 ? "warn" : "good"}
            />
            <StatCard label="Sessions" value={d.sessionCount} hint={`longest ${formatMinutes(d.longestSessionMinutes)}`} />
            <StatCard label="Average mood" value={d.totals.averageMood === null ? "–" : `${d.totals.averageMood} / 5`} />
          </div>
          <div className="grid grid-2">
            <div className="card chart-card">
              <h3>Daily desk time vs. slouching</h3>
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={d.days.map((x) => ({ ...x, label: shortDate(x.date) }))}>
                  <CartesianGrid stroke={CHART.grid} vertical={false} />
                  <XAxis dataKey="label" {...axisProps} />
                  <YAxis {...axisProps} unit="m" width={44} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="activeMinutes" name="Active" fill={CHART.active} />
                  <Bar dataKey="slouchMinutes" name="Too close" fill={CHART.slouch} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="card">
              <h3>Screen distance by day</h3>
              <table className="table">
                <thead>
                  <tr>
                    <th>Day</th>
                    <th>Avg distance</th>
                    <th>Alerts</th>
                    <th>Too close</th>
                  </tr>
                </thead>
                <tbody>
                  {d.days.map((x) => (
                    <tr key={x.date}>
                      <td>{shortDate(x.date)}</td>
                      <td>{x.averageDistanceCm === null ? "–" : `${x.averageDistanceCm} cm`}</td>
                      <td>{x.slouchCount}</td>
                      <td>{formatMinutes(x.slouchMinutes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
