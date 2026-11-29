// Copilot tools. Every number the copilot reports comes from one of these deterministic functions,
// computed on the live dataset (workbook + saved changes) at an as-of date. Outputs are compact
// to keep model cost low, and each carries its source and evidence labels.

import type { Dataset, QualityReport } from "../data/types";
import { STAGE_ORDER, EXIT_STAGES } from "../data/types";
import { snapshot, overview, byCampaign, byOwner, byIndustry, openDeals, weekly } from "../data/metrics";
import { endOfDay } from "../data/time";
import { diagnose } from "../insights";
import { runPlan, type PlanParams } from "../plan";
import { analyseBets, evaluate, type BetsFile } from "../bets";
import { calculate } from "./calc";

export interface TaskRow { id: number; title: string; owner: string; due: string; status: string; priority: string; source: string; detail: string | null }
export interface Observation { bet_id: string; observed_on: string; value: number; note: string | null }
export interface ToolContext { ds: Dataset; quality: QualityReport; tasks: TaskRow[]; defaultAsOf: string; plan: PlanParams; bets?: BetsFile; observations?: Observation[]; today: string }
export interface TaskProposal { title: string; detail: string; owner: string; due: string; priority: "high" | "medium" | "low"; evidence: string }

type S = { type: string; description?: string; enum?: string[]; items?: S; properties?: Record<string, S>; required?: string[] };
export interface ToolDecl { name: string; description: string; parameters?: S }

const asOfParam: S = { type: "STRING", description: "Snapshot date YYYY-MM-DD (end of day IST). Omit for the current default date." };

export const TOOL_DECLS: ToolDecl[] = [
  { name: "get_overview", description: "Headline funnel (brands → opportunities → confirmed), targets vs actuals, reported cash vs in-kind value, open pipeline, rates, activity counts and reversals at a date.", parameters: { type: "OBJECT", properties: { as_of: asOfParam } } },
  { name: "compare_campaigns", description: "Per acquisition campaign: channel, warm/cold, attempts, brands reached/responded/met/qualified, opportunities, confirmed, lost, open, reported cash, response and close rates.", parameters: { type: "OBJECT", properties: { as_of: asOfParam } } },
  { name: "breakdown", description: "Breakdown by deal owner or by brand industry.", parameters: { type: "OBJECT", properties: { dimension: { type: "STRING", enum: ["owner", "industry"] }, as_of: asOfParam }, required: ["dimension"] } },
  { name: "list_deals", description: "List opportunities with stage, value, owner, campaign, days in stage. Filter by stage ('open' = any open stage), owner, campaign name, industry, minimum days in current stage.", parameters: { type: "OBJECT", properties: { as_of: asOfParam, stage: { type: "STRING", enum: ["open", ...STAGE_ORDER, ...EXIT_STAGES, "all"] }, owner: { type: "STRING" }, campaign: { type: "STRING" }, industry: { type: "STRING" }, min_days_in_stage: { type: "NUMBER" }, limit: { type: "NUMBER", description: "Max rows (default 25)." } } } },
  { name: "lookup", description: "Find a brand, opportunity, contact or campaign by name or ID and return its record, stage history, qualification history and interactions up to the date.", parameters: { type: "OBJECT", properties: { query: { type: "STRING" }, as_of: asOfParam }, required: ["query"] } },
  { name: "weekly_trend", description: "Per week (Monday start): replies, meetings held, new confirmations, reversals.", parameters: { type: "OBJECT", properties: { as_of: asOfParam } } },
  { name: "diagnose", description: "Computed findings with evidence and recommended actions: pace vs target, warm vs cold channels, campaigns with no wins, stalled deals, qualified brands without opportunities, reversals, owner load, industry fit.", parameters: { type: "OBJECT", properties: { as_of: asOfParam, stale_days: { type: "NUMBER", description: "Days without a stage change to count as stalled (default 14)." } } } },
  { name: "compare_dates", description: "Headline metrics at two dates and the change between them.", parameters: { type: "OBJECT", properties: { date_a: { type: "STRING" }, date_b: { type: "STRING" } }, required: ["date_a", "date_b"] } },
  { name: "plan_scenario", description: "Next-edition plan model (slide 1): funnel to cash collected before the festival, base or stretch, with optional what-if overrides of inputs. All outputs are planning assumptions, not data. Call with no overrides first to see input names.", parameters: { type: "OBJECT", properties: { scenario: { type: "STRING", enum: ["base", "stretch"] }, overrides: { type: "OBJECT", description: "Map of input name to number, e.g. {\"renewal_rate\": 0.3}." } } } },
  { name: "experiments", description: "The five ranked next-edition bets (slide 2-3): score, contribution to cash collected (waterfall, Assumed), budget, owner, KPIs, test design, scale/change/stop thresholds with check dates, recorded readings and the resulting verdict.", parameters: { type: "OBJECT", properties: { bet: { type: "STRING", description: "Optional bet id or name to focus on." } } } },
  { name: "list_tasks", description: "Tasks in the management tool, optionally filtered by status or owner.", parameters: { type: "OBJECT", properties: { status: { type: "STRING", enum: ["open", "in_progress", "done", "cancelled", "active", "all"] }, owner: { type: "STRING" } } } },
  { name: "data_quality", description: "Which workbook is loaded, rows read/used, duplicates removed, data-quality warnings, saved app changes, and what fields the data does NOT contain.", parameters: { type: "OBJECT", properties: {} } },
  { name: "calculate", description: "Exact arithmetic. Use for EVERY number you derive (differences, ratios, percentages, sums). Supports + - * / % and parentheses.", parameters: { type: "OBJECT", properties: { expression: { type: "STRING" } }, required: ["expression"] } },
  { name: "propose_task", description: "Draft a task for the user to review. It is NOT saved; the user must confirm it in the UI. Include the evidence that motivates it.", parameters: { type: "OBJECT", properties: { title: { type: "STRING" }, detail: { type: "STRING" }, owner: { type: "STRING", description: "A real owner name from the data." }, due: { type: "STRING", description: "YYYY-MM-DD" }, priority: { type: "STRING", enum: ["high", "medium", "low"] }, evidence: { type: "STRING" } }, required: ["title", "owner", "due", "evidence"] } },
];

