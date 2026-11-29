import { load, resolveAsOf } from "@/lib/store";
import { snapshot, byCampaign, byOwner, byIndustry, openDeals } from "@/lib/data/metrics";
import { diagnose, isWarmChannel, type Severity } from "@/lib/insights";
import { inr, pct, STAGE_LABEL } from "@/lib/format";
import { TaskDraft } from "@/components/TaskDraft";

type SP = Promise<Record<string, string | string[] | undefined>>;
const ICON: Record<Severity, string> = { critical: "▲ Critical", warning: "● Warning", info: "◆ Info", good: "✓ Good" };
const CLS: Record<Severity, string> = { critical: "status-bad", warning: "status-warn", info: "", good: "status-good" };

export default async function Diagnose({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const l = await load();
  const asOf = resolveAsOf(sp.asOf, l);
  const staleDays = Math.max(1, Number(sp.stale) || 14);
  const snap = snapshot(l.dataset, asOf);
  const insights = diagnose(l.dataset, snap, staleDays);
  const camps = byCampaign(l.dataset, snap);
  const owners = byOwner(snap);
  const industries = byIndustry(snap);
  const stalled = openDeals(snap).filter((d) => d.days_in_stage > staleDays);
  const ownerNames = [...new Set([...owners.map((o) => o.owner_name), ...l.dataset.campaigns.map((c) => c.owner_name)])];

  return (
    <>
      <div className="page-head">
        <div><h1>Diagnose</h1><p className="muted">What is working, what is not, and what to do next, as of {asOf}. Every finding is computed from the data shown below.</p></div>
      </div>

      <div className="grid">
        {insights.map((i) => (
          <div className="card" key={i.id}>
            <div className={`status ${CLS[i.severity]}`}>{ICON[i.severity]}</div>
            <h2 style={{ marginTop: 4 }}>{i.title}</h2>
            <ul className="small" style={{ margin: "0 0 8px", paddingLeft: 18 }}>{i.evidence.map((e, k) => <li key={k}>{e}</li>)}</ul>
            <p><b>Recommendation:</b> {i.recommendation}</p>
            {i.task && <TaskDraft draft={i.task} evidence={`${i.title}. ${i.evidence.join(" ")}`} owners={ownerNames} />}
          </div>
        ))}
      </div>

      <div className="card">
        <h2>Campaigns</h2>
        <div className="table-wrap"><table>
          <thead><tr><th>Campaign</th><th>Type</th><th className="num">Attempts</th><th className="num">Brands reached</th><th className="num">Responded</th><th className="num">Response rate</th><th className="num">Met</th><th className="num">Qualified</th><th className="num">Opps</th><th className="num">Confirmed</th><th className="num">Opp → confirmed</th><th className="num">Cash reported</th></tr></thead>
          <tbody>{camps.map((c) => (
            <tr key={c.sponsor_campaign_id}>
              <td>{c.campaign_name}<div className="small muted">{c.owner_name}</div></td>
              <td>{isWarmChannel(c.channel) ? "Warm" : "Cold"} <span className="small muted">({c.channel})</span></td>
              <td className="num">{c.outreachAttempts}</td><td className="num">{c.brandsReached}</td><td className="num">{c.brandsResponded}</td>
              <td className="num">{pct(c.responseRate)}</td><td className="num">{c.brandsMet}</td><td className="num">{c.brandsQualified}</td>
              <td className="num">{c.opportunities}</td><td className="num">{c.confirmed}</td><td className="num">{pct(c.opportunityToConfirmed)}</td><td className="num">{inr(c.confirmedCashReportedInr)}</td>
            </tr>))}</tbody>
        </table></div>
        <p className="small muted">Attempts count outbound messages only; introductions and inbound forms have none. Attribution follows each record&apos;s own campaign field and is observational.</p>
      </div>

      <div className="grid grid-2">
        <div className="card">
          <h2>Deal owners</h2>
          <div className="table-wrap"><table>
            <thead><tr><th>Owner</th><th className="num">Open</th><th className="num">Open cash</th><th className="num">Confirmed</th><th className="num">Cash reported</th><th className="num">Lost</th></tr></thead>
            <tbody>{owners.map((o) => <tr key={o.owner_id}><td>{o.owner_name}</td><td className="num">{o.open}</td><td className="num">{inr(o.openCashProposedInr)}</td><td className="num">{o.confirmed}</td><td className="num">{inr(o.confirmedCashReportedInr)}</td><td className="num">{o.lost}</td></tr>)}</tbody>
          </table></div>
        </div>
        <div className="card">
          <h2>Industries</h2>
          <div className="table-wrap"><table>
            <thead><tr><th>Industry</th><th className="num">Brands</th><th className="num">Qualified</th><th className="num">Rate</th><th className="num">Confirmed</th><th className="num">Cash reported</th></tr></thead>
            <tbody>{industries.map((r) => <tr key={r.industry}><td>{r.industry}</td><td className="num">{r.brands}</td><td className="num">{r.qualified}</td><td className="num">{pct(r.brands ? r.qualified / r.brands : null)}</td><td className="num">{r.confirmed}</td><td className="num">{inr(r.confirmedCashReportedInr)}</td></tr>)}</tbody>
          </table></div>
        </div>
      </div>

      <div className="card" id="stalled">
        <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
          <h2>Stalled deals ({stalled.length})</h2>
          <form className="inline small">
            <input type="hidden" name="asOf" value={asOf} />
            <label className="field">No stage change for more than (days)<input type="number" name="stale" min={1} defaultValue={staleDays} style={{ width: 80 }} /></label>
            <button className="secondary">Apply</button>
          </form>
        </div>
        <div className="table-wrap"><table>
          <thead><tr><th>Deal</th><th>Stage</th><th className="num">Days in stage</th><th className="num">Proposed</th><th>Owner</th><th>Source campaign</th></tr></thead>
          <tbody>{stalled.map((d) => <tr key={d.opportunity_id}><td>{d.brand_name}<div className="small muted">{d.opportunity_id} · {d.support_type}</div></td><td>{STAGE_LABEL[d.stage]}</td><td className="num">{d.days_in_stage}</td><td className="num">{inr(d.proposed_value_inr)}</td><td>{d.owner_name}</td><td>{d.originating_campaign}</td></tr>)}</tbody>
        </table></div>
      </div>
    </>
  );
}
