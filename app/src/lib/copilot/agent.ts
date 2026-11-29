// Gemini tool-calling loop (REST, no SDK). The model chooses tools and writes the answer; every
// figure comes from runTool(). Bounded by MAX_STEPS and output-token limits to control cost.

import { TOOL_DECLS, runTool, ToolError, type ToolContext, type TaskProposal } from "./tools";

export const MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";
export const MAX_STEPS = Number(process.env.COPILOT_MAX_STEPS || 6);
const MAX_TOOL_CHARS = 14000;

// USD per 1M tokens, from Google's pricing page (checked 2026-11-29); output includes thinking tokens.
const PRICES: Record<string, { until: string; input: number; output: number }[]> = {
  "gemini-3.8-flash": [{ until: "2026-12-31", input: 0.75, output: 3.75 }, { until: "9999-12-31", input: 1.5, output: 7.5 }],
};
export function estimateCostUsd(model: string, inTok: number, outTok: number, day: string): number | null {
  const p = PRICES[model]?.find((x) => day <= x.until);
  return p ? (inTok * p.input + outTok * p.output) / 1e6 : null;
}

export interface ChatTurn { role: "user" | "assistant"; text: string }
export interface StepLog { tool: string; args: Record<string, unknown>; ok: boolean; note?: string }
export interface AgentResult { answer: string; steps: StepLog[]; proposals: TaskProposal[]; usage: { input: number; output: number }; model: string; engine: "gemini"; stoppedAtLimit: boolean }

function systemPrompt(ctx: ToolContext): string {
  const e = ctx.ds.event;
  return `You are the embedded growth analyst for CampusFest's sponsorship team (Challenge B: maximise sponsorship cash collected before the festival, Mumbai).
Data: ${e.event_name}, records ${e.history_start.slice(0, 10)} to ${e.history_end.slice(0, 10)}, festival ${e.event_starts_at.slice(0, 10)}–${e.event_ends_at.slice(0, 10)}, currency INR. Default snapshot date: ${ctx.defaultAsOf}. Today's real date: ${ctx.today}.

Rules:
1. Ground every factual statement in tool results from THIS conversation. Never use outside knowledge about brands, markets or benchmarks as fact.
2. Never compute numbers in your head. For any difference, ratio, percentage, sum or projection, call calculate (or use a value a tool already returned).
3. Label numbers: "Sourced" (workbook + saved app changes) vs "Assumed" (plan model outputs/inputs). Reported partnership value is NOT cash received; the data has no bank receipts. In-kind value is never cash.
4. If the data cannot answer (see data_quality.not_in_data, e.g. spend, cash receipts, footfall, weather), say so plainly, say what would be needed, and offer the closest supported analysis. Do not guess.
5. Keep populations distinct: attempts, contacts, brands, qualified brands, opportunities and confirmed partnerships are different units. Campaign attribution is observational; say "associated with", not "caused".
6. Follow-ups: resolve "it", "that campaign", "same for…" from the conversation. If genuinely ambiguous, ask one short clarifying question.
7. Recommendations: give the action, the evidence (numbers with dates), and the uncertainty. To turn one into a trackable action, call propose_task with a real owner name from the data and a concrete due date; it is only a draft the user confirms in the UI. Never claim a task was created.
8. Dates: use the snapshot date the user gives; otherwise the default. Mention the as-of date in the answer.
9. Style: concise and decision-oriented. Aim for under 170 words unless the user asks for detail. Lead with the answer, then the key evidence. Use a small table only when comparing 3+ items. Use ₹ with lakh (L) for large amounts. End with one line "Sources: <tools used, as-of date>".
10. Task deadlines must be on or after today's real date, never a past snapshot date.
11. Lists may be truncated: for counts and sums use the totals a tool returns (e.g. list_deals.totals_for_all_matching), never add up listed rows.`;
}

