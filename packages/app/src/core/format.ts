/** Display formatting for activity dates, in the activity's own timezone (A08). */

const WEEKDAYS_ZH = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
const DEFAULT_TIMEZONE = "Asia/Shanghai";

interface DateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: number;
}

function fallbackParts(ms: number, timezone: string): DateParts | null {
  if (!Number.isFinite(ms)) return null;
  // Phase 1 serves Asia/Shanghai only; unknown zones fall back to UTC+8.
  const offsetMinutes = timezone === "UTC" ? 0 : 480;
  const shifted = new Date(ms + offsetMinutes * 60000);
  if (Number.isNaN(shifted.getTime())) return null;
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    weekday: shifted.getUTCDay(),
  };
}

function partsIn(iso: string, timezone: string): DateParts | null {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  try {
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone || "Asia/Shanghai",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    const found: Record<string, string> = {};
    for (const part of formatter.formatToParts(new Date(ms))) {
      if (part.type !== "literal") found[part.type] = part.value;
    }
    const year = Number(found["year"]);
    const month = Number(found["month"]);
    const day = Number(found["day"]);
    const hour = Number(found["hour"]) % 24;
    const minute = Number(found["minute"]);
    if (![year, month, day, hour, minute].every(Number.isFinite)) {
      return fallbackParts(ms, timezone);
    }
    const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    return { year, month, day, hour, minute, weekday };
  } catch {
    return fallbackParts(ms, timezone);
  }
}

