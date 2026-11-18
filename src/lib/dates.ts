export const DEFAULT_TIMEZONE = "Asia/Jakarta"; // UTC+7

const COMMON_TIMEZONES = [
  "Asia/Jakarta",
  "Asia/Bangkok",
  "Asia/Makassar",
  "Asia/Singapore",
  "Asia/Jayapura",
  "Asia/Tokyo",
  "UTC",
  "Europe/London",
  "Europe/Berlin",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "Australia/Sydney",
] as const;

export function getTimezoneOptions(currentTz?: string | null): string[] {
  const detected = getSafeTimeZone();
  return Array.from(
    new Set([DEFAULT_TIMEZONE, currentTz, detected, ...COMMON_TIMEZONES])
  ).filter((tz): tz is string => Boolean(tz));
}

export function isValidTimeZone(timezone: string): boolean {
  if (!timezone || typeof timezone !== "string") return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

export function getSafeTimeZone(timezone?: string | null): string {
  if (timezone && isValidTimeZone(timezone)) {
    return timezone;
  }
  try {
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (detected && isValidTimeZone(detected)) {
      return detected;
    }
    return DEFAULT_TIMEZONE;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

export function getUtcOffsetLabel(
  timezone: string,
  date: Date = new Date()
): string {
  const tz = getSafeTimeZone(timezone);
  const offsetMs = getTimeZoneOffsetMs(date, tz);
  const totalMinutes = Math.round(offsetMs / 60000);
  if (totalMinutes === 0) return "UTC+0";
  const sign = totalMinutes >= 0 ? "+" : "-";
  const absMins = Math.abs(totalMinutes);
  const hours = Math.floor(absMins / 60);
  const mins = absMins % 60;
  return mins === 0
    ? `UTC${sign}${hours}`
    : `UTC${sign}${hours}:${String(mins).padStart(2, "0")}`;
}

export function formatTimezoneWithUtcOffset(timezone: string): string {
  const tz = getSafeTimeZone(timezone);
  const utcLabel = getUtcOffsetLabel(tz);
  return `${utcLabel} (${tz})`;
}

// Formats a Date into YYYY-MM-DD in the user's IANA timezone, never server UTC.
export function getLocalDateString(
  date: Date = new Date(),
  timezone: string = "UTC"
): string {
  const tz = getSafeTimeZone(timezone);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const year = parts.find((p) => p.type === "year")?.value ?? "1970";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

function getTimeZoneOffsetMs(utcInstant: Date, timezone: string): number {
  const tz = getSafeTimeZone(timezone);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(utcInstant);

  const y = Number(parts.find((p) => p.type === "year")?.value ?? 1970);
  const m = Number(parts.find((p) => p.type === "month")?.value ?? 1);
  const d = Number(parts.find((p) => p.type === "day")?.value ?? 1);
  let h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  if (h === 24) h = 0;
  const min = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  const sec = Number(parts.find((p) => p.type === "second")?.value ?? 0);

  const asUtcMs = Date.UTC(y, m - 1, d, h, min, sec);
  const baseMs = Math.floor(utcInstant.getTime() / 1000) * 1000;
  return asUtcMs - baseMs;
}

function getLocalMidnightUtcMs(
  localDateStr: string,
  timezone: string
): number {
  const [yearStr, monthStr, dayStr] = localDateStr.split("-");
  const y = Number(yearStr);
  const m = Number(monthStr);
  const d = Number(dayStr);

  const approxMidnightUtc = new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
  const offset1 = getTimeZoneOffsetMs(approxMidnightUtc, timezone);
  const candidateStart = new Date(approxMidnightUtc.getTime() - offset1);
  const offset2 = getTimeZoneOffsetMs(candidateStart, timezone);
  return approxMidnightUtc.getTime() - offset2;
}

// Returns UTC ISO timestamps corresponding to 00:00:00.000 and 23:59:59.999 in the user's local timezone.
export function getLocalDayBoundaries(
  localDateStr: string,
  timezone: string = "UTC"
): { startIso: string; endIso: string } {
  const startUtcMs = getLocalMidnightUtcMs(localDateStr, timezone);
  const nextLocalDateStr = shiftLocalDate(localDateStr, 1);
  const endUtcMs = getLocalMidnightUtcMs(nextLocalDateStr, timezone) - 1;

  return {
    startIso: new Date(startUtcMs).toISOString(),
    endIso: new Date(endUtcMs).toISOString(),
  };
}

export function shiftLocalDate(
  localDateStr: string,
  deltaDays: number
): string {
  const [y, m, d] = localDateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays, 12, 0, 0));
  return dt.toISOString().slice(0, 10);
}

export function getRecentLocalDateRange(
  endLocalDateStr: string,
  days: number
): string[] {
  const result: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    result.push(shiftLocalDate(endLocalDateStr, -i));
  }
  return result;
}

export function formatReadableLocalDate(localDateStr: string): string {
  const [y, m, d] = localDateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(dt);
}

/** Chronological ISO timestamp comparator handling Postgres offsets and JS `.000Z` consistently. */
export function compareIsoTimestampsAsc(a: string, b: string): number {
  const msA = Date.parse(a);
  const msB = Date.parse(b);
  if (Number.isFinite(msA) && Number.isFinite(msB)) {
    if (msA !== msB) return msA - msB;
  } else if (Number.isFinite(msA) !== Number.isFinite(msB)) {
    return Number.isFinite(msA) ? -1 : 1;
  }
  return a.localeCompare(b);
}

/** Checks whether an ISO timestamp falls inside the given local YYYY-MM-DD day regardless of offset formatting. */
export function isIsoTimestampWithinLocalDay(
  isoTimestamp: string,
  localDateStr: string,
  timezone: string
): boolean {
  const ms = Date.parse(isoTimestamp);
  if (!Number.isFinite(ms)) return false;
  const { startIso, endIso } = getLocalDayBoundaries(localDateStr, timezone);
  return ms >= Date.parse(startIso) && ms <= Date.parse(endIso);
}
