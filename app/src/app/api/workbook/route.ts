import { getDb } from "@/lib/db";
import { originalBytes, ORIGINAL_NAME } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const original = new URL(req.url).searchParams.has("original");
  const db = await getDb();
  const wb = original ? [] : await db.query<{ name: string; bytes: Uint8Array }>("select name, bytes from workbook where id = 1");
  const bytes = wb[0]?.bytes ?? (await originalBytes());
  const name = wb[0]?.name ?? ORIGINAL_NAME;
  return new Response(new Uint8Array(bytes), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${encodeURIComponent(name)}"`,
    },
  });
}
