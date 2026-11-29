// Deterministic diagnosis: each insight is computed from the snapshot, carries its evidence,
// a recommended action and an optional draft task. Used by the Diagnose page and the copilot.

import type { Dataset } from "./data/types";
import { type Snapshot, overview, byCampaign, byOwner, byIndustry, openDeals, weekly } from "./data/metrics";
import { inr, pct } from "./format";

export type Severity = "critical" | "warning" | "info" | "good";
export interface DraftTask { title: string; detail: string; owner: string; dueInDays: number; priority: "high" | "medium" | "low"; link_type?: string; link_id?: string }
export interface Insight { id: string; severity: Severity; title: string; evidence: string[]; recommendation: string; task?: DraftTask }

const WARM_CHANNELS = new Set(["introduction", "web_inbound"]);
export const isWarmChannel = (channel: string) => WARM_CHANNELS.has(channel);

export function diagnose(ds: Dataset, snap: Snapshot, staleDays = 14): Insight[] {
  const o = overview(snap);
  const camps = byCampaign(ds, snap);
  const owners = byOwner(snap);
  const deals = openDeals(snap);
  const out: Insight[] = [];
  // default owner for cross-cutting actions: the deal owner with the most confirmed partnerships
  const lead = owners.slice().sort((a, b) => b.confirmed - a.confirmed)[0]?.owner_name ?? ds.campaigns[0]?.owner_name ?? "Unassigned";
  const eventDay = ds.event.event_starts_at.slice(0, 10);
  const daysLeft = Math.round((Date.parse(eventDay) - Date.parse(snap.asOf)) / 86400000);

  // 1. pace vs target
  if (o.vsTarget) {
    const gap = o.vsTarget.confirmed.goal - o.vsTarget.confirmed.actual;
    const wk = weekly(snap).slice(-4);
    const recent = wk.reduce((a, w) => a + w.confirmations - w.reversals, 0) / Math.max(1, wk.length);
    if (gap > 0 && daysLeft > 0) {
      const needed = gap / (daysLeft / 7);
      out.push({
        id: "pace", severity: needed > recent * 1.2 ? "critical" : "warning",
        title: `${gap} more partnerships needed in ${daysLeft} days`,
        evidence: [`Confirmed ${o.vsTarget.confirmed.actual} of ${o.vsTarget.confirmed.goal} (${o.target?.target_version}).`, `Required pace ${needed.toFixed(1)}/week vs ${recent.toFixed(1)}/week over the last ${wk.length} active week(s).`, `Deals took a median of ~10 days from creation to confirmation in 2025, so deals created after ${new Date(Date.parse(eventDay) - 10 * 86400000).toISOString().slice(0, 10)} are unlikely to close in time.`],
        recommendation: needed > recent * 1.2 ? "Pace is short. Push the negotiating deals to decision this week and focus new effort on warm channels, which close fastest." : "Pace is close to sufficient. Protect the negotiating deals.",
        task: { title: "Close-out plan for negotiating deals", detail: `Gap of ${gap} partnerships with ${daysLeft} days left. Agree a decision date with every negotiating deal.`, owner: lead, dueInDays: 2, priority: "high" },
      });
    } else if (gap > 0) {
      out.push({ id: "pace", severity: "critical", title: `Target missed by ${gap} partnerships`, evidence: [`Confirmed ${o.vsTarget.confirmed.actual} of ${o.vsTarget.confirmed.goal} at the festival date or later.`], recommendation: "Use the post-event review: renewals and warm sourcing are the levers for next edition." });
    } else {
      out.push({ id: "pace", severity: "good", title: "Partnership target met", evidence: [`Confirmed ${o.vsTarget.confirmed.actual} of ${o.vsTarget.confirmed.goal}.`], recommendation: "Shift effort to collection and to raising average deal value." });
    }
  }

  // 2. warm vs cold channels
  const warm = camps.filter((c) => isWarmChannel(c.channel)), cold = camps.filter((c) => !isWarmChannel(c.channel));
  const sum = (xs: typeof camps, k: "opportunities" | "confirmed" | "confirmedCashReportedInr" | "brandsReached") => xs.reduce((a, c) => a + c[k], 0);
  // distinct brands across all cold campaigns (a brand touched by two cold campaigns counts once)
  const coldIds = new Set(cold.map((c) => c.sponsor_campaign_id));
  const coldBrands = new Set(snap.interactions.filter((i) => coldIds.has(i.sponsor_campaign_id) && ["outreach_sent", "introduction_received", "web_inbound"].includes(i.event_type)).map((i) => i.brand_id)).size;
  if (sum(camps, "opportunities") > 0) {
    const wR = sum(warm, "confirmed") / Math.max(1, sum(warm, "opportunities")), cR = sum(cold, "confirmed") / Math.max(1, sum(cold, "opportunities"));
    out.push({
      id: "channels", severity: cR < wR / 3 ? "warning" : "info",
      title: `Warm channels convert ${pct(wR)} of opportunities vs ${pct(cR)} for cold outreach`,
      evidence: [
        `Warm (${warm.map((c) => c.campaign_name).join(", ")}): ${sum(warm, "confirmed")} confirmed of ${sum(warm, "opportunities")} opportunities, ${inr(sum(warm, "confirmedCashReportedInr"))} cash reported.`,
        `Cold (${cold.map((c) => c.campaign_name).join(", ")}): ${sum(cold, "confirmed")} confirmed of ${sum(cold, "opportunities")} opportunities from ${coldBrands} distinct brands reached.`,
        "Campaign association is observational: warm brands may differ from cold ones in fit, not only channel.",
      ],
      recommendation: "Move effort and budget from cold outreach to referral and introduction sources; keep a small cold test with a qualification gate.",
      task: { title: "Rebalance outreach toward warm sources", detail: "Draft a referral ask to alumni, creators and 2025 partners; cap cold sends until cold produces a confirmed deal.", owner: lead, dueInDays: 5, priority: "high" },
    });
  }

  // 3. campaigns with opportunities but no wins
  for (const c of camps.filter((c) => c.opportunities >= 5 && c.confirmed === 0)) {
    out.push({
      id: `campaign-${c.sponsor_campaign_id}`, severity: "warning",
      title: `${c.campaign_name}: ${c.opportunities} opportunities, 0 confirmed`,
      evidence: [`${c.brandsReached} brands reached, ${c.brandsResponded} responded (${pct(c.responseRate)}), ${c.lost} lost, ${c.open} still open.`],
      recommendation: "Change or stop: tighten targeting or move its opportunities to a warm owner for a referral path.",
      task: { title: `Review ${c.campaign_name}: change or stop`, detail: `${c.opportunities} opportunities produced no confirmed partnership.`, owner: c.owner_name, dueInDays: 3, priority: "medium", link_type: "campaign", link_id: c.sponsor_campaign_id },
    });
  }

  // 4. stalled deals
  const stalled = deals.filter((d) => d.days_in_stage > staleDays);
  if (stalled.length) {
    const value = stalled.reduce((a, d) => a + (d.support_type === "cash" ? d.proposed_value_inr : 0), 0);
    out.push({
      id: "stalled", severity: daysLeft > 0 && daysLeft < 21 ? "critical" : "warning",
      title: `${stalled.length} open deals stalled for more than ${staleDays} days`,
      evidence: [`${inr(value)} of cash proposals with no stage change.`, `Oldest: ${stalled.slice(0, 3).map((d) => `${d.brand_name} (${d.days_in_stage} days in ${d.stage.replace("_", " ")})`).join(", ")}.`],
      recommendation: "Do not count stalled deals as pipeline. Re-engage once with a decision deadline, else mark lost.",
      task: { title: "Decide on stalled deals: re-engage or mark lost", detail: stalled.map((d) => `${d.opportunity_id} ${d.brand_name}`).join("; "), owner: stalled[0]!.owner_name, dueInDays: 3, priority: "medium" },
    });
  }

  // 5. qualified brands with no opportunity
  const withOpp = new Set(snap.opportunities.map((x) => x.brand_id));
  const qualNoOpp = [...snap.qualificationByBrand.values()].filter((q) => q.qualification_status === "qualified" && !withOpp.has(q.brand_id));
  if (qualNoOpp.length) {
    out.push({
      id: "qualified-no-opp", severity: "warning",
      title: `${qualNoOpp.length} qualified brands have no opportunity`,
      evidence: [`Examples: ${qualNoOpp.slice(0, 5).map((q) => q.brand_name).join(", ")}.`, "Qualification confirms fit; without an opportunity no proposal is in motion."],
      recommendation: "Open opportunities for these brands before adding new cold prospects.",
      task: { title: `Open opportunities for ${qualNoOpp.length} qualified brands`, detail: qualNoOpp.map((q) => q.brand_name).join(", "), owner: lead, dueInDays: 4, priority: "high" },
    });
  }

  // 6. reversals
  for (const r of o.reversedAfterConfirmation) {
    out.push({
      id: `reversal-${r.opportunity_id}`, severity: "warning",
      title: `${r.brand_name} reversed after confirmation`,
      evidence: [`Confirmed ${inr(r.confirmed_value_inr)} on ${r.confirmed_at.slice(0, 10)}; now ${r.current_stage} since ${r.reversed_at.slice(0, 10)}.`],
      recommendation: "Collect an advance at signing so a confirmation means cash; review why it withdrew.",
    });
  }

  // 7. owner load
  const busiest = owners.slice().sort((a, b) => b.open - a.open)[0];
  if (busiest && busiest.open >= 8) {
    out.push({ id: "owner-load", severity: "info", title: `${busiest.owner_name} carries ${busiest.open} open deals`, evidence: owners.map((w) => `${w.owner_name}: ${w.open} open, ${w.confirmed} confirmed`), recommendation: "Rebalance open deals before adding new ones to this owner." });
  }

  // 8. industry fit
  const ind = byIndustry(snap).filter((r) => r.brands >= 10);
  if (ind.length >= 2) {
    const ranked = ind.map((r) => ({ ...r, rate: r.qualified / r.brands })).sort((a, b) => b.rate - a.rate);
    const top = ranked[0]!, low = ranked[ranked.length - 1]!;
    out.push({ id: "industry", severity: "info", title: `${top.industry} qualifies best (${pct(top.rate)}); ${low.industry} lowest (${pct(low.rate)})`, evidence: ranked.map((r) => `${r.industry}: ${r.qualified}/${r.brands} qualified, ${r.confirmed} confirmed, ${inr(r.confirmedCashReportedInr)}`), recommendation: `Weight new prospecting toward ${top.industry}.` });
  }

  const order: Record<Severity, number> = { critical: 0, warning: 1, info: 2, good: 3 };
  return out.sort((a, b) => order[a.severity] - order[b.severity]);
}
