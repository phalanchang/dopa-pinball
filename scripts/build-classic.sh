#!/usr/bin/env bash
# CR-017 / FNC-018: クラシック版（classic-v1 = コミット 186a40c）を /classic/ 用に凍結ビルドし、classic/ に置き換える。
# 使い方: bash scripts/build-classic.sh   （リポジトリのルートで。node_modules が入っていること）
set -euo pipefail
# タグ classic-v1 がローカルにあればそれを、無ければコミット番号を使う（タグは GitHub に未登録）
TAG="${CLASSIC_TAG:-$(git rev-parse -q --verify classic-v1^{commit} >/dev/null && echo classic-v1 || echo 186a40c)}"
ROOT="$(git rev-parse --show-toplevel)"
WT="$(mktemp -d)/classic-src"
git -C "$ROOT" worktree add --detach "$WT" "$TAG"
trap 'git -C "$ROOT" worktree remove --force "$WT"' EXIT
ln -s "$ROOT/node_modules" "$WT/node_modules"
OUT="$(mktemp -d)/classic"
(cd "$WT" && env -u CF_PAGES -u PUBLISH_DOCS "$ROOT/node_modules/.bin/vite" build --base=/classic/ --outDir "$OUT" --emptyOutDir)
# 左上に「← バージョン選択」リンクだけ足す（ゲームのコードは触らない。QST-042）
python3 - "$OUT/index.html" <<'PY'
import sys
p = sys.argv[1]
s = open(p, encoding="utf-8").read()
link = ('<a href="../" class="classic-back" style="position:fixed;top:6px;left:6px;z-index:1000;'
        'padding:3px 8px;border-radius:999px;background:rgba(11,6,32,.75);color:#fde68a;'
        'font:12px/1.4 system-ui,sans-serif;text-decoration:none;border:1px solid rgba(253,230,138,.4)">'
        '← バージョン選択</a>')
s = s.replace("<body>", "<body>\n    " + link, 1)
s = s.replace("<title>Dopa Pinball</title>", "<title>Dopa Pinball クラシック</title>", 1)
open(p, "w", encoding="utf-8", newline="\n").write(s)
PY
printf '%s\n' "$TAG ($(git -C "$ROOT" rev-parse --short "$TAG^{commit}")) を build-classic.sh で凍結ビルド。手で直さない（CR-017 / ADR-002）" > "$OUT/BUILT_FROM.txt"
rm -rf "$ROOT/classic"
cp -r "$OUT" "$ROOT/classic"
echo "classic/ を作り直しました"
