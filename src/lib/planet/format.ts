const TIME = /^(\d{1,2})(?::?(\d{2}))?\s*(a|am|p|pm)?$/i;

/** Reads "9", "930", "9:30pm", "21:30". Returns minutes after midnight. */
export function parseTime(input: string): number | null {
  const match = TIME.exec(input.trim());
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = Number(match[2] ?? 0);
  const half = match[3]?.toLowerCase()[0];
  if (minutes > 59 || hours > 23) return null;
  if (half) {
    if (hours < 1 || hours > 12) return null;
    hours = (hours % 12) + (half === "p" ? 12 : 0);
  }
  return hours * 60 + minutes;
}

/** Reads "45", "45m", "2h", "1.5h", "1h30". Returns minutes. */
export function parseDuration(input: string): number | null {
  const text = input.trim().toLowerCase().replace(/\s+/g, "");
  const hours = /^(\d+(?:\.\d+)?)h(?:(\d{1,2})m?)?$/.exec(text);
  const total = hours
    ? Number(hours[1]) * 60 + Number(hours[2] ?? 0)
    : /^\d+m?$/.test(text)
      ? parseInt(text, 10)
      : null;
  if (total === null || total <= 0 || total > 24 * 60) return null;
  return Math.round(total);
}

const INLINE_TIME =
  /(?:^|\s)(?:at\s+|@\s*)?(\d{1,2}(?::\d{2})?\s?(?:am|pm)|\d{1,2}:\d{2})(?=\s|$)/i;

/** Pulls a time out of a typed stop: "Dinner at 7pm" is "Dinner" at 19:00. */
export function splitTime(input: string): { text: string; time?: number } {
  const match = INLINE_TIME.exec(input);
  const time = match ? parseTime(match[1]) : null;
  if (!match || time === null) return { text: input.trim() };
  const text = (
    input.slice(0, match.index) +
    " " +
    input.slice(match.index + match[0].length)
  )
    .replace(/\s+/g, " ")
    .trim();
  return { text, time };
}

export function formatTime(minutes: number, locale?: string): string {
  const wrapped = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return new Intl.DateTimeFormat(locale, {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(wrapped * 60_000);
}

export function formatDuration(minutes: number): string {
  const total = Math.max(1, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} hr` : `${h} hr ${m} min`;
}

export function formatDistance(meters: number, locale?: string): string {
  const resolved = locale ?? new Intl.NumberFormat().resolvedOptions().locale;
  const imperial = /-(US|GB|LR|MM)\b/.test(resolved);
  const value = meters / (imperial ? 1609.344 : 1000);
  return `${value.toFixed(value < 10 ? 1 : 0)} ${imperial ? "mi" : "km"}`;
}

/** The calendar date of day `index`, computed in UTC so DST never shifts it. */
export function dayDate(startDate: string, index: number): Date {
  const date = new Date(`${startDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + index);
  return date;
}

export function formatDay(startDate: string, index: number): string {
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(dayDate(startDate, index));
}

export function formatRange(startDate: string, days: number): string {
  const format = new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
  const start = dayDate(startDate, 0);
  return days < 2
    ? format.format(start)
    : format.formatRange(start, dayDate(startDate, days - 1));
}
