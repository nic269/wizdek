type DateInput = Date | string | null | undefined;

const toDate = (value: DateInput) =>
  value === null || value === undefined ? null : new Date(value);

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

// Dates read the same on every machine: "7 Dec 2026" and a 24-hour "16:33",
// in the viewer's own time zone.
const LOCALE = "en-GB";
const TIME = new Intl.DateTimeFormat(LOCALE, {
  hour: "2-digit",
  hourCycle: "h23",
  minute: "2-digit",
});
const TIME_WITH_SECONDS = new Intl.DateTimeFormat(LOCALE, {
  hour: "2-digit",
  hourCycle: "h23",
  minute: "2-digit",
  second: "2-digit",
});
const DAY_MONTH = new Intl.DateTimeFormat(LOCALE, {
  day: "numeric",
  month: "short",
});
const DAY_MONTH_YEAR = new Intl.DateTimeFormat(LOCALE, {
  day: "numeric",
  month: "short",
  year: "numeric",
});

/** "16:33". */
export const formatTime = (value: Date | string | number): string =>
  TIME.format(new Date(value));

/** "16:33:07". */
export const formatTimeWithSeconds = (value: Date | string | number): string =>
  TIME_WITH_SECONDS.format(new Date(value));

/** "7 Dec". */
export const formatShortDate = (value: Date | string | number): string =>
  DAY_MONTH.format(new Date(value));

/** "7 Dec 2026". */
export const formatDate = (value: Date | string | number): string =>
  DAY_MONTH_YEAR.format(new Date(value));

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

/**
 * "just now", "2 min ago", "09:25" today, "Yesterday", then "12 Oct".
 * Lists use it for recency; exact times stay in titles and detail views.
 */
export const formatRelative = (value: DateInput, now = new Date()): string => {
  const date = toDate(value);
  if (!date) {
    return "never";
  }
  const elapsed = now.getTime() - date.getTime();
  if (elapsed < MINUTE) {
    return "just now";
  }
  if (elapsed < HOUR) {
    return `${Math.floor(elapsed / MINUTE)} min ago`;
  }
  if (sameDay(date, now)) {
    return formatTime(date);
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(date, yesterday)) {
    return "Yesterday";
  }
  return formatShortDate(date);
};

/** The short age a sidebar row shows: "Just now", "12 min", "3 h", "Yesterday", "5 d", then "12 Oct". */
export const formatAge = (value: DateInput, now = new Date()): string => {
  const date = toDate(value);
  if (!date) {
    return "";
  }
  const elapsed = now.getTime() - date.getTime();
  if (elapsed < MINUTE) {
    return "Just now";
  }
  if (elapsed < HOUR) {
    return `${Math.floor(elapsed / MINUTE)} min`;
  }
  if (sameDay(date, now)) {
    return `${Math.floor(elapsed / HOUR)} h`;
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(date, yesterday)) {
    return "Yesterday";
  }
  const days = Math.floor(elapsed / (24 * HOUR));
  if (days < 7) {
    return `${Math.max(days, 2)} d`;
  }
  return formatShortDate(date);
};

/** "Today 16:00", "Yesterday 23:40" or "12 Oct, 16:00". */
export const formatWhen = (value: DateInput, now = new Date()): string => {
  const date = toDate(value);
  if (!date) {
    return "never";
  }
  const time = formatTime(date);
  if (sameDay(date, now)) {
    return `Today ${time}`;
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(date, yesterday)) {
    return `Yesterday ${time}`;
  }
  return `${formatShortDate(date)}, ${time}`;
};

/** A full timestamp for titles: "14 Oct 2026, 21:25". */
export const formatDateTime = (value: DateInput): string => {
  const date = toDate(value);
  return date ? `${formatDate(date)}, ${formatTime(date)}` : "never";
};

/** "41s", "3m 1s", "1h 4m": elapsed between two moments, or until now. */
export const formatDuration = (start: DateInput, end?: DateInput): string => {
  const from = toDate(start);
  if (!from) {
    return "—";
  }
  const to = toDate(end) ?? new Date();
  const seconds = Math.max(
    0,
    Math.round((to.getTime() - from.getTime()) / 1000)
  );
  if (seconds < 60) {
    return `${seconds}s`;
  }
  const minutes = Math.floor(seconds / 60);
  return minutes < 60
    ? `${minutes}m ${seconds % 60}s`
    : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
};

const BYTE_UNITS = ["B", "KB", "MB", "GB", "TB"] as const;

/** "48.2 MB" from a byte count, sent as a decimal string for large files. */
export const formatBytes = (value: string | number | null): string => {
  if (value === null) {
    return "—";
  }
  let size = Number(value);
  let unit = 0;
  while (size >= 1024 && unit < BYTE_UNITS.length - 1) {
    size /= 1024;
    unit += 1;
  }
  return `${unit === 0 ? size : size.toFixed(1)} ${BYTE_UNITS[unit]}`;
};

export const plural = (count: number, word: string, many = `${word}s`) =>
  `${count.toLocaleString()} ${count === 1 ? word : many}`;
