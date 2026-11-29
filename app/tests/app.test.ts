import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { importWorkbook } from "../src/lib/data/importer";
import { mergeAppRecords, latestDate, type AppRecord } from "../src/lib/data/merge";
import { snapshot, overview } from "../src/lib/data/metrics";
import { diagnose } from "../src/lib/insights";
import type { Dataset } from "../src/lib/data/types";

let ds: Dataset;
beforeAll(() => { ds = importWorkbook(readFileSync(resolve(__dirname, "../../data/original/Sponsor Dataset.xlsx"))).dataset; });

const confirmEvergreen = (date: string): AppRecord => ({
  id: 1, kind: "opportunity_version", note: null, created_at: "",
  payload: { history_id: "APP-OH0001", opportunity_id: "O040", opportunity_name: "Evergreen Living festival partnership", brand_id: "x", brand_name: "Evergreen Living",
    stage: "partner_confirmed", proposed_value_inr: 90000, confirmed_value_inr: 90000, owner_id: "T03", owner_name: "Nisha Rao", effective_at: `${date}T18:00:00+05:30` },
});

describe("app records layered on the workbook", () => {
  it("a saved stage change moves the metrics from its effective date only", () => {
    const { dataset, issues } = mergeAppRecords(ds, [confirmEvergreen("2025-04-18")]);
    expect(issues).toEqual([]);
    expect(overview(snapshot(dataset, "2025-04-17")).funnel.partnershipsConfirmed).toBe(24);
    const after = overview(snapshot(dataset, "2025-04-18"));
    expect(after.funnel.partnershipsConfirmed).toBe(25);
    expect(after.value.confirmedCashReportedInr).toBe(2_090_000);
  });
  it("does not mutate the imported dataset", () => {
    mergeAppRecords(ds, [confirmEvergreen("2025-04-18")]);
    expect(ds.opportunityHistory.some((h) => h.history_id === "APP-OH0001")).toBe(false);
  });
  it("flags saved changes whose opportunity is missing after a workbook swap", () => {
    const rec = confirmEvergreen("2025-04-18"); rec.payload.opportunity_id = "O999";
    expect(mergeAppRecords(ds, [rec]).issues[0]?.code).toBe("orphan_app_records");
  });
  it("defaults the as-of date to the latest record, including app edits", () => {
    expect(latestDate(ds)).toBe("2025-04-20");
    expect(latestDate(mergeAppRecords(ds, [confirmEvergreen("2025-05-02")]).dataset)).toBe("2025-05-02");
  });
});

describe("diagnosis on the original data", () => {
  it("finds the missed target, the warm/cold gap, the dead campaigns, stalled deals, unworked qualified brands and the reversal", () => {
    const ins = diagnose(ds, snapshot(ds, "2025-04-20"));
    const ids = ins.map((i) => i.id);
    expect(ins[0]!.id).toBe("pace");
    expect(ins[0]!.title).toContain("missed by 4");
    expect(ids).toEqual(expect.arrayContaining(["channels", "campaign-SC01", "campaign-SC03", "campaign-SC06", "stalled", "qualified-no-opp", "reversal-O006"]));
    expect(ins.find((i) => i.id === "channels")!.title).toBe("Warm channels convert 96% of opportunities vs 0% for cold outreach");
    expect(ins.find((i) => i.id === "qualified-no-opp")!.title).toContain("18 qualified brands");
    expect(ins.find((i) => i.id === "stalled")!.title).toContain("26 open deals");
  });
  it("before the festival it reports the required weekly pace", () => {
    const pace = diagnose(ds, snapshot(ds, "2025-03-20")).find((i) => i.id === "pace")!;
    expect(pace.title).toMatch(/more partnerships needed in 23 days/);
    expect(pace.evidence.join(" ")).toMatch(/Required pace/);
  });
  it("draft tasks name a real owner from the data, never a placeholder", () => {
    const owners = new Set([...ds.opportunityHistory.map((h) => h.owner_name), ...ds.campaigns.map((c) => c.owner_name)]);
    for (const i of diagnose(ds, snapshot(ds, "2025-03-20"))) if (i.task) expect(owners.has(i.task.owner)).toBe(true);
  });
});

