// deploy 前のガード: 「公開されているもの = git にコミットされているもの」を保つ。
// 未コミットの変更（追跡外ファイル含む）があれば deploy を止める。
// 自動デプロイ(CI/CD)を入れない代わりの最小の仕組み（cf_workers_lab ADR-001 決定 4）。
// 緊急時に無視したいときは: SKIP_CLEAN_CHECK=1 pnpm run deploy
import { execSync } from "node:child_process";

if (process.env.SKIP_CLEAN_CHECK === "1") {
  console.log("[predeploy] SKIP_CLEAN_CHECK=1: 未コミットチェックを飛ばします");
  process.exit(0);
}

let status = "";
try {
  status = execSync("git status --porcelain", { encoding: "utf8" });
} catch (e) {
  console.error("[predeploy] git status を実行できませんでした:", e.message);
  process.exit(1);
}

if (status.trim() !== "") {
  console.error(
    "✖ [predeploy] 未コミットの変更があります。commit（または stash）してから deploy してください:",
  );
  console.error(status);
  console.error(
    "  ※ 公開されるものと git の内容を一致させるためのガードです（cf_workers_lab ADR-001 決定 4）",
  );
  process.exit(1);
}

console.log("✓ [predeploy] 作業ツリーはクリーンです（公開 = git）");
