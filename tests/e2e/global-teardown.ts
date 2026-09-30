import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const STATE_FILE = join(dirname(fileURLToPath(import.meta.url)), ".e2e-state.json");

interface CaseRecord {
  caseNo: number;
  title: string;
  spec: string;
  status: string;
  captures: { step: number; label: string; filename: string }[];
}

/** `_cases.jsonl` から `試験ケース一覧.md` を生成する */
export default function globalTeardown(): void {
  if (!existsSync(STATE_FILE)) return;
  const { evidenceDir } = JSON.parse(readFileSync(STATE_FILE, "utf8")) as { evidenceDir: string };
  rmSync(STATE_FILE);
  const log = join(evidenceDir, "_cases.jsonl");
  if (!existsSync(log)) return;
  const cases = readFileSync(log, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as CaseRecord)
    .sort((a, b) => a.caseNo - b.caseNo);
  const lines = ["# 試験ケース一覧", "", "| # | ケース | 結果 |", "|---|---|---|"];
  for (const c of cases) lines.push(`| ${String(c.caseNo).padStart(2, "0")} | ${c.title} | ${c.status} |`);
  for (const c of cases) {
    lines.push("", `## ${String(c.caseNo).padStart(2, "0")}. ${c.title}`, "");
    for (const cap of c.captures) {
      lines.push(
        `${cap.step}. ${cap.label}`,
        `   ![${cap.label}](./${String(c.caseNo).padStart(2, "0")}/${cap.filename})`,
      );
    }
  }
  writeFileSync(join(evidenceDir, "試験ケース一覧.md"), `${lines.join("\n")}\n`);
}
