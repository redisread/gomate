/** Date and duration helpers shared by the publish/edit activity time picker. */

import { localDateTimeInput, localDateTimeToIso } from "./format";

export const ACTIVITY_DURATION_OPTIONS = [
  { minutes: 120, label: "2小时" },
  { minutes: 240, label: "4小时" },
  { minutes: 360, label: "6小时" },
  { minutes: 480, label: "8小时" },
  { minutes: 1440, label: "全天" },
] as const;

export interface ActivityTimeDraft {
  startDate: () => string;
  setStartDate: (value: string) => void;
  startTime: () => string;
  setStartTime: (value: string) => void;
  endDate: () => string;
  setEndDate: (value: string) => void;
  endTime: () => string;
  setEndTime: (value: string) => void;
}

function offsetMsFor(timezone: string): number {
  return timezone === "UTC" ? 0 : 8 * 60 * 60 * 1000;
}

function pad(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

export function dateInputFromMs(nowMs: number, timezone = "Asia/Shanghai"): string {
  const date = new Date(nowMs + offsetMsFor(timezone));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

export function formatDateInput(date: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (match === null) return "选择日期";
  return `${Number(match[2])}月${Number(match[3])}日`;
}

export function isValidDateInput(date: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (match === null) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const value = new Date(Date.UTC(year, month - 1, day));
  return (
    value.getUTCFullYear() === year &&
    value.getUTCMonth() === month - 1 &&
    value.getUTCDate() === day
  );
}

export function dateInputWeekday(date: string): number | null {
  if (!isValidDateInput(date)) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (match === null) return null;
  const value = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return value.getUTCDay();
}

export function dateInputLabel(date: string): string {
  const weekday = dateInputWeekday(date);
  const names = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  return weekday === null ? formatDateInput(date) : `${formatDateInput(date)} ${names[weekday]}`;
}

export function weekendDateInput(nowMs: number, timezone = "Asia/Shanghai"): string {
  const today = dateInputFromMs(nowMs, timezone);
  const weekday = dateInputWeekday(today) ?? 1;
  const daysUntilSaturday = weekday === 0 ? 6 : 6 - weekday;
  return shiftDateInput(today, daysUntilSaturday);
}

export function shiftDateInput(date: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (match === null) return date;
  const value = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + days));
  return `${value.getUTCFullYear()}-${pad(value.getUTCMonth() + 1)}-${pad(value.getUTCDate())}`;
}

export function durationLabel(minutes: number): string {
  if (minutes === 1440) return "全天";
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (hours === 0) return `${remainder}分钟`;
  return remainder === 0 ? `${hours}小时` : `${hours}小时${remainder}分`;
}

export function durationForDraft(
  startDate: string,
  startTime: string,
  endDate: string,
  endTime: string,
  timezone = "Asia/Shanghai",
): number {
  const start = localDateTimeToIso(startDate, startTime, timezone);
  const end = localDateTimeToIso(endDate, endTime, timezone);
  if (start === null || end === null) return 120;
  const minutes = Math.round((Date.parse(end) - Date.parse(start)) / 60000);
  return Number.isFinite(minutes) && minutes >= 0 ? minutes : 120;
}

export function endForDuration(
  date: string,
  time: string,
  minutes: number,
  timezone = "Asia/Shanghai",
): { date: string; time: string } | null {
  const start = localDateTimeToIso(date, time, timezone);
  if (start === null || !Number.isFinite(minutes) || minutes < 0) return null;
  return localDateTimeInput(new Date(Date.parse(start) + minutes * 60000).toISOString(), timezone);
}

export function monthInput(date: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? date.slice(0, 7)
    : dateInputFromMs(Date.now()).slice(0, 7);
}

export function calendarDays(month: string): { date: string; day: number; leading: boolean }[] {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (match === null) return [];
  const year = Number(match[1]);
  const monthNumber = Number(match[2]);
  const first = new Date(Date.UTC(year, monthNumber - 1, 1));
  const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const days: { date: string; day: number; leading: boolean }[] = [];
  for (let index = 0; index < first.getUTCDay(); index += 1) {
    days.push({ date: `${month}-leading-${index}`, day: 0, leading: true });
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    days.push({
      date: `${year}-${pad(monthNumber)}-${pad(day)}`,
      day,
      leading: false,
    });
  }
  return days;
}

export function previousMonth(month: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (match === null) return month;
  const value = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 2, 1));
  return `${value.getUTCFullYear()}-${pad(value.getUTCMonth() + 1)}`;
}

export function nextMonth(month: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (match === null) return month;
  const value = new Date(Date.UTC(Number(match[1]), Number(match[2]), 1));
  return `${value.getUTCFullYear()}-${pad(value.getUTCMonth() + 1)}`;
}

export function monthLabel(month: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  return match === null ? month : `${Number(match[1])}年${Number(match[2])}月`;
}
