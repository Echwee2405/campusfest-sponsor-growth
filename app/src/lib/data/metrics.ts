// Snapshot metrics. Every function takes the full dataset and an as-of date (YYYY-MM-DD)
// and only looks at records that existed by the end of that day in IST (no future leakage).
// Definitions are documented in docs/metric-definitions.md; keep the two in sync.

import { endOfDay, daysBetween, dateOf } from "./time";
import {
  type Dataset, type Brand, type Interaction, type Opportunity, type OpportunityVersion,
  type Qualification, type Target, STAGE_ORDER, OPEN_STAGES,
} from "./types";

const REACH_EVENTS = new Set(["outreach_sent", "introduction_received", "web_inbound"]);
const stageRank = (s: string) => (STAGE_ORDER as readonly string[]).indexOf(s);
const isOpen = (s: string) => (OPEN_STAGES as readonly string[]).includes(s);
const ratio = (n: number, d: number): number | null => (d > 0 ? n / d : null);
const by = <T, K>(xs: T[], key: (x: T) => K) => {
  const m = new Map<K, T[]>();
  for (const x of xs) { const k = key(x); const a = m.get(k); if (a) a.push(x); else m.set(k, [x]); }
  return m;
};
const distinct = <T>(xs: T[]) => new Set(xs).size;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** Latest version per entity at or before cutoff; ties on timestamp broken by ID. */
function latestBy<T>(rows: T[], entity: (r: T) => string, ts: (r: T) => string, id: (r: T) => string, cut: string): Map<string, T> {
  const out = new Map<string, T>();
  for (const r of rows) {
    if (ts(r) > cut) continue;
    const prev = out.get(entity(r));
    if (!prev || ts(r) > ts(prev) || (ts(r) === ts(prev) && id(r) > id(prev))) out.set(entity(r), r);
  }
  return out;
}

export interface OpenDeal {
  opportunity_id: string;
  opportunity_name: string;
  brand_id: string;
  brand_name: string;
  industry: string | null;
  stage: string;
  proposed_value_inr: number;
  owner_id: string;
  owner_name: string;
  stage_entered_at: string;
  days_in_stage: number;
  originating_campaign: string;
  support_type: string;
}

export interface Snapshot {
  asOf: string;
  cutoff: string;
  inHistory: boolean;
  target: Target | null;
  brands: Brand[];
  interactions: Interaction[];
  qualificationByBrand: Map<string, Qualification>;
  opportunities: Opportunity[];
  latestVersion: Map<string, OpportunityVersion>;
  versions: OpportunityVersion[];
}

export function snapshot(ds: Dataset, asOf: string): Snapshot {
  const cut = endOfDay(asOf);
  const versions = ds.opportunityHistory.filter((h) => h.effective_at <= cut);
  return {
    asOf,
    cutoff: cut,
    inHistory: !!ds.event && asOf >= dateOf(ds.event.history_start) && asOf <= dateOf(ds.event.history_end),
    target: [...latestBy(ds.targets, () => "t", (t) => t.effective_at, (t) => t.target_version, cut).values()][0] ?? null,
    brands: ds.brands.filter((b) => b.created_at <= cut),
    interactions: ds.interactions.filter((i) => i.occurred_at <= cut),
    qualificationByBrand: latestBy(ds.qualifications, (q) => q.brand_id, (q) => q.effective_at, (q) => q.history_id, cut),
    opportunities: ds.opportunities.filter((o) => o.created_at <= cut),
    latestVersion: latestBy(ds.opportunityHistory, (h) => h.opportunity_id, (h) => h.effective_at, (h) => h.history_id, cut),
    versions,
  };
}

function brandSets(inter: Interaction[]) {
  const reached = new Set<string>(), responded = new Set<string>(), positive = new Set<string>(), met = new Set<string>();
  for (const i of inter) {
    if (REACH_EVENTS.has(i.event_type)) reached.add(i.brand_id);
    if (i.event_type === "replied" || i.event_type === "web_inbound") responded.add(i.brand_id);
    if ((i.event_type === "replied" && i.outcome === "positive") || i.event_type === "meeting_booked" || i.event_type === "meeting_held" || i.event_type === "web_inbound") positive.add(i.brand_id);
    if (i.event_type === "meeting_held") met.add(i.brand_id);
  }
  return { reached, responded, positive, met };
}

