import { load, resolveAsOf } from "@/lib/store";
import { getDb } from "@/lib/db";
import { snapshot } from "@/lib/data/metrics";
import { STAGE_ORDER, EXIT_STAGES, EVENT_TYPES, QUAL_STATUSES } from "@/lib/data/types";
import { inr, STAGE_LABEL } from "@/lib/format";
import { ActionForm } from "@/components/ActionForm";
import { moveStage, addOpportunity, logInteraction, setQualification } from "../actions";

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function Pipeline({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const l = await load();
  const asOf = resolveAsOf(sp.asOf, l);
  const ds = l.dataset;
  const snap = snapshot(ds, asOf);
  const stageFilter = one(sp.stage), ownerFilter = one(sp.owner), q = one(sp.q).toLowerCase();
  const brandById = new Map(ds.brands.map((b) => [b.brand_id, b]));
  const rows = snap.opportunities.map((o) => ({ o, v: snap.latestVersion.get(o.opportunity_id) }))
    .filter(({ v }) => (!stageFilter || (v?.stage ?? "unstaged") === stageFilter || (stageFilter === "open" && v && ["prospecting", "contacted", "proposal_sent", "negotiating"].includes(v.stage))))
    .filter(({ v }) => !ownerFilter || v?.owner_name === ownerFilter)
    .filter(({ o }) => !q || o.brand_name.toLowerCase().includes(q) || o.opportunity_id.toLowerCase().includes(q))
    .sort((a, b) => (a.v?.stage ?? "").localeCompare(b.v?.stage ?? "") || a.o.brand_name.localeCompare(b.o.brand_name));
  const owners = [...new Map([...snap.latestVersion.values()].map((v) => [v.owner_name, v.owner_id])).entries()];
  const today = asOf;
  const db = await getDb();
  const recent = await db.query<{ id: number; kind: string; payload: Record<string, unknown>; note: string | null; created_at: string }>(
    "select id, kind, payload, note, created_at::text from app_records order by id desc limit 15");

  return (
    <>
      <div className="page-head">
        <div><h1>Pipeline</h1><p className="muted">Update deals, add opportunities and log outreach. Changes are saved as dated records; analytics recompute immediately and earlier snapshots stay unchanged.</p></div>
      </div>

      <div className="card">
        <form className="inline small" style={{ marginBottom: 10 }}>
          <input type="hidden" name="asOf" value={asOf} />
          <label className="field">Stage
            <select name="stage" defaultValue={stageFilter}><option value="">All</option><option value="open">Open only</option>{[...STAGE_ORDER, ...EXIT_STAGES].map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}</select>
          </label>
          <label className="field">Owner
            <select name="owner" defaultValue={ownerFilter}><option value="">All</option>{owners.map(([n]) => <option key={n}>{n}</option>)}</select>
          </label>
          <label className="field">Search<input name="q" defaultValue={q} placeholder="Brand or ID" /></label>
          <button className="secondary">Filter</button>
        </form>
        <div className="table-wrap"><table>
          <thead><tr><th>Opportunity</th><th>Industry</th><th>Stage</th><th className="num">Proposed</th><th className="num">Confirmed</th><th>Owner</th><th>Last change</th><th>Update</th></tr></thead>
          <tbody>{rows.map(({ o, v }) => (
            <tr key={o.opportunity_id}>
              <td>{o.brand_name}<div className="small muted">{o.opportunity_id} · {o.support_type === "cash" ? "cash" : "in-kind"} · {o.originating_campaign_name}</div></td>
              <td className="small">{brandById.get(o.brand_id)?.industry}</td>
              <td>{STAGE_LABEL[v?.stage ?? "unstaged"]}</td>
              <td className="num">{inr(v?.proposed_value_inr ?? 0)}</td>
              <td className="num">{v?.stage === "partner_confirmed" ? inr(v.confirmed_value_inr) : "–"}</td>
              <td className="small">{v?.owner_name}</td>
              <td className="small">{v?.effective_at.slice(0, 10)}</td>
              <td>
                <details>
                  <summary className="small">Change</summary>
                  <ActionForm action={moveStage} submitLabel="Save change">
                    <input type="hidden" name="opportunity_id" value={o.opportunity_id} />
                    <label className="field">New stage
                      <select name="stage" defaultValue={v?.stage}>{[...STAGE_ORDER, ...EXIT_STAGES].map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}</select>
                    </label>
                    <label className="field">Value ₹ (confirmed value if confirming)<input name="value" type="number" min={0} step={1000} defaultValue={v?.proposed_value_inr} style={{ width: 120 }} /></label>
                    <label className="field">Effective date<input name="date" type="date" defaultValue={today} min={v?.effective_at.slice(0, 10)} required /></label>
                    <label className="field">Owner
                      <select name="owner_name" defaultValue={v?.owner_name}>{owners.map(([n]) => <option key={n}>{n}</option>)}</select>
                    </label>
                    <label className="field">Note<input name="note" placeholder="Why" /></label>
                  </ActionForm>
                </details>
              </td>
            </tr>))}</tbody>
        </table></div>
        {!rows.length && <p className="muted">No opportunities match.</p>}
      </div>

      <div className="grid grid-2">
        <div className="card">
          <h2>Add opportunity</h2>
          <ActionForm action={addOpportunity} submitLabel="Create opportunity" className="grid" resetOnSuccess>
            <label className="field">Brand<select name="brand_id" required defaultValue=""><option value="" disabled>Choose…</option>{ds.brands.slice().sort((a, b) => a.brand_name.localeCompare(b.brand_name)).map((b) => <option key={b.brand_id} value={b.brand_id}>{b.brand_name} ({b.industry})</option>)}</select></label>
            <label className="field">Originating campaign<select name="sponsor_campaign_id" required>{ds.campaigns.map((c) => <option key={c.sponsor_campaign_id} value={c.sponsor_campaign_id}>{c.campaign_name}</option>)}</select></label>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <label className="field">Support<select name="support_type"><option value="cash">Cash</option><option value="in_kind">In-kind</option></select></label>
              <label className="field">Proposed value ₹<input name="proposed_value" type="number" min={1000} step={1000} required /></label>
              <label className="field">Date<input name="date" type="date" defaultValue={today} required /></label>
            </div>
          </ActionForm>
        </div>
        <div className="card">
          <h2>Log interaction</h2>
          <ActionForm action={logInteraction} submitLabel="Log" className="grid" resetOnSuccess>
            <label className="field">Contact<select name="contact_id" required defaultValue=""><option value="" disabled>Choose…</option>{ds.contacts.slice().sort((a, b) => a.brand_name.localeCompare(b.brand_name)).map((c) => <option key={c.contact_id} value={c.contact_id}>{c.brand_name}: {c.contact_name} ({c.job_title})</option>)}</select></label>
            <label className="field">Campaign<select name="sponsor_campaign_id">{ds.campaigns.map((c) => <option key={c.sponsor_campaign_id} value={c.sponsor_campaign_id}>{c.campaign_name}</option>)}</select></label>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <label className="field">Type<select name="event_type">{EVENT_TYPES.map((e) => <option key={e}>{e}</option>)}</select></label>
              <label className="field">Outcome<input name="outcome" placeholder="e.g. positive" required /></label>
              <label className="field">Date<input name="date" type="date" defaultValue={today} required /></label>
            </div>
            <label className="field">Summary<input name="summary" /></label>
          </ActionForm>
        </div>
      </div>

      <div className="grid grid-2">
        <div className="card">
          <h2>Change brand qualification</h2>
          <ActionForm action={setQualification} submitLabel="Save" className="grid" resetOnSuccess>
            <label className="field">Brand<select name="brand_id" required defaultValue=""><option value="" disabled>Choose…</option>{ds.brands.slice().sort((a, b) => a.brand_name.localeCompare(b.brand_name)).map((b) => <option key={b.brand_id} value={b.brand_id}>{b.brand_name} (now: {snap.qualificationByBrand.get(b.brand_id)?.qualification_status ?? "none"})</option>)}</select></label>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <label className="field">Status<select name="status">{QUAL_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></label>
              <label className="field">Date<input name="date" type="date" defaultValue={today} required /></label>
            </div>
            <label className="field">Reason<input name="reason" required placeholder="Why this status" /></label>
          </ActionForm>
        </div>
        <div className="card">
          <h2>Recent changes in this workspace</h2>
          {recent.length ? <ul className="small" style={{ paddingLeft: 18, margin: 0 }}>{recent.map((r) => {
            const p = typeof r.payload === "string" ? JSON.parse(r.payload) : r.payload;
            const what = r.kind === "opportunity_version" ? `${p.brand_name}: ${STAGE_LABEL[p.stage] ?? p.stage} (${inr(p.stage === "partner_confirmed" ? p.confirmed_value_inr : p.proposed_value_inr)})`
              : r.kind === "interaction" ? `${p.brand_name}: ${p.event_type} (${p.outcome})` : r.kind === "qualification" ? `${p.brand_name}: ${p.qualification_status}` : `${p.brand_name}: new ${r.kind}`;
            return <li key={r.id}>{what} · effective {String(p.effective_at ?? p.occurred_at ?? p.created_at).slice(0, 10)}{r.note ? ` · "${r.note}"` : ""}</li>;
          })}</ul> : <p className="muted">No changes yet. The data is the original workbook.</p>}
          <p className="small muted" style={{ marginTop: 8 }}>To undo, record the correcting change (for example move the stage back) or reset changes on the Data page.</p>
        </div>
      </div>
    </>
  );
}
