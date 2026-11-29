export function inr(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "n/a";
  if (n < 0) return `−${inr(-n)}`;
  const a = Math.abs(n);
  if (a >= 1e7) return `₹${(n / 1e7).toFixed(2)} Cr`;
  if (a >= 1e5) return `₹${(n / 1e5).toFixed(1)}L`;
  return `₹${Math.round(n).toLocaleString("en-IN")}`;
}
export function inrFull(n: number): string { return `₹${Math.round(n).toLocaleString("en-IN")}`; }
export function pct(x: number | null | undefined, digits = 0): string {
  return x === null || x === undefined || !Number.isFinite(x) ? "n/a" : `${(x * 100).toFixed(digits)}%`;
}
export function num(n: number): string { return Math.round(n).toLocaleString("en-IN"); }
export function day(ts: string): string { return ts.slice(0, 10); }
export const STAGE_LABEL: Record<string, string> = {
  prospecting: "Prospecting", contacted: "Contacted", proposal_sent: "Proposal sent", negotiating: "Negotiating",
  partner_confirmed: "Confirmed", lost: "Lost", withdrawn: "Withdrawn", unstaged: "No stage yet",
};
