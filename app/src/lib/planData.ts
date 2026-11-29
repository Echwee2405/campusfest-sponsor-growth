// Loads plan inputs (seed copies of strategy/model/*.json, falling back to the source folder).
import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { PlanParams } from "./plan";
import type { BetsFile } from "./bets";

async function readJson<T>(seedName: string, sourceName: string): Promise<T> {
  for (const p of [path.join(process.cwd(), "seed", seedName), path.join(process.cwd(), "..", "strategy", "model", sourceName)]) {
    try { return JSON.parse(await readFile(p, "utf8")) as T; } catch { /* next */ }
  }
  throw new Error(`${sourceName} not found`);
}
let cache: { params: PlanParams; bets: BetsFile } | null = null;
export async function planData() {
  if (!cache) cache = { params: await readJson<PlanParams>("plan-params.json", "params.json"), bets: await readJson<BetsFile>("bets.json", "bets.json") };
  return cache;
}
