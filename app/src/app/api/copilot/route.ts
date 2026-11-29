import { cookies, headers } from "next/headers";
import { randomUUID, createHash } from "node:crypto";
import { getDb } from "@/lib/db";
import { load } from "@/lib/store";
import { runAgent, estimateCostUsd, MODEL, type ChatTurn } from "@/lib/copilot/agent";
import { offlineAnswer } from "@/lib/copilot/offline";
import type { ToolContext, TaskRow } from "@/lib/copilot/tools";
import { planData } from "@/lib/planData";

export const dynamic = "force-dynamic";

const PER_VISITOR_DAILY = Number(process.env.COPILOT_PER_VISITOR_DAILY || 60);
const GLOBAL_DAILY = Number(process.env.COPILOT_GLOBAL_DAILY || 400);


export async function POST(req: Request) {
  let body: { question?: unknown; history?: unknown; asOf?: unknown };
  try { body = await req.json(); } catch { return Response.json({ error: "Invalid JSON." }, { status: 400 }); }
  const question = String(body.question ?? "").trim().slice(0, 1500);
  if (!question) return Response.json({ error: "Ask a question." }, { status: 400 });
  const history: ChatTurn[] = Array.isArray(body.history)
    ? (body.history as ChatTurn[]).filter((t) => t && (t.role === "user" || t.role === "assistant") && typeof t.text === "string").slice(-10)
    : [];

  const jar = await cookies();
  let visitor = jar.get("cf_visitor")?.value;
  if (!visitor || !/^[0-9a-f-]{36}$/.test(visitor)) {
    visitor = randomUUID();
    jar.set("cf_visitor", visitor, { httpOnly: true, sameSite: "lax", maxAge: 60 * 60 * 24 * 365, path: "/" });
  }
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const ipHash = createHash("sha256").update(ip).digest("hex").slice(0, 12);
  const visitorKey = `${visitor.slice(0, 8)}:${ipHash}`;

  const l = await load();
  const db = await getDb();
  const today = new Date().toISOString().slice(0, 10);
  const tasks = await db.query<TaskRow>("select id, title, owner, due::text, status, priority, source, detail from tasks order by due, id");
  const asOf = typeof body.asOf === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.asOf) ? body.asOf : l.defaultAsOf;
  const pd = await planData();
  const observations = await db.query<{ bet_id: string; observed_on: string; value: number; note: string | null }>("select bet_id, observed_on::text, value, note from experiment_obs order by observed_on, id");
  const ctx: ToolContext = { ds: l.dataset, quality: l.quality, tasks, defaultAsOf: asOf, plan: pd.params, bets: pd.bets, observations, today };

  const [use] = await db.query<{ global: number; mine: number }>(
    "select count(*) filter (where engine = 'gemini')::int as global, count(*) filter (where engine = 'gemini' and visitor like $2)::int as mine from copilot_log where day = $1",
    [today, `${visitor.slice(0, 8)}:%`],
  );

  let offlineReason = "";
  if (!process.env.GEMINI_API_KEY) offlineReason = "no AI key configured";
  else if ((use?.global ?? 0) >= GLOBAL_DAILY) offlineReason = "today's AI question limit for this demo is reached";
  else if ((use?.mine ?? 0) >= PER_VISITOR_DAILY) offlineReason = `you reached ${PER_VISITOR_DAILY} AI questions today`;

  const log = (engine: string, steps: number, inTok = 0, outTok = 0, err?: string) =>
    db.query("insert into copilot_log (day, visitor, question, engine, model, steps, input_tokens, output_tokens, est_cost_usd, error) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
      [today, visitorKey, question, engine, engine === "gemini" ? MODEL : null, steps, inTok, outTok, engine === "gemini" ? estimateCostUsd(MODEL, inTok, outTok, today) : 0, err ?? null]);

  if (!offlineReason) {
    try {
      const r = await runAgent(history, question, ctx);
      await log("gemini", r.steps.length, r.usage.input, r.usage.output);
      return Response.json({ answer: r.answer, steps: r.steps, proposals: r.proposals, engine: `Gemini (${r.model})`, asOf, stoppedAtLimit: r.stoppedAtLimit });
    } catch (e) {
      offlineReason = "the AI model is unavailable right now";
      await log("error", 0, 0, 0, (e as Error).message.slice(0, 300));
    }
  }
  const r = offlineAnswer(history, question, ctx, offlineReason);
  await log("offline", r.steps.length);
  return Response.json({ answer: r.answer, steps: r.steps, proposals: r.proposals, engine: "Offline analyst", asOf, notice: offlineReason });
}
