import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import * as XLSX from "xlsx";
import { importWorkbook, importSheets, ImportError } from "../src/lib/data/importer";
import { snapshot, overview, byCampaign, openDeals, byOwner, byIndustry, weekly } from "../src/lib/data/metrics";
import { toIst, endOfDay } from "../src/lib/data/time";
import type { Dataset } from "../src/lib/data/types";

const ROOT = resolve(__dirname, "../..");
const WB_PATH = resolve(ROOT, "data/original/Sponsor Dataset.xlsx");
const expected = JSON.parse(readFileSync(resolve(ROOT, "tests/oracle/expected.json"), "utf8")).snapshots as Record<string, any>;

let buf: Buffer;
let ds: Dataset;
let rawSheets: Record<string, Record<string, unknown>[]>;

beforeAll(() => {
  buf = readFileSync(WB_PATH);
  ds = importWorkbook(buf).dataset;
  const wb = XLSX.read(buf, { type: "buffer", cellDates: false });
  rawSheets = Object.fromEntries(wb.SheetNames.map((n) => [n, XLSX.utils.sheet_to_json(wb.Sheets[n]!, { raw: true, defval: null }) as Record<string, unknown>[]]));
});

const clone = () => structuredClone(rawSheets);

describe("time handling", () => {
  it("reads naive and offset timestamps as the same IST instant", () => {
    expect(toIst("2025-03-08 12:00:00")).toBe("2025-03-08T12:00:00+05:30");
    expect(toIst("2025-03-08T12:00:00+05:30")).toBe("2025-03-08T12:00:00+05:30");
    expect(toIst("2025-03-08T06:30:00Z")).toBe("2025-03-08T12:00:00+05:30");
    expect(toIst(45724.5)).toBe("2025-03-08T12:00:00+05:30"); // Excel serial
    expect(toIst("not a date")).toBeNull();
  });
  it("rejects malformed as-of dates", () => {
    expect(() => endOfDay("08/03/2025")).toThrow();
  });
});

describe("import quality", () => {
  it("removes exact repeat rows by stable ID and reports them", () => {
    const { quality } = importWorkbook(buf);
    expect(quality.duplicatesRemoved["Sponsor interactions"]).toBe(3);
    expect(quality.duplicatesRemoved["Opportunity history"]).toBe(2);
    expect(quality.duplicatesRemoved["Brand qualification"]).toBe(1);
    expect(quality.issues.filter((i) => i.level !== "info")).toEqual([]);
    expect(ds.interactions.length).toBe(950);
  });
  it("fails clearly when a required sheet is missing", () => {
    const s = clone(); delete s["Opportunity history"];
    expect(() => importSheets(s)).toThrow(ImportError);
  });
  it("flags unknown stages and conflicting duplicate IDs without crashing", () => {
    const s = clone();
    s["Opportunity history"]![0]!.stage = "signed_maybe";
    const dup = { ...s["Sponsor interactions"]![0]!, outcome: "positive" };
    s["Sponsor interactions"]!.push(dup);
    const { quality } = importSheets(s);
    const codes = quality.issues.map((i) => i.code);
    expect(codes).toContain("unknown_stage");
    expect(codes).toContain("conflicting_duplicates");
  });
  it("accepts ISO text dates (CSV-style) and gives identical metrics", () => {
    const s = clone();
    for (const rows of Object.values(s)) for (const r of rows) for (const [k, v] of Object.entries(r)) {
      if (typeof v === "number" && /(_at|_start|_end)$/.test(k)) r[k] = toIst(v);
    }
    const iso = importSheets(s).dataset;
    expect(overview(snapshot(iso, "2025-04-20"))).toEqual(overview(snapshot(ds, "2025-04-20")));
  });
});

describe("metrics match the independent pandas reference", () => {
  for (const date of Object.keys(expected)) {
    it(`snapshot ${date}`, () => {
      const e = expected[date];
      const snap = snapshot(ds, date);
      const o = overview(snap);
      expect(o.target?.target_version ?? null).toBe(e.target);
      expect(o.funnel).toEqual(e.funnel);
      expect(o.value.confirmedCashReportedInr).toBe(e.value.confirmedCashReportedInr);
      expect(o.value.confirmedInKindReportedInr).toBe(e.value.confirmedInKindReportedInr);
      expect(o.value.openCashProposedInr).toBe(e.value.openCashProposedInr);
      expect(o.qualificationCounts).toEqual(e.qualificationCounts);
      expect({ outreachAttempts: o.activity.outreachAttempts, replies: o.activity.replies, meetingsHeld: o.activity.meetingsHeld, optOutContacts: o.activity.optOutContacts }).toEqual(e.activity);
      expect({ open: o.pipelineCounts.open, lost: o.pipelineCounts.lost, withdrawn: o.pipelineCounts.withdrawn }).toEqual(e.pipelineCounts);
      for (const c of byCampaign(ds, snap)) {
        const ec = e.byCampaign[c.sponsor_campaign_id];
        expect({ outreachAttempts: c.outreachAttempts, brandsReached: c.brandsReached, brandsResponded: c.brandsResponded, brandsMet: c.brandsMet, brandsQualified: c.brandsQualified, opportunities: c.opportunities, confirmed: c.confirmed, confirmedCashReportedInr: c.confirmedCashReportedInr }).toEqual(ec);
      }
      expect(openDeals(snap).map((d) => d.opportunity_id).sort()).toEqual(e.openDealIds);
    });
  }
});

