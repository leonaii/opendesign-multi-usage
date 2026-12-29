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

/** Local "MM-DD HH:mm" for a usage record timestamp. */
export function formatEntryDateTime(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return "—";
  return `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

/** Local "HH:mm:ss" used for the last-updated stamp. */
export function formatClockTime(date: Date): string {
  if (!Number.isFinite(date.getTime())) return "—";
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
}
