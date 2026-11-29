// All source times are Asia/Kolkata. We store IST wall-clock as "YYYY-MM-DDTHH:MM:SS+05:30",
// which sorts lexically in time order and lets end-of-day cut-offs be plain string comparisons.

const IST_OFFSET_MS = 330 * 60 * 1000;
const pad = (n: number) => String(n).padStart(2, "0");

function fromUtcMs(utcMs: number): string {
  const d = new Date(utcMs + IST_OFFSET_MS);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}+05:30`;
}

/** Excel serial (days since 1899-12-30, no timezone) read as IST wall-clock. */
function fromExcelSerial(serial: number): string {
  const wallMs = Math.round((serial - 25569) * 86400) * 1000; // wall-clock as if UTC
  return fromUtcMs(wallMs - IST_OFFSET_MS);
}

/** Accepts Excel serials, Date objects, or text (ISO with/without offset, "YYYY-MM-DD HH:MM[:SS]"). */
export function toIst(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number" && Number.isFinite(value)) return fromExcelSerial(value);
  if (value instanceof Date && !Number.isNaN(value.getTime())) return fromUtcMs(value.getTime());
  if (typeof value !== "string") return null;
  const s = value.trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/);
  if (!m) return null;
  const [, y, mo, d, h = "00", mi = "00", se = "00", off] = m;
  const wallMs = Date.UTC(+y!, +mo! - 1, +d!, +h, +mi, +se);
  if (Number.isNaN(wallMs)) return null;
  if (!off) return fromUtcMs(wallMs - IST_OFFSET_MS); // no offset: already IST wall-clock
  if (off === "Z") return fromUtcMs(wallMs);
  const sign = off[0] === "-" ? -1 : 1;
  const digits = off.slice(1).replace(":", "");
  const offMs = sign * (+digits.slice(0, 2) * 60 + +digits.slice(2, 4)) * 60000;
  return fromUtcMs(wallMs - offMs);
}

/** Inclusive end of a selected day (YYYY-MM-DD) in IST, comparable to stored timestamps. */
export function endOfDay(asOf: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf)) throw new Error(`as-of date must be YYYY-MM-DD, got "${asOf}"`);
  return `${asOf}T23:59:59+05:30`;
}

export function onOrBefore(ts: string, cutoff: string): boolean {
  return ts <= cutoff;
}

/** Whole days between two IST timestamps (b - a), floored. */
export function daysBetween(a: string, b: string): number {
  const ms = (t: string) => Date.parse(t);
  return Math.floor((ms(b) - ms(a)) / 86400000);
}

export function dateOf(ts: string): string {
  return ts.slice(0, 10);
}
