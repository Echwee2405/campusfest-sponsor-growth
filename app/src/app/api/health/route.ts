import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

// Health check. Vercel Cron calls it daily (app/vercel.json) so the free Supabase
// database sees activity and is not paused after 7 idle days.
export async function GET() {
  const db = await getDb();
  await db.query("select 1");
  return Response.json({ ok: true, engine: db.engine, at: new Date().toISOString() });
}
