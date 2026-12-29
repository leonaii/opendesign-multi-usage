/** Compact token counts: 934, 65.2K, 2.69M, 71.74M (up to two decimals, trailing zeros dropped). */
export function formatCompact(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "0";
  if (value < 1000) return String(Math.round(value));
  const units = ["", "K", "M", "B", "T"];
  let exponent = Math.min(Math.floor(Math.log10(value) / 3), units.length - 1);
  let rounded = Number((value / 1000 ** exponent).toFixed(2));
  if (rounded >= 1000 && exponent < units.length - 1) {
    exponent += 1;
    rounded = Number((value / 1000 ** exponent).toFixed(2));
  }
  return `${rounded}${units[exponent]}`;
}

export function formatUsd(value: number): string {
  if (!Number.isFinite(value)) return "$0.00";
  const amount = Math.abs(value);
  if (amount === 0) return "$0.00";
  if (amount < 0.0001) return "<$0.0001";
  if (amount < 0.01) return `$${amount.toFixed(4)}`;
  return `$${amount.toFixed(2)}`;
}

export function formatPercent(part: number, total: number): string {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0 || part <= 0) return "0%";
  const pct = (part / total) * 100;
  const rounded = pct >= 10 ? Math.round(pct) : Math.round(pct * 10) / 10;
  return `${rounded}%`;
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/** "2026-12-16" -> "12-16". */
export function formatShortDate(dateKey: string): string {
  return dateKey.length >= 10 ? dateKey.slice(5, 10) : dateKey;
}

type DateParts = { month: string; day: string; hour: string; minute: string; second: string };

function zonedParts(date: Date, timeZone: string | null | undefined): DateParts {
  const fallback: DateParts = {
    month: pad2(date.getMonth() + 1),
    day: pad2(date.getDate()),
    hour: pad2(date.getHours()),
    minute: pad2(date.getMinutes()),
    second: pad2(date.getSeconds()),
  };
  if (!timeZone) return fallback;
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).formatToParts(date);
    const pick = (type: Intl.DateTimeFormatPartTypes) =>
      parts.find((part) => part.type === type)?.value;
    const month = pick("month");
    const day = pick("day");
    const hour = pick("hour");
    const minute = pick("minute");
    const second = pick("second");
    if (!month || !day || !hour || !minute || !second) return fallback;
    return { month, day, hour: hour === "24" ? "00" : hour, minute, second };
  } catch {
    return fallback;
  }
}

/** "MM-DD HH:mm" for a usage record timestamp in the daemon host's time zone. */
export function formatEntryDateTime(iso: string | null, timeZone?: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return "—";
  const parts = zonedParts(date, timeZone);
  return `${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}

/** "HH:mm:ss" used for the last-updated stamp in the daemon host's time zone. */
export function formatClockTime(date: Date, timeZone?: string | null): string {
  if (!Number.isFinite(date.getTime())) return "—";
  const parts = zonedParts(date, timeZone);
  return `${parts.hour}:${parts.minute}:${parts.second}`;
}
