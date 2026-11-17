const DAY_MS = 86400000;

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

export function startOfDayUtc(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export function startOfLocalDay(date: Date, offsetMinutes = 0): Date {
  const shifted = new Date(date.getTime() + offsetMinutes * 60000);
  return new Date(startOfDayUtc(shifted).getTime() - offsetMinutes * 60000);
}

export function dayKey(date: Date, offsetMinutes = 0): string {
  return new Date(date.getTime() + offsetMinutes * 60000).toISOString().slice(0, 10);
}

export function startOfWeekLocal(date: Date, offsetMinutes = 0): Date {
  const dayStart = startOfLocalDay(date, offsetMinutes);
  const weekday = new Date(dayStart.getTime() + offsetMinutes * 60000).getUTCDay();
  return addDays(dayStart, -((weekday + 6) % 7));
}

export function startOfWeekUtc(date: Date): Date {
  return startOfWeekLocal(date, 0);
}

export function dayKeys(from: Date, days: number, offsetMinutes = 0): string[] {
  return Array.from({ length: days }, (_, i) => dayKey(addDays(from, i), offsetMinutes));
}
