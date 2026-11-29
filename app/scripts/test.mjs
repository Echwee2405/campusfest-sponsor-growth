// Runs Vitest from the canonical path. On Windows, a lowercase drive letter (d:\ vs D:\)
// makes Vitest 4 load two copies of itself and fail with "failed to find the runner".
import { realpathSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
process.chdir(realpathSync.native(process.cwd()));
const bin = join(process.cwd(), "node_modules", "vitest", "vitest.mjs");
const r = spawnSync(process.execPath, [bin, "run", ...process.argv.slice(2)], { stdio: "inherit" });
process.exit(r.status ?? 1);
