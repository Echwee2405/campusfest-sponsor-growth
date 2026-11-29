import { load } from "@/lib/store";
import { getDb } from "@/lib/db";
import { planData } from "@/lib/planData";
import { runPlan } from "@/lib/plan";
import { analyseBets, evaluate, type Verdict } from "@/lib/bets";
import { snapshot, overview } from "@/lib/data/metrics";
import { inr, num } from "@/lib/format";
import { Tag } from "@/components/Tag";
import { ActionForm } from "@/components/ActionForm";
import { recordObservation, deleteObservation } from "../actions";

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const WHATIF = [
  ["renewal_rate", "Renewal rate", 0.05], ["new_warm_brands", "New warm brands", 1], ["warm_opp_to_close", "Warm close rate", 0.01],
  ["avg_cash_deal_inr", "Average cash deal ₹", 5000], ["advance_share", "Advance at signing", 0.05], ["balance_collected_pre_event", "Balance collected pre-event", 0.05],
] as const;
const VERDICT: Record<Verdict, string> = { scale: "✓ Scale", change: "● Change", stop: "▲ Stop" };
const VCLS: Record<Verdict, string> = { scale: "status-good", change: "status-warn", stop: "status-bad" };
const fmtRule = (unit: string, v: number) => (unit === "inr" ? inr(v) : unit === "percent" ? `${v}%` : unit === "per_week" ? `${v}/week` : String(v));

