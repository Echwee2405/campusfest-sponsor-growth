import { getDb } from "@/lib/db";
import { load } from "@/lib/store";
import { ActionForm } from "@/components/ActionForm";
import { saveTask, setTaskStatus, deleteTask } from "../actions";

type SP = Promise<Record<string, string | string[] | undefined>>;
interface TaskRow { id: number; title: string; detail: string | null; owner: string; due: string; status: string; priority: string; link_type: string | null; link_id: string | null; source: string; evidence: string | null; created_at: string; updated_at: string }
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const STATUS_LABEL: Record<string, string> = { open: "Open", in_progress: "In progress", done: "Done", cancelled: "Cancelled" };

export default async function Tasks({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const status = one(sp.status), owner = one(sp.owner);
  const l = await load();
  const db = await getDb();
  const all = await db.query<TaskRow>("select id, title, detail, owner, due::text, status, priority, link_type, link_id, source, evidence, created_at::text, updated_at::text from tasks order by (status in ('done','cancelled')), due, id");
  const tasks = all.filter((t) => (!status || t.status === status) && (!owner || t.owner === owner));
  const today = new Date().toISOString().slice(0, 10);
  const owners = [...new Set([...all.map((t) => t.owner), ...l.dataset.campaigns.map((c) => c.owner_name), ...l.dataset.opportunityHistory.map((h) => h.owner_name)])].sort();
  const openCount = all.filter((t) => t.status === "open" || t.status === "in_progress").length;
  const overdue = all.filter((t) => (t.status === "open" || t.status === "in_progress") && t.due < today).length;

  return (
    <>
      <div className="page-head">
        <div><h1>Tasks</h1><p className="muted">{openCount} active · {overdue} overdue · deadlines compare against today ({today}).</p></div>
      </div>
      <datalist id="task-owners">{owners.map((o) => <option key={o} value={o} />)}</datalist>

      <div className="card">
        <h2>New task</h2>
        <ActionForm action={saveTask} submitLabel="Add task" resetOnSuccess>
          <label className="field" style={{ flex: "2 1 240px" }}>Title<input name="title" required /></label>
          <label className="field">Owner<input name="owner" list="task-owners" required /></label>
          <label className="field">Deadline<input type="date" name="due" required /></label>
          <label className="field">Priority<select name="priority" defaultValue="medium"><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select></label>
          <label className="field" style={{ flex: "2 1 240px" }}>Detail<input name="detail" /></label>
        </ActionForm>
      </div>

      <div className="card">
        <form className="inline small" style={{ marginBottom: 10 }}>
          <label className="field">Status<select name="status" defaultValue={status}><option value="">All</option>{Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label className="field">Owner<select name="owner" defaultValue={owner}><option value="">All</option>{owners.map((o) => <option key={o}>{o}</option>)}</select></label>
          <button className="secondary">Filter</button>
        </form>
        <div className="table-wrap"><table>
          <thead><tr><th>Task</th><th>Owner</th><th>Deadline</th><th>Priority</th><th>Status</th><th>Edit</th></tr></thead>
          <tbody>{tasks.map((t) => {
            const late = (t.status === "open" || t.status === "in_progress") && t.due < today;
            return (
              <tr key={t.id}>
                <td>
                  <b>{t.title}</b>
                  {t.detail && <div className="small">{t.detail}</div>}
                  <div className="small muted">#{t.id} · {t.source === "copilot" ? "from copilot" : "manual"}{t.link_id ? ` · ${t.link_type} ${t.link_id}` : ""}</div>
                  {t.evidence && <details className="small"><summary>Evidence</summary>{t.evidence}</details>}
                </td>
                <td>{t.owner}</td>
                <td>{t.due}{late && <div className="status status-bad">▲ Overdue</div>}</td>
                <td>{t.priority}</td>
                <td>
                  <form action={setTaskStatus} className="inline">
                    <input type="hidden" name="id" value={t.id} />
                    <select name="status" defaultValue={t.status} aria-label={`Status of task ${t.id}`}>{Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                    <button className="secondary">Set</button>
                  </form>
                </td>
                <td>
                  <details>
                    <summary className="small">Edit</summary>
                    <ActionForm action={saveTask} submitLabel="Save" className="grid">
                      <input type="hidden" name="id" value={t.id} />
                      <input type="hidden" name="status" value={t.status} />
                      <label className="field">Title<input name="title" defaultValue={t.title} required /></label>
                      <label className="field">Detail<input name="detail" defaultValue={t.detail ?? ""} /></label>
                      <label className="field">Owner<input name="owner" list="task-owners" defaultValue={t.owner} required /></label>
                      <label className="field">Deadline<input type="date" name="due" defaultValue={t.due} required /></label>
                      <label className="field">Priority<select name="priority" defaultValue={t.priority}><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select></label>
                      <input type="hidden" name="link_type" value={t.link_type ?? ""} />
                      <input type="hidden" name="link_id" value={t.link_id ?? ""} />
                    </ActionForm>
                    <form action={deleteTask} style={{ marginTop: 6 }}><input type="hidden" name="id" value={t.id} /><button className="danger">Delete</button></form>
                  </details>
                </td>
              </tr>
            );
          })}</tbody>
        </table></div>
        {!tasks.length && <p className="muted">No tasks yet. Create one above, or turn a recommendation on the Diagnose page into a task.</p>}
      </div>
    </>
  );
}