function oppStats(opps: Opportunity[], snap: Snapshot) {
  const reachedProposal = new Set(snap.versions.filter((v) => stageRank(v.stage) >= stageRank("proposal_sent")).map((v) => v.opportunity_id));
  let confirmed = 0, lost = 0, withdrawn = 0, open = 0, unstaged = 0, confirmedCash = 0, confirmedInKind = 0, openCashProposed = 0, confirmedCashCount = 0, reached = 0;
  for (const o of opps) {
    if (reachedProposal.has(o.opportunity_id)) reached++;
    const v = snap.latestVersion.get(o.opportunity_id);
    if (!v) { unstaged++; continue; }
    if (v.stage === "partner_confirmed") {
      confirmed++;
      if (o.support_type === "cash") { confirmedCash += v.confirmed_value_inr; confirmedCashCount++; }
      else confirmedInKind += v.confirmed_value_inr;
    } else if (v.stage === "lost") lost++;
    else if (v.stage === "withdrawn") withdrawn++;
    else if (isOpen(v.stage)) { open++; if (o.support_type === "cash") openCashProposed += v.proposed_value_inr; }
  }
  return { created: opps.length, reachedProposal: reached, confirmed, confirmedCashCount, lost, withdrawn, open, unstaged, confirmedCashValue: confirmedCash, confirmedInKindValue: confirmedInKind, openCashProposedValue: openCashProposed };
}

export function overview(snap: Snapshot) {
  const sets = brandSets(snap.interactions);
  const statusCounts: Record<string, number> = {};
  for (const q of snap.qualificationByBrand.values()) statusCounts[q.qualification_status] = (statusCounts[q.qualification_status] ?? 0) + 1;
  const qualified = statusCounts["qualified"] ?? 0;
  const opp = oppStats(snap.opportunities, snap);
  const stageCounts: Record<string, number> = {};
  for (const o of snap.opportunities) {
    const s = snap.latestVersion.get(o.opportunity_id)?.stage ?? "unstaged";
    stageCounts[s] = (stageCounts[s] ?? 0) + 1;
  }
  const inter = snap.interactions;
  return {
    asOf: snap.asOf,
    inHistory: snap.inHistory,
    target: snap.target,
    funnel: {
      brandsInResearch: snap.brands.length,
      brandsReached: sets.reached.size,
      brandsResponded: sets.responded.size,
      brandsPositive: sets.positive.size,
      brandsMet: sets.met.size,
      brandsQualified: qualified,
      opportunities: opp.created,
      opportunitiesReachedProposal: opp.reachedProposal,
      partnershipsConfirmed: opp.confirmed,
    },
    rates: {
      responseRate: ratio(sets.responded.size, sets.reached.size),
      meetingRate: ratio(sets.met.size, sets.responded.size),
      proposalToConfirmed: ratio(opp.confirmed, opp.reachedProposal),
      opportunityWinRate: ratio(opp.confirmed, opp.confirmed + opp.lost + opp.withdrawn),
    },
    vsTarget: snap.target ? {
      qualified: { actual: qualified, goal: snap.target.qualified_brands_goal, pct: ratio(qualified, snap.target.qualified_brands_goal) },
      confirmed: { actual: opp.confirmed, goal: snap.target.confirmed_partnerships_goal, pct: ratio(opp.confirmed, snap.target.confirmed_partnerships_goal) },
    } : null,
    value: {
      confirmedCashReportedInr: opp.confirmedCashValue,
      confirmedCashDeals: opp.confirmedCashCount,
      confirmedInKindReportedInr: opp.confirmedInKindValue,
      openCashProposedInr: opp.openCashProposedValue,
      averageConfirmedCashDealInr: opp.confirmedCashCount ? opp.confirmedCashValue / opp.confirmedCashCount : null,
      note: "Reported partnership value is not proof of bank receipt; cash collected is not in the source data.",
    },
    stageCounts,
    qualificationCounts: statusCounts,
    activity: {
      outreachAttempts: distinct(inter.filter((i) => i.event_type === "outreach_sent").map((i) => i.attempt_id)),
      outreachMessages: inter.filter((i) => i.event_type === "outreach_sent").length,
      contactsReached: distinct(inter.filter((i) => REACH_EVENTS.has(i.event_type)).map((i) => i.contact_id)),
      replies: inter.filter((i) => i.event_type === "replied").length,
      meetingsBooked: inter.filter((i) => i.event_type === "meeting_booked").length,
      meetingsHeld: inter.filter((i) => i.event_type === "meeting_held").length,
      optOutContacts: distinct(inter.filter((i) => i.event_type === "opt_out").map((i) => i.contact_id)),
    },
    pipelineCounts: { open: opp.open, lost: opp.lost, withdrawn: opp.withdrawn, unstaged: opp.unstaged },
    reversedAfterConfirmation: reversals(snap),
  };
}