import { runPlan, type PlanParams } from "../src/lib/plan";
describe("plan model port", () => {
  const params = JSON.parse(readFileSync(resolve(__dirname, "../../strategy/model/params.json"), "utf8")) as PlanParams;
  const py = JSON.parse(readFileSync(resolve(__dirname, "../../tests/oracle/plan-expected.json"), "utf8")).scenarios as Record<string, number>[];
  for (const s of py) {
    it(`matches model.py for ${s.scenario}`, () => {
      const t = runPlan(params, s.scenario as unknown as "base" | "stretch");
      for (const k of ["prospects", "conversations", "opportunities", "proposals", "signed", "net_signed", "reported_cash_inr", "collected_pre_event_inr", "capacity_opps", "capacity_used"]) {
        expect([k, (t as unknown as Record<string, number>)[k]]).toEqual([k, s[k]]);
      }
    });
  }
  it("rejects unknown or negative what-if inputs", () => {
    expect(() => runPlan(params, "base", { renewal_rte: 0.3 })).toThrow(/Unknown plan input/);
    expect(() => runPlan(params, "base", { renewal_rate: -1 })).toThrow(/non-negative/);
  });
  it("a lower renewal rate lowers collected cash", () => {
    expect(runPlan(params, "base", { renewal_rate: 0.2 }).collected_pre_event_inr).toBeLessThan(runPlan(params, "base").collected_pre_event_inr);
  });
});

describe("warm vs cold evidence counts distinct brands", () => {
  it("cold brands reached is 141 distinct, not the 148 per-campaign sum", () => {
    const ch = diagnose(ds, snapshot(ds, "2025-04-20")).find((i) => i.id === "channels")!;
    expect(ch.evidence[1]).toMatch(/from 141 distinct brands reached/);
  });
});

import { analyseBets, evaluate, type BetsFile } from "../src/lib/bets";
describe("bets port matches bets.py", () => {
  const params = JSON.parse(readFileSync(resolve(__dirname, "../../strategy/model/params.json"), "utf8")) as PlanParams;
  const bets = JSON.parse(readFileSync(resolve(__dirname, "../../strategy/model/bets.json"), "utf8")) as BetsFile;
  const py = JSON.parse(readFileSync(resolve(__dirname, "../../tests/oracle/bets-expected.json"), "utf8"));
  const ts = analyseBets(params, bets);
  it("same ranking and scores", () => {
    expect(ts.ranking).toEqual(py.ranking);
    expect(ts.scores).toEqual(py.scores_inr_per_week);
  });
  for (const s of ["base", "stretch"] as const) {
    it(`same waterfall and totals (${s})`, () => {
      expect(ts.scenarios[s].waterfall).toEqual(py.scenarios[s].waterfall);
      expect(ts.scenarios[s].target_collected_inr).toBe(py.scenarios[s].target_collected_inr);
      expect(ts.scenarios[s].overlap_inr).toBe(py.scenarios[s].overlap_inr);
      const sum = ts.scenarios[s].waterfall.reduce((a, w) => a + w.inr, 0);
      expect(ts.scenarios[s].baseline_collected_inr + sum).toBe(ts.scenarios[s].target_collected_inr);
    });
  }
  it("budget adds up to the total", () => expect(ts.budget_allocated_inr).toBe(bets.season.budget_total_inr));
  it("thresholds classify readings", () => {
    const r = bets.bets.find((b) => b.id === "renewal")!.signal.rule;
    expect([evaluate(r, 9), evaluate(r, 8), evaluate(r, 5), evaluate(r, 3)]).toEqual(["scale", "scale", "change", "stop"]);
  });
});
