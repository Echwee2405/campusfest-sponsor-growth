// Loads the active dataset: workbook (uploaded copy, else the bundled original) + app records.
// Cached per data version, so any write is visible on the next read in every process.

import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { getDb } from "./db";
import { importWorkbook } from "./data/importer";
import { mergeAppRecords, latestDate, type AppRecord } from "./data/merge";
import type { Dataset, QualityReport } from "./data/types";

export const ORIGINAL_NAME = "Sponsor Dataset.xlsx";

export interface Loaded {
  version: string;
  dataset: Dataset;
  quality: QualityReport;
  workbookName: string;
  isOriginal: boolean;
  appRecordCount: number;
  defaultAsOf: string;
}

let cache: Loaded | null = null;

export async function originalBytes(): Promise<Buffer> {
  const candidates = [
    process.env.SEED_WORKBOOK,
    path.join(process.cwd(), "seed", ORIGINAL_NAME),
    path.join(process.cwd(), "..", "data", "original", ORIGINAL_NAME),
  ].filter(Boolean) as string[];
  for (const p of candidates) {
    try { return await readFile(p); } catch { /* try next */ }
  }
  throw new Error(`Original workbook not found. Looked in: ${candidates.join(", ")}`);
}

export async function load(): Promise<Loaded> {
  const db = await getDb();
  const [{ value: version }] = await db.query<{ value: string }>("select value from meta where key = 'version'") as [{ value: string }];
  if (cache && cache.version === version) return cache;

  const wb = await db.query<{ name: string; bytes: Uint8Array }>("select name, bytes from workbook where id = 1");
  const bytes = wb[0] ? wb[0].bytes : await originalBytes();
  const { dataset: base, quality } = importWorkbook(bytes);
  const records = await db.query<AppRecord>("select id, kind, payload, note, created_at::text from app_records order by id");
  const { dataset, issues } = mergeAppRecords(base, records.map((r) => ({ ...r, payload: typeof r.payload === "string" ? JSON.parse(r.payload) : r.payload })));
  cache = {
    version,
    dataset,
    quality: { ...quality, issues: [...quality.issues, ...issues] },
    workbookName: wb[0]?.name ?? ORIGINAL_NAME,
    isOriginal: !wb[0],
    appRecordCount: records.length,
    defaultAsOf: latestDate(dataset),
  };
  return cache;
}

/** Resolve the as-of date from a query string, falling back to the latest date in the data. */
export function resolveAsOf(raw: string | string[] | undefined, loaded: Loaded): string {
  const v = Array.isArray(raw) ? raw[0] : raw;
  return v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : loaded.defaultAsOf;
}