export function byCampaign(ds: Dataset, snap: Snapshot) {
  const interByC = by(snap.interactions, (i) => i.sponsor_campaign_id);
  const oppsByC = by(snap.opportunities, (o) => o.sponsor_campaign_id);
  const quals = [...snap.qualificationByBrand.values()];
  return ds.campaigns.map((c) => {
    const inter = interByC.get(c.sponsor_campaign_id) ?? [];
    const sets = brandSets(inter);
    const opp = oppStats(oppsByC.get(c.sponsor_campaign_id) ?? [], snap);
    const qualified = quals.filter((q) => q.sponsor_campaign_id === c.sponsor_campaign_id && q.qualification_status === "qualified").length;
    return {
      sponsor_campaign_id: c.sponsor_campaign_id,
      campaign_name: c.campaign_name,
      channel: c.channel,
      owner_name: c.owner_name,
      outreachAttempts: distinct(inter.filter((i) => i.event_type === "outreach_sent").map((i) => i.attempt_id)),
      brandsReached: sets.reached.size,
      brandsResponded: sets.responded.size,
      brandsMet: sets.met.size,
      brandsQualified: qualified,
      opportunities: opp.created,
      confirmed: opp.confirmed,
      lost: opp.lost + opp.withdrawn,
      open: opp.open,
      confirmedCashReportedInr: opp.confirmedCashValue,
      openCashProposedInr: opp.openCashProposedValue,
      responseRate: ratio(sets.responded.size, sets.reached.size),
      opportunityToConfirmed: ratio(opp.confirmed, opp.created),
    };
  });
}

export function byOwner(snap: Snapshot) {
  const rows = new Map<string, { owner_id: string; owner_name: string; open: number; openCashProposedInr: number; confirmed: number; confirmedCashReportedInr: number; lost: number }>();
  const oppById = new Map(snap.opportunities.map((o) => [o.opportunity_id, o]));
  for (const v of snap.latestVersion.values()) {
    const o = oppById.get(v.opportunity_id);
    if (!o) continue;
    const r = rows.get(v.owner_id) ?? { owner_id: v.owner_id, owner_name: v.owner_name, open: 0, openCashProposedInr: 0, confirmed: 0, confirmedCashReportedInr: 0, lost: 0 };
    if (isOpen(v.stage)) { r.open++; if (o.support_type === "cash") r.openCashProposedInr += v.proposed_value_inr; }
    else if (v.stage === "partner_confirmed") { r.confirmed++; if (o.support_type === "cash") r.confirmedCashReportedInr += v.confirmed_value_inr; }
    else r.lost++;
    rows.set(v.owner_id, r);
  }
  return [...rows.values()].sort((a, b) => a.owner_id.localeCompare(b.owner_id));
}

export function byIndustry(snap: Snapshot) {
  const brandById = new Map(snap.brands.map((b) => [b.brand_id, b]));
  const rows = new Map<string, { industry: string; brands: number; qualified: number; opportunities: number; confirmed: number; confirmedCashReportedInr: number }>();
  const row = (ind: string) => { let r = rows.get(ind); if (!r) { r = { industry: ind, brands: 0, qualified: 0, opportunities: 0, confirmed: 0, confirmedCashReportedInr: 0 }; rows.set(ind, r); } return r; };
  for (const b of snap.brands) row(b.industry).brands++;
  for (const q of snap.qualificationByBrand.values()) { const b = brandById.get(q.brand_id); if (b && q.qualification_status === "qualified") row(b.industry).qualified++; }
  for (const o of snap.opportunities) {
    const b = brandById.get(o.brand_id); if (!b) continue;
    const r = row(b.industry); r.opportunities++;
    const v = snap.latestVersion.get(o.opportunity_id);
    if (v?.stage === "partner_confirmed") { r.confirmed++; if (o.support_type === "cash") r.confirmedCashReportedInr += v.confirmed_value_inr; }
  }
  return [...rows.values()].sort((a, b) => a.industry.localeCompare(b.industry));
}