const NOT_IN_DATA = [
  "cash actually received / bank receipts / collection dates (only reported deal value exists)",
  "campaign or outreach spend and costs (no cost per deal possible)",
  "sponsor contract terms, payment terms, invoices",
  "attendee numbers, footfall, weather, venue, ticketing",
  "sponsor satisfaction, renewal intent, activation results",
  "brand revenue, marketing budgets, parent-company relationships",
];

export class ToolError extends Error {}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
function asOfOf(ctx: ToolContext, v: unknown): string {
  if (v === undefined || v === null || v === "") return ctx.defaultAsOf;
  const s = String(v);
  if (!DATE_RE.test(s) || Number.isNaN(Date.parse(s))) throw new ToolError(`as_of must be YYYY-MM-DD, got "${s}".`);
  endOfDay(s);
  return s;
}
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const meta = (ctx: ToolContext, asOf: string) => ({
  as_of: asOf, data_window: `${ctx.ds.event.history_start.slice(0, 10)} to ${ctx.ds.event.history_end.slice(0, 10)}`,
  outside_history: asOf < ctx.ds.event.history_start.slice(0, 10) || asOf > ctx.ds.event.history_end.slice(0, 10) ? "Date is outside the workbook history; only records dated on or before it count." : undefined,
});

function headline(ctx: ToolContext, asOf: string) {
  const o = overview(snapshot(ctx.ds, asOf));
  return {
    confirmed: o.funnel.partnershipsConfirmed, confirmed_goal: o.vsTarget?.confirmed.goal ?? null,
    qualified: o.funnel.brandsQualified, qualified_goal: o.vsTarget?.qualified.goal ?? null,
    opportunities: o.funnel.opportunities, brands_responded: o.funnel.brandsResponded,
    confirmed_cash_reported_inr: o.value.confirmedCashReportedInr, confirmed_in_kind_reported_inr: o.value.confirmedInKindReportedInr,
    open_cash_proposed_inr: o.value.openCashProposedInr, open_deals: o.pipelineCounts.open, replies: o.activity.replies, meetings_held: o.activity.meetingsHeld,
  };
}

