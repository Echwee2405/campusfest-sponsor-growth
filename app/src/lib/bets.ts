// Slide 2-3 bets in the app. TypeScript port of strategy/model/bets.py (same bets.json + params.json;
// a test checks parity). Contributions are plan-model outputs (Assumed), not data.

import { runPlan, type PlanParams } from "./plan";

export interface Rule { unit: "count" | "per_week" | "percent" | "inr"; scale_at: number; change_at: number; direction: "higher_is_better" }
export interface Signal { metric: string; check_date: string; scale: string; change: string; stop: string; scale_action: string; change_action: string; stop_action: string; rule: Rule; guardrail?: string }
export interface Bet {
  id: string; name: string; concept: string; evidence: string; owner: string; timeline: string; budget_inr: number; budget_use: string;
  levers: { base: Record<string, number | string>; stretch: Record<string, number | string> };
  score_inputs: { confidence: number; effort_weeks: number }; kpis: string[]; test: string; critical_variable: string; risk: string; signal: Signal;
}
export interface BetsFile {
  season: { start: string; event: string; budget_total_inr: number; budget_label: string };
  baseline: Record<string, number | string>; framework: string; bets: Bet[];
  deprioritized: { name: string; decision: string; budget_inr: number; why: string; signal?: Omit<Signal, "scale" | "change" | "stop"> & Partial<Signal> }[];
  rejected: { name: string; why: string }[];
}

type Vals = Record<string, number>;

function baseVals(p: PlanParams): Vals { return Object.fromEntries(Object.entries(p.scenarios.base).map(([k, v]) => [k, v.value])); }
function stretchVals(p: PlanParams): Vals { return { ...baseVals(p), ...Object.fromEntries(Object.entries(p.scenarios.stretch).map(([k, v]) => [k, v.value])) }; }
function collected(p: PlanParams, v: Vals) {
  const base = baseVals(p);
  const overrides = Object.fromEntries(Object.entries(v).filter(([k, x]) => base[k] !== x));
  return runPlan(p, "base", overrides);
}
function apply(v: Vals, levers: Record<string, number | string>): Vals {
  const out = { ...v };
  for (const [k, x] of Object.entries(levers)) out[k] = typeof x === "string" && x.startsWith("+") ? (out[k] ?? 0) + Number(x.slice(1)) : Number(x);
  return out;
}
function baseline(p: PlanParams, b: BetsFile): Vals {
  const v = baseVals(p);
  for (const [k, x] of Object.entries(b.baseline)) if (!k.startsWith("_")) v[k] = Number(x);
  return v;
}

export interface BetAnalysis {
  ranking: string[]; scores: Record<string, number>;
  scenarios: Record<"base" | "stretch", { baseline_collected_inr: number; baseline_reported_inr: number; target_collected_inr: number; waterfall: { id: string; inr: number }[]; standalone: Record<string, number>; overlap_inr: number }>;
  budget_allocated_inr: number;
}

export function analyseBets(p: PlanParams, b: BetsFile): BetAnalysis {
  const start = baseline(p, b);
  const startRun = collected(p, start);
  const standalone = (s: "base" | "stretch") => Object.fromEntries(b.bets.map((bet) => [bet.id, collected(p, apply(start, bet.levers[s] ?? {})).collected_pre_event_inr - startRun.collected_pre_event_inr]));
  const sa = { base: standalone("base"), stretch: standalone("stretch") };
  const scores = Object.fromEntries(b.bets.map((bet) => {
    const contrib = sa.base[bet.id] || sa.stretch[bet.id] || 0;
    return [bet.id, Math.round((contrib * bet.score_inputs.confidence) / bet.score_inputs.effort_weeks)];
  }));
  const order = [...b.bets].sort((x, y) => scores[y.id]! - scores[x.id]!);
  const scen = (s: "base" | "stretch") => {
    let cur = { ...start }, prev = startRun.collected_pre_event_inr;
    const waterfall = order.map((bet) => { cur = apply(cur, bet.levers[s] ?? {}); const r = collected(p, cur).collected_pre_event_inr; const d = r - prev; prev = r; return { id: bet.id, inr: d }; });
    const target = collected(p, s === "base" ? baseVals(p) : stretchVals(p)).collected_pre_event_inr;
    const total = Object.values(sa[s]).reduce((x, y) => x + y, 0);
    return { baseline_collected_inr: startRun.collected_pre_event_inr, baseline_reported_inr: startRun.reported_cash_inr, target_collected_inr: target, waterfall, standalone: sa[s], overlap_inr: target - startRun.collected_pre_event_inr - total };
  };
  return {
    ranking: order.map((x) => x.id), scores, scenarios: { base: scen("base"), stretch: scen("stretch") },
    budget_allocated_inr: b.bets.reduce((x, y) => x + y.budget_inr, 0) + b.deprioritized.reduce((x, y) => x + y.budget_inr, 0),
  };
}

export type Verdict = "scale" | "change" | "stop";
export function evaluate(rule: Rule, value: number): Verdict {
  return value >= rule.scale_at ? "scale" : value >= rule.change_at ? "change" : "stop";
}