export function openDeals(snap: Snapshot): OpenDeal[] {
  const brandById = new Map(snap.brands.map((b) => [b.brand_id, b]));
  const versionsByOpp = by(snap.versions, (v) => v.opportunity_id);
  const out: OpenDeal[] = [];
  for (const o of snap.opportunities) {
    const v = snap.latestVersion.get(o.opportunity_id);
    if (!v || !isOpen(v.stage)) continue;
    // stage entry = earliest version of the trailing run at the current stage
    const vs = (versionsByOpp.get(o.opportunity_id) ?? []).slice().sort((a, b) => a.effective_at.localeCompare(b.effective_at) || a.history_id.localeCompare(b.history_id));
    let entered = v.effective_at;
    for (let k = vs.length - 1; k >= 0 && vs[k]!.stage === v.stage; k--) entered = vs[k]!.effective_at;
    out.push({
      opportunity_id: o.opportunity_id, opportunity_name: o.opportunity_name, brand_id: o.brand_id, brand_name: o.brand_name,
      industry: brandById.get(o.brand_id)?.industry ?? null, stage: v.stage, proposed_value_inr: v.proposed_value_inr,
      owner_id: v.owner_id, owner_name: v.owner_name, stage_entered_at: entered, days_in_stage: daysBetween(entered, snap.cutoff),
      originating_campaign: o.originating_campaign_name, support_type: o.support_type,
    });
  }
  return out.sort((a, b) => b.days_in_stage - a.days_in_stage || a.opportunity_id.localeCompare(b.opportunity_id));
}

/** Monday-start week buckets (IST) of first confirmations and replies. */
export function weekly(snap: Snapshot) {
  const weekOf = (ts: string) => {
    const d = new Date(`${dateOf(ts)}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    return d.toISOString().slice(0, 10);
  };
  const firstConfirm = new Map<string, string>();
  for (const v of snap.versions) {
    if (v.stage !== "partner_confirmed") continue;
    const p = firstConfirm.get(v.opportunity_id);
    if (!p || v.effective_at < p) firstConfirm.set(v.opportunity_id, v.effective_at);
  }
  const weeks = new Map<string, { week: string; replies: number; meetingsHeld: number; confirmations: number; reversals: number }>();
  const w = (k: string) => { let r = weeks.get(k); if (!r) { r = { week: k, replies: 0, meetingsHeld: 0, confirmations: 0, reversals: 0 }; weeks.set(k, r); } return r; };
  for (const i of snap.interactions) {
    if (i.event_type === "replied") w(weekOf(i.occurred_at)).replies++;
    if (i.event_type === "meeting_held") w(weekOf(i.occurred_at)).meetingsHeld++;
  }
  for (const t of firstConfirm.values()) w(weekOf(t)).confirmations++;
  for (const r of reversals(snap)) w(weekOf(r.reversed_at)).reversals++;
  return [...weeks.values()].sort((a, b) => a.week.localeCompare(b.week));
}

/** Deals that reached partner_confirmed and are no longer confirmed at the snapshot. */
export function reversals(snap: Snapshot) {
  const out: { opportunity_id: string; brand_name: string; confirmed_value_inr: number; confirmed_at: string; reversed_at: string; current_stage: string }[] = [];
  const versionsByOpp = by(snap.versions, (v) => v.opportunity_id);
  for (const [id, vs] of versionsByOpp) {
    const conf = vs.filter((v) => v.stage === "partner_confirmed").sort((a, b) => a.effective_at.localeCompare(b.effective_at))[0];
    const cur = snap.latestVersion.get(id);
    if (!conf || !cur || cur.stage === "partner_confirmed") continue;
    out.push({ opportunity_id: id, brand_name: cur.brand_name, confirmed_value_inr: conf.confirmed_value_inr, confirmed_at: conf.effective_at, reversed_at: cur.effective_at, current_stage: cur.stage });
  }
  return out;
}

export { sum };
