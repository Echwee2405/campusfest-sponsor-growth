// Next-edition plan model (slide 1). TypeScript port of strategy/model/model.py; both read the
// same params.json, and a test checks this port reproduces the Python results.
// All outputs are planning estimates (Assumed), not data.

export interface Param { value: number; label: "Sourced" | "Assumed"; basis: string }
export interface PlanParams { event_date: string; scenarios: { base: Record<string, Param>; stretch: Record<string, Param> } }

const PROPOSAL_SHARE = 46 / 58; // Sourced: share of 2025 opportunities that reached proposal_sent
const COLD_CONVERSATION_RATE = 74 / 141; // Sourced: 2025 cold brands responded / reached

export interface PlanResult {
  scenario: string; prospects: number; conversations: number; opportunities: number; proposals: number;
  signed: number; net_signed: number; reported_cash_inr: number; collected_pre_event_inr: number;
  capacity_opps: number; capacity_used: number; capacity_binding: boolean;
  inputs: Record<string, { value: number; label: string; basis: string; overridden?: boolean }>;
}

const r = (x: number, d = 0) => { const f = 10 ** d; return Math.round(x * f) / f; };
const roundTo = (x: number, place: number) => Math.round(x / place) * place; // place 1000 => nearest thousand

export function resolveParams(p: PlanParams, scenario: "base" | "stretch", overrides: Record<string, number> = {}) {
  const merged: PlanResult["inputs"] = {};
  for (const [k, v] of Object.entries(p.scenarios.base)) merged[k] = { ...v };
  if (scenario === "stretch") for (const [k, v] of Object.entries(p.scenarios.stretch)) merged[k] = { ...v };
  for (const [k, v] of Object.entries(overrides)) {
    if (!(k in merged)) throw new Error(`Unknown plan input "${k}". Known: ${Object.keys(merged).join(", ")}`);
    if (!Number.isFinite(v) || v < 0) throw new Error(`Plan input "${k}" must be a non-negative number.`);
    merged[k] = { ...merged[k]!, value: v, label: "Assumed", basis: "What-if override", overridden: true };
  }
  return merged;
}

export function runPlan(params: PlanParams, scenario: "base" | "stretch" = "base", overrides: Record<string, number> = {}): PlanResult {
  const inputs = resolveParams(params, scenario, overrides);
  const p = (k: string) => inputs[k]!.value;
  const renew = p("renewal_pool_cash_partners") * p("renewal_rate");
  let warmOpps = p("new_warm_brands") * p("warm_brand_to_opp");
  let coldOpps = p("cold_brands") * p("cold_brand_to_opp");
  const demand = renew + warmOpps + coldOpps;
  const cap = p("opps_per_owner_cap") * p("owners");
  const scale = demand ? Math.min(1, cap / demand) : 1;
  if (scale < 1) { // capacity goes to renewals and warm first (higher yield); cold absorbs the cut
    coldOpps = Math.min(coldOpps, Math.max(0, cap - renew - warmOpps));
    warmOpps = Math.min(warmOpps, cap - renew);
  }
  const newSigned = warmOpps * p("warm_opp_to_close") + coldOpps * p("cold_opp_to_close");
  const signed = renew + newSigned;
  const keep = 1 - p("reversal_rate");
  const reported = renew * keep * p("avg_cash_deal_inr") * p("renewal_value_uplift") + newSigned * keep * p("cash_share") * p("avg_cash_deal_inr");
  const collected = reported * (p("advance_share") + (1 - p("advance_share")) * p("balance_collected_pre_event"));
  const opps = renew + warmOpps + coldOpps;
  return {
    scenario, inputs,
    prospects: p("renewal_pool_cash_partners") + p("new_warm_brands") + p("cold_brands"),
    conversations: Math.round(p("renewal_pool_cash_partners") + p("new_warm_brands") + p("cold_brands") * COLD_CONVERSATION_RATE),
    opportunities: r(opps, 1), proposals: r(renew + (warmOpps + coldOpps) * PROPOSAL_SHARE, 1),
    signed: r(signed, 1), net_signed: r(signed * keep, 1),
    reported_cash_inr: roundTo(reported, 1000), collected_pre_event_inr: roundTo(collected, 1000),
    capacity_opps: cap, capacity_used: r(opps / cap, 2), capacity_binding: scale < 1,
  };
}
