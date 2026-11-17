import type { DashboardDto, WeeklyReportData } from "@fitcheck/shared";

export function buildHighlights(
  totals: DashboardDto["totals"],
  sessionCount: number,
  slouchShare: number,
  previous: WeeklyReportData["previousWeek"]
): string[] {
  const out: string[] = [];
  if (sessionCount === 0) {
    out.push("No work sessions were recorded this week. Start a session to see your posture and focus trends.");
    return out;
  }
  out.push(`You worked ${Math.round(totals.activeMinutes / 60 * 10) / 10} hours across ${sessionCount} session${sessionCount === 1 ? "" : "s"}.`);
  if (slouchShare > 0.2) {
    out.push(`You sat too close to the screen for ${Math.round(slouchShare * 100)}% of your working time. Try moving your monitor back or raising it to eye level.`);
  } else if (totals.slouchCount > 0) {
    out.push(`Good posture overall: only ${Math.round(slouchShare * 100)}% of your working time was spent too close to the screen.`);
  } else {
    out.push("No slouching was detected this week. Great posture!");
  }
  const hours = totals.activeMinutes / 60;
  if (hours > 0 && totals.breaks / hours < 0.5) {
    out.push("You took fewer breaks than recommended. Aim for a short break at least every hour.");
  }
  if (totals.hydration < 14) {
    out.push(`You logged water ${totals.hydration} time${totals.hydration === 1 ? "" : "s"}. Aim for at least two check-ins a day.`);
  }
  if (totals.averageMood !== null) {
    if (totals.averageMood < 2.5) out.push("Your mood was lower than usual. Consider talking to someone you trust and planning restful breaks.");
    else if (totals.averageMood >= 4) out.push("Your mood was consistently positive this week.");
  }
  if (previous) {
    const diff = totals.slouchMinutes - previous.slouchMinutes;
    if (diff < -5) out.push(`You spent ${Math.round(-diff)} fewer minutes slouching than last week.`);
    if (diff > 5) out.push(`You spent ${Math.round(diff)} more minutes slouching than last week.`);
  }
  return out;
}