type Part = { text?: string; functionCall?: { name: string; args?: Record<string, unknown>; id?: string }; functionResponse?: unknown; thought?: boolean; thoughtSignature?: string };
type Content = { role: "user" | "model"; parts: Part[] };

async function callGemini(contents: Content[], system: string, allowTools: boolean): Promise<{ parts: Part[]; inTok: number; outTok: number; finish: string }> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY is not set.");
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents,
    tools: [{ functionDeclarations: TOOL_DECLS }],
    toolConfig: { functionCallingConfig: { mode: allowTools ? "AUTO" : "NONE" } },
    generationConfig: { temperature: 0.2, maxOutputTokens: 4096, thinkingConfig: { thinkingLevel: process.env.COPILOT_THINKING || "low" } },
  };
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": key }, body: JSON.stringify(body),
    signal: AbortSignal.timeout(45000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${json?.error?.message ?? res.statusText}`.slice(0, 300));
  const parts: Part[] = json?.candidates?.[0]?.content?.parts ?? [];
  const u = json?.usageMetadata ?? {};
  return { parts, inTok: u.promptTokenCount ?? 0, outTok: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0), finish: json?.candidates?.[0]?.finishReason ?? "" };
}

export async function runAgent(history: ChatTurn[], question: string, ctx: ToolContext): Promise<AgentResult> {
  const system = systemPrompt(ctx);
  const contents: Content[] = history.slice(-10).map((t) => ({ role: t.role === "user" ? "user" : "model", parts: [{ text: t.text.slice(0, 4000) }] }));
  contents.push({ role: "user", parts: [{ text: question }] });
  const steps: StepLog[] = [];
  const proposals: TaskProposal[] = [];
  const usage = { input: 0, output: 0 };

  for (let step = 0; step <= MAX_STEPS; step++) {
    const allowTools = step < MAX_STEPS;
    const { parts, inTok, outTok } = await callGemini(contents, system, allowTools);
    usage.input += inTok; usage.output += outTok;
    const calls = parts.filter((p) => p.functionCall);
    if (!calls.length || !allowTools) {
      let answer = parts.filter((p) => p.text && !p.thought).map((p) => p.text).join("").trim();
      if (!answer) {
        // empty final turn (e.g. budget spent on thinking): one forced write-up from the tool results already gathered
        contents.push({ role: "model", parts: parts.length ? parts : [{ text: "" }] });
        contents.push({ role: "user", parts: [{ text: "Write the answer now, concisely, using only the tool results above. Do not call tools." }] });
        const retry = await callGemini(contents, system, false);
        usage.input += retry.inTok; usage.output += retry.outTok;
        answer = retry.parts.filter((p) => p.text && !p.thought).map((p) => p.text).join("").trim();
      }
      return { answer: answer || "I could not produce an answer this time. Try rephrasing or narrowing the question.", steps, proposals, usage, model: MODEL, engine: "gemini", stoppedAtLimit: !allowTools };
    }
    contents.push({ role: "model", parts }); // echo verbatim (keeps thought signatures)
    const responses: Part[] = [];
    for (const c of calls) {
      const { name, args = {}, id } = c.functionCall!;
      try {
        const { result, proposal } = runTool(name, args, ctx);
        if (proposal) proposals.push(proposal);
        let text = JSON.stringify(result);
        if (text.length > MAX_TOOL_CHARS) text = text.slice(0, MAX_TOOL_CHARS) + '…"[truncated: narrow the query with filters]"';
        responses.push({ functionResponse: { name, ...(id ? { id } : {}), response: { result: text } } });
        steps.push({ tool: name, args, ok: true });
      } catch (e) {
        const msg = e instanceof ToolError ? e.message : `Tool failed: ${(e as Error).message}`;
        responses.push({ functionResponse: { name, ...(id ? { id } : {}), response: { error: msg } } });
        steps.push({ tool: name, args, ok: false, note: msg });
      }
    }
    contents.push({ role: "user", parts: responses });
  }
  throw new Error("unreachable");
}