export default async function Plan({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const l = await load();
  const { params, bets } = await planData();
  const an = analyseBets(params, bets);
  const base = runPlan(params, "base"), stretch = runPlan(params, "stretch");
  const scenario = one(sp.scenario) === "stretch" ? "stretch" : "base";
  const overrides: Record<string, number> = {};
  for (const [k] of WHATIF) { const v = one(sp[k]); if (v !== "" && Number.isFinite(Number(v))) overrides[k] = Number(v); }
  let whatIf: ReturnType<typeof runPlan> | null = null, whatIfError = "";
  if (Object.keys(overrides).length) { try { whatIf = runPlan(params, scenario, overrides); } catch (e) { whatIfError = (e as Error).message; } }
  const ref = runPlan(params, scenario);
  const o2025 = overview(snapshot(l.dataset, l.dataset.event.history_end.slice(0, 10)));
  const db = await getDb();
  const obs = await db.query<{ id: number; bet_id: string; observed_on: string; value: number; note: string | null }>("select id, bet_id, observed_on::text, value, note from experiment_obs order by observed_on, id");
  const byId = new Map(bets.bets.map((b) => [b.id, b]));
  const ordered = an.ranking.map((id) => byId.get(id)!);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Plan &amp; experiments</h1>
          <p className="muted">Next edition: festival {bets.season.event}, Mumbai. Target metric: <b>sponsorship cash collected before the festival</b>. Every figure on this page is a planning estimate <Tag kind="assumed" /> unless marked Sourced.</p>
        </div>
      </div>

      <div className="grid grid-4">
        <div className="card tile"><div className="label">2025 reported cash <Tag kind="sourced" /></div><div className="value">{inr(o2025.value.confirmedCashReportedInr)}</div><div className="sub">{o2025.funnel.partnershipsConfirmed} confirmed · cash received not in data</div></div>
        <div className="card tile"><div className="label">Baseline: repeat 2025 motion <Tag kind="assumed" /></div><div className="value">{inr(an.scenarios.base.baseline_collected_inr)}</div><div className="sub">collected · {inr(an.scenarios.base.baseline_reported_inr)} reported (80% warm close vs 96% in 2025)</div></div>
        <div className="card tile"><div className="label">Base target <Tag kind="assumed" /></div><div className="value">{inr(base.collected_pre_event_inr)}</div><div className="sub">collected pre-festival · {inr(base.reported_cash_inr)} reported · {base.net_signed} net deals</div></div>
        <div className="card tile"><div className="label">Stretch target <Tag kind="assumed" /></div><div className="value">{inr(stretch.collected_pre_event_inr)}</div><div className="sub">collected pre-festival · {inr(stretch.reported_cash_inr)} reported · {stretch.net_signed} net deals</div></div>
      </div>

      <div className="card">
        <h2>Bridge from baseline to target (cash collected before the festival)</h2>
        <div className="table-wrap"><table>
          <thead><tr><th>Step</th><th className="num">Base</th><th className="num">Stretch</th><th className="num">Standalone (base)</th></tr></thead>
          <tbody>
            <tr><td>Baseline: repeat the 2025 motion</td><td className="num">{inr(an.scenarios.base.baseline_collected_inr)}</td><td className="num">{inr(an.scenarios.stretch.baseline_collected_inr)}</td><td /></tr>
            {an.ranking.map((id, i) => (
              <tr key={id}><td>+ {i + 1}. {byId.get(id)!.name}</td>
                <td className="num">{inr(an.scenarios.base.waterfall[i]!.inr)}</td><td className="num">{inr(an.scenarios.stretch.waterfall[i]!.inr)}</td><td className="num">{inr(an.scenarios.base.standalone[id])}</td></tr>
            ))}
            <tr><td><b>Target</b></td><td className="num"><b>{inr(an.scenarios.base.target_collected_inr)}</b></td><td className="num"><b>{inr(an.scenarios.stretch.target_collected_inr)}</b></td><td /></tr>
          </tbody>
        </table></div>
        <p className="small muted">Contributions come from the plan model, adding bets in rank order, so they sum exactly to the target. Bets overlap: payment terms apply to every deal the other bets create, so the combined effect exceeds the sum of standalone effects by {inr(an.scenarios.base.overlap_inr)} (base). That synergy is counted once, in the bridge.</p>
      </div>

      <div className="card">
        <h2>Ranked bets</h2>
        <p className="small muted">{bets.framework} Budget: {inr(an.budget_allocated_inr)} allocated of {inr(bets.season.budget_total_inr)} ({bets.season.budget_label}).</p>
        <div className="grid grid-2">
          {ordered.map((b, i) => (
            <div className="card" key={b.id} style={{ background: "var(--surface-2)" }}>
              <h3>{i + 1}. {b.name} <span className="small muted">score {inr(an.scores[b.id])}/effort-week</span></h3>
              <p className="small">{b.concept}</p>
              <p className="small"><b>Evidence:</b> {b.evidence}</p>
              <p className="small"><b>Owner:</b> {b.owner} · <b>Timeline:</b> {b.timeline} · <b>Budget:</b> {inr(b.budget_inr)} ({b.budget_use})</p>
              <p className="small"><b>Test:</b> {b.test} <b>KPIs:</b> {b.kpis.join(", ")}.</p>
            </div>
          ))}
        </div>
      </div>

      <div className="card" id="experiments">
        <h2>Scale, change or stop</h2>
        <div className="table-wrap"><table className="small">
          <thead><tr><th>Bet</th><th>Leading signal</th><th>Check date</th><th>Scale</th><th>Change</th><th>Stop</th><th>Latest reading</th><th>Verdict and action</th></tr></thead>
          <tbody>{ordered.map((b) => {
            const mine = obs.filter((x) => x.bet_id === b.id);
            const last = mine[mine.length - 1];
            const v = last ? evaluate(b.signal.rule, last.value) : null;
            const action = v === "scale" ? b.signal.scale_action : v === "change" ? b.signal.change_action : v === "stop" ? b.signal.stop_action : null;
            return (
              <tr key={b.id}>
                <td><b>{b.name}</b><div className="muted">Risk: {b.risk}</div></td>
                <td>{b.signal.metric}{b.signal.guardrail && <div className="muted">{b.signal.guardrail}</div>}</td>
                <td>{b.signal.check_date}{today >= b.signal.check_date && <div className="status status-warn">due</div>}</td>
                <td>{b.signal.scale}</td><td>{b.signal.change}</td><td>{b.signal.stop}</td>
                <td>{last ? <>{fmtRule(b.signal.rule.unit, last.value)} <span className="muted">on {last.observed_on}</span></> : <span className="muted">none yet</span>}
                  {mine.length > 1 && <details><summary>{mine.length} readings</summary>{mine.map((m) => <div key={m.id}>{m.observed_on}: {fmtRule(b.signal.rule.unit, m.value)}{m.note ? ` (${m.note})` : ""} <form action={deleteObservation} style={{ display: "inline" }}><input type="hidden" name="id" value={m.id} /><button className="secondary small" title="Delete reading">✕</button></form></div>)}</details>}
                </td>
                <td>{v ? <><span className={`status ${VCLS[v]}`}>{VERDICT[v]}</span><div>{action}</div></> : <span className="muted">Waiting for a reading</span>}</td>
              </tr>
            );
          })}</tbody>
        </table></div>
        <h3 style={{ marginTop: 12 }}>Record a reading</h3>
        <ActionForm action={recordObservation} submitLabel="Save reading" resetOnSuccess>
          <label className="field">Bet<select name="bet_id">{ordered.map((b) => <option key={b.id} value={b.id}>{b.name}: {b.signal.metric}</option>)}</select></label>
          <label className="field">Date<input type="date" name="date" defaultValue={today} required /></label>
          <label className="field">Value<input name="value" inputMode="decimal" required placeholder="e.g. 6" style={{ width: 110 }} /></label>
          <label className="field" style={{ flex: "1 1 200px" }}>Note<input name="note" /></label>
        </ActionForm>
        <p className="small muted">2025 reference points <Tag kind="sourced" />: about 5 new warm brands per week during the season; average confirmed cash deal {inr(o2025.value.averageConfirmedCashDealInr)}; warm close 24/25. Renewal, backlog and payment-timing readings have no 2025 equivalent.</p>
      </div>

      <div className="grid grid-2">
        <div className="card">
          <h2>What-if</h2>
          <form className="grid">
            <label className="field">Scenario<select name="scenario" defaultValue={scenario}><option value="base">Base</option><option value="stretch">Stretch</option></select></label>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {WHATIF.map(([k, label, step]) => (
                <label className="field" key={k}>{label} <span className="muted">(now {ref.inputs[k]?.value})</span>
                  <input name={k} type="number" step={step} min={0} defaultValue={one(sp[k])} placeholder={String(ref.inputs[k]?.value)} style={{ width: 130 }} /></label>
              ))}
            </div>
            <div><button>Run</button></div>
          </form>
          {whatIfError && <div className="msg err">{whatIfError}</div>}
          {whatIf && (
            <div className="table-wrap" style={{ marginTop: 8 }}><table className="small">
              <thead><tr><th>Output <Tag kind="assumed" /></th><th className="num">{scenario}</th><th className="num">What-if</th><th className="num">Change</th></tr></thead>
              <tbody>{([["Net deals", "net_signed"], ["Reported cash", "reported_cash_inr"], ["Collected pre-festival", "collected_pre_event_inr"], ["Capacity used", "capacity_used"]] as const).map(([label, k]) => {
                const a = ref[k] as number, b2 = whatIf![k] as number;
                const f = (x: number) => (k.endsWith("inr") ? inr(x) : k === "capacity_used" ? `${Math.round(x * 100)}%` : num(x));
                return <tr key={k}><td>{label}</td><td className="num">{f(a)}</td><td className="num">{f(b2)}</td><td className="num">{k.endsWith("inr") ? inr(b2 - a) : (b2 - a).toFixed(k === "capacity_used" ? 2 : 1)}</td></tr>;
              })}</tbody>
            </table></div>
          )}
        </div>
        <div className="card">
          <h2>Deprioritized and rejected</h2>
          <ul className="small" style={{ paddingLeft: 18 }}>
            {bets.deprioritized.map((d) => <li key={d.name}><b>{d.decision}: {d.name}</b> ({inr(d.budget_inr)}). {d.why}</li>)}
            {bets.rejected.map((d) => <li key={d.name}><b>Rejected: {d.name}.</b> {d.why}</li>)}
          </ul>
          <h3>Plan inputs</h3>
          <div className="table-wrap"><table className="small">
            <thead><tr><th>Input</th><th className="num">Base</th><th className="num">Stretch</th><th>Label and basis</th></tr></thead>
            <tbody>{Object.entries(base.inputs).map(([k, v]) => <tr key={k}><td>{k}</td><td className="num">{v.value}</td><td className="num">{stretch.inputs[k]?.value}</td><td><Tag kind={v.label === "Sourced" ? "sourced" : "assumed"} /> {stretch.inputs[k]?.basis !== v.basis && stretch.inputs[k]?.overridden !== true && params.scenarios.stretch[k] ? `${v.basis} / stretch: ${params.scenarios.stretch[k]!.basis}` : v.basis}</td></tr>)}</tbody>
          </table></div>
        </div>
      </div>
    </>
  );
}
