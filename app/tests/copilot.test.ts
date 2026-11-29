import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { importWorkbook } from "../src/lib/data/importer";
import { calculate } from "../src/lib/copilot/calc";
import { runTool, TOOL_DECLS, ToolError, type ToolContext } from "../src/lib/copilot/tools";
import { offlineAnswer } from "../src/lib/copilot/offline";

let ctx: ToolContext;
beforeAll(() => {
  const { dataset, quality } = importWorkbook(readFileSync(resolve(__dirname, "../../data/original/Sponsor Dataset.xlsx")));
  const plan = JSON.parse(readFileSync(resolve(__dirname, "../../strategy/model/params.json"), "utf8"));
  const bets = JSON.parse(readFileSync(resolve(__dirname, "../../strategy/model/bets.json"), "utf8"));
  ctx = { ds: dataset, quality, tasks: [], defaultAsOf: "2025-04-20", plan, bets, observations: [], today: "2026-11-29" };
});

describe("calculator", () => {
  it("does exact arithmetic with precedence, percentages and rupee formatting", () => {
    expect(calculate("28 - 24")).toBe(4);
    expect(calculate("2,000,000 / 20")).toBe(100000);
    expect(calculate("(24 / 28) * 100")).toBeCloseTo(85.714, 3);
    expect(calculate("₹1,00,000 * 1.1")).toBeCloseTo(110000, 6);
    expect(calculate("50% * 200")).toBe(100);
    expect(calculate("-3 + 5")).toBe(2);
  });
  it("rejects code and bad input", () => {
    expect(() => calculate("process.exit()")).toThrow();
    expect(() => calculate("1/0")).toThrow(/zero/);
    expect(() => calculate("2 +")).toThrow();
  });
});

describe("tools", () => {
  it("every declared tool runs or fails with a clear ToolError", () => {
    const sample: Record<string, Record<string, unknown>> = { breakdown: { dimension: "owner" }, lookup: { query: "Beardo" }, compare_dates: { date_a: "2025-03-01", date_b: "2025-04-20" }, calculate: { expression: "1+1" }, propose_task: { title: "Call Beardo", owner: "Riya Kapoor", due: "2026-12-05", evidence: "x" } };
    for (const d of TOOL_DECLS) expect(() => runTool(d.name, sample[d.name] ?? {}, ctx)).not.toThrow();
  });
  it("get_overview reports Sourced values that match the metrics", () => {
    const r = runTool("get_overview", {}, ctx).result as any;
    expect(r.funnel.partnershipsConfirmed).toBe(24);
    expect(r.value.confirmedCashReportedInr).toBe(2_000_000);
    expect(r.target.confirmed_goal).toBe(28);
  });
  it("respects the as-of date", () => {
    expect((runTool("get_overview", { as_of: "2025-03-01" }, ctx).result as any).target.confirmed_goal).toBe(20);
    expect(() => runTool("get_overview", { as_of: "01/03/2025" }, ctx)).toThrow(ToolError);
  });
  it("lookup resolves names and IDs, and reports misses with suggestions", () => {
    const b = runTool("lookup", { query: "o006" }, ctx).result as any;
    expect(b.brand.name).toBe("Cobalt Learning");
    expect(b.opportunities[0].stage_now).toBe("withdrawn");
    const miss = runTool("lookup", { query: "Nike" }, ctx).result as any;
    expect(miss.found).toBe(false);
  });
  it("list_deals filters by stage and age", () => {
    const r = runTool("list_deals", { stage: "open", min_days_in_stage: 15 }, ctx).result as any;
    expect(r.totals_for_all_matching.deals).toBe(26);
    expect(r.totals_for_all_matching.by_owner["Riya Kapoor"]).toEqual({ deals: 10, cash_proposed_inr: 600000, in_kind_proposed_inr: 0 });
    expect((runTool("list_deals", { stage: "open", limit: 5 }, ctx).result as any).note).toMatch(/Only 5 of 26/);
  });
  it("compare_dates returns exact changes", () => {
    const r = runTool("compare_dates", { date_a: "2025-03-01", date_b: "2025-04-20" }, ctx).result as any;
    expect(r.change_b_minus_a.confirmed).toBe(r.at_b.confirmed - r.at_a.confirmed);
  });
  it("plan_scenario labels outputs as assumptions and validates overrides", () => {
    const r = runTool("plan_scenario", { scenario: "base" }, ctx).result as any;
    expect(r.source).toMatch(/^Assumed/);
    expect(r.collected_pre_event_inr).toBe(2_506_000);
    expect(() => runTool("plan_scenario", { overrides: { nope: 1 } }, ctx)).toThrow(ToolError);
  });
  it("propose_task drafts but never saves", () => {
    const { result, proposal } = runTool("propose_task", { title: "Call Beardo", owner: "Riya Kapoor", due: "2026-12-05", evidence: "renewal" }, ctx);
    expect(proposal?.title).toBe("Call Beardo");
    expect((result as any).status).toMatch(/NOT saved/);
    expect(() => runTool("propose_task", { title: "x", owner: "", due: "soon", evidence: "" }, ctx)).toThrow(ToolError);
    expect(() => runTool("propose_task", { title: "Call Beardo", owner: "Riya Kapoor", due: "2025-04-25", evidence: "x" }, ctx)).toThrow(/on or after today/);
  });
  it("data_quality lists what the data does not contain", () => {
    const r = runTool("data_quality", {}, ctx).result as any;
    expect(r.not_in_data.join(" ")).toMatch(/cash actually received/);
    expect(r.duplicates_removed["Sponsor interactions"]).toBe(3);
  });
});

describe("experiments tool", () => {
  it("returns ranked bets whose contributions sum to the target, and judges readings", () => {
    const r = runTool("experiments", {}, ctx).result as any;
    const sum = r.bets.reduce((a: number, b: any) => a + b.contribution_collected_inr.base, 0);
    expect(r.baseline_collected_inr + sum).toBe(r.target_collected_inr.base);
    expect(r.bets.find((b: any) => b.id === "renewal").verdict).toBe("no reading yet");
    const withObs = { ...ctx, observations: [{ bet_id: "renewal", observed_on: "2027-02-15", value: 5, note: null }] };
    const b = (runTool("experiments", { bet: "renewal" }, withObs).result as any).bets[0];
    expect(b.verdict).toBe("change");
    expect(b.signal.actions.change).toMatch(/price lock/);
  });
});

describe("offline analyst", () => {
  it("refuses questions the data cannot answer", () => {
    expect(offlineAnswer([], "How much cash have we received in the bank?", ctx, "test").answer).toMatch(/does not contain cash actually received/);
    expect(offlineAnswer([], "What was the weather on festival day?", ctx, "test").answer).toMatch(/does not contain/);
  });
  it("answers overview and campaign questions from tools", () => {
    expect(offlineAnswer([], "How are we tracking against target?", ctx, "test").answer).toMatch(/24 confirmed partnerships of a 28 target/);
    expect(offlineAnswer([], "Compare the campaigns", ctx, "test").answer).toMatch(/Creator Network Referrals \(warm\): 9 opportunities, 9 confirmed \(100%\), ₹[\d.]+L cash reported/);
  });
  it("handles a follow-up by reusing the previous analysis", () => {
    const first = offlineAnswer([], "Show stalled deals", ctx, "test");
    const follow = offlineAnswer([{ role: "user", text: "Show stalled deals" }, { role: "assistant", text: first.answer }], "and as of 2025-03-15?", ctx, "test");
    expect(follow.answer).toMatch(/as of 2025-03-15/);
  });
});