describe("internal consistency", () => {
  it("campaign, owner and industry breakdowns add up to the totals", () => {
    const snap = snapshot(ds, "2025-04-20");
    const o = overview(snap);
    const camps = byCampaign(ds, snap);
    expect(camps.reduce((a, c) => a + c.confirmed, 0)).toBe(o.funnel.partnershipsConfirmed);
    expect(camps.reduce((a, c) => a + c.confirmedCashReportedInr, 0)).toBe(o.value.confirmedCashReportedInr);
    expect(byOwner(snap).reduce((a, r) => a + r.confirmedCashReportedInr, 0)).toBe(o.value.confirmedCashReportedInr);
    expect(byIndustry(snap).reduce((a, r) => a + r.brands, 0)).toBe(o.funnel.brandsInResearch);
    const wk = weekly(snap);
    expect(wk.reduce((a, w) => a + w.confirmations - w.reversals, 0)).toBe(o.funnel.partnershipsConfirmed);
  });
  it("funnel stages never increase going down", () => {
    const f = overview(snapshot(ds, "2025-04-20")).funnel;
    expect(f.brandsReached).toBeLessThanOrEqual(f.brandsInResearch);
    expect(f.brandsResponded).toBeLessThanOrEqual(f.brandsReached);
    expect(f.partnershipsConfirmed).toBeLessThanOrEqual(f.opportunitiesReachedProposal);
  });
});

describe("confirmed-then-withdrawn deals", () => {
  it("O006 counts as confirmed on 1 March and as a reversal after 20 March", () => {
    const mar1 = overview(snapshot(ds, "2025-03-01"));
    expect(mar1.reversedAfterConfirmation).toEqual([]);
    const apr = overview(snapshot(ds, "2025-04-20"));
    expect(apr.reversedAfterConfirmation.map((r) => [r.opportunity_id, r.confirmed_value_inr, r.current_stage])).toEqual([["O006", 80000, "withdrawn"]]);
  });
});

describe("snapshots never leak future records", () => {
  it("adding records after the as-of date leaves that snapshot unchanged", () => {
    const before = overview(snapshot(ds, "2025-03-15"));
    const s = clone();
    const h = s["Opportunity history"]!.find((r) => r.opportunity_id === "O044")!;
    s["Opportunity history"]!.push({ ...h, history_id: "OH99999", stage: "partner_confirmed", confirmed_value_inr: 999999, effective_at: "2025-03-16T09:00:00+05:30" });
    const after = importSheets(s).dataset;
    expect(overview(snapshot(after, "2025-03-15"))).toEqual(before);
    expect(overview(snapshot(after, "2025-03-16")).value.confirmedCashReportedInr).toBeGreaterThan(before.value.confirmedCashReportedInr);
  });
  it("the target switches to the revised plan only from 15 March", () => {
    expect(overview(snapshot(ds, "2025-03-14")).target?.confirmed_partnerships_goal).toBe(20);
    expect(overview(snapshot(ds, "2025-03-15")).target?.confirmed_partnerships_goal).toBe(28);
  });
});

describe("changed data flows into metrics", () => {
  it("confirming an open cash deal raises count and reported value by exactly its amount", () => {
    const base = overview(snapshot(ds, "2025-04-20"));
    const deal = openDeals(snapshot(ds, "2025-04-20")).find((d) => d.support_type === "cash")!;
    const s = clone();
    const tmpl = s["Opportunity history"]!.find((r) => r.opportunity_id === deal.opportunity_id)!;
    s["Opportunity history"]!.push({ ...tmpl, history_id: "OH99998", stage: "partner_confirmed", confirmed_value_inr: 75000, effective_at: "2025-04-18T10:00:00+05:30" });
    const o = overview(snapshot(importSheets(s).dataset, "2025-04-20"));
    expect(o.funnel.partnershipsConfirmed).toBe(base.funnel.partnershipsConfirmed + 1);
    expect(o.value.confirmedCashReportedInr).toBe(base.value.confirmedCashReportedInr + 75000);
    expect(o.value.openCashProposedInr).toBe(base.value.openCashProposedInr - deal.proposed_value_inr);
  });
  it("in-kind deals never count as cash", () => {
    const o = overview(snapshot(ds, "2025-04-20"));
    expect(o.value.confirmedInKindReportedInr).toBeGreaterThan(0);
    expect(o.value.confirmedCashReportedInr + o.value.confirmedInKindReportedInr).toBe(2240000);
  });
});
