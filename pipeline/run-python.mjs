// Runs the pipeline's Python (pipeline/.venv) with PYTHONPATH=pipeline, on Windows and on Unix.
// Usage: node pipeline/run-python.mjs -m navkb agent --serve   (bun run kb:agent)
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const pipeline = dirname(fileURLToPath(import.meta.url));
const python = [join(pipeline, ".venv", "Scripts", "python.exe"), join(pipeline, ".venv", "bin", "python")].find(existsSync);
if (!python) {
  console.error("pipeline/.venv not found: run `bun run kb:setup` first (Windows: py -m venv pipeline/.venv, then pipeline/.venv/Scripts/python -m pip install -r pipeline/requirements.txt)");
  process.exit(1);
}
// The knowledge-base agent reads NEBIUS_API_KEY / NEBIUS_MODEL from the environment (D38): load the local
// .env into this process only (never printed, never written anywhere). Variables already set win.
const dotenv = join(pipeline, "..", ".env");
if (existsSync(dotenv)) process.loadEnvFile(dotenv);
const result = spawnSync(python, process.argv.slice(2), {
  cwd: join(pipeline, ".."),
  stdio: "inherit",
  env: { ...process.env, PYTHONPATH: pipeline, PYTHONIOENCODING: "utf-8" },
});
process.exit(result.status ?? 1);
