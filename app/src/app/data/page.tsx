import { load } from "@/lib/store";
import { getDb } from "@/lib/db";
import { ActionForm } from "@/components/ActionForm";
import { uploadWorkbook, resetData } from "../actions";

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function DataPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const l = await load();
  const db = await getDb();
  const [counts] = await db.query<{ tasks: number; plans: number }>("select (select count(*)::int from tasks) as tasks, (select count(*)::int from campaign_plan) as plans");
  const [usage] = await db.query<{ today_q: number; today_cost: number; total_q: number; total_cost: number; offline: number; errors: number }>(
    `select count(*) filter (where engine='gemini' and day = to_char(now() at time zone 'UTC','YYYY-MM-DD'))::int as today_q,
            coalesce(sum(est_cost_usd) filter (where day = to_char(now() at time zone 'UTC','YYYY-MM-DD')),0)::float as today_cost,
            count(*) filter (where engine='gemini')::int as total_q, coalesce(sum(est_cost_usd),0)::float as total_cost,
            count(*) filter (where engine='offline')::int as offline, count(*) filter (where engine='error')::int as errors from copilot_log`);
  const q = l.quality;
  const sheets = Object.keys(q.rowsRead);

  return (
    <>
      <div className="page-head">
        <div><h1>Data</h1><p className="muted">Source workbook, data quality, and controls to change or reset the data. Storage: {db.engine === "pglite" ? "local embedded Postgres" : "hosted Postgres"}.</p></div>
      </div>
      {sp.reset && <div className="msg ok">Reset done ({String(sp.reset)}).</div>}

      <div className="grid grid-2">
        <div className="card">
          <h2>Active data</h2>
          <p><b>{l.workbookName}</b> {l.isOriginal ? "(original, untouched)" : "(uploaded)"}</p>
          <p className="small">{l.appRecordCount} saved change(s) layered on top · {counts?.tasks ?? 0} task(s) · {counts?.plans ?? 0} campaign plan(s).</p>
          <p className="small">History {l.dataset.event.history_start.slice(0, 10)} to {l.dataset.event.history_end.slice(0, 10)} · event {l.dataset.event.event_starts_at.slice(0, 10)} · currency {l.dataset.event.currency}.</p>
          <p><a href="/api/workbook">Download the active workbook</a> · <a href="/api/workbook?original=1">Download the original</a></p>
        </div>
        <div className="card">
          <h2>Test with changed data</h2>
          <ol className="small" style={{ paddingLeft: 18, marginTop: 0 }}>
            <li>Download the active workbook.</li>
            <li>Edit it in Excel, LibreOffice or Google Sheets: change a stage, a value or a date; add or delete rows. Keep sheet and column names.</li>
            <li>Upload it below. Every screen and the copilot recompute from it. Problems appear in the quality report.</li>
          </ol>
          <ActionForm action={uploadWorkbook} submitLabel="Upload workbook">
            <input type="file" name="file" accept=".xlsx,.xls,.ods" required />
          </ActionForm>
        </div>
      </div>

      <div className="card">
        <h2>AI analyst usage</h2>
        <p className="small">Model: {process.env.GEMINI_MODEL || "gemini-3.8-flash"} {process.env.GEMINI_API_KEY ? "" : "(no key configured: offline analyst only)"} · Today: {usage?.today_q ?? 0} AI question(s), est. ${(usage?.today_cost ?? 0).toFixed(3)} · All time: {usage?.total_q ?? 0} AI, {usage?.offline ?? 0} offline, {usage?.errors ?? 0} model errors, est. ${(usage?.total_cost ?? 0).toFixed(3)}.</p>
        <p className="small muted">Limits: {process.env.COPILOT_MAX_STEPS || 6} data steps per question, {process.env.COPILOT_PER_VISITOR_DAILY || 60} AI questions per visitor per day, {process.env.COPILOT_GLOBAL_DAILY || 400} per day overall; beyond that the offline analyst answers. Costs are estimates from token counts and published prices.</p>
      </div>

      <div className="card">
        <h2>Data-quality report</h2>
        <div className="table-wrap"><table>
          <thead><tr><th>Sheet</th><th className="num">Rows read</th><th className="num">Rows used</th><th className="num">Duplicates removed</th></tr></thead>
          <tbody>{sheets.map((s) => <tr key={s}><td>{s}</td><td className="num">{q.rowsRead[s]}</td><td className="num">{q.rowsKept[s] ?? 0}</td><td className="num">{q.duplicatesRemoved[s] ?? 0}</td></tr>)}</tbody>
        </table></div>
        <h3 style={{ marginTop: 12 }}>Findings</h3>
        {q.issues.length ? <ul className="small" style={{ paddingLeft: 18 }}>{q.issues.map((i, k) => (
          <li key={k}><b className={i.level === "error" ? "status-bad" : i.level === "warning" ? "status-warn" : ""}>{i.level}</b> · {i.table}: {i.message}{i.ids?.length ? <span className="muted"> ({i.ids.slice(0, 8).join(", ")}{i.ids.length > 8 ? "…" : ""})</span> : null}</li>
        ))}</ul> : <p className="small">No issues found.</p>}
      </div>

      <div className="card">
        <h2>Reset</h2>
        <p className="small muted">Resets cannot be undone.</p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <form action={resetData}><input type="hidden" name="scope" value="workbook" /><button className="secondary">Restore original workbook</button></form>
          <form action={resetData}><input type="hidden" name="scope" value="changes" /><button className="secondary">Discard saved data changes</button></form>
          <form action={resetData}><input type="hidden" name="scope" value="all" /><button className="danger">Reset everything (workbook, changes, tasks, plans)</button></form>
        </div>
      </div>
    </>
  );
}