function pad(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

function hourMinute(parts: DateParts): string {
  return `${pad(parts.hour)}:${pad(parts.minute)}`;
}

/** Display name for a city returned by the API ("深圳市" → "深圳"). */
export function cityDisplayName(name: string): string {
  const trimmed = name.trim();
  return trimmed.length > 1 && trimmed.endsWith("市") ? trimmed.slice(0, -1) : trimmed;
}

/** "周六 16:30" — discover and place cards. */
export function activityListTime(iso: string, timezone: string): string {
  const parts = partsIn(iso, timezone);
  if (parts === null) return "";
  return `${WEEKDAYS_ZH[parts.weekday] ?? ""} ${hourMinute(parts)}`;
}

/** "12月31日 周四" or "2027年1月1日 周五" — activity detail date line. */
export function activityDateLine(iso: string, timezone: string, nowMs = Date.now()): string {
  const parts = partsIn(iso, timezone);
  if (parts === null) return "";
  const current = partsIn(new Date(nowMs).toISOString(), timezone);
  const year = current !== null && current.year !== parts.year ? `${parts.year}年` : "";
  const zone = timezoneLabel(timezone);
  return `${year}${parts.month}月${parts.day}日 ${WEEKDAYS_ZH[parts.weekday] ?? ""}${zone.length > 0 ? ` · ${zone}` : ""}`;
}

/** "16:30 – 18:00" — activity detail time range. */
export function activityTimeRange(startsAt: string, endsAt: string, timezone: string): string {
  const start = partsIn(startsAt, timezone);
  const end = partsIn(endsAt, timezone);
  if (start === null || end === null) return "";
  return `${hourMinute(start)} – ${hourMinute(end)}`;
}

/** A compact duration label for an activity time range. */
export function activityDurationLabel(startsAt: string, endsAt: string): string {
  const start = Date.parse(startsAt);
  const end = Date.parse(endsAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return "";
  const minutes = Math.round((end - start) / 60000);
  if (minutes <= 0) return "";
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (hours === 0) return `${remainder}分钟`;
  return remainder === 0 ? `${hours}小时` : `${hours}小时${remainder}分`;
}

/** A Chinese date and local time for timestamps such as notice creation. */
export function activityDateTime(iso: string, timezone: string, nowMs?: number): string {
  const parts = partsIn(iso, timezone);
  if (parts === null) return "";
  const date = activityDateLine(iso, timezone, nowMs);
  const zone = timezoneLabel(timezone);
  const dateWithoutZone = zone.length > 0 ? date.slice(0, -(zone.length + 3)) : date;
  return `${dateWithoutZone} ${hourMinute(parts)}${zone.length > 0 ? ` · ${zone}` : ""}`;
}

export function timezoneLabel(timezone: string): string {
  if (timezone === DEFAULT_TIMEZONE || timezone.length === 0) return "";
  return timezone;
}

/** "12 月 12 日 18:00 结束" — ended activity status line. */
export function activityEndedLine(iso: string, timezone: string): string {
  const parts = partsIn(iso, timezone);
  if (parts === null) return "";
  return `${parts.month} 月 ${parts.day} 日 ${hourMinute(parts)} 结束`;
}

/** Chinese trip card date line, shared with activity detail (J01/J03). */
export function tripDateLabel(iso: string, timezone: string, nowMs?: number): string {
  return activityDateLine(iso, timezone, nowMs);
}

/** Month/day/weekday parts for the warm calendar anchor block when a trip has no cover image. */
export function tripCalendarParts(
  iso: string,
  timezone: string,
): { month: string; day: string; weekday: string } | null {
  const parts = partsIn(iso, timezone);
  if (parts === null) return null;
  return {
    month: `${parts.month}月`,
    day: String(parts.day),
    weekday: WEEKDAYS_ZH[parts.weekday] ?? "",
  };
}

/** Real relative time badge for upcoming/in-progress trips, computed in the activity's timezone. */
export function tripCountdownLabel(
  startsAt: string,
  endsAt: string,
  nowMs: number,
  timezone: string,
): { text: string; tone: "green" | "amber" | "subtle" } | null {
  const startMs = Date.parse(startsAt);
  const endMs = Date.parse(endsAt);
  if (!Number.isFinite(startMs) || !Number.isFinite(nowMs)) return null;
  if (Number.isFinite(endMs) && nowMs >= startMs && nowMs <= endMs) {
    return { text: "进行中", tone: "green" };
  }
  if (startMs < nowMs) return null;
  const startParts = partsIn(startsAt, timezone);
  const nowParts = partsIn(new Date(nowMs).toISOString(), timezone);
  if (startParts === null || nowParts === null) return null;
  const startDay = Date.UTC(startParts.year, startParts.month - 1, startParts.day);
  const nowDay = Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day);
  const diffDays = Math.round((startDay - nowDay) / 86400000);
  if (diffDays <= 0) return { text: "今天出发", tone: "amber" };
  if (diffDays === 1) return { text: "明天", tone: "amber" };
  if (diffDays <= 30) return { text: `${diffDays} 天后`, tone: "subtle" };
  return null;
}

/** Split an ISO instant into the `YYYY-MM-DD` and `HH:mm` inputs of a form. */
export function localDateTimeInput(iso: string, timezone: string): { date: string; time: string } {
  const parts = partsIn(iso, timezone);
  if (parts === null) return { date: "", time: "" };
  return {
    date: `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`,
    time: hourMinute(parts),
  };
}

function offsetMinutesFor(timezone: string): number {
  // Phase 1 cities serve Asia/Shanghai only; UTC is handled for fixtures.
  return timezone === "UTC" ? 0 : 480;
}

/**
 * Convert a form's `YYYY-MM-DD` and `HH:mm` (in the activity timezone) to an
 * RFC 3339 UTC instant. Returns null for impossible dates or malformed input.
 */
export function localDateTimeToIso(date: string, time: string, timezone: string): string | null {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
  const timeMatch = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (dateMatch === null || timeMatch === null) return null;
  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  if (
    !Number.isInteger(year) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null;
  }
  const wall = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const check = new Date(wall);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    check.getUTCHours() !== hour ||
    check.getUTCMinutes() !== minute
  ) {
    return null;
  }
  const ms = wall - offsetMinutesFor(timezone) * 60000;
  return new Date(ms).toISOString();
}
