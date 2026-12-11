import { TIME_ZONE } from "@/lib/firm";
import type { Direction, MailMessage, Person } from "@/lib/types";

const dateFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: TIME_ZONE,
  month: "short",
  day: "numeric",
  year: "numeric",
});

const timeFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: TIME_ZONE,
  hour: "numeric",
  minute: "2-digit",
});

const dateKeyFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const utcDateFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
  year: "numeric",
});

const utcWeekdayFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  weekday: "long",
});

export function dateKeyET(iso: string): string {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return "";
  return dateKeyFmt.format(new Date(time));
}

export function formatDateET(iso: string): string {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return "";
  return dateFmt.format(new Date(time));
}

export function formatTimeET(iso: string): string {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return "";
  return timeFmt.format(new Date(time));
}

export function formatStampET(iso: string): string {
  return `${formatDateET(iso)}, ${formatTimeET(iso)} ET`;
}

export function shiftDateKey(dateKey: string, days: number): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  if (!year || !month || !day) return dateKey;
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function isDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function dayLabel(dateKey: string, now: Date): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  const pretty = utcDateFmt.format(utc);
  const today = dateKeyET(now.toISOString());
  if (dateKey === today) return `Today — ${pretty}`;
  if (dateKey === shiftDateKey(today, -1)) return `Yesterday — ${pretty}`;
  return `${utcWeekdayFmt.format(utc)} — ${pretty}`;
}

export function timestamp(iso: string): number {
  const time = Date.parse(iso);
  return Number.isNaN(time) ? 0 : time;
}

export function directionOf(
  message: MailMessage,
  firmMailboxes: string[],
): Direction {
  if (message.isDraft) return "draft";
  const from = message.from.address.toLowerCase();
  return from && firmMailboxes.some((box) => box.toLowerCase() === from)
    ? "outbound"
    : "inbound";
}

export function directionLabel(direction: Direction): string {
  if (direction === "inbound") return "Inbound";
  if (direction === "outbound") return "Outbound";
  return "Draft";
}

export function formatPeople(people: Person[]): string {
  if (people.length === 0) return "—";
  return people
    .map((person) =>
      person.name && person.address
        ? `${person.name} <${person.address}>`
        : person.name || person.address,
    )
    .join(", ");
}

export function mailboxShort(address: string): string {
  const [local] = address.split("@");
  return `${local}@`;
}

export function formatBytes(size: number): string {
  if (!Number.isFinite(size) || size <= 0) return "";
  if (size < 1024) return `${Math.round(size)} B`;
  if (size < 1048576) return `${Math.round(size / 1024)} KB`;
  return `${(size / 1048576).toFixed(1)} MB`;
}

export function cleanSubject(subject: string): string {
  let current = subject.trim();
  let previous = "";
  while (current && current !== previous) {
    previous = current;
    current = current.replace(/^(re|fw|fwd)\s*:\s*/i, "").trim();
  }
  return current || "(No subject)";
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function sortMessages(
  messages: MailMessage[],
  order: "newest" | "oldest",
): MailMessage[] {
  return [...messages].sort((left, right) => {
    const delta = timestamp(left.receivedDateTime) - timestamp(right.receivedDateTime);
    if (delta !== 0) return order === "newest" ? -delta : delta;
    const id = left.id.localeCompare(right.id);
    return order === "newest" ? -id : id;
  });
}

export function matterNumberFromSubject(subject: string): string | null {
  const cleaned = subject.replace(/\s+/g, " ").trim();
  if (!cleaned) return null;
  const labeled = cleaned.match(
    /\b(?:matter|file|our file|no\.?|#)\s*[:#-]?\s*(\d{3,6})\b/i,
  );
  if (labeled) return labeled[1];
  const prefixed = cleaned.match(/^(?:re|fw|fwd)\s*:\s*(\d{4})\b/i);
  if (prefixed) return prefixed[1];
  const numbers = [...cleaned.matchAll(/\b(\d{4})\b/g)].map((match) => match[1]);
  const notYears = numbers.filter((value) => {
    const year = Number(value);
    return !(year >= 1900 && year <= 2099);
  });
  if (notYears.length > 0) return notYears[0];
  if (/\b(?:matter|file)\b/i.test(cleaned) && numbers.length > 0) return numbers[0];
  return null;
}
