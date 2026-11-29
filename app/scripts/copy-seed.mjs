// Copies the untouched original workbook into app/seed so builds (Vercel, Docker) can bundle it.
import { copyFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";
const name = "Sponsor Dataset.xlsx";
const src = join(process.cwd(), "..", "data", "original", name);
const dst = join(process.cwd(), "seed", name);
mkdirSync(join(process.cwd(), "seed"), { recursive: true });
if (existsSync(src)) copyFileSync(src, dst);
else if (!existsSync(dst)) { console.error(`Missing ${src}`); process.exit(1); }

// plan-model parameters (single source: strategy/model/params.json, also read by model.py)
const psrc = join(process.cwd(), "..", "strategy", "model", "params.json");
const pdst = join(process.cwd(), "seed", "plan-params.json");
if (existsSync(psrc)) copyFileSync(psrc, pdst);
else if (!existsSync(pdst)) { console.error(`Missing ${psrc}`); process.exit(1); }

const bsrc = join(process.cwd(), "..", "strategy", "model", "bets.json");
const bdst = join(process.cwd(), "seed", "bets.json");
if (existsSync(bsrc)) copyFileSync(bsrc, bdst);
else if (!existsSync(bdst)) { console.error(`Missing ${bsrc}`); process.exit(1); }
