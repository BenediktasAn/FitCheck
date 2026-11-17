import { useCallback, useEffect, useState } from "react";
import type { ActivityDto, GamificationDto } from "@fitcheck/shared";
import { api, errorMessage } from "../lib/api";
import { QuickLog } from "../components/QuickLog";
import { StatCard } from "../components/StatCard";
import { EmptyState, Spinner } from "../components/Spinner";
import { timeAgo } from "../lib/format";

const KIND_LABEL = { HYDRATION: "Water", BREAK: "Break", STANDING: "Standing" } as const;

export function RewardsPage() {
  const [game, setGame] = useState<GamificationDto | null>(null);
  const [activities, setActivities] = useState<ActivityDto[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [g, a] = await Promise.all([api.gamification(), api.listActivities()]);
      setGame(g);
      setActivities(a);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) return <EmptyState title="Couldn't load rewards" body={error} />;
  if (!game) return <Spinner />;
  const earned = game.badges.filter((b) => b.awardedAt).length;

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Rewards</h1>
          <p className="muted">Earn points for breaks, water, standing and mood check-ins.</p>
        </div>
      </div>
      <div className="grid grid-4">
        <StatCard label="Total points" value={game.totalPoints} hint={`+${game.todayPoints} today`} />
        <StatCard label="Active streak" value={game.streaks.overall} hint="days in a row" />
        <StatCard label="Hydration streak" value={game.streaks.hydration} hint={`${game.todayCounts.HYDRATION} glasses today`} />
        <StatCard label="Badges" value={`${earned} / ${game.badges.length}`} />
      </div>
      <div className="card">
        <h3>Log a healthy habit</h3>
        <QuickLog onLogged={load} />
        <p className="muted small">Points: water +5, standing +10, break +10, mood check-in +3</p>
      </div>
      <div className="card">
        <h3>Badges</h3>
        <div className="badges">
          {game.badges.map((b) => (
            <div key={b.code} className={`badge ${b.awardedAt ? "earned" : "locked"}`}>
              <span className="badge-icon">{b.awardedAt ? "Earned" : "Locked"}</span>
              <strong>{b.title}</strong>
              <span className="muted small">{b.description}</span>
              {b.awardedAt && <span className="small">Earned {timeAgo(b.awardedAt)}</span>}
            </div>
          ))}
        </div>
      </div>
      <div className="card">
        <h3>Recent activity</h3>
        {activities.length === 0 ? (
          <p className="muted">Nothing logged yet.</p>
        ) : (
          <ul className="list">
            {activities.slice(0, 20).map((a) => (
              <li key={a.id} className="list-item">
                <span>{KIND_LABEL[a.kind]}</span>
                <span className="pill pill-good">+{a.points}</span>
                <span className="muted small push">{timeAgo(a.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
