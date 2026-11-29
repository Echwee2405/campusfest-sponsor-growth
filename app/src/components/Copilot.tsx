"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { ActionForm } from "./ActionForm";
import { saveTask } from "@/app/actions";

interface Step { tool: string; args: Record<string, unknown>; ok: boolean; note?: string }
interface Proposal { title: string; detail: string; owner: string; due: string; priority: string; evidence: string }
interface Msg { role: "user" | "assistant"; text: string; steps?: Step[]; proposals?: Proposal[]; engine?: string; asOf?: string; notice?: string }

const SUGGESTIONS = [
  "How are we tracking against the partnership target?",
  "Which campaigns should we scale, change or stop?",
  "What about Brand Leader LinkedIn specifically?",
  "How much sponsorship cash have we actually collected?",
  "Which deals are stalled and who owns them?",
  "In the plan, what if renewals are only 25%?",
];
const KEY = "cf_copilot_v1";

// Minimal, safe markdown: paragraphs, bullets, **bold**, `code`, pipe tables. Builds React nodes (no innerHTML).
function inline(s: string): ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((t, i) =>
    t.startsWith("**") && t.endsWith("**") ? <b key={i}>{t.slice(2, -2)}</b> : t.startsWith("`") && t.endsWith("`") ? <code key={i}>{t.slice(1, -1)}</code> : t.replace(/^_(.*)_$/, "$1"));
}
function Markdown({ text }: { text: string }) {
  const lines = text.split("\n");
  const out: ReactNode[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (/^\s*\|/.test(line)) {
      const rows: string[][] = [];
      while (i < lines.length && /^\s*\|/.test(lines[i]!)) { const cells = lines[i]!.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim()); if (!cells.every((c) => /^:?-{2,}:?$/.test(c))) rows.push(cells); i++; }
      i--;
      out.push(<div className="table-wrap" key={i}><table className="small"><thead><tr>{rows[0]?.map((c, k) => <th key={k}>{inline(c)}</th>)}</tr></thead><tbody>{rows.slice(1).map((r, k) => <tr key={k}>{r.map((c, j) => <td key={j}>{inline(c)}</td>)}</tr>)}</tbody></table></div>);
    } else if (/^\s*([-*]|\d+\.)\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i]!)) { items.push(lines[i]!.replace(/^\s*([-*]|\d+\.)\s+/, "")); i++; }
      i--;
      out.push(<ul key={i} style={{ paddingLeft: 18, margin: "4px 0" }}>{items.map((t, k) => <li key={k}>{inline(t)}</li>)}</ul>);
    } else if (/^#{1,4}\s/.test(line)) out.push(<p key={i}><b>{inline(line.replace(/^#+\s/, ""))}</b></p>);
    else if (line.trim()) out.push(<p key={i} className={/^_.*_$/.test(line.trim()) ? "small muted" : undefined}>{inline(line)}</p>);
  }
  return <>{out}</>;
}

function ProposalCard({ p }: { p: Proposal }) {
  return (
    <div className="card" style={{ marginTop: 6, background: "var(--surface-2)" }}>
      <div className="small muted">Proposed task: not saved until you confirm</div>
      <ActionForm action={saveTask} submitLabel="Confirm and create task" className="grid" hideOnSuccess>
        <input type="hidden" name="source" value="copilot" />
        <input type="hidden" name="evidence" value={p.evidence} />
        <label className="field">Title<input name="title" defaultValue={p.title} required /></label>
        <label className="field">Detail<input name="detail" defaultValue={p.detail} /></label>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <label className="field">Owner<input name="owner" defaultValue={p.owner} required /></label>
          <label className="field">Due<input type="date" name="due" defaultValue={p.due} required /></label>
          <label className="field">Priority<select name="priority" defaultValue={p.priority}><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select></label>
        </div>
      </ActionForm>
    </div>
  );
}

export function Copilot() {
  const params = useSearchParams();
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => { try { const s = sessionStorage.getItem(KEY); if (s) setMsgs(JSON.parse(s)); } catch { /* storage unavailable */ } }, []);
  useEffect(() => { try { sessionStorage.setItem(KEY, JSON.stringify(msgs.slice(-30))); } catch { /* ignore */ } end.current?.scrollIntoView({ block: "end" }); }, [msgs]);

  async function ask(q: string) {
    const question = q.trim();
    if (!question || busy) return;
    const history = msgs.map((m) => ({ role: m.role, text: m.text }));
    setMsgs((m) => [...m, { role: "user", text: question }]);
    setInput(""); setBusy(true);
    try {
      const res = await fetch("/api/copilot", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question, history, asOf: params.get("asOf") ?? undefined }) });
      const j = await res.json();
      setMsgs((m) => [...m, res.ok ? { role: "assistant", text: j.answer, steps: j.steps, proposals: j.proposals, engine: j.engine, asOf: j.asOf, notice: j.notice } : { role: "assistant", text: j.error ?? "Request failed." }]);
    } catch {
      setMsgs((m) => [...m, { role: "assistant", text: "Network error. Try again." }]);
    } finally { setBusy(false); }
  }

  if (!open) return <button className="copilot-fab" onClick={() => setOpen(true)} aria-label="Open growth analyst">Ask the analyst</button>;
  return (
    <aside className="copilot" aria-label="Growth analyst">
      <div className="copilot-head">
        <b>Growth analyst</b>
        <span className="small muted">as of {params.get("asOf") ?? "latest"}</span>
        <span style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
          {msgs.length > 0 && <button className="secondary small" onClick={() => setMsgs([])}>New chat</button>}
          <button className="secondary small" onClick={() => setOpen(false)} aria-label="Close">✕</button>
        </span>
      </div>
      <div className="copilot-body">
        {!msgs.length && (
          <div className="small">
            <p className="muted">Answers come from this app&apos;s live data (workbook plus saved changes). Every number is computed by tested functions; the AI chooses which to run and explains. It will say when the data cannot answer.</p>
            {SUGGESTIONS.map((s) => <button key={s} className="secondary small chip" onClick={() => ask(s)}>{s}</button>)}
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={`bubble ${m.role}`}>
            {m.role === "user" ? m.text : <Markdown text={m.text} />}
            {m.steps && m.steps.length > 0 && (
              <details className="small muted"><summary>{m.steps.length} data step(s) · {m.engine}</summary>
                <ol style={{ paddingLeft: 18, margin: 0 }}>{m.steps.map((s, k) => <li key={k}><code>{s.tool}</code>{Object.keys(s.args ?? {}).length ? ` ${JSON.stringify(s.args)}` : ""}{s.ok ? "" : ` (error: ${s.note})`}</li>)}</ol>
              </details>
            )}
            {m.role === "assistant" && (!m.steps || !m.steps.length) && m.engine && <div className="small muted">{m.engine}</div>}
            {m.proposals?.map((p, k) => <ProposalCard key={k} p={p} />)}
          </div>
        ))}
        {busy && <div className="bubble assistant small muted">Analysing…</div>}
        <div ref={end} />
      </div>
      <form className="copilot-input" onSubmit={(e) => { e.preventDefault(); ask(input); }}>
        <textarea value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask about performance, campaigns, deals, the plan…" rows={2}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(input); } }} aria-label="Question" />
        <button disabled={busy || !input.trim()}>Ask</button>
      </form>
    </aside>
  );
}
