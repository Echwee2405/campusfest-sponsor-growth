"use client";
// Turns a recommendation into a task. Nothing is saved until the user reviews and confirms.
import { useState } from "react";
import { ActionForm } from "./ActionForm";
import { saveTask } from "@/app/actions";
import type { DraftTask } from "@/lib/insights";

export function TaskDraft({ draft, evidence, owners, source = "insight" }: { draft: DraftTask; evidence: string; owners: string[]; source?: string }) {
  const [open, setOpen] = useState(false);
  const due = new Date(Date.now() + draft.dueInDays * 86400000).toISOString().slice(0, 10);
  if (!open) return <button className="secondary" type="button" onClick={() => setOpen(true)}>Review as task</button>;
  return (
    <div className="card" style={{ marginTop: 8 }}>
      <ActionForm action={saveTask} submitLabel="Confirm and create task" className="grid" hideOnSuccess>
        <input type="hidden" name="source" value={source === "copilot" ? "copilot" : "manual"} />
        <input type="hidden" name="evidence" value={evidence} />
        {draft.link_type && <input type="hidden" name="link_type" value={draft.link_type} />}
        {draft.link_id && <input type="hidden" name="link_id" value={draft.link_id} />}
        <label className="field">Title<input name="title" defaultValue={draft.title} required /></label>
        <label className="field">Detail<textarea name="detail" defaultValue={draft.detail} /></label>
        <div className="inline" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <label className="field">Owner
            <input name="owner" defaultValue={draft.owner} list="owner-list" required />
            <datalist id="owner-list">{owners.map((o) => <option key={o} value={o} />)}</datalist>
          </label>
          <label className="field">Deadline<input type="date" name="due" defaultValue={due} required /></label>
          <label className="field">Priority
            <select name="priority" defaultValue={draft.priority}><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select>
          </label>
        </div>
      </ActionForm>
      <button className="secondary small" type="button" onClick={() => setOpen(false)} style={{ marginTop: 6 }}>Cancel</button>
    </div>
  );
}
