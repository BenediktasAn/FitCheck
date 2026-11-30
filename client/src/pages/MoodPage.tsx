import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { MOOD_LABELS, type MoodEntryDto } from "@fitcheck/shared";
import { api, errorMessage } from "../lib/api";
import { MOOD_FACES, MoodPicker } from "../components/MoodPicker";
import { EmptyState } from "../components/Spinner";
import { useToast } from "../context/ToastContext";
import { useRealtime } from "../context/RealtimeContext";
import { CHART, axisProps } from "../lib/chartTheme";
import { timeAgo } from "../lib/format";

export function MoodPage() {
  const toast = useToast();
  const { socket } = useRealtime();
  const [score, setScore] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [entries, setEntries] = useState<MoodEntryDto[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api.listMoods(30).then(setEntries).catch((err) => toast("error", "Couldn't load moods", errorMessage(err)));
  }, [toast]);

  useEffect(load, [load]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (score === null) return;
    setBusy(true);
    try {
      await api.addMood({ score, note: note.trim() || undefined });
      toast("success", "Mood saved: +3 points", score <= 2 ? "Thanks for sharing. The assistant has a suggestion for you." : "Thanks for checking in.");
      if (score <= 2) socket?.send({ type: "tip", reason: "mood" });
      setScore(null);
      setNote("");
      load();
    } catch (err) {
      toast("error", "Couldn't save your mood", errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const chartData = [...entries].reverse().map((e) => ({
    time: new Date(e.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric" }),
    score: e.score
  }));

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Mood check-in</h1>
          <p className="muted">Notice how you feel. It only takes a few seconds.</p>
        </div>
      </div>
      <div className="grid grid-2">
        <form className="card" onSubmit={submit}>
          <h3>How are you feeling right now?</h3>
          <MoodPicker value={score} onChange={setScore} />
          <label className="field">
            <span>Anything on your mind? (optional, stored encrypted)</span>
            <textarea value={note} maxLength={500} rows={3} onChange={(e) => setNote(e.target.value)} placeholder="e.g. tired after a long meeting" />
          </label>
          <button className="btn btn-primary" disabled={score === null || busy}>
            Save check-in
          </button>
        </form>
        <div className="card chart-card">
          <h3>Last 30 days</h3>
          {chartData.length < 2 ? (
            <EmptyState title="Not enough check-ins yet" body="Log your mood a few times to see your trend." />
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={chartData}>
                <CartesianGrid stroke={CHART.grid} vertical={false} />
                <XAxis dataKey="time" {...axisProps} />
                <YAxis domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} {...axisProps} width={30} />
                <Tooltip />
                <Line type="monotone" dataKey="score" name="Mood" stroke={CHART.mood} strokeWidth={2.5} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
      <div className="card">
        <h3>Recent check-ins</h3>
        {entries.length === 0 ? (
          <p className="muted">No check-ins yet.</p>
        ) : (
          <ul className="list">
            {entries.slice(0, 15).map((e) => (
              <li key={e.id} className="list-item">
                <span className="mood-face">{MOOD_FACES[e.score]}/5</span>
                <div>
                  <strong>{MOOD_LABELS[e.score]}</strong>
                  {e.note && <p className="muted small">{e.note}</p>}
                </div>
                <span className="muted small push">{timeAgo(e.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
