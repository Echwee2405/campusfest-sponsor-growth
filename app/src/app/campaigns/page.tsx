import { load, resolveAsOf } from "@/lib/store";
import { getDb } from "@/lib/db";
import { snapshot, byCampaign } from "@/lib/data/metrics";
import { isWarmChannel } from "@/lib/insights";
import { inr, pct } from "@/lib/format";
import { ActionForm } from "@/components/ActionForm";
import { saveCampaignPlan } from "../actions";

type SP = Promise<Record<string, string | string[] | undefined>>;
interface Plan { sponsor_campaign_id: string; status: string; owner_name: string | null; budget_inr: number | null; notes: string | null; updated_at: string }
const STATUS: Record<string, string> = { active: "Active", scale: "Scale up", paused: "Paused", stopped: "Stopped" };

export default async function Campaigns({ searchParams }: { searchParams: SP }) {
  const l = await load();
  const asOf = resolveAsOf((await searchParams).asOf, l);
  const snap = snapshot(l.dataset, asOf);
  const stats = new Map(byCampaign(l.dataset, snap).map((c) => [c.sponsor_campaign_id, c]));
  const db = await getDb();
  const plans = new Map((await db.query<Plan>("select sponsor_campaign_id, status, owner_name, budget_inr, notes, updated_at::text from campaign_plan")).map((p) => [p.sponsor_campaign_id, p]));
  const totalBudget = [...plans.values()].reduce((a, p) => a + (p.budget_inr ?? 0), 0);

  return (
    <>
      <div className="page-head">
        <div><h1>Campaigns</h1><p className="muted">Results by acquisition campaign as of {asOf}, with the plan you set for each (status, owner, budget, notes). Planned budget across campaigns: <b>{inr(totalBudget)}</b>.</p></div>
      </div>
      <p className="small muted">The workbook records no campaign spend, so cost per deal cannot be computed from source data. Budgets entered here are plans.</p>
      <div className="grid grid-2">
        {l.dataset.campaigns.map((c) => {
          const s = stats.get(c.sponsor_campaign_id)!;
          const p = plans.get(c.sponsor_campaign_id);
          return (
            <div className="card" key={c.sponsor_campaign_id}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <h2>{c.campaign_name}</h2>
                <span className="small">{isWarmChannel(c.channel) ? "Warm" : "Cold"} · {c.channel} · plan: <b>{STATUS[p?.status ?? "active"]}</b></span>
              </div>
              <p className="small muted">{c.objective}. Audience: {c.audience}. Planned {c.planned_start_at.slice(0, 10)} to {c.planned_end_at.slice(0, 10)}.</p>
              <div className="table-wrap"><table className="small"><tbody>
                <tr><td>Brands reached</td><td className="num">{s.brandsReached}</td><td>Response rate</td><td className="num">{pct(s.responseRate)}</td></tr>
                <tr><td>Qualified brands</td><td className="num">{s.brandsQualified}</td><td>Opportunities</td><td className="num">{s.opportunities}</td></tr>
                <tr><td>Confirmed</td><td className="num">{s.confirmed}</td><td>Opp → confirmed</td><td className="num">{pct(s.opportunityToConfirmed)}</td></tr>
                <tr><td>Cash reported</td><td className="num">{inr(s.confirmedCashReportedInr)}</td><td>Open cash proposals</td><td className="num">{inr(s.openCashProposedInr)}</td></tr>
              </tbody></table></div>
              <details style={{ marginTop: 8 }}>
                <summary className="small">Edit plan{p ? ` (updated ${p.updated_at.slice(0, 10)})` : ""}</summary>
                <ActionForm action={saveCampaignPlan} submitLabel="Save plan" className="grid">
                  <input type="hidden" name="sponsor_campaign_id" value={c.sponsor_campaign_id} />
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <label className="field">Status<select name="status" defaultValue={p?.status ?? "active"}>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
                    <label className="field">Owner<input name="owner_name" defaultValue={p?.owner_name ?? c.owner_name} /></label>
                    <label className="field">Budget ₹<input name="budget_inr" type="number" min={0} step={1000} defaultValue={p?.budget_inr ?? ""} /></label>
                  </div>
                  <label className="field">Notes<input name="notes" defaultValue={p?.notes ?? ""} /></label>
                </ActionForm>
              </details>
              {p?.notes && <p className="small" style={{ marginTop: 6 }}>Note: {p.notes}</p>}
            </div>
          );
        })}
      </div>
    </>
  );
}
