export function DistanceGauge({ distance, threshold, max }: { distance: number | null; threshold: number; max: number }) {
  const scale = Math.max(max, threshold + 20);
  const pct = distance === null ? 0 : Math.min(100, (distance / scale) * 100);
  const thresholdPct = (threshold / scale) * 100;
  const tooClose = distance !== null && distance < threshold;
  return (
    <div className="gauge" aria-label="Distance from screen">
      <div className="gauge-track">
        <div className="gauge-zone" style={{ width: `${thresholdPct}%` }} />
        <div className={`gauge-fill ${tooClose ? "bad" : "good"}`} style={{ width: `${pct}%` }} />
        <div className="gauge-marker" style={{ left: `${thresholdPct}%` }} title={`Threshold ${threshold} cm`} />
      </div>
      <div className="gauge-labels">
        <span>Screen</span>
        <span>{distance === null ? "No reading" : `${distance} cm`}</span>
        <span>{scale} cm</span>
      </div>
    </div>
  );
}
