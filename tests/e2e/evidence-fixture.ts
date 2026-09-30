import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type TestInfo, test as base } from "@playwright/test";

const STATE_FILE = join(dirname(fileURLToPath(import.meta.url)), ".e2e-state.json");

/**
 * Module-level counter that assigns a stable case number the first time
 * each test is seen. Safe because `playwright.config.ts` runs with
 * `workers: 1`, so all fixtures share this process.
 */
let nextCaseNo = 1;
const caseByKey = new Map<string, number>();

function assignCaseNo(info: TestInfo): number {
  const key = `${info.file}::${info.titlePath.join("::")}`;
  const existing = caseByKey.get(key);
  if (existing !== undefined) return existing;
  const n = nextCaseNo;
  nextCaseNo += 1;
  caseByKey.set(key, n);
  return n;
}

/** Make a filesystem-safe slug out of a label. Japanese chars are kept. */
function slugify(label: string): string {
  return (
    label
      .trim()
      .toLowerCase()
      // allow a-z, 0-9, hiragana, katakana, CJK — everything else becomes `-`
      .replace(/[^a-z0-9぀-ヿ一-鿿]+/gi, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "capture"
  );
}

function evidenceRunDir(): string {
  const fromEnv = process.env.E2E_EVIDENCE_DIR;
  if (fromEnv) return fromEnv;
  if (existsSync(STATE_FILE)) {
    const state = JSON.parse(readFileSync(STATE_FILE, "utf8")) as { evidenceDir?: string };
    if (state.evidenceDir) return state.evidenceDir;
  }
  throw new Error("E2E evidence directory is not configured. globalSetup should have set it.");
}

export type Evidence = {
  /** 1-based case number, stable within a run. */
  caseNo: number;
  /** Absolute path to this case's directory. */
  caseDir: string;
  /**
   * Save a full-page screenshot to `<caseDir>/NN-<slug>.png`.
   * NN is auto-incremented per test. `label` ends up in the filename and
   * the 試験ケース一覧.md caption, so make it short and descriptive.
   */
  capture: (label: string) => Promise<void>;
};

/**
 * Use `import { test, expect } from "./evidence-fixture"` in place of the
 * stock Playwright imports. The extra `evidence` fixture captures
 * numbered screenshots per screen transition and records the case in a
 * JSON-lines log that globalTeardown turns into 試験ケース一覧.md.
 */
export const test = base.extend<{ evidence: Evidence }>({
  evidence: async ({ page }, use, info) => {
    const runDir = evidenceRunDir();
    const caseNo = assignCaseNo(info);
    const caseLabel = String(caseNo).padStart(2, "0");
    const caseDir = join(runDir, caseLabel);
    mkdirSync(caseDir, { recursive: true });

    let counter = 0;
    const captures: { step: number; label: string; filename: string }[] = [];

    const evidence: Evidence = {
      caseNo,
      caseDir,
      capture: async (label: string) => {
        counter += 1;
        const step = String(counter).padStart(2, "0");
        const filename = `${step}-${slugify(label)}.png`;
        await page.screenshot({ path: join(caseDir, filename), fullPage: true });
        captures.push({ step: counter, label, filename });
      },
    };

    await use(evidence);

    const fileBase = info.file.split(/[/\\]/).slice(-1)[0] ?? "unknown.spec.ts";
    const record = {
      caseNo,
      title: info.titlePath.join(" > "),
      spec: fileBase,
      status: info.status ?? "unknown",
      durationMs: info.duration,
      error: info.error?.message,
      captures,
    };
    appendFileSync(join(runDir, "_cases.jsonl"), `${JSON.stringify(record)}\n`);
  },
});

export { expect } from "@playwright/test";