export function runTool(name: string, args: Record<string, unknown>, ctx: ToolContext): { result: unknown; proposal?: TaskProposal } {
  const a = args ?? {};
  switch (name) {
    case "get_overview": {
      const asOf = asOfOf(ctx, a.as_of);
      const o = overview(snapshot(ctx.ds, asOf));
      return { result: { ...meta(ctx, asOf), source: "Sourced: workbook + saved app changes", target: o.target && { version: o.target.target_version, effective_from: o.target.effective_at.slice(0, 10), qualified_goal: o.target.qualified_brands_goal, confirmed_goal: o.target.confirmed_partnerships_goal }, funnel: o.funnel, rates: o.rates, value: o.value, stage_counts: o.stageCounts, qualification_counts: o.qualificationCounts, activity: o.activity, pipeline: o.pipelineCounts, reversed_after_confirmation: o.reversedAfterConfirmation, event_start: ctx.ds.event.event_starts_at.slice(0, 10) } };
    }
    case "compare_campaigns": {
      const asOf = asOfOf(ctx, a.as_of);
      const rows = byCampaign(ctx.ds, snapshot(ctx.ds, asOf)).map((c) => ({ ...c, type: ["introduction", "web_inbound"].includes(c.channel) ? "warm" : "cold" }));
      return { result: { ...meta(ctx, asOf), source: "Sourced", note: "Attribution is observational (each record's own campaign field). No spend data exists, so no cost metrics.", campaigns: rows } };
    }
    case "breakdown": {
      const asOf = asOfOf(ctx, a.as_of);
      const snap = snapshot(ctx.ds, asOf);
      if (a.dimension === "owner") return { result: { ...meta(ctx, asOf), source: "Sourced", owners: byOwner(snap) } };
      if (a.dimension === "industry") return { result: { ...meta(ctx, asOf), source: "Sourced", industries: byIndustry(snap) } };
      throw new ToolError('dimension must be "owner" or "industry".');
    }
    case "list_deals": {
      const asOf = asOfOf(ctx, a.as_of);
      const snap = snapshot(ctx.ds, asOf);
      const stage = String(a.stage ?? "open");
      const limit = Math.min(60, Math.max(1, Number(a.limit) || 25));
      const brandInd = new Map(ctx.ds.brands.map((b) => [b.brand_id, b.industry]));
      const open = new Map(openDeals(snap).map((d) => [d.opportunity_id, d]));
      let rows = snap.opportunities.map((o) => {
        const v = snap.latestVersion.get(o.opportunity_id);
        return { opportunity_id: o.opportunity_id, brand: o.brand_name, industry: brandInd.get(o.brand_id) ?? null, stage: v?.stage ?? "unstaged", support_type: o.support_type, proposed_value_inr: v?.proposed_value_inr ?? 0, confirmed_value_inr: v?.stage === "partner_confirmed" ? v.confirmed_value_inr : 0, owner: v?.owner_name ?? null, campaign: o.originating_campaign_name, last_change: v?.effective_at.slice(0, 10) ?? null, days_in_stage: open.get(o.opportunity_id)?.days_in_stage ?? null };
      });
      if (stage === "open") rows = rows.filter((r) => open.has(r.opportunity_id));
      else if (stage !== "all") rows = rows.filter((r) => r.stage === stage);
      if (a.owner) rows = rows.filter((r) => r.owner && norm(r.owner).includes(norm(String(a.owner))));
      if (a.campaign) rows = rows.filter((r) => norm(r.campaign).includes(norm(String(a.campaign))));
      if (a.industry) rows = rows.filter((r) => r.industry && norm(r.industry).includes(norm(String(a.industry))));
      if (a.min_days_in_stage !== undefined) rows = rows.filter((r) => (r.days_in_stage ?? -1) >= Number(a.min_days_in_stage));
      rows.sort((x, y) => (y.days_in_stage ?? -1) - (x.days_in_stage ?? -1) || y.proposed_value_inr - x.proposed_value_inr);
      // exact totals over ALL matching rows, so nothing is summed from a truncated list
      const byOwnerTotals: Record<string, { deals: number; cash_proposed_inr: number; in_kind_proposed_inr: number }> = {};
      for (const r of rows) {
        const k = r.owner ?? "unassigned";
        const t = (byOwnerTotals[k] ??= { deals: 0, cash_proposed_inr: 0, in_kind_proposed_inr: 0 });
        t.deals++;
        if (r.support_type === "cash") t.cash_proposed_inr += r.proposed_value_inr; else t.in_kind_proposed_inr += r.proposed_value_inr;
      }
      const totals = { deals: rows.length, cash_proposed_inr: rows.filter((r) => r.support_type === "cash").reduce((x, r) => x + r.proposed_value_inr, 0), cash_confirmed_inr: rows.filter((r) => r.support_type === "cash").reduce((x, r) => x + r.confirmed_value_inr, 0), by_owner: byOwnerTotals };
      return { result: { ...meta(ctx, asOf), source: "Sourced", totals_for_all_matching: totals, rows_shown: Math.min(limit, rows.length), note: rows.length > limit ? `Only ${limit} of ${rows.length} rows listed; use totals_for_all_matching for counts and sums.` : undefined, deals: rows.slice(0, limit) } };
    }
    case "lookup": {
      const asOf = asOfOf(ctx, a.as_of);
      const cut = endOfDay(asOf);
      const q = norm(String(a.query ?? ""));
      if (!q) throw new ToolError("query is required.");
      const ds = ctx.ds;
      const brand = ds.brands.find((b) => norm(b.brand_id) === q || norm(b.brand_name) === q) ?? ds.brands.find((b) => norm(b.brand_name).includes(q));
      const opp = ds.opportunities.find((o) => norm(o.opportunity_id) === q);
      const contact = ds.contacts.find((c) => norm(c.contact_id) === q || norm(c.contact_name) === q);
      const camp = ds.campaigns.find((c) => norm(c.sponsor_campaign_id) === q || norm(c.campaign_name) === q || norm(c.campaign_name).includes(q));
      const brandId = opp?.brand_id ?? contact?.brand_id ?? brand?.brand_id;
      if (!brandId && camp) return { result: { ...meta(ctx, asOf), source: "Sourced", campaign: camp, results: byCampaign(ds, snapshot(ds, asOf)).find((c) => c.sponsor_campaign_id === camp.sponsor_campaign_id) } };
      if (!brandId) {
        const close = ds.brands.filter((b) => q.split(" ").some((w) => w.length > 2 && norm(b.brand_name).includes(w))).slice(0, 8).map((b) => b.brand_name);
        return { result: { found: false, query: a.query, message: "No brand, opportunity, contact or campaign matches.", similar_names: close } };
      }
      const b = ds.brands.find((x) => x.brand_id === brandId)!;
      const snap = snapshot(ds, asOf);
      const opps = ds.opportunities.filter((o) => o.brand_id === brandId);
      return { result: {
        ...meta(ctx, asOf), source: "Sourced",
        brand: { id: b.brand_id, name: b.brand_name, industry: b.industry, owner: b.owner_name, added: b.created_at.slice(0, 10), exists_at_date: b.created_at <= cut },
        qualification_now: snap.qualificationByBrand.get(brandId)?.qualification_status ?? null,
        qualification_history: ds.qualifications.filter((x) => x.brand_id === brandId && x.effective_at <= cut).sort((x, y) => x.effective_at.localeCompare(y.effective_at)).map((x) => ({ date: x.effective_at.slice(0, 10), status: x.qualification_status, reason: x.reason, campaign: x.source_campaign_name })),
        contacts: ds.contacts.filter((c) => c.brand_id === brandId).map((c) => ({ id: c.contact_id, name: c.contact_name, title: c.job_title })),
        opportunities: opps.map((o) => ({ id: o.opportunity_id, support_type: o.support_type, campaign: o.originating_campaign_name, created: o.created_at.slice(0, 10), stage_now: snap.latestVersion.get(o.opportunity_id)?.stage ?? (o.created_at <= cut ? "unstaged" : "not yet created"), history: ds.opportunityHistory.filter((h) => h.opportunity_id === o.opportunity_id && h.effective_at <= cut).sort((x, y) => x.effective_at.localeCompare(y.effective_at)).map((h) => ({ date: h.effective_at.slice(0, 10), stage: h.stage, proposed: h.proposed_value_inr, confirmed: h.confirmed_value_inr, owner: h.owner_name })) })),
        interactions: ds.interactions.filter((i) => i.brand_id === brandId && i.occurred_at <= cut).sort((x, y) => x.occurred_at.localeCompare(y.occurred_at)).slice(-25).map((i) => ({ date: i.occurred_at.slice(0, 10), contact: i.contact_name, campaign: i.campaign_name, event: i.event_type, outcome: i.outcome })),
        activations: ds.activations.filter((x) => x.brand_id === brandId).map((x) => ({ attendee_campaign: x.attendee_campaign_name, linked: x.linked_at.slice(0, 10), note: "Association only; no causal uplift established." })),
      } };
    }
    case "weekly_trend": {
      const asOf = asOfOf(ctx, a.as_of);
      return { result: { ...meta(ctx, asOf), source: "Sourced", weeks: weekly(snapshot(ctx.ds, asOf)) } };
    }
    case "diagnose": {
      const asOf = asOfOf(ctx, a.as_of);
      const ins = diagnose(ctx.ds, snapshot(ctx.ds, asOf), Math.max(1, Number(a.stale_days) || 14));
      return { result: { ...meta(ctx, asOf), source: "Computed from Sourced data", findings: ins.map((i) => ({ id: i.id, severity: i.severity, title: i.title, evidence: i.evidence, recommendation: i.recommendation, suggested_task: i.task ? { title: i.task.title, owner: i.task.owner, priority: i.task.priority } : undefined })) } };
    }
    case "compare_dates": {
      const da = asOfOf(ctx, a.date_a), db = asOfOf(ctx, a.date_b);
      const A = headline(ctx, da), B = headline(ctx, db);
      const change = Object.fromEntries(Object.keys(A).map((k) => { const x = (A as Record<string, number | null>)[k], y = (B as Record<string, number | null>)[k]; return [k, x == null || y == null ? null : y - x]; }));
      return { result: { source: "Sourced", date_a: da, date_b: db, at_a: A, at_b: B, change_b_minus_a: change } };
    }
    case "plan_scenario": {
      const scenario = a.scenario === "stretch" ? "stretch" : "base";
      const overrides = (a.overrides && typeof a.overrides === "object" ? a.overrides : {}) as Record<string, unknown>;
      const num = Object.fromEntries(Object.entries(overrides).map(([k, v]) => [k, Number(v)]));
      try {
        const res = runPlan(ctx.plan, scenario, num);
        return { result: { source: "Assumed: next-edition plan model (strategy/model/params.json). Not data.", target_metric: "cash collected before the festival", ...res } };
      } catch (e) { throw new ToolError((e as Error).message); }
    }
    case "experiments": {
      if (!ctx.bets) throw new ToolError("Plan bets are not loaded.");
      const an = analyseBets(ctx.plan, ctx.bets);
      const q = a.bet ? norm(String(a.bet)) : "";
      const bets = ctx.bets.bets.filter((b) => !q || norm(b.id).includes(q) || norm(b.name).includes(q)).map((b) => {
        const obs = (ctx.observations ?? []).filter((o) => o.bet_id === b.id);
        const last = obs[obs.length - 1];
        return {
          rank: an.ranking.indexOf(b.id) + 1, id: b.id, name: b.name, score_inr_per_effort_week: an.scores[b.id],
          contribution_collected_inr: { base: an.scenarios.base.waterfall.find((w) => w.id === b.id)?.inr, stretch: an.scenarios.stretch.waterfall.find((w) => w.id === b.id)?.inr },
          budget_inr: b.budget_inr, owner: b.owner, timeline: b.timeline, kpis: b.kpis, test: b.test, critical_variable: b.critical_variable, risk: b.risk,
          signal: { metric: b.signal.metric, check_date: b.signal.check_date, scale: b.signal.scale, change: b.signal.change, stop: b.signal.stop, guardrail: b.signal.guardrail, actions: { scale: b.signal.scale_action, change: b.signal.change_action, stop: b.signal.stop_action } },
          readings: obs.map((o) => ({ date: o.observed_on, value: o.value, note: o.note })),
          verdict: last ? evaluate(b.signal.rule, last.value) : "no reading yet",
          check_due: ctx.today >= b.signal.check_date ? "check date reached" : `check on ${b.signal.check_date}`,
        };
      });
      return { result: { source: "Assumed: next-edition plan (strategy/model/bets.json); readings are entered by the team", framework: ctx.bets.framework, baseline_collected_inr: an.scenarios.base.baseline_collected_inr, target_collected_inr: { base: an.scenarios.base.target_collected_inr, stretch: an.scenarios.stretch.target_collected_inr }, overlap_inr: { base: an.scenarios.base.overlap_inr, stretch: an.scenarios.stretch.overlap_inr }, budget: { allocated_inr: an.budget_allocated_inr, total_inr: ctx.bets.season.budget_total_inr, label: ctx.bets.season.budget_label }, bets, deprioritized: ctx.bets.deprioritized, rejected: ctx.bets.rejected } };
    }
    case "list_tasks": {
      let t = ctx.tasks;
      const st = String(a.status ?? "all");
      if (st === "active") t = t.filter((x) => x.status === "open" || x.status === "in_progress");
      else if (st !== "all") t = t.filter((x) => x.status === st);
      if (a.owner) t = t.filter((x) => norm(x.owner).includes(norm(String(a.owner))));
      return { result: { source: "Task board", today: ctx.today, count: t.length, overdue: t.filter((x) => (x.status === "open" || x.status === "in_progress") && x.due < ctx.today).length, tasks: t.slice(0, 40) } };
    }
    case "data_quality": {
      return { result: { source: "Import report", event: ctx.ds.event.event_name, history: `${ctx.ds.event.history_start.slice(0, 10)} to ${ctx.ds.event.history_end.slice(0, 10)}`, event_dates: `${ctx.ds.event.event_starts_at.slice(0, 10)} to ${ctx.ds.event.event_ends_at.slice(0, 10)}`, rows_read: ctx.quality.rowsRead, rows_used: ctx.quality.rowsKept, duplicates_removed: ctx.quality.duplicatesRemoved, issues: ctx.quality.issues.map((i) => `${i.level}: ${i.table}: ${i.message}`), not_in_data: NOT_IN_DATA } };
    }
    case "calculate": {
      try { return { result: { expression: String(a.expression), value: calculate(String(a.expression ?? "")) } }; }
      catch (e) { throw new ToolError((e as Error).message); }
    }
    case "propose_task": {
      const title = String(a.title ?? "").trim(), owner = String(a.owner ?? "").trim(), due = String(a.due ?? "");
      if (title.length < 3) throw new ToolError("title is required.");
      if (!owner) throw new ToolError("owner is required.");
      if (!DATE_RE.test(due)) throw new ToolError("due must be YYYY-MM-DD.");
      if (due < ctx.today) throw new ToolError(`due must be on or after today's real date (${ctx.today}); snapshot dates are for analysis, not deadlines.`);
      const priority = (["high", "medium", "low"].includes(String(a.priority)) ? a.priority : "medium") as TaskProposal["priority"];
      const proposal: TaskProposal = { title, detail: String(a.detail ?? ""), owner, due, priority, evidence: String(a.evidence ?? "") };
      return { result: { status: "drafted, NOT saved. The user must review and confirm it in the panel.", draft: proposal }, proposal };
    }
    default:
      throw new ToolError(`Unknown tool "${name}".`);
  }
}
