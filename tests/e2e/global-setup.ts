import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const STATE_FILE = join(HERE, ".e2e-state.json");

/** `IT/evidence/<TS>/` を作り、fixture に場所を渡す */
export default function globalSetup(): void {
  const runTs = new Date()
    .toISOString()
    .replace(/:/g, "-")
    .replace(/\.[0-9]+Z$/, "Z");
  const dir = resolve(HERE, "../..", "IT/evidence", runTs);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "_cases.jsonl"), "");
  process.env.E2E_EVIDENCE_DIR = dir;
  writeFileSync(STATE_FILE, JSON.stringify({ evidenceDir: dir }));
}
