// Deterministic fallback copilot (no LLM): keyword routing to the same tools, template answers.
// Used when no API key is configured, the daily cap is reached, or the model call fails.

import { runTool, type ToolContext, type TaskProposal } from "./tools";
import type { ChatTurn, StepLog } from "./agent";
import { inr, pct } from "../format";

const NOT_IN_DATA: [RegExp, string][] = [
  [/\b(spend|spent|cost|cpa|cac|budget used|roi)\b/i, "campaign spend or costs"],
  [/\b(received|bank|receipt|collected|collection|paid|payment|invoice)\b/i, "cash actually received (the data has reported deal value only)"],
  [/\b(weather|rain|footfall|attendees?|attendance|tickets?|venue)\b/i, "attendee, venue or weather information"],
  [/\b(revenue of|turnover|parent company|market cap)\b/i, "brand financials"],
];

const has = (q: string, re: RegExp) => re.test(q);

export function offlineAnswer(history: ChatTurn[], question: string, ctx: ToolContext, reason: string): { answer: string; steps: StepLog[]; proposals: TaskProposal[] } {
  const q = question.toLowerCase();
  const steps: StepLog[] = [];
  const call = (tool: string, args: Record<string, unknown>) => { const r = runTool(tool, args, ctx).result as any; steps.push({ tool, args, ok: true }); return r; };
  const date = question.match(/\d{4}-\d{2}-\d{2}/g);
  const asOf = date?.[0];
  const head = `_Offline analyst (${reason}). Answers come from fixed analyses; ask one thing at a time._\n\n`;

  for (const [re, what] of NOT_IN_DATA) {
    if (has(q, re) && !has(q, /\b(plan|scenario|what if|assum)/)) {
      return { answer: `${head}The workbook does not contain ${what}, so I cannot answer that from data. Closest supported view: reported confirmed value. Cash collection appears only in the next-edition plan as an assumption.`, steps, proposals: [] };
    }
  }

  // entity lookup: brand / opportunity / contact named in the question
  const brand = ctx.ds.brands.find((b) => q.includes(b.brand_name.toLowerCase())) ?? ctx.ds.brands.find((b) => new RegExp(`\\b${b.brand_id.toLowerCase()}\\b`).test(q));
  const opp = ctx.ds.opportunities.find((o) => new RegExp(`\\b${o.opportunity_id.toLowerCase()}\\b`).test(q));
  const camp = ctx.ds.campaigns.find((c) => q.includes(c.campaign_name.toLowerCase()));

  let intent =
    has(q, /\b(experiment|threshold|bets?\b|scale or stop|kill|test design)/) ? "experiments"
    : has(q, /\b(what if|scenario|plan\b|stretch|base case|forecast|next edition)/) ? "plan"
    : has(q, /\b(stall|stuck|aging|ageing|not moved|old deal)/) ? "stalled"
    : has(q, /\b(owner|who\b)/) ? "owner"
    : has(q, /\b(industr|sector|categor)/) ? "industry"
    : has(q, /\b(week|trend|over time)/) ? "trend"
    : has(q, /\b(task|to-?do|action item)/) ? "tasks"
    : has(q, /\b(quality|duplicate|missing data|data quality)/) ? "quality"
    : opp || brand ? "lookup"
    : camp || has(q, /\b(campaign|channel|warm|cold|email|linkedin|referral|introduction)/) ? "campaigns"
    : has(q, /\b(recommend|should|prioriti|focus|what next|diagnos|problem|bottleneck|why\b)/) ? "diagnose"
    : has(q, /\b(target|goal|how are we|overview|summary|status|confirmed|pipeline|funnel|qualified)/) ? "overview"
    : "";
  if (!intent && /^(and|what about|how about|same for)\b/.test(q)) {
    const prev = [...history].reverse().find((t) => t.role === "assistant" && /^_Offline.*\n\n\[(\w+)\]/m.test(t.text));
    intent = prev?.text.match(/\[(\w+)\]/)?.[1] ?? "";
  }
  const tag = (i: string) => `[${i}] `;

  switch (intent) {
    case "overview": {
      const o = call("get_overview", { as_of: asOf });
      const f = o.funnel, t = o.target;
      return { answer: `${head}${tag("overview")}As of ${o.as_of} (Sourced): ${f.partnershipsConfirmed} confirmed partnerships${t ? ` of a ${t.confirmed_goal} target` : ""}, ${f.brandsQualified} qualified brands${t ? ` (target ${t.qualified_goal})` : ""}. Reported confirmed value ${inr(o.value.confirmedCashReportedInr)} cash plus ${inr(o.value.confirmedInKindReportedInr)} in-kind (not cash). Open cash pipeline ${inr(o.value.openCashProposedInr)} across ${o.pipeline.open} deals. Funnel: ${f.brandsReached} brands reached → ${f.brandsResponded} responded → ${f.opportunities} opportunities → ${f.partnershipsConfirmed} confirmed.\n\nSources: get_overview, ${o.as_of}.`, steps, proposals: [] };
    }
    case "campaigns": {
      const r = call("compare_campaigns", { as_of: asOf });
      const rows = (r.campaigns as any[]).filter((c) => !camp || c.sponsor_campaign_id === camp.sponsor_campaign_id);
      const lines = rows.map((c) => `- ${c.campaign_name} (${c.type}): ${c.opportunities} opportunities, ${c.confirmed} confirmed (${pct(c.opportunityToConfirmed)}), ${inr(c.confirmedCashReportedInr)} cash reported, response rate ${pct(c.responseRate)}`);
      return { answer: `${head}${tag("campaigns")}Campaigns as of ${r.as_of} (Sourced; attribution is observational, no spend data):\n${lines.join("\n")}\n\nSources: compare_campaigns, ${r.as_of}.`, steps, proposals: [] };
    }
    case "owner": case "industry": {
      const r = call("breakdown", { dimension: intent, as_of: asOf });
      const rows = intent === "owner" ? (r.owners as any[]).map((o) => `- ${o.owner_name}: ${o.open} open (${inr(o.openCashProposedInr)}), ${o.confirmed} confirmed (${inr(o.confirmedCashReportedInr)})`) : (r.industries as any[]).map((x) => `- ${x.industry}: ${x.qualified}/${x.brands} qualified, ${x.confirmed} confirmed, ${inr(x.confirmedCashReportedInr)}`);
      return { answer: `${head}${tag(intent)}By ${intent} as of ${r.as_of} (Sourced):\n${rows.join("\n")}\n\nSources: breakdown, ${r.as_of}.`, steps, proposals: [] };
    }
    case "stalled": {
      const r = call("list_deals", { as_of: asOf, stage: "open", min_days_in_stage: 15, limit: 10 }); r.total_matching = r.totals_for_all_matching.deals;
      return { answer: `${head}${tag("stalled")}${r.total_matching} open deals have had no stage change for over 14 days as of ${r.as_of}. Oldest: ${(r.deals as any[]).slice(0, 6).map((d) => `${d.brand} (${d.days_in_stage} days, ${d.stage})`).join(", ")}.\n\nSources: list_deals, ${r.as_of}.`, steps, proposals: [] };
    }
    case "trend": {
      const r = call("weekly_trend", { as_of: asOf });
      return { answer: `${head}${tag("trend")}Weekly activity to ${r.as_of} (Sourced):\n${(r.weeks as any[]).map((w) => `- week of ${w.week}: ${w.replies} replies, ${w.meetingsHeld} meetings, ${w.confirmations} confirmations${w.reversals ? `, ${w.reversals} reversed` : ""}`).join("\n")}\n\nSources: weekly_trend.`, steps, proposals: [] };
    }
    case "tasks": {
      const r = call("list_tasks", { status: "active" });
      return { answer: `${head}${tag("tasks")}${r.count} active task(s), ${r.overdue} overdue.\n${(r.tasks as any[]).map((t) => `- ${t.title} · ${t.owner} · due ${t.due} · ${t.status}`).join("\n") || "No active tasks."}\n\nSources: list_tasks.`, steps, proposals: [] };
    }
    case "quality": {
      const r = call("data_quality", {});
      return { answer: `${head}${tag("quality")}Data ${r.history}. Duplicates removed: ${Object.entries(r.duplicates_removed).filter(([, v]) => (v as number) > 0).map(([k, v]) => `${k} ${v}`).join(", ") || "none"}. Issues: ${r.issues.length ? r.issues.join("; ") : "none"}. Not in the data: ${r.not_in_data.join("; ")}.\n\nSources: data_quality.`, steps, proposals: [] };
    }
    case "lookup": {
      const r = call("lookup", { query: opp?.opportunity_id ?? brand!.brand_id, as_of: asOf });
      const ops = (r.opportunities as any[]).map((o) => `${o.id} ${o.stage_now} (${o.history.length ? inr(o.history.at(-1).confirmed || o.history.at(-1).proposed) : "no value"})`).join("; ");
      return { answer: `${head}${tag("lookup")}${r.brand.name} (${r.brand.industry}, owner ${r.brand.owner}) as of ${r.as_of}: qualification ${r.qualification_now ?? "none"}; opportunities: ${ops || "none"}; ${r.interactions.length} interactions logged.\n\nSources: lookup, ${r.as_of}.`, steps, proposals: [] };
    }
    case "plan": {
      const b = call("plan_scenario", { scenario: "base" }), s = call("plan_scenario", { scenario: "stretch" });
      return { answer: `${head}${tag("plan")}Next-edition plan (Assumed, not data): base ${b.net_signed} net deals, ${inr(b.reported_cash_inr)} reported, ${inr(b.collected_pre_event_inr)} collected before the festival; stretch ${s.net_signed} deals, ${inr(s.reported_cash_inr)} reported, ${inr(s.collected_pre_event_inr)} collected. What-if changes need the full analyst.\n\nSources: plan_scenario.`, steps, proposals: [] };
    }
    case "experiments": {
      const r = call("experiments", {});
      return { answer: `${head}${tag("experiments")}Ranked next-edition bets (Assumed; contribution to cash collected, base case):\n${(r.bets as any[]).sort((x, y) => x.rank - y.rank).map((b) => `- ${b.rank}. ${b.name}: ${inr(b.contribution_collected_inr.base)}; check ${b.signal.metric} on ${b.signal.check_date} (scale ${b.signal.scale}, stop ${b.signal.stop}); verdict: ${b.verdict}`).join("\n")}\n\nSources: experiments.`, steps, proposals: [] };
    }
    case "diagnose": {
      const r = call("diagnose", { as_of: asOf });
      const top = (r.findings as any[]).slice(0, 4);
      return { answer: `${head}${tag("diagnose")}Top findings as of ${r.as_of}:\n${top.map((x) => `- **${x.title}**. ${x.recommendation}`).join("\n")}\n\nTurn any of these into a task on the Diagnose page. Sources: diagnose, ${r.as_of}.`, steps, proposals: [] };
    }
    default:
      return { answer: `${head}I can't map that question to an analysis. Try: overview, campaigns, owners, industries, stalled deals, weekly trend, a brand name or opportunity ID, tasks, data quality, or the plan.`, steps, proposals: [] };
  }
}
