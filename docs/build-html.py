#!/usr/bin/env python3
"""docs/*.md を docs/HTML/ に人間向け HTML として変換する（再生成可能）。

使い方:  python docs/build-html.py
依存:    markdown (pip install markdown)
         jpholiday（任意 / pip install jpholiday）… ガントの祝日色分け。
         未導入時は内蔵の HOLIDAYS にフォールバック。

ねらい: Markdown を唯一のソースに保ち、人間が読む最新版は HTML で見る。
md を直したら本スクリプトを再実行すれば HTML が最新化される。
"""
import os
import re
import csv
import json
import shutil
import datetime
import html as html_mod
import markdown

DOCS = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(DOCS, "HTML")

# ============================================================================
# デザインテーマ・レジストリ（FNC-001 / CR-003）
# 全生成ページ共通のテーマ切替に使う一元定義。ここに 1 エントリ足し、
# style.css 側（CSS 定数）に対応する html[data-theme="<key>"]{…} ブロックを
# 1 つ足せばテーマが 1 つ増える（切替 UI・localStorage 記憶・適用は自動）。
# 先頭 "default" は現行ライトデザイン（data-theme 属性なし＝:root のまま）。
# order = メニューの並び順。
# ============================================================================
THEMES = {
    "default":   {"label": "現行（ライト）"},
    "dark":      {"label": "ダーク"},
    "washi":     {"label": "和モダン"},
    "blueprint": {"label": "ブループリント"},
}

# サイドバーのガイド文書（順序つき）。(出力相対パス, 表示名)
GUIDE = [
    ("index.html", "概要・開発フロー"),
    ("methodology.html", "プロジェクトの進め方"),
    ("playbook.html", "開発フロー (F0–F8)"),
    ("design-method.html", "設計の作り方"),
    ("conventions.html", "ID・規約"),
    ("todo-guide.html", "ToDo/WBS の使い方"),
    ("CHANGELOG.html", "規約の変更履歴"),
]

# 変換対象のガイド md（index は別途生成）
GUIDE_MD = ["methodology.md", "playbook.md", "design-method.md", "conventions.md",
            "todo-guide.md", "CHANGELOG.md"]

MD_EXT = ["tables", "fenced_code", "toc", "sane_lists", "nl2br"]


_MERMAID_RE = re.compile(
    r'<pre><code class="language-mermaid">(.*?)</code></pre>', re.DOTALL)


def _html_unescape(s):
    return (s.replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">")
             .replace("&quot;", '"').replace("&#39;", "'"))


def md_to_html(text):
    # インライン SVG は Markdown（nl2br 等）が改行を <br> にして壊すため退避して後で戻す
    _svgs = []

    def _stash_svg(m):
        _svgs.append(m.group(0))
        return f"\n\nSVGSTASH{len(_svgs) - 1}STASH\n\n"

    text = re.sub(r'<svg\b.*?</svg>', _stash_svg, text,
                  flags=re.DOTALL | re.IGNORECASE)
    h = markdown.markdown(text, extensions=MD_EXT)
    # ```mermaid フェンスを Mermaid 描画用 div に変換（中身は実体参照を戻す）
    h = _MERMAID_RE.sub(
        lambda m: f'<div class="mermaid">{_html_unescape(m.group(1))}</div>', h)
    # 内部リンクの .md を .html に張り替え
    h = re.sub(r'href="([^"]+?)\.md(#[^"]*)?"', r'href="\1.html\2"', h)
    # 本文の表は横スクロール可能なラッパで包む（幅超過時に列を潰さず横スクロール）
    h = h.replace('<table>', '<div class="tblwrap"><table>').replace(
        '</table>', '</table></div>')
    # 退避した SVG を戻す（段落に包まれた場合も剥がす）
    for i, svg in enumerate(_svgs):
        h = h.replace(f'<p>SVGSTASH{i}STASH</p>', svg)
        h = h.replace(f'SVGSTASH{i}STASH', svg)
    return h


PRIO_CLASS = {"Must": "must", "Should": "should", "Could": "could",
              "Won't": "wont", "Wont": "wont"}

# ---- ToDo: ポイント算出の重み ----
PRIO_WEIGHT = {"Must": 3, "Should": 2, "Could": 1, "Won't": 0, "Wont": 0}
SIZE_WEIGHT = {"S": 1, "M": 2, "L": 3}
STATUS_LABEL = {"todo": "未着手", "doing": "着手中", "done": "完了"}
STATUS_ORDER = {"doing": 0, "todo": 1, "done": 2}


def calc_points(priority, size):
    """ポイント = 優先度重み × サイズ重み。"""
    return PRIO_WEIGHT.get(priority, 1) * SIZE_WEIGHT.get(size, 2)


# ---- 祝日判定（jpholiday があれば使用、無ければ内蔵リストにフォールバック）----
try:
    import jpholiday as _jph
except Exception:
    _jph = None

# フォールバック用（jpholiday 未導入時）。ISO 日付 → 名称。必要に応じて追記。
HOLIDAYS = {
    "2026-01-01": "元日", "2026-01-12": "成人の日",
    "2026-02-11": "建国記念の日", "2026-02-23": "天皇誕生日",
    "2026-03-20": "春分の日", "2026-04-29": "昭和の日",
    "2026-05-03": "憲法記念日", "2026-05-04": "みどりの日",
    "2026-05-05": "こどもの日", "2026-05-06": "振替休日",
    "2026-07-20": "海の日", "2026-08-11": "山の日",
    "2026-09-21": "敬老の日", "2026-09-22": "国民の休日",
    "2026-09-23": "秋分の日", "2026-10-12": "スポーツの日",
    "2026-11-03": "文化の日", "2026-11-23": "勤労感謝の日",
}


def _holiday_name(d):
    """その日の祝日名を返す（祝日でなければ空文字）。"""
    if _jph is not None:
        try:
            return _jph.is_holiday_name(d) or ""
        except Exception:
            pass
    return HOLIDAYS.get(d.isoformat(), "")


def _split_tags(val):
    v = _list_value(val or "")
    return [t.strip() for t in v.split(",") if t.strip()]


def _parse_date(s):
    s = (s or "").strip()
    if not s:
        return None
    try:
        return datetime.date.fromisoformat(s)
    except ValueError:
        return None


def _parse_dt(s):
    """日付のみ / 日付＋時刻 の両対応。時刻があれば datetime、無ければ date を返す。"""
    s = (s or "").strip().replace("T", " ")
    if not s:
        return None
    for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M"):
        try:
            return datetime.datetime.strptime(s, fmt)
        except ValueError:
            pass
    try:
        return datetime.date.fromisoformat(s)
    except ValueError:
        return None


def _as_date(x):
    """date / datetime を date に正規化（None は None）。"""
    if x is None:
        return None
    return x.date() if isinstance(x, datetime.datetime) else x


def _as_dt(x):
    """date / datetime を datetime に正規化（比較用、date は 00:00 扱い）。"""
    if isinstance(x, datetime.datetime):
        return x
    return datetime.datetime(x.year, x.month, x.day)


def _has_time(x):
    return isinstance(x, datetime.datetime)


def _fmt_dt(x):
    """表示用。時刻があれば 'YYYY-MM-DD HH:MM'、無ければ 'YYYY-MM-DD'。"""
    if x is None:
        return "—"
    if isinstance(x, datetime.datetime):
        return x.strftime("%Y-%m-%d %H:%M")
    return x.isoformat()


def _fmt_duration(a, b):
    """a→b の所要時間を日本語で。負なら None。"""
    if a is None or b is None:
        return None
    sec = (_as_dt(b) - _as_dt(a)).total_seconds()
    if sec < 0:
        return None
    days = int(sec // 86400)
    h = int((sec % 86400) // 3600)
    m = int((sec % 3600) // 60)
    parts = []
    if days:
        parts.append(f"{days}日")
    if h:
        parts.append(f"{h}時間")
    if m or not parts:
        parts.append(f"{m}分")
    return "".join(parts)


def split_frontmatter(text):
    """先頭の YAML frontmatter を (順序付き [(k,v)], 本文) に分離。無ければ (None, text)。"""
    m = re.match(r"^---[ \t]*\n(.*?)\n---[ \t]*\n?", text, re.DOTALL)
    if not m:
        return None, text
    meta = []
    for line in m.group(1).splitlines():
        if not line.strip() or ":" not in line:
            continue
        key, _, val = line.partition(":")
        val = re.sub(r"\s+#.*$", "", val).strip()   # 行末コメントを除去
        meta.append((key.strip(), val))
    return meta, text[m.end():]


def _list_value(val):
    """[A, B] -> 'A, B' / [] -> '' に正規化。"""
    v = val.strip()
    if v.startswith("[") and v.endswith("]"):
        v = v[1:-1].strip()
    return v


def render_meta(meta):
    """frontmatter を見やすいメタカード（バッジ＋key/value グリッド）にする。"""
    if not meta:
        return ""
    d = dict(meta)
    badges = []
    if d.get("priority"):
        cls = PRIO_CLASS.get(d["priority"], "")
        badges.append(f'<span class="badge prio-{cls}">{html_mod.escape(d["priority"])}</span>')
    if d.get("status"):
        badges.append(f'<span class="badge status">{html_mod.escape(d["status"])}</span>')
    if d.get("type"):
        badges.append(f'<span class="badge type">{html_mod.escape(d["type"])}</span>')
    skip = {"priority", "status", "type", "title"}
    rows = []
    for k, v in meta:
        if k in skip:
            continue
        disp = _list_value(v)
        rows.append(
            f'<div class="meta-row"><dt>{html_mod.escape(k)}</dt>'
            f'<dd>{html_mod.escape(disp) if disp else "—"}</dd></div>'
        )
    badge_html = f'<div class="meta-badges">{"".join(badges)}</div>' if badges else ""
    if not rows:
        # 詳細項目なし → バッジのみを1行で
        return f'<aside class="meta-card compact">{badge_html}</aside>' if badge_html else ""
    grid_html = f'<dl class="meta-grid">{"".join(rows)}</dl>'
    # 既定は1行に凝縮（バッジ＋「詳細 N項目」）。クリックでアコーディオン展開。
    return (f'<details class="meta-card">'
            f'<summary>{badge_html}<span class="meta-more">詳細 {len(rows)}項目 ▾</span>'
            f'</summary>{grid_html}</details>')


_GWT_RE = re.compile(r"(?is)^Given\s+(.*?)\s+When\s+(.*?)\s+Then\s+(.*)$")


_KIND_RE = re.compile(r"^(正常|異常)系?\s*[:：]\s*(.*)$", re.S)


def _style_one_checkbox(m):
    checked = m.group(1).lower() == "x"
    text = m.group(2).strip()
    chk_cls = "ac-check checked" if checked else "ac-check"
    chk = f'<span class="{chk_cls}" aria-hidden="true"></span>'
    # 正常系 / 異常系 タグ（受入基準の冒頭に「正常:」「異常:」があれば分類）
    kind, label = "", ""
    km = _KIND_RE.match(text)
    if km:
        kind = "normal" if km.group(1) == "正常" else "error"
        text = km.group(2).strip()
        label = f'<span class="ac-type">{"正常系" if kind == "normal" else "異常系"}</span>'
    g = _GWT_RE.match(text)
    if g:
        given, when, then = (s.strip() for s in g.groups())
        body = (
            f'<span class="ac-seg"><span class="ac-key given">Given</span>{given}</span>'
            f'<span class="ac-seg"><span class="ac-key when">When</span>{when}</span>'
            f'<span class="ac-seg"><span class="ac-key then">Then</span>{then}</span>'
        )
        li_cls = "ac" + (f" {kind}" if kind else "")
        return f'<li class="{li_cls}">{chk}<span class="ac-body">{label}{body}</span></li>'
    # GWT でない普通のチェックボックス（チェックリスト等）は軽量表示
    return f'<li class="task">{chk}<span class="task-text">{label}{text}</span></li>'


def style_checkboxes(html):
    """`- [ ] ...` 由来の <li>[ ] ...</li> を、チェックボックス＋GWT 構造に整形。"""
    return re.sub(r"<li>\s*\[([ xX])\]\s*(.*?)</li>", _style_one_checkbox,
                  html, flags=re.DOTALL)


def md_page(text):
    """frontmatter を分離し、メタカードを H1 直下に差し込んだ本文 HTML を返す。"""
    meta, body = split_frontmatter(text)
    body_html = style_checkboxes(md_to_html(body))
    panel = render_meta(meta)
    if panel:
        pos = body_html.find("</h1>")
        if pos != -1:
            cut = pos + len("</h1>")
            body_html = body_html[:cut] + "\n" + panel + body_html[cut:]
        else:
            body_html = panel + body_html
    return body_html


def title_of(text, fallback):
    for line in text.splitlines():
        if line.startswith("# "):
            return line[2:].strip()
    return fallback


# サイドバーのグループ定義（プロジェクト進行順）。key, ラベル, 色。
NAV_GROUPS = [
    ("guide", "フロー＆規約", "#0969da"),
    ("wish", "F1 願い", "#8250df"),
    ("req", "F2 要件", "#1a7f37"),
    ("decision", "F3 決定", "#b3477e"),
    ("design", "F4 設計", "#0f766e"),
    ("plan", "F5 計画", "#bf8700"),
    ("task", "F6 タスク", "#bc4c00"),
    ("test", "F8 試験", "#7c3aed"),
    ("review", "レビュー依頼/記録", "#9a3412"),
    ("tmpl", "テンプレート集", "#6e7781"),
]

_DESIGN_ORDER = {"DAT": 0, "FNC": 1, "FLW": 2, "SCR": 3}

# F4 設計グループ内の入れ子サブアコーディオン（プレフィックス, 表示名）
DESIGN_SUBGROUPS = [
    ("DAT-", "データ (DAT)"),
    ("FNC-", "機能 (FNC)"),
    ("FLW-", "フロー (FLW)"),
    ("SCR-", "画面 (SCR)"),
]

# レビューグループ内の入れ子サブアコーディオン（プレフィックス, 表示名）
REVIEW_SUBGROUPS = [
    ("RRQ-", "レビュー依頼 (RRQ)"),
    ("RVW-", "レビュー記録 (RVW)"),
]


def _deliverable_group(out_rel):
    """成果物の出力パスから所属グループ key を判定。"""
    name = out_rel.split("/")[-1][:-5]
    if out_rel == "vision.html":
        return "wish"
    if out_rel == "plan.html":
        return "plan"
    if name.startswith("REQ-"):
        return "req"
    if name.startswith("ADR-"):
        return "decision"
    if name.startswith("TSK-"):
        return "task"
    if out_rel.startswith("tests/") or name.startswith("TST-"):
        return "test"
    if out_rel.startswith("reviews/") or name.startswith(("RRQ-", "RVW-")):
        return "review"
    if name.startswith(("DAT-", "FNC-", "FLW-", "SCR-")) or name == "traceability":
        return "design"
    return "wish"


def _design_sort_key(out_rel):
    name = out_rel.split("/")[-1][:-5]
    if name == "traceability":
        return (9, name)
    return (_DESIGN_ORDER.get(name[:3], 5), name)


def nav_html(depth, active):
    pre = "../" * depth
    # 各グループの (out_rel, label) を集める
    buckets = {key: [] for key, _, _ in NAV_GROUPS}
    for href, label in GUIDE:
        # index は生成物なので常に表示。他のガイドは元 md が存在する時だけナビに出す
        # （新規プロジェクトに CHANGELOG.md / methodology.md 等が無い場合のデッドリンクを防ぐ）
        if href == "index.html" or os.path.exists(os.path.join(DOCS, href[:-5] + ".md")):
            buckets["guide"].append((href, label))
    # 生成される場合のみナビに出す（プロジェクトにより有無が違う）
    if os.path.exists(os.path.join(DOCS, "assets", "data", "fanbox-posts.tsv")):
        buckets["guide"].append(("study.html", "🎨 AI画像生成 学習"))
    for _src, out_rel, _depth, label in DELIVERABLES:
        buckets[_deliverable_group(out_rel)].append((out_rel, label))
    # 一覧 / ルーティン / ポートフォリオ はアコーディオン外の常設リンク（下の nav-top）
    buckets["design"].sort(key=lambda it: _design_sort_key(it[0]))
    for fn in sorted(TEMPLATE_FILES):
        name = fn[:-3]
        buckets["tmpl"].append((f"templates/{name}.html", name))

    # レビュー待ち（status: open の RRQ）の出力パス集合。サイドバーに控えめな印を出す。
    open_rrq = {r["out"] for r in REVIEWS
                if r["id"].startswith("RRQ-") and r["status"] == "open"}

    def _open_badge(items):
        n = sum(1 for o, _ in items if o in open_rrq)
        return (f'<span class="gcount open" title="レビュー待ち {n} 件">{n}</span>'
                if n else "")

    def li(out_rel, label):
        cls = ' class="active"' if out_rel == active else ""
        badge = ('<span class="nav-badge" id="routine-badge" hidden></span>'
                 if out_rel == "routines.html" else "")
        mark = ('<span class="rrq-open" title="レビュー待ち">●</span>'
                if out_rel in open_rrq else "")
        return (f'<li{cls}><a href="{pre}{out_rel}">'
                f'{html_mod.escape(label)}{mark}{badge}</a></li>')

    def subgroup(title, items):
        open_attr = " open" if any(o == active for o, _ in items) else ""
        lis = "".join(li(o, l) for o, l in items)
        return (
            f'<details class="nav-subgroup"{open_attr}>'
            f'<summary><span class="sgt">{html_mod.escape(title)}</span>'
            f'{_open_badge(items)}'
            f'<span class="gcount">{len(items)}</span><span class="chev">▸</span></summary>'
            f'<ul>{lis}</ul></details>'
        )

    def subgroup_body(entries, subgroups, rest_title):
        parts = []
        prefixes = tuple(p for p, _ in subgroups)
        for prefix, sub_title in subgroups:
            sub = [e for e in entries if e[0].split("/")[-1].startswith(prefix)]
            if sub:
                parts.append(subgroup(sub_title, sub))
        rest = [e for e in entries if not e[0].split("/")[-1].startswith(prefixes)]
        if rest:
            parts.append(subgroup(rest_title, rest))
        return "".join(parts)

    def design_body(entries):
        return subgroup_body(entries, DESIGN_SUBGROUPS, "トレース")

    def review_body(entries):
        return subgroup_body(entries, REVIEW_SUBGROUPS, "その他")

    groups_html = []
    for key, title, color in NAV_GROUPS:
        entries = buckets.get(key, [])
        if not entries:
            continue
        has_active = any(out_rel == active for out_rel, _ in entries)
        if key == "design":
            body = design_body(entries)
        elif key == "review":
            body = review_body(entries)
        else:
            body = f'<ul>{"".join(li(o, l) for o, l in entries)}</ul>'
        open_attr = " open" if has_active else ""
        groups_html.append(
            f'<details class="nav-group" style="--gc:{color}"{open_attr}>'
            f'<summary><span class="dot"></span><span class="gt">{html_mod.escape(title)}</span>'
            f'{_open_badge(entries)}'
            f'<span class="gcount">{len(entries)}</span><span class="chev">▸</span></summary>'
            f'{body}</details>'
        )

    # アコーディオン外の常設リンク（よく使う2つ：一覧 / ルーティン）
    top_items = []
    if TASKS:
        top_items.append(("tasklist.html", "📋 一覧 (WBS / ガント)"))
    if HAS_ROUTINES:
        top_items.append(("routines.html", "🔁 ルーティン"))
    if os.path.exists(os.path.join(DOCS, "projects.tsv")):
        top_items.append(("board.html", "🎯 作業ボード"))
        top_items.append(("portfolio.html", "📊 ポートフォリオ"))
    if HAS_TIPS:
        top_items.append(("knowledge.html", "🧠 技術ナレッジ"))
    if HAS_CRS:
        top_items.append(("changes.html", "🛠 改修案件"))
    if DELIVERABLES:
        top_items.append(("graph.html", "🕸 トレース図"))

    def toplink(out_rel, label):
        acls = " active" if out_rel == active else ""
        badge = ('<span class="nav-badge" id="routine-badge" hidden></span>'
                 if out_rel == "routines.html" else "")
        return (f'<a class="toplink{acls}" href="{pre}{out_rel}">'
                f'{html_mod.escape(label)}{badge}</a>')

    top_html = (f'<div class="nav-top">{"".join(toplink(o, l) for o, l in top_items)}</div>'
                if top_items else "")
    # テーマ切替（ナビ群の下・常設 / FNC-001。RVW-005: 頻繁に触らない非機能なので下部に置き、
    # 「テーマ：🎨<現在テーマ>」と何の項目か分かるラベルを付ける）
    opts = "".join(
        f'<button class="theme-opt" data-theme="{html_mod.escape(k)}">'
        f'{html_mod.escape(v["label"])}</button>'
        for k, v in THEMES.items())
    default_label = html_mod.escape(THEMES["default"]["label"])
    theme_switch = (
        '<div class="theme-switch">'
        '<button class="theme-btn" id="theme-btn" type="button" '
        'aria-haspopup="true" aria-expanded="false" title="デザインテーマを切替">'
        '<span class="ts-label">テーマ：</span><span class="ts-ico">🎨</span>'
        f'<span class="ts-cur" id="theme-cur">{default_label}</span>'
        '<span class="ts-chev">▾</span></button>'
        f'<div class="theme-menu" id="theme-menu" hidden>{opts}</div></div>')
    return f"""<nav class="sidebar">
  <div class="brand">📚 開発ドキュメント</div>
  {top_html}
  {''.join(groups_html)}
  {theme_switch}
  <div class="foot">Markdown から自動生成 / 再生成: <code>python docs/build-html.py</code></div>
</nav>"""


# 描画前にテーマを適用してチラつきを防ぐインライン head スクリプト（FNC-001）。
# localStorage が使えない環境では静かに既定（default）へ（try/catch）。
THEME_HEAD_JS = (
    '<script>/* テーマを描画前適用（チラつき防止 / FNC-001）*/'
    '(function(){try{var t=localStorage.getItem("docTheme");'
    'if(t&&t!=="default"){document.documentElement.setAttribute("data-theme",t);}}'
    'catch(e){}})();</script>')

# サイドバーのテーマ切替 UI を動かすスクリプト（全ページ共通）。
# 記憶＝localStorage "docTheme"。未知値・保存不可はいずれも既定へフォールバック。
THEME_UI_JS = """<script>/* テーマ切替 UI（記憶=localStorage docTheme / 未知値は既定へ）*/
(function(){
  var btn=document.getElementById('theme-btn'),
      menu=document.getElementById('theme-menu'),
      cur=document.getElementById('theme-cur');
  if(!btn||!menu||!cur)return;
  var opts=Array.prototype.slice.call(menu.querySelectorAll('.theme-opt'));
  var labels={};
  opts.forEach(function(o){labels[o.getAttribute('data-theme')]=o.textContent;});
  function norm(t){return (t&&labels.hasOwnProperty(t))?t:'default';}
  function apply(t){
    t=norm(t);
    if(t==='default'){document.documentElement.removeAttribute('data-theme');}
    else{document.documentElement.setAttribute('data-theme',t);}
    try{localStorage.setItem('docTheme',t);}catch(e){}
    cur.textContent=labels[t];
    opts.forEach(function(o){o.classList.toggle('on',o.getAttribute('data-theme')===t);});
  }
  opts.forEach(function(o){o.addEventListener('click',function(){
    apply(o.getAttribute('data-theme'));menu.hidden=true;
    btn.setAttribute('aria-expanded','false');});});
  btn.addEventListener('click',function(e){e.stopPropagation();
    var willOpen=menu.hidden;menu.hidden=!willOpen;
    btn.setAttribute('aria-expanded',String(willOpen));});
  document.addEventListener('click',function(){
    menu.hidden=true;btn.setAttribute('aria-expanded','false');});
  menu.addEventListener('click',function(e){e.stopPropagation();});
  apply(document.documentElement.getAttribute('data-theme')||'default');
})();
</script>"""

PAGE = """<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
{theme_head}{favicon_link}<link rel="stylesheet" href="{pre}style.css">
</head>
<body>
{toasts}{nav}
<main class="content">
<article>
{body}
</article>
</main>
{theme_ui}{routines_js}</body>
</html>
"""


def _toasts_html(pre, out_rel):
    """未対応レビュー(RRQ open)ごとに右上トーストを出す。RRQ の画面には出さない（REQ-010）。"""
    if out_rel.startswith("reviews/RRQ-"):
        return ""
    opens = [r for r in REVIEWS
             if r["id"].startswith("RRQ-") and r["status"] == "open"]
    if not opens:
        return ""
    items = ""
    for r in opens:
        items += (
            f'<a class="rrq-toast" href="{pre}{r["out"]}">'
            f'<span class="rt-icon">💬</span>'
            f'<span class="rt-body"><b>{html_mod.escape(r["id"])}</b> '
            f'{html_mod.escape(r["title"])}</span>'
            f'<button class="rt-close" title="閉じる" '
            f'onclick="event.preventDefault();event.stopPropagation();'
            f'this.closest(\'.rrq-toast\').remove();">×</button></a>')
    return f'<div class="rrq-toasts">{items}</div>\n'


def write_page(out_rel, title, body_html, depth, active):
    pre = "../" * depth
    path = os.path.join(OUT, out_rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    rjs = f'<script src="{pre}routines.js"></script>\n' if HAS_ROUTINES else ""
    fav = (f'<link rel="icon" href="{pre}assets/{FAVICON}">\n'
           f'<link rel="apple-touch-icon" href="{pre}assets/{FAVICON}">\n') if FAVICON else ""
    with open(path, "w", encoding="utf-8") as f:
        f.write(PAGE.format(title=html_mod.escape(title), pre=pre,
                            nav=nav_html(depth, active), body=body_html,
                            routines_js=rjs, favicon_link=fav,
                            theme_head=THEME_HEAD_JS, theme_ui=THEME_UI_JS,
                            toasts=_toasts_html(pre, out_rel)))


INDEX_MD = """# 開発ドキュメント — 概要と開発フロー

このサイトは `docs/*.md`（唯一のソース）から自動生成された読み物版です。
**再現性のある開発フロー**を標準化するための規約・手順・テンプレートをまとめています。

## このプロジェクト群の背骨：ID 連鎖（トレーサビリティ）

すべての成果物に ID を振り、上流・下流を相互リンクする。これにより
「中断→再開」「別プロジェクトへの横展開」が、結論だけでなく**文脈ごと**たどれる。

```
WSH（願い） → REQ（要件） → 設計（SCR / FNC / DAT / FLW） → TSK（タスク） → ログ / TST（試験）
   なぜ作る       何を作る              どう作る                      作る            動くか確認
```

- 詳しい ID 体系・リンク規約 → [ID・規約](conventions.html)
- 要件からどう設計を導くか → [設計の作り方](design-method.html)

## 開発フロー（F0 〜 F8）

各フェーズの末尾でコミットし、`logs/RESUME.md`（現在地）を最新化する（中断耐性）。
状態を持つ成果物は `draft → reviewed → agreed → built → verified`。

| フェーズ | やること | 主な成果物 |
|---|---|---|
| **F0 基盤** | 規約とテンプレ・git を用意 | conventions / templates |
| **F1 願い** | なぜ作るか（As-Is→To-Be） | vision.md（WSH） |
| **F2 要件** | 何を作るか＋レビュー関門 | REQ＋RVW |
| **F3 決定** | スタック/保存先/AI/秘匿を決める | ADR / QST |
| **F4 設計** | 名詞→データ・動詞→機能・動線→画面 | DAT/FNC/SCR/FLW |
| **F5 計画** | 薄い実行戦略（歩く骨格） | plan.md |
| **F6 タスク** | 実装単位に分解 | TSK |
| **F7 製造** | まず歩く骨格を通す→肉付け | 実装＋作業ログ |
| **F8 検証** | 受入基準→試験＋目視 | TST |

→ フェーズごとの手順とゲートの詳細は **[開発フロー (F0–F8)](playbook.html)** を参照。

## 品質を支える2つの仕組み

- **レビュー関門**: `draft→reviewed` はチェックリスト全項目に照らし、**RVW 記録**を必ず残す（記録なきレビューは未実施）。優先度で独立性に濃淡（Must=人間 / Should=別AI / Could=同一AI）。
- **ストック / フロー**: 「現在の正」（願い・要件・設計）は上書き、「経緯」（ADR・作業ログ・RVW・QST）は追記・不変。履歴は git が持つ。

## テンプレート集

左のサイドバーから各テンプレートを参照できます（願い・要件・設計・計画・タスク・試験・レビュー記録・各チェックリスト など）。
"""


# テンプレート探索
TEMPLATE_DIR = os.path.join(DOCS, "templates")
TEMPLATE_FILES = [f for f in os.listdir(TEMPLATE_DIR) if f.endswith(".md")] \
    if os.path.isdir(TEMPLATE_DIR) else []


def discover_deliverables():
    """プロジェクト成果物（人間レビュー対象）を集める。
    返り値: [(src_abs, out_rel, depth, label)] 。サイドバー表示順。"""
    items = []
    # トップレベルの願い
    vision = os.path.join(DOCS, "vision.md")
    if os.path.exists(vision):
        items.append((vision, "vision.html", 0, "願い (vision)"))
    # 実装計画
    plan = os.path.join(DOCS, "plan.md")
    if os.path.exists(plan):
        items.append((plan, "plan.html", 0, "実装計画 (plan)"))
    # 決定（ADR）
    dec_dir = os.path.join(DOCS, "decisions")
    if os.path.isdir(dec_dir):
        for fn in sorted(f for f in os.listdir(dec_dir) if f.endswith(".md")):
            name = fn[:-3]
            items.append((os.path.join(dec_dir, fn),
                          f"decisions/{name}.html", 1, name))
    # 要件（1要件1ファイル）
    req_dir = os.path.join(DOCS, "requirements")
    if os.path.isdir(req_dir):
        for fn in sorted(f for f in os.listdir(req_dir) if f.endswith(".md")):
            name = fn[:-3]
            items.append((os.path.join(req_dir, fn),
                          f"requirements/{name}.html", 1, name))
    # 設計（DAT/FNC/SCR/FLW/traceability）
    design_dir = os.path.join(DOCS, "design")
    if os.path.isdir(design_dir):
        for fn in sorted(f for f in os.listdir(design_dir) if f.endswith(".md")):
            name = fn[:-3]
            items.append((os.path.join(design_dir, fn),
                          f"design/{name}.html", 1, name))
    # タスク
    task_dir = os.path.join(DOCS, "tasks")
    if os.path.isdir(task_dir):
        for fn in sorted(f for f in os.listdir(task_dir) if f.endswith(".md")):
            name = fn[:-3]
            items.append((os.path.join(task_dir, fn),
                          f"tasks/{name}.html", 1, name))
    # レビュー依頼書（RRQ）・レビュー記録（RVW）
    rev_dir = os.path.join(DOCS, "reviews")
    if os.path.isdir(rev_dir):
        for fn in sorted(f for f in os.listdir(rev_dir) if f.endswith(".md")):
            name = fn[:-3]
            items.append((os.path.join(rev_dir, fn),
                          f"reviews/{name}.html", 1, name))
    # 試験（TST）
    test_dir = os.path.join(DOCS, "tests")
    if os.path.isdir(test_dir):
        for fn in sorted(f for f in os.listdir(test_dir) if f.endswith(".md")):
            name = fn[:-3]
            items.append((os.path.join(test_dir, fn),
                          f"tests/{name}.html", 1, name))
    return items


DELIVERABLES = discover_deliverables()


# =========================================================================
#  ToDo: タスク一覧（WBS ＋ ガント ＋ フィルタ ＋ ポイント台帳）
# =========================================================================

def parse_tasks_dir(task_dir):
    """指定した tasks ディレクトリの *.md を読み、タスク辞書のリストを返す（他PJにも使う）。"""
    if not os.path.isdir(task_dir):
        return []
    tasks = []
    for fn in sorted(f for f in os.listdir(task_dir) if f.endswith(".md")):
        text = open(os.path.join(task_dir, fn), encoding="utf-8").read()
        meta, _ = split_frontmatter(text)
        d = dict(meta or [])
        name = fn[:-3]
        prio = d.get("priority", "")
        size = d.get("size", "")
        t = {
            "id": d.get("id", name),
            "title": d.get("title") or title_of(text, name),
            "priority": prio,
            "size": size,
            "tags": _split_tags(d.get("tags")),
            "status": (d.get("status") or "todo").strip().lower(),
            "parent": _list_value(d.get("parent", "")).strip(),
            "start": _parse_date(d.get("start")),
            "due": _parse_date(d.get("due")),
            "started_at": _parse_dt(d.get("started_at")),
            "done_at": _parse_dt(d.get("done_at")),
            "points": calc_points(prio, size),
            "depends_on": _split_tags(d.get("depends_on")),
            "satisfies": _split_tags(d.get("satisfies")),
            "implements": _split_tags(d.get("implements")),
            "out": f"tasks/{name}.html",
            "name": name,
        }
        tasks.append(t)
    return tasks


def parse_tasks():
    """このプロジェクトの docs/tasks/*.md を読む。"""
    return parse_tasks_dir(os.path.join(DOCS, "tasks"))


TASKS = parse_tasks()


def parse_reviews():
    """docs/reviews/*.md（RRQ/RVW）の frontmatter を読み、インデックスを返す。"""
    rev_dir = os.path.join(DOCS, "reviews")
    if not os.path.isdir(rev_dir):
        return []
    out = []
    for fn in sorted(f for f in os.listdir(rev_dir) if f.endswith(".md")):
        text = open(os.path.join(rev_dir, fn), encoding="utf-8").read()
        meta, _ = split_frontmatter(text)
        d = dict(meta or [])
        name = fn[:-3]
        out.append({
            "id": d.get("id", name),
            "title": d.get("title") or title_of(text, name),
            "type": d.get("type", ""),
            "status": (d.get("status") or "").strip(),
            "related_task": _list_value(d.get("related_task", "")).strip(),
            "target": _split_tags(d.get("target")),
            "out": f"reviews/{name}.html",
            "name": name,
        })
    return out


REVIEWS = parse_reviews()


def parse_routines():
    """docs/routines.tsv（id/title/schedule/points/tags）を読む。無ければ []。"""
    path = os.path.join(DOCS, "routines.tsv")
    if not os.path.exists(path):
        return []
    out = []
    with open(path, encoding="utf-8") as f:
        for r in csv.DictReader(f, delimiter="\t"):
            if not (r.get("id") or "").strip():
                continue
            out.append({
                "id": r["id"].strip(),
                "title": (r.get("title") or "").strip(),
                "schedule": (r.get("schedule") or "daily").strip(),
                "points": int(r.get("points") or 1),
                "tags": [t for t in (r.get("tags") or "").split("|") if t],
                "carryover": (r.get("carryover") or "").strip().lower()
                in ("true", "1", "yes", "y"),
            })
    return out


ROUTINE_LIST = parse_routines()
HAS_ROUTINES = bool(ROUTINE_LIST)


def parse_tips():
    """docs/knowledge/TIP-*.md（横断の技術メモ）の frontmatter を読む。"""
    d = os.path.join(DOCS, "knowledge")
    if not os.path.isdir(d):
        return []
    out = []
    for fn in sorted(f for f in os.listdir(d) if f.endswith(".md")):
        text = open(os.path.join(d, fn), encoding="utf-8").read()
        m = dict(split_frontmatter(text)[0] or [])
        name = fn[:-3]
        out.append({
            "id": m.get("id", name),
            "title": m.get("title") or title_of(text, name),
            "origin": _list_value(m.get("origin", "")).strip(),
            "applies_to": _split_tags(m.get("applies_to")),
            "tags": _split_tags(m.get("tags")),
            "status": (m.get("status") or "captured").strip(),
            "out": f"knowledge/{name}.html",
            "name": name,
        })
    return out


TIPS = parse_tips()
HAS_TIPS = bool(TIPS)

# 改修案件（CR）の工程。key: 表示ラベル。サイズで工程セットを変える（可変）。
CR_PHASES = {
    "wish": "F1 願い", "req": "F2 要件", "design": "F4 設計",
    "build": "F7 製造", "verify": "F8 検証", "done": "完了",
}
CR_SIZE_PHASES = {
    "S": ["req", "build", "verify"],
    "M": ["req", "design", "build", "verify"],
    "L": ["wish", "req", "design", "build", "verify"],
}


def parse_crs():
    """docs/changes/CR-*.md（改修案件）の frontmatter を読む。"""
    d = os.path.join(DOCS, "changes")
    if not os.path.isdir(d):
        return []
    out = []
    for fn in sorted(f for f in os.listdir(d) if f.endswith(".md")):
        text = open(os.path.join(d, fn), encoding="utf-8").read()
        m = dict(split_frontmatter(text)[0] or [])
        name = fn[:-3]
        out.append({
            "id": m.get("id", name),
            "title": m.get("title") or title_of(text, name),
            "size": (m.get("size") or "M").strip().upper(),
            "status": (m.get("status") or "req").strip().lower(),
            "created": _list_value(m.get("created", "")).strip(),
            "out": f"changes/{name}.html",
            "name": name,
        })
    return out


CRS = parse_crs()
HAS_CRS = bool(CRS)


def _find_favicon():
    """docs/assets/ にファビコン画像があればファイル名を返す。"""
    for fn in ("favicon.png", "favicon.svg", "favicon.ico", "favicon.jpg"):
        if os.path.exists(os.path.join(DOCS, "assets", fn)):
            return fn
    return None


FAVICON = _find_favicon()


def gen_favicon_badges():
    """OUT/assets/favicon.png に赤い残数バッジを重ねた画像を 1..9 / 9+ ぶん生成する。
    canvas タインティング（file:// 制約）を避けるため、ビルド時に静的画像として用意する。"""
    try:
        from PIL import Image, ImageDraw, ImageFont
    except Exception:
        return False
    src = os.path.join(OUT, "assets", "favicon.png")
    if not os.path.exists(src):
        return False
    try:
        base = Image.open(src).convert("RGBA").resize((64, 64), Image.LANCZOS)
    except Exception:
        return False
    font = None
    for fp in ("C:/Windows/Fonts/arialbd.ttf", "C:/Windows/Fonts/arial.ttf"):
        try:
            font = ImageFont.truetype(fp, 30)
            break
        except Exception:
            pass
    if font is None:
        font = ImageFont.load_default()
    labels = {str(i): str(i) for i in range(1, 10)}
    labels["9plus"] = "9+"
    r, cx, cy = 18, 46, 18
    for key, text in labels.items():
        im = base.copy()
        d = ImageDraw.Draw(im)
        d.ellipse([cx - r, cy - r, cx + r, cy + r],
                  fill=(229, 72, 77, 255), outline=(255, 255, 255, 255), width=3)
        d.text((cx, cy), text, font=font, fill=(255, 255, 255, 255), anchor="mm")
        im.save(os.path.join(OUT, "assets", f"favicon-badge-{key}.png"))
    return True

# ID プレフィックス → 出力サブディレクトリ（成果物間の相互リンク用）
ID_DIR = {
    "TSK": "tasks", "REQ": "requirements", "ADR": "decisions",
    "DAT": "design", "FNC": "design", "FLW": "design", "SCR": "design",
    "RRQ": "reviews", "RVW": "reviews", "TST": "tests",
}


def _id_link(idstr, cur_dir, label=None):
    """成果物 ID を、その HTML へのリンクに変換（cur_dir は現在ページのサブディレクトリ）。"""
    idstr = (idstr or "").strip()
    if not idstr:
        return ""
    disp = html_mod.escape(label or idstr)
    pre = idstr[:3]
    if pre == "WSH":
        href = "../vision.html" if cur_dir else "vision.html"
        return f'<a href="{href}">{disp}</a>'
    d = ID_DIR.get(pre)
    if not d:
        return disp
    href = f"{idstr}.html" if d == cur_dir else f"../{d}/{idstr}.html"
    return f'<a href="{href}">{disp}</a>'


def _wbs_order(tasks):
    """parent 関係から WBS 順（深さ優先）に並べ替え、(task, depth) を返す。"""
    by_id = {t["id"]: t for t in tasks}
    children = {}
    roots = []
    for t in tasks:
        p = t["parent"]
        if p and p in by_id:
            children.setdefault(p, []).append(t)
        else:
            roots.append(t)
    out = []

    def walk(node, depth):
        out.append((node, depth))
        for c in children.get(node["id"], []):
            walk(c, depth + 1)

    for r in roots:
        walk(r, 0)
    # parent 解決できなかったタスクの取りこぼし防止
    seen = {id(t) for t, _ in out}
    for t in tasks:
        if id(t) not in seen:
            out.append((t, 0))
    return out


def _prio_badge(prio):
    if not prio:
        return ""
    cls = PRIO_CLASS.get(prio, "")
    return f'<span class="badge prio-{cls}">{html_mod.escape(prio)}</span>'


def _status_badge(status):
    label = STATUS_LABEL.get(status, status)
    return f'<span class="badge st-{html_mod.escape(status)}">{html_mod.escape(label)}</span>'


def _tag_chips(tags):
    return "".join(
        f'<span class="tag">{html_mod.escape(t)}</span>' for t in tags
    )


def render_task_board(tasks):
    """WBS＋ガント＋フィルタ＋ポイント台帳の本文 HTML を生成する。"""
    if not tasks:
        return "<h1>📋 タスク一覧</h1><p>まだタスクがありません。" \
               "<code>docs/tasks/TSK-###.md</code> を追加してください。</p>"

    # --- タイムライン範囲（日単位）---
    dates = [d for t in tasks for d in (t["start"], t["due"]) if d]
    today = datetime.date.today()
    if dates:
        tl_start = min(dates) - datetime.timedelta(days=2)
        tl_end = max(dates) + datetime.timedelta(days=2)
    else:
        tl_start = today - datetime.timedelta(days=2)
        tl_end = today + datetime.timedelta(days=12)
    tl_days = max((tl_end - tl_start).days, 1)

    DAY_W = 30           # 1日あたりのマス幅(px)
    gw = tl_days * DAY_W  # ガント全体の幅(px)

    def px(d):
        return (d - tl_start).days * DAY_W

    # --- 日別の軸（ヘッダ）とグリッド（各行の背景マス）---
    axis_cells, grid_cells = [], []
    for i in range(tl_days):
        d = tl_start + datetime.timedelta(days=i)
        hol = _holiday_name(d)
        if hol or d.weekday() == 6:      # 祝日 or 日曜 → オレンジ
            cls = " sun"
        elif d.weekday() == 5:           # 土曜 → 水色
            cls = " sat"
        else:
            cls = ""
        first = d.day == 1 or i == 0
        lbl = f'<b>{d.month}/{d.day}</b>' if first else f'{d.day}'
        tip = f' title="{html_mod.escape(hol)}"' if hol else ""
        axis_cells.append(
            f'<span class="acell{cls}" style="width:{DAY_W}px"{tip}>{lbl}</span>')
        grid_cells.append(
            f'<span class="dcell{cls}" style="width:{DAY_W}px"{tip}></span>')
    axis = f'<div class="axis" style="width:{gw}px">{"".join(axis_cells)}</div>'
    day_grid = f'<div class="dgrid">{"".join(grid_cells)}</div>'

    # --- フィルタ用の全タグ ---
    all_tags = sorted({t for tk in tasks for t in tk["tags"]})
    status_chips = '<button class="chip on" data-status="all">すべて</button>' + "".join(
        f'<button class="chip" data-status="{s}">{STATUS_LABEL[s]}</button>'
        for s in ("doing", "todo", "done")
    )
    tag_chips = "".join(
        f'<button class="chip tagchip" data-tag="{html_mod.escape(t)}">{html_mod.escape(t)}</button>'
        for t in all_tags
    ) or '<span class="muted">タグなし</span>'

    # --- 親タスクの子進捗（直接の子の完了数）---
    child_of = {}
    for t in tasks:
        if t["parent"]:
            child_of.setdefault(t["parent"], []).append(t)
    parent_ids = set(child_of.keys())  # 子を持つ＝親（自前ポイントは持たない）

    def _descendant_leaves(tid):
        """その配下の末端（リーフ）タスクを再帰収集。"""
        leaves = []
        for c in child_of.get(tid, []):
            if c["id"] in parent_ids:
                leaves.extend(_descendant_leaves(c["id"]))
            else:
                leaves.append(c)
        return leaves

    def _pt_cell(t):
        """ポイント列。親はリーフ合計のロールアップ（Σ）、リーフは自前ポイント。"""
        if t["id"] in parent_ids:
            lv = _descendant_leaves(t["id"])
            tot = sum(x["points"] for x in lv)
            ear = sum(x["points"] for x in lv if x["status"] == "done")
            return (f'<span class="pt roll" title="子リーフ合計 {ear}/{tot} pt 完了">'
                    f'Σ{tot}</span>')
        return f'<span class="pt">{t["points"]}</span>'

    # --- 行（WBS 順）---
    rows = []
    for t, depth in _wbs_order(tasks):
        # 予定バー（start→due）＝枠線、実績バー（started_at→done_at）＝状態色。上下2段。
        plan = ""
        if t["start"] and t["due"]:
            pleft = px(t["start"])
            pwidth = max((t["due"] - t["start"]).days + 1, 1) * DAY_W
            dlabel = f'{t["due"].month}/{t["due"].day}' if pwidth > 46 else ""
            plan = (f'<div class="gbar plan" style="left:{pleft}px;width:{pwidth}px" '
                    f'title="予定 {t["start"].isoformat()}〜{t["due"].isoformat()}">'
                    f'<span class="glabel">{dlabel}</span></div>')
        actual = ""
        if t["started_at"] and t["done_at"]:
            asd, aed = _as_date(t["started_at"]), _as_date(t["done_at"])
            awidth = max((aed - asd).days + 1, 1) * DAY_W
            actual = (f'<div class="gbar actual st-{t["status"]}" '
                      f'style="left:{px(asd)}px;width:{awidth}px" '
                      f'title="実績 {_fmt_dt(t["started_at"])}〜{_fmt_dt(t["done_at"])}"></div>')
        track = f'<div class="track" style="width:{gw}px">{day_grid}{plan}{actual}</div>'
        indent = f'style="padding-left:{12 + depth * 20}px"'
        tree = ('<span class="tw">└ </span>' if depth else "")
        sched = ""
        if t["start"] and t["due"]:
            sched = f'{t["start"].month}/{t["start"].day}–{t["due"].month}/{t["due"].day}'
        data_started = t["started_at"].isoformat() if t["started_at"] else ""
        # 親タスクなら子の完了率を小さな進捗バーで表示
        kids = child_of.get(t["id"], [])
        prog = ""
        if kids:
            kdone = sum(1 for c in kids if c["status"] == "done")
            kp = kdone / len(kids) * 100
            prog = (f'<div class="rowprog" title="子タスク {kdone}/{len(kids)} 完了">'
                    f'<div class="rowprog-fill" style="width:{kp:.0f}%"></div>'
                    f'<span class="rowprog-num">{kdone}/{len(kids)}</span></div>')
        is_parent = bool(kids)
        rcls = "task-row"
        if is_parent:
            rcls += " is-parent"
        if depth:
            rcls += " is-child"
        caret = (f'<span class="wbs-caret" data-toggle="{html_mod.escape(t["id"])}" '
                 f'title="子タスクの開閉">▾</span>' if is_parent else
                 '<span class="wbs-caret nochild"></span>')
        rows.append(
            f'<tr class="{rcls}" data-status="{t["status"]}" data-depth="{depth}" '
            f'data-id="{html_mod.escape(t["id"])}" data-parent="{html_mod.escape(t["parent"])}" '
            f'data-tags="{html_mod.escape(",".join(t["tags"]))}" '
            f'data-started="{data_started}">'
            f'<td class="c-id"><a href="{t["out"]}">{html_mod.escape(t["id"])}</a></td>'
            f'<td class="c-title" {indent}>{caret}{tree}'
            f'<a href="{t["out"]}">{html_mod.escape(t["title"])}</a>{prog}</td>'
            f'<td class="c-prio">{_prio_badge(t["priority"])}</td>'
            f'<td class="c-size">{html_mod.escape(t["size"])}</td>'
            f'<td class="c-pt">{_pt_cell(t)}</td>'
            f'<td class="c-status">{_status_badge(t["status"])}</td>'
            f'<td class="c-tags">{_tag_chips(t["tags"])}</td>'
            f'<td class="c-sched">{sched}</td>'
            f'<td class="c-gantt">{track}</td>'
            f'</tr>'
        )

    # --- ポイントサマリー ＆ 台帳（ポイントはリーフのみ集計）---
    done_all = [t for t in tasks if t["status"] == "done"]
    leaves = [t for t in tasks if t["id"] not in parent_ids]
    done = [t for t in leaves if t["status"] == "done"]  # ポイント獲得＝完了リーフ
    earned = sum(t["points"] for t in done)
    total = sum(t["points"] for t in leaves)
    doing_n = sum(1 for t in tasks if t["status"] == "doing")
    summary = (
        '<section class="tl-summary">'
        f'<div class="card"><div class="num">{earned}</div>'
        f'<div class="lbl">獲得ポイント</div></div>'
        f'<div class="card"><div class="num">{total}</div>'
        f'<div class="lbl">合計ポイント</div></div>'
        f'<div class="card"><div class="num">{len(done_all)}/{len(tasks)}</div>'
        f'<div class="lbl">完了タスク</div></div>'
        f'<div class="card"><div class="num">{doing_n}</div>'
        f'<div class="lbl">着手中</div></div>'
        '</section>'
    )

    # --- 全体進捗バー（ポイント加重 と タスク数）---
    pt_pct = (earned / total * 100) if total else 0
    cnt_pct = (len(done_all) / len(tasks) * 100) if tasks else 0
    progress = (
        '<section class="tl-progress">'
        f'<div class="pg-row"><span class="pg-label">進捗（pt加重）</span>'
        f'<div class="pg-bar"><div class="pg-fill" style="width:{pt_pct:.1f}%"></div></div>'
        f'<span class="pg-num">{earned}/{total} pt（{pt_pct:.0f}%）</span></div>'
        f'<div class="pg-row"><span class="pg-label">進捗（タスク数）</span>'
        f'<div class="pg-bar"><div class="pg-fill alt" style="width:{cnt_pct:.1f}%"></div></div>'
        f'<span class="pg-num">{len(done_all)}/{len(tasks)} 件（{cnt_pct:.0f}%）</span></div>'
        '</section>'
    )

    ledger_rows = ""
    cum = 0
    for t in sorted([t for t in done if t["done_at"]], key=lambda x: _as_dt(x["done_at"])):
        cum += t["points"]
        ledger_rows += (
            f'<tr><td class="lg-date">{_fmt_dt(t["done_at"])}</td>'
            f'<td><a href="{t["out"]}">{html_mod.escape(t["id"])}</a> '
            f'{html_mod.escape(t["title"])}</td>'
            f'<td class="lg-pt">+{t["points"]}</td>'
            f'<td class="lg-cum">{cum}</td></tr>'
        )
    ledger = (
        '<section class="tl-ledger"><h2>🏆 ポイント獲得台帳</h2>'
        '<table class="ledger"><thead><tr><th>獲得日</th><th>タスク</th>'
        '<th>獲得</th><th>累計</th></tr></thead>'
        f'<tbody>{ledger_rows or "<tr><td colspan=4 class=muted>まだ獲得ポイントはありません</td></tr>"}'
        '</tbody></table></section>'
    )

    # --- 週次ポイントグラフ（done_at を週（月曜始まり）で集計）---
    weekly = ""
    dwf = [t for t in done if t["done_at"]]
    if dwf:
        def week_start(d):
            return d - datetime.timedelta(days=d.weekday())
        wsum = {}
        for t in dwf:
            ws = week_start(_as_date(t["done_at"]))
            wsum[ws] = wsum.get(ws, 0) + t["points"]
        first = min(wsum)
        last = week_start(today) if week_start(today) > max(wsum) else max(wsum)
        weeks = []
        w = first
        while w <= last:
            weeks.append((w, wsum.get(w, 0)))
            w += datetime.timedelta(days=7)
        wmax = max((p for _, p in weeks), default=0) or 1
        bars = "".join(
            f'<div class="wk"><div class="wk-bar-wrap">'
            f'<span class="wk-val">{p if p else ""}</span>'
            f'<div class="wk-bar" style="height:{p / wmax * 100:.0f}%"></div></div>'
            f'<div class="wk-label">{ws.month}/{ws.day}〜</div></div>'
            for ws, p in weeks
        )
        weekly = (
            '<section class="tl-weekly"><h2>📈 週次ポイント</h2>'
            '<p class="muted">完了日（done_at）の週ごとに獲得ポイントを集計（月曜始まり）。</p>'
            f'<div class="wkchart">{bars}</div></section>'
        )

    script = f"""<script>
(function(){{
  var TL_START = new Date("{tl_start.isoformat()}T00:00:00");
  var DAYW = {DAY_W};
  var GW = {gw};
  var DAY = 86400000;
  function px(d){{ return (d - TL_START)/DAY * DAYW; }}
  var today = new Date(); today.setHours(0,0,0,0);
  var tp = px(today);
  // 今日ライン（各トラックに差し込み、縦に連続させる）
  document.querySelectorAll('.track').forEach(function(tr){{
    if(tp>=0 && tp<=GW){{
      var l=document.createElement('div'); l.className='today-line';
      l.style.left=tp.toFixed(1)+'px'; tr.appendChild(l);
    }}
  }});
  // 着手中タスクの実績バー（着手日→今日）
  document.querySelectorAll('tr.task-row[data-started]').forEach(function(tr){{
    if(tr.getAttribute('data-status')!=='doing') return;
    var s=tr.getAttribute('data-started'); if(!s) return;
    var sd=new Date(s.slice(0,10)+"T00:00:00");
    var track=tr.querySelector('.track'); if(!track) return;
    var days=Math.round((today-sd)/DAY);
    var el=document.createElement('div'); el.className='gbar actual st-doing';
    el.style.left=px(sd).toFixed(1)+'px';
    el.style.width=Math.max((days+1)*DAYW,DAYW).toFixed(1)+'px';
    el.title='実績 '+s.slice(0,10)+'〜今日（'+days+'日）';
    var lab=document.createElement('span'); lab.className='glabel'; lab.textContent=days+'日';
    el.appendChild(lab);
    track.appendChild(el);
  }});
  // コンパクト表示トグル（localStorage で記憶）
  var board=document.querySelector('.tl-board');
  var ct=document.getElementById('compact-toggle');
  function setCompact(on){{
    board.classList.toggle('compact', on);
    if(ct) ct.classList.toggle('on', on);
    try{{ localStorage.setItem('todo-compact', on?'1':'0'); }}catch(e){{}}
  }}
  if(ct){{
    var saved='0'; try{{ saved=localStorage.getItem('todo-compact')||'0'; }}catch(e){{}}
    setCompact(saved==='1');
    ct.addEventListener('click',function(){{ setCompact(!board.classList.contains('compact')); }});
  }}
  // ---- フィルタ（状態・タグとも複数選択 / OR）＋ WBS 折りたたみ ----
  var allRows = [].slice.call(document.querySelectorAll('tr.task-row'));
  var byId = {{}};
  allRows.forEach(function(tr){{ byId[tr.dataset.id] = tr; }});
  var statusF = new Set(), tagF = new Set(), collapsed = new Set();

  function ancestorCollapsed(tr){{
    var p = tr.dataset.parent;
    while(p){{
      if(collapsed.has(p)) return true;
      var pr = byId[p]; p = pr ? pr.dataset.parent : "";
    }}
    return false;
  }}
  function passFilter(tr){{
    var okS = statusF.size===0 || statusF.has(tr.dataset.status);
    var tags = (tr.dataset.tags||"").split(",").filter(Boolean);
    var okT = tagF.size===0 || [...tagF].some(function(t){{return tags.indexOf(t)>=0;}});
    return okS && okT;
  }}
  function apply(){{
    allRows.forEach(function(tr){{
      tr.style.display = (passFilter(tr) && !ancestorCollapsed(tr)) ? "" : "none";
    }});
  }}
  // 状態チップ（複数選択。"すべて"でクリア）
  document.querySelectorAll('.chip[data-status]').forEach(function(c){{
    c.addEventListener('click', function(){{
      var s = c.getAttribute('data-status');
      if(s === 'all'){{
        statusF.clear();
        document.querySelectorAll('.chip[data-status]').forEach(function(x){{
          x.classList.toggle('on', x.getAttribute('data-status')==='all');
        }});
      }} else {{
        if(statusF.has(s)){{ statusF.delete(s); c.classList.remove('on'); }}
        else {{ statusF.add(s); c.classList.add('on'); }}
        var allChip = document.querySelector('.chip[data-status="all"]');
        if(allChip) allChip.classList.toggle('on', statusF.size===0);
      }}
      apply();
    }});
  }});
  // タグチップ（複数選択 OR）
  document.querySelectorAll('.chip[data-tag]').forEach(function(c){{
    c.addEventListener('click', function(){{
      var t = c.getAttribute('data-tag');
      if(tagF.has(t)){{ tagF.delete(t); c.classList.remove('on'); }}
      else {{ tagF.add(t); c.classList.add('on'); }}
      apply();
    }});
  }});
  // WBS 折りたたみ（親の ▾ をクリックで子を開閉）
  document.querySelectorAll('.wbs-caret[data-toggle]').forEach(function(c){{
    c.addEventListener('click', function(e){{
      e.preventDefault(); e.stopPropagation();
      var id = c.getAttribute('data-toggle');
      if(collapsed.has(id)){{ collapsed.delete(id); c.classList.remove('collapsed'); }}
      else {{ collapsed.add(id); c.classList.add('collapsed'); }}
      apply();
    }});
  }});
}})();
</script>"""

    return (
        '<h1>📋 タスク一覧（WBS / ガント）</h1>'
        '<p class="muted">Markdown（<code>docs/tasks/TSK-###.md</code>）から自動生成。'
        'ID・タスク名クリックで各タスクページへ。再生成: '
        '<code>python docs/build-html.py</code></p>'
        '<div class="gantt-legend">ガント：'
        '<span class="lg lg-plan"></span>予定（start〜due）　'
        '<span class="lg lg-actual"></span>実績（着手〜完了／今日・色=状態）　'
        '<span class="lg lg-today"></span>今日</div>'
        + summary + progress +
        '<section class="tl-filters">'
        '<div class="frow"><span class="flabel">状態</span>' + status_chips +
        '<span class="fsep"></span><span class="flabel">表示</span>'
        '<button class="chip" id="compact-toggle">▤ コンパクト</button></div>'
        '<div class="frow"><span class="flabel">タグ</span>' + tag_chips + '</div>'
        '</section>'
        '<div class="tl-board"><table class="tl-table"><thead><tr>'
        '<th>ID</th><th>タスク</th><th>優先</th><th>サイズ</th><th>pt</th>'
        '<th>状態</th><th>タグ</th><th>期間</th>'
        f'<th class="th-gantt"><span class="ghead">ガント（1日=1マス）</span>{axis}</th>'
        '</tr></thead><tbody>' + "".join(rows) + '</tbody></table></div>'
        + weekly + ledger + script
    )


def _leaf_rollup(t, tasks):
    """t が親なら (合計pt, 完了pt, True)、リーフなら (自前pt, 完了なら自前 else 0, False)。"""
    by_parent = {}
    for x in tasks:
        if x["parent"]:
            by_parent.setdefault(x["parent"], []).append(x)
    parent_ids = set(by_parent)

    def leaves(tid):
        out = []
        for c in by_parent.get(tid, []):
            out.extend(leaves(c["id"]) if c["id"] in parent_ids else [c])
        return out

    if t["id"] in parent_ids:
        lv = leaves(t["id"])
        return (sum(x["points"] for x in lv),
                sum(x["points"] for x in lv if x["status"] == "done"), True)
    return (t["points"], t["points"] if t["status"] == "done" else 0, False)


def render_study_tracker():
    """fanbox-posts.tsv から AI画像生成の学習トラッカー本文を生成する。
    読了チェック＆ポイントは localStorage、読了時にブラウザで応援ボイスを再生。"""
    tsv = os.path.join(DOCS, "assets", "data", "fanbox-posts.tsv")
    if not os.path.exists(tsv):
        return ("<h1>🎨 AI画像生成 学習</h1><p>記事一覧 "
                "<code>docs/assets/data/fanbox-posts.tsv</code> が見つかりません。</p>")
    rows_data = []
    with open(tsv, encoding="utf-8") as f:
        for r in csv.DictReader(f, delimiter="\t"):
            tags = [t for t in (r.get("tags") or "").split("|") if t]
            fee = int(r.get("fee") or 0)
            rows_data.append({
                "id": r["id"], "date": r.get("published", ""),
                "fee": fee, "pt": 1 if fee == 0 else 2,
                "title": r.get("title", ""), "tags": tags,
            })
    total_pt = sum(d["pt"] for d in rows_data)

    # フィルタ用タグ（出現上位）
    tag_count = {}
    for d in rows_data:
        for t in d["tags"]:
            tag_count[t] = tag_count.get(t, 0) + 1
    top_tags = [t for t, _ in sorted(tag_count.items(), key=lambda x: -x[1])[:14]]
    tag_chips = "".join(
        f'<button class="chip tagchip" data-tag="{html_mod.escape(t)}">'
        f'{html_mod.escape(t)}</button>' for t in top_tags)

    # 応援ボイス（ブラウザ内再生用）
    vdir = os.path.join(DOCS, "assets", "voices")
    voices = sorted(f for f in os.listdir(vdir) if f.endswith(".wav")) \
        if os.path.isdir(vdir) else []
    voices_js = "[" + ",".join(f'"assets/voices/{v}"' for v in voices) + "]"

    tr = []
    for d in rows_data:
        fee_cls = "free" if d["fee"] == 0 else "paid"
        fee_lbl = "無料" if d["fee"] == 0 else "¥1000"
        chips = "".join(f'<span class="tag">{html_mod.escape(t)}</span>' for t in d["tags"])
        url = f'https://studiomasakaki.fanbox.cc/posts/{d["id"]}'
        tr.append(
            f'<tr class="art" data-id="{d["id"]}" data-pt="{d["pt"]}" '
            f'data-tags="{html_mod.escape(",".join(d["tags"]))}">'
            f'<td class="a-chk"><input type="checkbox" data-id="{d["id"]}"></td>'
            f'<td class="a-date">{html_mod.escape(d["date"])}</td>'
            f'<td class="a-fee"><span class="fee {fee_cls}">{fee_lbl}</span></td>'
            f'<td class="a-title"><a href="{url}" target="_blank" rel="noopener">'
            f'{html_mod.escape(d["title"])}</a></td>'
            f'<td class="a-pt">{d["pt"]}</td>'
            f'<td class="a-tags">{chips}</td></tr>'
        )

    script = f"""<script>
(function(){{
  var VOICES = {voices_js};
  var LS = 'fanbox-read-';
  var rows = [].slice.call(document.querySelectorAll('tr.art'));
  function isRead(id){{ try{{return localStorage.getItem(LS+id)==='1';}}catch(e){{return false;}} }}
  function setRead(id,v){{ try{{ v?localStorage.setItem(LS+id,'1'):localStorage.removeItem(LS+id);}}catch(e){{}} }}
  function recalc(){{
    var rc=0, ept=0, tpt=0, n=rows.length;
    rows.forEach(function(tr){{
      var pt=parseInt(tr.dataset.pt,10)||0; tpt+=pt;
      var read=tr.querySelector('input').checked;
      tr.classList.toggle('read', read);
      if(read){{ rc++; ept+=pt; }}
    }});
    document.getElementById('s-read').textContent = rc+' / '+n;
    document.getElementById('s-pt').textContent = ept+' / '+tpt+' pt';
    document.getElementById('s-pct').textContent = (n?Math.round(rc/n*100):0)+'%';
    document.getElementById('bar-read').style.width = (n?rc/n*100:0)+'%';
    document.getElementById('bar-pt').style.width = (tpt?ept/tpt*100:0)+'%';
  }}
  function playCheer(){{
    if(!VOICES.length) return;
    try{{ new Audio(VOICES[Math.floor(Math.random()*VOICES.length)]).play().catch(function(){{}}); }}catch(e){{}}
  }}
  // 初期化（localStorage を反映）
  rows.forEach(function(tr){{
    var cb=tr.querySelector('input'); cb.checked=isRead(cb.dataset.id);
    cb.addEventListener('change', function(){{
      setRead(cb.dataset.id, cb.checked);
      if(cb.checked) playCheer();
      recalc();
    }});
  }});
  recalc();
  // フィルタ（タグ OR ／ 未読のみ）
  var tagF=new Set(), unreadOnly=false;
  function apply(){{
    rows.forEach(function(tr){{
      var tags=(tr.dataset.tags||'').split(',').filter(Boolean);
      var okT = tagF.size===0 || [...tagF].some(function(t){{return tags.indexOf(t)>=0;}});
      var okR = !unreadOnly || !tr.querySelector('input').checked;
      tr.style.display = (okT&&okR)?'':'none';
    }});
  }}
  document.querySelectorAll('.chip[data-tag]').forEach(function(c){{
    c.addEventListener('click', function(){{
      var t=c.getAttribute('data-tag');
      if(tagF.has(t)){{tagF.delete(t);c.classList.remove('on');}}
      else{{tagF.add(t);c.classList.add('on');}}
      apply();
    }});
  }});
  var ub=document.getElementById('unread-toggle');
  ub.addEventListener('click', function(){{
    unreadOnly=!unreadOnly; ub.classList.toggle('on', unreadOnly); apply();
  }});
}})();
</script>"""

    return (
        '<h1>🎨 AI画像生成 学習トラッカー</h1>'
        '<p class="muted">スタジオ真榊（FANBOX）の記事を読んで AI 画像生成を学ぶ。'
        'チェックで読了＝ポイント獲得、ファランちゃんが応援してくれる。'
        'チェック状態はこのブラウザに保存される（localStorage）。</p>'
        '<div class="goal-banner">🎯 当面のゴール：<b>餅月なこ風のキャラを自力で生成する</b>'
        '<span class="goal-sub">学んだ技法を1枚に注ぎ込もう</span></div>'
        '<section class="tl-summary">'
        '<div class="card"><div class="num" id="s-read">0 / 0</div><div class="lbl">読了</div></div>'
        '<div class="card"><div class="num" id="s-pt">0 / 0 pt</div><div class="lbl">獲得ポイント</div></div>'
        '<div class="card"><div class="num" id="s-pct">0%</div><div class="lbl">進捗</div></div>'
        '</section>'
        '<section class="tl-progress">'
        '<div class="pg-row"><span class="pg-label">読了</span>'
        '<div class="pg-bar"><div class="pg-fill" id="bar-read" style="width:0"></div></div></div>'
        '<div class="pg-row"><span class="pg-label">ポイント</span>'
        '<div class="pg-bar"><div class="pg-fill alt" id="bar-pt" style="width:0"></div></div></div>'
        '</section>'
        '<section class="tl-filters">'
        '<div class="frow"><span class="flabel">表示</span>'
        '<button class="chip" id="unread-toggle">未読のみ</button></div>'
        '<div class="frow"><span class="flabel">タグ</span>' + tag_chips + '</div>'
        '</section>'
        '<div class="tl-board"><table class="tl-table study"><thead><tr>'
        '<th>読了</th><th>公開日</th><th>料金</th><th>タイトル</th><th>pt</th><th>タグ</th>'
        '</tr></thead><tbody>' + "".join(tr) + '</tbody></table></div>'
        + script
    )


def _project_name():
    """表示用プロジェクト名。docs/project-name.txt があれば優先、無ければルートのフォルダ名。"""
    f = os.path.join(DOCS, "project-name.txt")
    if os.path.exists(f):
        return open(f, encoding="utf-8").read().strip()
    return os.path.basename(os.path.dirname(DOCS))


PROJECT_NAME = _project_name()


def _progress(tasks):
    """タスク一覧から進捗サマリ（ポイントはリーフのみ集計）。"""
    child_of = {}
    for t in tasks:
        if t["parent"]:
            child_of.setdefault(t["parent"], []).append(t)
    parent_ids = set(child_of)
    leaves = [t for t in tasks if t["id"] not in parent_ids]
    return {
        "tasks_done": sum(1 for t in tasks if t["status"] == "done"),
        "tasks_total": len(tasks),
        "points_earned": sum(t["points"] for t in leaves if t["status"] == "done"),
        "points_total": sum(t["points"] for t in leaves),
        "doing": sum(1 for t in tasks if t["status"] == "doing"),
    }


def project_status():
    """このプロジェクトの進捗サマリ（status.json 用）。"""
    d = _progress(TASKS)
    d["name"] = PROJECT_NAME
    return d


# 活動量スキャンで無視するディレクトリ / 対象とするソース拡張子
_ACT_SKIP = {".git", "node_modules", "dist", "build", ".next", "__pycache__",
             ".venv", "venv", "HTML", ".cache", "out", "coverage"}
_ACT_EXT = (".md", ".tsv", ".csv", ".txt", ".js", ".jsx", ".ts", ".tsx",
            ".py", ".css", ".html", ".json", ".yml", ".yaml", ".toml")


def project_activity(root, now):
    """プロジェクトの“最終更新”と直近7日の更新ファイル数を、ソースファイルの mtime から測る。
    返り値: (last_datetime or None, recent7_count)。docs/ があれば docs/ 配下を優先で見る。"""
    scan = os.path.join(root, "docs")
    if not os.path.isdir(scan):
        scan = root
    last, recent7 = None, 0
    for dp, dirs, files in os.walk(scan):
        dirs[:] = [d for d in dirs if d not in _ACT_SKIP]
        for fn in files:
            if not fn.lower().endswith(_ACT_EXT):
                continue
            try:
                m = datetime.datetime.fromtimestamp(os.path.getmtime(os.path.join(dp, fn)))
            except OSError:
                continue
            if last is None or m > last:
                last = m
            if (now - m).days < 7:
                recent7 += 1
    return last, recent7


def render_routines():
    """ルーティン（デイリー/曜日タスク）ページの本文。中身は routines.js が今日のぶんを描画。"""
    return (
        '<h1>🔁 ルーティン</h1>'
        '<p class="muted">今日のぶんをチェック。記録は記録係（<code>localhost:4321</code>）経由で '
        '<code>routine-log.jsonl</code> に残ります（記録係が止まっていてもチェックは保存され、'
        '次回まとめて同期）。サイドバーとこのタブに「残り件数」が赤く出ます。</p>'
        '<div id="routine-summary"></div>'
        '<div class="routine-list" id="routine-list"></div>'
        '<div id="routine-week"></div>'
    )


# 全ページに読み込む routines.js の本体（ROUTINES / LOGGER は先頭で連結）。
ROUTINES_JS_BODY = r"""
(function(){
  var WD=['sun','mon','tue','wed','thu','fri','sat'];
  function pad(n){return n<10?'0'+n:''+n;}
  function dstr(d){return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());}
  function todayStr(){return dstr(new Date());}
  function appliesOn(r,ds){var s=(r.schedule||'daily').toLowerCase().trim();
    if(s==='daily')return true;
    var d=new Date(ds+'T00:00:00');
    if(s.indexOf('monthly:')===0){return d.getDate()===parseInt(s.slice(8),10);}
    if(s.indexOf('eom')===0){var n=0;var m=s.match(/^eom-(\d+)$/);if(m)n=parseInt(m[1],10);
      var last=new Date(d.getFullYear(),d.getMonth()+1,0).getDate();return d.getDate()===(last-n);}
    var wd=WD[d.getDay()];
    return s.split(',').map(function(x){return x.trim();}).indexOf(wd)>=0;}
  function lsKey(d){return 'routine-'+d;}
  function getLocal(d){try{return JSON.parse(localStorage.getItem(lsKey(d))||'{"done":[]}');}catch(e){return {done:[]};}}
  function setLocalDone(d,id,done){var s=getLocal(d);var i=s.done.indexOf(id);
    if(done&&i<0)s.done.push(id);if(!done&&i>=0)s.done.splice(i,1);
    try{localStorage.setItem(lsKey(d),JSON.stringify(s));}catch(e){}}
  function queuePush(rec){try{var q=JSON.parse(localStorage.getItem('routine-pending')||'[]');
    q.push(rec);localStorage.setItem('routine-pending',JSON.stringify(q));}catch(e){}}
  function postLog(rec){fetch(LOGGER+'/log',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(rec)}).catch(function(){queuePush(rec);});}
  function flushQueue(){var q;try{q=JSON.parse(localStorage.getItem('routine-pending')||'[]');}catch(e){return;}
    if(!q.length)return;var rest=[],i=0;(function next(){if(i>=q.length){
      try{localStorage.setItem('routine-pending',JSON.stringify(rest));}catch(e){}return;}
      var rec=q[i++];fetch(LOGGER+'/log',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify(rec)}).then(function(){next();}).catch(function(){rest.push(rec);next();});})();}
  // ファビコンの残数バッジ：ビルド時生成の画像にリンク差し替え（canvas不使用＝file://でも確実）
  var _favBase=null;
  function drawFavicon(n){
    if(typeof FAV_BADGE==='undefined' || !FAV_BADGE) return;
    var l=document.querySelector('link[rel="icon"]'); if(!l) return;
    if(_favBase===null){ _favBase=l.getAttribute('href')||''; }
    if(!/favicon\.png$/.test(_favBase)) return;
    var key = n<=0 ? null : (n>9 ? '9plus' : String(n));
    l.href = key ? _favBase.replace(/favicon\.png$/, 'favicon-badge-'+key+'.png') : _favBase;
  }
  var origTitle=null;
  function setTitle(n){if(origTitle===null)origTitle=document.title.replace(/^\(\d+\)\s*/,'');
    document.title=(n>0?('('+n+') '):'')+origTitle;}
  // 当日 from..to の間に done 記録があるか（carryover 用）
  function doneSince(id,fromDs,toDs){var d=new Date(fromDs+'T00:00:00'),e=new Date(toDs+'T00:00:00');
    while(d<=e){if(getLocal(dstr(d)).done.indexOf(id)>=0)return true;d.setDate(d.getDate()+1);}return false;}
  // 今日このルーティンを表示すべきか（使い切り=当日のみ / 繰り越し=完了まで残す）
  function dueInfo(r){var t=todayStr();
    if(!r.carryover){return appliesOn(r,t)?{show:true,due:t,overdue:0}:{show:false};}
    var d=new Date(t+'T00:00:00'),last=null;
    for(var i=0;i<400;i++){var ds=dstr(d);if(appliesOn(r,ds)){last=ds;break;}d.setDate(d.getDate()-1);}
    if(!last)return{show:false};
    if(doneSince(r.id,last,t))return{show:false};
    var od=Math.round((new Date(t+'T00:00:00')-new Date(last+'T00:00:00'))/86400000);
    return{show:true,due:last,overdue:od};}
  function displayList(){var out=[];ROUTINES.forEach(function(r){var info=dueInfo(r);
    if(info.show)out.push({r:r,info:info});});return out;}
  function isDoneNow(o){return !o.r.carryover && getLocal(todayStr()).done.indexOf(o.r.id)>=0;}
  function renderBadge(){var list=displayList();
    var rem=list.filter(function(o){return !isDoneNow(o);}).length;
    var b=document.getElementById('routine-badge');
    if(b){if(rem>0){b.textContent=rem;b.hidden=false;}else{b.hidden=true;}}
    setTitle(rem);drawFavicon(rem);return rem;}
  function loadState(d,cb){fetch(LOGGER+'/state?date='+d).then(function(r){return r.json();})
    .then(function(j){var done=j.done||[];try{localStorage.setItem(lsKey(d),JSON.stringify({done:done}));}catch(e){}
      cb(done);}).catch(function(){cb(getLocal(d).done);});}
  function renderSummary(){var list=displayList();
    var dc=list.filter(isDoneNow).length;
    var el=document.getElementById('routine-summary');if(!el)return;
    el.innerHTML='<div class="rt-sum"><b>'+dc+' / '+list.length+'</b> 今日のぶん　'+
      '<span class="rt-rem">残 '+(list.length-dc)+'</span></div>';}
  function last7(){var out=[],base=new Date();for(var i=6;i>=0;i--){var d=new Date(base);
    d.setDate(base.getDate()-i);out.push(dstr(d));}return out;}
  function renderWeek(){var el=document.getElementById('routine-week');if(!el)return;
    var html='<h2>直近7日</h2><div class="rt-week">';
    last7().forEach(function(ds){var app=ROUTINES.filter(function(r){return appliesOn(r,ds);});
      var done=getLocal(ds).done;var dc=app.filter(function(r){return done.indexOf(r.id)>=0;}).length;
      var pct=app.length?Math.round(dc/app.length*100):0;
      html+='<div class="rt-day"><div class="rt-bar"><div class="rt-fill" style="height:'+pct+'%"></div></div>'+
        '<div class="rt-d">'+ds.slice(5)+'</div><div class="rt-dc">'+dc+'/'+app.length+'</div></div>';});
    html+='</div>';el.innerHTML=html;}
  function renderList(listEl){var d=todayStr();var items=displayList();listEl.innerHTML='';
    items.forEach(function(o){var r=o.r,info=o.info,on=isDoneNow(o);
      var row=document.createElement('label');
      row.className='rt-item'+(on?' done':'')+(info.overdue>0?' overdue':'');
      var od=info.overdue>0?'<span class="rt-od">期限超過 '+info.overdue+'日</span>':'';
      row.innerHTML='<input type="checkbox"'+(on?' checked':'')+'><span class="rt-title"></span>'+od+
        '<span class="rt-pt">'+r.points+'pt</span>';
      row.querySelector('.rt-title').textContent=r.title;
      row.querySelector('input').addEventListener('change',function(){
        var nd=this.checked;setLocalDone(d,r.id,nd);
        postLog({date:d,routine:r.id,done:nd,ts:new Date().toISOString()});
        renderAll();});  // carryover は完了で消えるため全体再描画（再フェッチはしない）
      listEl.appendChild(row);});}
  function renderAll(){renderBadge();
    var listEl=document.getElementById('routine-list');if(listEl)renderList(listEl);
    renderSummary();renderWeek();}
  function init(){flushQueue();loadState(todayStr(),function(){renderAll();});}
  if(document.readyState!=='loading')init();
  else document.addEventListener('DOMContentLoaded',init);
})();
"""


def gen_routines_js(fav_badge=False):
    data = json.dumps([{"id": r["id"], "title": r["title"],
                        "schedule": r["schedule"], "points": r["points"],
                        "carryover": r["carryover"]}
                       for r in ROUTINE_LIST], ensure_ascii=False)
    return ("var ROUTINES=" + data + ";\n"
            "var LOGGER='http://localhost:4321';\n"
            f"var FAV_BADGE={'true' if fav_badge else 'false'};\n" + ROUTINES_JS_BODY)


def _hotness(days):
    """最終更新からの経過日数 → (絵文字, クラス, ラベル)。"""
    if days is None:
        return ("❔", "unknown", "更新不明")
    if days <= 0:
        return ("🔥", "hot", "今日")
    if days == 1:
        return ("🔥", "hot", "昨日")
    if days <= 2:
        return ("🔥", "hot", f"{days}日前")
    if days <= 7:
        return ("🙂", "warm", f"{days}日前")
    if days <= 21:
        return ("😴", "cool", f"{days}日前")
    return ("🧊", "cold", f"{days}日前")


def _collect_projects(now):
    """projects.tsv を読み、各PJの進捗・活動量・リンクを集めて返す。"""
    reg = os.path.join(DOCS, "projects.tsv")
    rows = []
    with open(reg, encoding="utf-8") as f:
        for r in csv.DictReader(f, delimiter="\t"):
            label = (r.get("label") or "").strip()
            path = (r.get("path") or "").strip()
            if not label or not path:
                continue
            tasks = parse_tasks_dir(os.path.join(path, "docs", "tasks"))
            prog = _progress(tasks) if tasks else None
            last, recent7 = project_activity(path, now)
            days = (now - last).days if last else None
            # WBS リンク: projects.tsv の wbs_url を優先、無ければ tasklist.html を自動検出
            wbs_url = (r.get("wbs_url") or "").strip()
            if wbs_url:
                href = (wbs_url if wbs_url.startswith(("file:", "http:", "https:"))
                        else "file:///" + wbs_url.replace("\\", "/"))
            else:
                tl = os.path.join(path, "docs", "HTML", "tasklist.html")
                href = ("file:///" + tl.replace("\\", "/")) if os.path.exists(tl) else None
            rows.append({
                "label": label, "path": path, "prog": prog,
                "last": last, "days": days, "recent7": recent7, "href": href,
            })
    # 最終更新の新しい順（不明は末尾）
    rows.sort(key=lambda x: (x["last"] is not None, x["last"] or datetime.datetime.min),
              reverse=True)
    return rows


def render_portfolio():
    """登録プロジェクトの進捗＋活動量（ホット/コールド）を俯瞰するダッシュボード。"""
    now = datetime.datetime.now()
    rows = _collect_projects(now)
    hot = sum(1 for r in rows if r["days"] is not None and r["days"] <= 7)
    dormant = [r for r in rows if r["days"] is not None and r["days"] > 21]

    def row(r):
        emoji, hcls, hlabel = _hotness(r["days"])
        prog = r["prog"]
        name = (f'<a href="{r["href"]}">{html_mod.escape(r["label"])}</a>'
                if r["href"] else html_mod.escape(r["label"]))
        if prog and prog["tasks_total"]:
            tt, td = prog["tasks_total"], prog["tasks_done"]
            tpct = td / tt * 100
            prog_cell = f'{td}/{tt}（{tpct:.0f}%）'
            pt_cell = f'{prog["points_earned"]}/{prog["points_total"]}'
            doing_cell = str(prog["doing"])
            bar = (f'<div class="pf-track"><div class="pf-fill" style="width:{tpct:.0f}%"></div>'
                   f'<span class="pf-pct">{tpct:.0f}%</span></div>')
        else:
            prog_cell = '<span class="muted">WBS未整備</span>'
            pt_cell = doing_cell = '—'
            bar = '<div class="pf-track"><span class="pf-pct muted">—</span></div>'
        return (
            f'<tr class="pf-tr hot-{hcls}">'
            f'<td class="pf-c-name">{name}</td>'
            f'<td class="pf-c-prog">{prog_cell}</td>'
            f'<td class="pf-c-pt">{pt_cell}</td>'
            f'<td class="pf-c-doing">{doing_cell}</td>'
            f'<td class="pf-c-hot hot-{hcls}">{emoji} {html_mod.escape(hlabel)}</td>'
            f'<td class="pf-c-recent">{r["recent7"]}</td>'
            f'<td class="pf-c-bar">{bar}</td>'
            f'</tr>')

    alert = ""
    if dormant:
        items = "".join(
            f'<li>{html_mod.escape(r["label"])} '
            f'<span class="muted">— 最終更新 {_hotness(r["days"])[2]}</span></li>'
            for r in dormant)
        alert = (
            '<section class="pf-alert"><h2>🧊 しばらく動いていない</h2>'
            '<p class="muted">21日以上更新なし。本当にこのままでよいか確認したいプロジェクト。</p>'
            f'<ul>{items}</ul></section>')

    return (
        '<h1>📊 ポートフォリオ（プロジェクト・ダッシュボード）</h1>'
        '<p class="muted">登録プロジェクト（<code>docs/projects.tsv</code>）の進捗と活動量を俯瞰。'
        'ビルド時に各PJのファイルを直接読むので、各PJを再ビルドしなくても最新。'
        '🔥ホット / 🙂ふつう / 😴停滞ぎみ / 🧊コールド（最終更新が新しい順）。</p>'
        '<section class="tl-summary">'
        f'<div class="card"><div class="num">{len(rows)}</div><div class="lbl">登録PJ</div></div>'
        f'<div class="card"><div class="num">{hot}</div><div class="lbl">ホット（7日以内）</div></div>'
        f'<div class="card"><div class="num">{len(dormant)}</div><div class="lbl">要確認（21日超）</div></div>'
        '</section>'
        + alert +
        '<div class="tl-board"><table class="tl-table pf-table"><thead><tr>'
        '<th>プロジェクト</th><th>進捗</th><th>pt</th><th>着手中</th>'
        '<th>最終更新</th><th>直近7日</th><th>進捗バー</th>'
        '</tr></thead><tbody>' + "".join(row(r) for r in rows) + '</tbody></table></div>'
    )


def _project_keys():
    """projects.tsv から (key, label) の一覧（key があるものだけ）。"""
    reg = os.path.join(DOCS, "projects.tsv")
    out = []
    if os.path.exists(reg):
        with open(reg, encoding="utf-8") as f:
            for r in csv.DictReader(f, delimiter="\t"):
                k, l = (r.get("key") or "").strip(), (r.get("label") or "").strip()
                if k:
                    out.append((k, l))
    return out


def render_knowledge():
    """技術メモ（TIP）× プロジェクトのマトリクスで、横展開を俯瞰するページ。"""
    projs = _project_keys()
    total = len(TIPS)
    promote = sum(1 for t in TIPS
                  if len(set(t["applies_to"]) | ({t["origin"]} if t["origin"] else set())) >= 3
                  and t["status"] != "promoted")
    promoted = sum(1 for t in TIPS if t["status"] == "promoted")

    def cell(t, key):
        if key == t["origin"]:
            return '<td class="km-cell km-origin" title="由来">◎</td>'
        if key in t["applies_to"]:
            return '<td class="km-cell km-use" title="適用">●</td>'
        return '<td class="km-cell km-none">·</td>'

    rows = []
    for t in TIPS:
        uses = len(set(t["applies_to"]) | ({t["origin"]} if t["origin"] else set()))
        rule3 = uses >= 3 and t["status"] != "promoted"
        st = ('<span class="km-st promoted">昇格済</span>' if t["status"] == "promoted"
              else '<span class="km-st captured">捕捉</span>')
        badge = '<span class="km-r3">昇格候補</span>' if rule3 else ""
        rows.append(
            f'<tr>'
            f'<td class="km-name"><a href="{t["out"]}">{html_mod.escape(t["id"])}</a> '
            f'{html_mod.escape(t["title"])}{badge}</td>'
            f'<td class="km-tags">{_tag_chips(t["tags"])}</td>'
            f'<td class="km-status">{st}</td>'
            f'<td class="km-uses">{uses}</td>'
            + "".join(cell(t, k) for k, _ in projs) + '</tr>')

    heads = "".join(
        f'<th class="km-ph" title="{html_mod.escape(l)}">{html_mod.escape(k)}</th>'
        for k, l in projs)
    legend = ("<p class=\"muted\">◎ 由来（発生元）／● 適用／· 未適用。"
              "「使用数」が3以上で <b>昇格候補</b>（＝共有資産へ格上げの目安：3の法則）。</p>")
    if not TIPS:
        body = ('<p>まだ技術メモがありません。'
                '<code>docs/knowledge/TIP-###.md</code>（テンプレ: '
                '<code>docs/templates/tip.md</code>）を追加してください。</p>')
    else:
        body = (
            '<section class="tl-summary">'
            f'<div class="card"><div class="num">{total}</div><div class="lbl">技術メモ</div></div>'
            f'<div class="card"><div class="num">{promote}</div><div class="lbl">昇格候補（3の法則）</div></div>'
            f'<div class="card"><div class="num">{promoted}</div><div class="lbl">昇格済</div></div>'
            '</section>' + legend +
            '<div class="tl-board"><table class="tl-table km-table"><thead><tr>'
            '<th>技術メモ</th><th>タグ</th><th>状態</th><th>使用数</th>'
            + heads + '</tr></thead><tbody>' + "".join(rows) + '</tbody></table></div>'
            '<p class="muted">列＝プロジェクト（キー）。フルネームは '
            '<a href="portfolio.html">📊 ポートフォリオ</a> を参照。</p>')
    return '<h1>🧠 技術ナレッジ（横展開マトリクス）</h1>' + body


def cr_stepper(cr):
    """改修案件のパイプライン（工程ステッパー）。今どこ・何が済んだかを表示。"""
    phases = CR_SIZE_PHASES.get(cr["size"], CR_SIZE_PHASES["M"])
    done_all = cr["status"] == "done"
    ci = phases.index(cr["status"]) if cr["status"] in phases else -1
    parts = []
    for i, ph in enumerate(phases):
        if done_all or (ci >= 0 and i < ci):
            cls, mark = "done", "✅"
        elif i == ci:
            cls, mark = "cur", "●"
        else:
            cls, mark = "pend", "⬜"
        parts.append(f'<span class="cr-step {cls}">{mark} {CR_PHASES[ph]}</span>')
    tail = ('<span class="cr-step done">✅ 完了</span>' if done_all
            else '<span class="cr-step pend">🏁 完了</span>')
    return ('<div class="cr-pipe">'
            + '<span class="cr-arw">→</span>'.join(parts)
            + '<span class="cr-arw">→</span>' + tail + '</div>')


def render_cr_board():
    """改修案件（CR）一覧＝案件ボード。各案件の工程パイプラインと現在地を俯瞰。"""
    active = [c for c in CRS if c["status"] != "done"]
    done = [c for c in CRS if c["status"] == "done"]
    rows = []
    for c in sorted(CRS, key=lambda x: (x["status"] == "done", x["id"])):
        cur = CR_PHASES.get(c["status"], c["status"])
        rows.append(
            f'<tr class="cr-row">'
            f'<td class="cr-c-id"><a href="{c["out"]}">{html_mod.escape(c["id"])}</a></td>'
            f'<td class="cr-c-title"><a href="{c["out"]}">{html_mod.escape(c["title"])}</a></td>'
            f'<td class="cr-c-size">{html_mod.escape(c["size"])}</td>'
            f'<td class="cr-c-cur">{html_mod.escape(cur)}</td>'
            f'<td class="cr-c-pipe">{cr_stepper(c)}</td></tr>')
    if not CRS:
        body = ('<p>まだ改修案件がありません。'
                '<code>docs/changes/CR-###.md</code>（テンプレ: '
                '<code>docs/templates/change-request.md</code>）を追加、'
                'または「これこうしたい」を <code>change-request</code> スキルで起票してください。</p>')
    else:
        body = (
            '<section class="tl-summary">'
            f'<div class="card"><div class="num">{len(CRS)}</div><div class="lbl">改修案件</div></div>'
            f'<div class="card"><div class="num">{len(active)}</div><div class="lbl">進行中</div></div>'
            f'<div class="card"><div class="num">{len(done)}</div><div class="lbl">完了</div></div>'
            '</section>'
            '<p class="muted">各フェーズは 起草→(RRQ)人間レビュー→(OK)RVW記録→次へ、で進む。'
            '✅済 / ●いまここ / ⬜未着手。</p>'
            '<div class="tl-board"><table class="tl-table cr-table"><thead><tr>'
            '<th>ID</th><th>改修案件（狙い）</th><th>規模</th><th>現在</th><th>工程パイプライン</th>'
            '</tr></thead><tbody>' + "".join(rows) + '</tbody></table></div>')
    return '<h1>🛠 改修案件（Change Requests）</h1>' + body


def cr_page(text, cr):
    """改修案件の個別ページ: H1 直下にパイプライン（今どこ）を差し込む。"""
    body_html = style_checkboxes(md_to_html(split_frontmatter(text)[1]))
    panel = (f'<aside class="cr-detail"><div class="cr-detail-lbl">工程（今どこ）</div>'
             f'{cr_stepper(cr)}</aside>')
    pos = body_html.find("</h1>")
    if pos != -1:
        cut = pos + len("</h1>")
        return body_html[:cut] + "\n" + panel + body_html[cut:]
    return panel + body_html


def task_page(text, t):
    """個別タスクページ: H1 直下にタスクカード（ポイント・期間・経過バー）を差し込む。"""
    meta, body = split_frontmatter(text)
    body_html = style_checkboxes(md_to_html(body))

    badges = (_prio_badge(t["priority"]) + _status_badge(t["status"]) +
              (f'<span class="badge size">サイズ {html_mod.escape(t["size"])}</span>'
               if t["size"] else ""))
    sched = "—"
    if t["start"] and t["due"]:
        sched = f'{t["start"].isoformat()} 〜 {t["due"].isoformat()}'
    rtot, rear, is_par = _leaf_rollup(t, TASKS)
    if is_par:
        pt_disp = (f'<span class="pt roll">Σ{rtot}</span>'
                   f'（子リーフ合計 / 完了 {rear} pt）')
    else:
        pt_disp = (f'<span class="pt">{t["points"]}</span>'
                   f'（{html_mod.escape(t["priority"] or "—")} × {html_mod.escape(t["size"] or "—")}）')
    dur = _fmt_duration(t["started_at"], t["done_at"])
    rows = [
        ("ポイント", pt_disp),
        ("期間（予定）", html_mod.escape(sched)),
        ("着手日時", html_mod.escape(_fmt_dt(t["started_at"]))),
        ("完了日時", html_mod.escape(_fmt_dt(t["done_at"]))),
    ]
    if dur:
        rows.append(("所要時間", f'<strong>{html_mod.escape(dur)}</strong>'))
    rows += [
        ("タグ", _tag_chips(t["tags"]) or "—"),
        ("親", _id_link(t["parent"], "tasks") or "—"),
        ("依存", ", ".join(_id_link(d, "tasks") for d in t["depends_on"]) or "—"),
    ]
    # このタスクに紐づくレビュー依頼（RRQ）・関連成果物へのリンク
    rrqs = [r for r in REVIEWS if r["related_task"] == t["id"]]
    if rrqs:
        links = "<br>".join(
            f'{_id_link(r["id"], "tasks")} {html_mod.escape(r["title"])}'
            f'<span class="rrq-st st-{("done" if r["status"]=="done" else "doing")}">'
            f'{html_mod.escape(r["status"] or "open")}</span>'
            for r in rrqs
        )
        rows.append(("レビュー依頼", links))
    refs = [_id_link(x, "tasks") for x in (t["satisfies"] + t["implements"])] \
        if (t.get("satisfies") or t.get("implements")) else []
    if refs:
        rows.append(("関連成果物", ", ".join(refs)))
    grid = "".join(
        f'<div class="meta-row"><dt>{k}</dt><dd>{v}</dd></div>' for k, v in rows
    )
    elapsed = ""
    script = ""
    if t["status"] == "doing" and t["started_at"]:
        elapsed = ('<div class="task-elapsed"><div class="te-label" id="te-label">'
                   '着手からの経過</div><div class="te-bar"><div class="te-fill" '
                   'id="te-fill"></div></div></div>')
        script = f"""<script>
(function(){{
  var sd=new Date("{t['started_at'].isoformat()}T00:00:00");
  var due={('new Date("'+t['due'].isoformat()+'T00:00:00")') if t['due'] else 'null'};
  var today=new Date(); today.setHours(0,0,0,0);
  var days=Math.round((today-sd)/86400000);
  var lbl=document.getElementById('te-label');
  lbl.textContent='着手から '+days+' 日経過';
  if(due){{
    var span=Math.max(Math.round((due-sd)/86400000),1);
    var p=Math.min(Math.max(days/span*100,0),100);
    document.getElementById('te-fill').style.width=p.toFixed(1)+'%';
    if(days>span) lbl.textContent+='（予定 '+span+' 日を超過）';
  }} else {{
    document.getElementById('te-fill').style.width='100%';
  }}
}})();
</script>"""
    card = (f'<details class="meta-card task-card">'
            f'<summary><div class="meta-badges">{badges}</div>'
            f'<span class="meta-more">詳細 ▾</span></summary>'
            f'<dl class="meta-grid">{grid}</dl></details>{elapsed}')

    pos = body_html.find("</h1>")
    if pos != -1:
        cut = pos + len("</h1>")
        body_html = body_html[:cut] + "\n" + card + body_html[cut:]
    else:
        body_html = card + body_html
    return body_html + script


# =========================================================================
#  トレーサビリティ・グラフ（CR-002 / SCR-001・FNC-003・DAT-002）
#  成果物の frontmatter リンクからノード＋エッジを生成し、Cytoscape で描画。
# =========================================================================

# ノード種別（IDプレフィックス）→ (表示名, 色)
GRAPH_TYPES = {
    "CR":  ("改修案件",   "#6f42c1"),
    "WSH": ("願い",       "#a371f7"),
    "REQ": ("要件",       "#2da44e"),
    "ADR": ("決定",       "#bf3989"),
    "SCR": ("画面",       "#0f766e"),
    "FNC": ("機能",       "#0969da"),
    "DAT": ("データ",     "#bf8700"),
    "FLW": ("フロー",     "#e36209"),
    "TSK": ("タスク",     "#cf222e"),
    "TST": ("試験",       "#7c3aed"),
    "RRQ": ("レビュー依頼", "#9a3412"),
    "RVW": ("レビュー記録", "#6e7781"),
    "TIP": ("ナレッジ",   "#1f883d"),
}

# 設計レンズで表示する種別
_DESIGN_LENS = ("REQ", "SCR", "FNC", "DAT")

# 列（＝種類）の左→右の並び順。同じ種類は同じ縦列に積む。
TYPE_ORDER = ["CR", "WSH", "REQ", "ADR", "SCR", "FNC", "DAT", "FLW",
              "TSK", "TST", "RRQ", "RVW", "TIP"]

# frontmatter のリンク項目 → エッジ方向。
#   "up"   : 対象(M) が上流 → エッジ (M → 当ノード)
#   "down" : 当ノード が上流 → エッジ (当ノード → M)
EDGE_FIELDS = {
    "satisfies": "up", "realizes": "up", "implements": "up", "verifies": "up",
    "depends_on": "up", "parent": "up", "target": "up", "related_task": "up",
    "realized_by": "down", "uses": "down", "relates_to": "down",
}

_GID_RE = re.compile(r"[A-Z]{2,4}-\d+")


def _iter_md(subdir):
    p = os.path.join(DOCS, subdir)
    if not os.path.isdir(p):
        return
    for fn in sorted(f for f in os.listdir(p) if f.endswith(".md")):
        yield os.path.join(p, fn)


def collect_graph():
    """全成果物の frontmatter から (nodes, edges) を生成。"""
    nodes = {}
    edge_set = set()
    dirs = ("requirements", "decisions", "design", "tasks",
            "tests", "reviews", "changes", "knowledge")

    def url_for(nid):
        pre = nid.split("-")[0]
        if pre == "WSH":
            return "vision.html"
        if pre == "CR":
            return f"changes/{nid}.html"
        if pre == "TIP":
            return f"knowledge/{nid}.html"
        d = ID_DIR.get(pre)
        return f"{d}/{nid}.html" if d else ""

    def add_node(nid, label):
        pre = nid.split("-")[0]
        if pre not in GRAPH_TYPES:
            return
        if nid not in nodes:
            tl, color = GRAPH_TYPES[pre]
            nodes[nid] = {"id": nid, "title": label or nid, "type": pre,
                          "typeLabel": tl, "color": color, "url": url_for(nid)}

    def add_edge(s, d):
        if s and d and s != d:
            edge_set.add((s, d))

    # 1st pass: ノード
    metas = []
    for sub in dirs:
        for path in _iter_md(sub):
            text = open(path, encoding="utf-8").read()
            meta, _ = split_frontmatter(text)
            d = dict(meta or [])
            nid = d.get("id") or os.path.basename(path)[:-3]
            add_node(nid, d.get("title") or title_of(text, nid))
            metas.append((nid, d))

    # 2nd pass: エッジ
    for nid, d in metas:
        for field, direction in EDGE_FIELDS.items():
            if field in d:
                for m in _GID_RE.findall(d[field]):
                    add_edge(m, nid) if direction == "up" else add_edge(nid, m)
        # CR → ルートタスク（tags に CR-### を含み parent 空）
        if nid.startswith("TSK-") and not d.get("parent", "").strip():
            for cr in re.findall(r"CR-\d+", d.get("tags", "")):
                add_edge(cr, nid)

    # 願い（vision.md は複数 WSH を含む）
    vpath = os.path.join(DOCS, "vision.md")
    if os.path.exists(vpath):
        vtext = open(vpath, encoding="utf-8").read()
        for m in re.finditer(r"##\s+(WSH-\d+):\s*(.+)", vtext):
            add_node(m.group(1), m.group(2).strip())
        for block in re.split(r"\n##\s+", vtext):
            wm = re.match(r"(WSH-\d+)", block)
            if not wm:
                continue
            wsh = wm.group(1)
            rm = re.search(r"ここから生まれた要件[^\n]*", block)
            if rm:
                for req in re.findall(r"REQ-\d+", rm.group(0)):
                    add_edge(wsh, req)
            cm = re.search(r"由来案件[^\n]*", block)
            if cm:
                for cr in re.findall(r"CR-\d+", cm.group(0)):
                    add_edge(cr, wsh)

    edges = [(s, d) for (s, d) in edge_set if s in nodes and d in nodes]
    return list(nodes.values()), edges


GRAPH_JS = r"""
(function(){
  if(window.cytoscape&&window.cytoscapeDagre){try{cytoscape.use(cytoscapeDagre);}catch(e){}}
  var DESIGN=new Set(['REQ','SCR','FNC','DAT']);
  var LAYOUT={name:'preset',fit:true,padding:30};
  var cy=cytoscape({
    container:document.getElementById('cy'),
    elements:window.GRAPH_DATA.elements,
    wheelSensitivity:0.2,
    style:[
      {selector:'node',style:{'shape':'round-rectangle','background-color':'data(color)','label':'data(id)','width':'label','height':'label','padding':'7px','font-size':10,'font-weight':600,'color':'#ffffff','text-valign':'center','text-halign':'center','text-outline-width':1.2,'text-outline-color':'data(color)','border-width':1,'border-color':'rgba(27,31,36,0.18)','min-zoomed-font-size':5}},
      {selector:'edge',style:{'width':1.1,'line-color':'#ccd1d6','target-arrow-color':'#ccd1d6','target-arrow-shape':'triangle','arrow-scale':0.7,'curve-style':'bezier'}},
      {selector:'.faded',style:{'opacity':0.10}},
      {selector:'node.hl',style:{'border-width':2,'border-color':'#1f2328'}},
      {selector:'edge.hl',style:{'line-color':'#57606a','target-arrow-color':'#57606a','width':2}}
    ],
    layout:LAYOUT
  });
  var info=document.getElementById('cy-info'),sel=null;
  function clear(){sel=null;cy.elements().removeClass('faded hl');info.hidden=true;}
  function showInfo(n){var d=n.data();info.innerHTML='<b>'+d.id+'</b> <span class="ci-type">'+d.typeLabel+'</span><div class="ci-title">'+(d.title||'')+'</div>'+(d.url?'<a href="'+d.url+'">開く →</a>':'');info.hidden=false;}
  cy.on('tap','node',function(e){var n=e.target;if(sel===n.id()){clear();return;}sel=n.id();var nb=n.closedNeighborhood();cy.elements().addClass('faded');nb.removeClass('faded');nb.addClass('hl');showInfo(n);});
  cy.on('tap',function(e){if(e.target===cy){clear();}});
  function applyLens(lens){
    clear();
    if(lens==='design'){
      cy.batch(function(){
        cy.nodes().forEach(function(n){n.style('display',DESIGN.has(n.data('type'))?'element':'none');});
        cy.edges().forEach(function(ed){var s=cy.getElementById(ed.data('source')),t=cy.getElementById(ed.data('target'));ed.style('display',(DESIGN.has(s.data('type'))&&DESIGN.has(t.data('type')))?'element':'none');});
      });
    }else{cy.elements().style('display','element');}
    cy.layout(LAYOUT).run();cy.fit(undefined,30);
  }
  document.querySelectorAll('.lens-toggle button').forEach(function(b){b.onclick=function(){document.querySelectorAll('.lens-toggle button').forEach(function(x){x.classList.remove('active');});b.classList.add('active');applyLens(b.dataset.lens);};});
  cy.ready(function(){cy.fit(undefined,30);});
})();
"""


def render_graph():
    nodes, edges = collect_graph()
    # 種類ごとに列を固定（x=種類の並び順・y=同種内の順）。左→右に流す。
    order = {t: i for i, t in enumerate(TYPE_ORDER)}
    bytype = {}
    for n in nodes:
        bytype.setdefault(n["type"], []).append(n)

    def _numkey(nid):
        m = re.search(r"(\d+)$", nid)
        return int(m.group(1)) if m else 0

    COL_W, ROW_H = 185, 32
    pos = {}
    for t, ns in bytype.items():
        ns.sort(key=lambda n: _numkey(n["id"]))
        col = order.get(t, len(TYPE_ORDER))
        k = len(ns)
        for i, n in enumerate(ns):
            pos[n["id"]] = {"x": col * COL_W, "y": (i - (k - 1) / 2) * ROW_H}
    elements = [{"data": n, "position": pos[n["id"]]} for n in nodes]
    for i, (s, d) in enumerate(edges):
        elements.append({"data": {"id": f"e{i}", "source": s, "target": d}})
    data_json = json.dumps({"elements": elements}, ensure_ascii=False)
    present = [p for p in GRAPH_TYPES if any(n["type"] == p for n in nodes)]
    legend = "".join(
        f'<span class="lg"><i style="background:{GRAPH_TYPES[p][1]}"></i>'
        f'{GRAPH_TYPES[p][0]}</span>' for p in present)
    return f"""<h1>🕸 トレーサビリティ・グラフ</h1>
<p class="lead">成果物のつながりを対話的に一望します。ノードをクリックすると連結ノードだけがハイライトされ、
背景クリックで解除。ノードの「開く」からそのページへ移動できます。
（{len(nodes)} ノード / {len(edges)} エッジ・自己完結：外部CDN不要）</p>
<div class="graph-toolbar">
  <div class="lens-toggle">
    <button data-lens="all" class="active">① 全体トレース</button>
    <button data-lens="design">② 設計レンズ（要件→画面/機能/データ）</button>
  </div>
</div>
<div class="graph-legend">{legend}</div>
<div class="graph-wrap">
  <div id="cy"></div>
  <div id="cy-info" hidden></div>
  <div class="graph-hint">クリック=連結ハイライト ／ 背景=解除 ／ ホイール=拡大縮小 ／ ドラッグ=移動</div>
</div>
<script>window.GRAPH_DATA={data_json};</script>
<script src="vendor/dagre.min.js"></script>
<script src="vendor/cytoscape.min.js"></script>
<script src="vendor/cytoscape-dagre.min.js"></script>
<script>{GRAPH_JS}</script>"""


# =========================================================================
#  作業ボード（CR-004 / SCR-002・FNC-004）: 横断「いま着手できる」タスク
#  他プロジェクトは読み取りのみ（parse_tasks_dir を再利用）。
# =========================================================================

_PJ_COLORS = ["#0969da", "#1f883d", "#8250df", "#bf3989", "#e36209",
              "#0f766e", "#b3477e", "#9a6700"]


def _incomplete_with_ancestors(tasks):
    """未完了タスク＋その祖先（親）だけを残す（ツリーの文脈を保つ）。"""
    by_id = {t["id"]: t for t in tasks}
    keep = set()
    for t in tasks:
        if t["status"] != "done":
            keep.add(t["id"])
            cur, seen = t, set()
            while cur["parent"] in by_id and cur["parent"] not in seen:
                seen.add(cur["parent"])
                keep.add(cur["parent"])
                cur = by_id[cur["parent"]]
    return [t for t in tasks if t["id"] in keep]


def _board_axis(tl_start, tl_days, DAY_W):
    axis_cells, grid_cells = [], []
    for i in range(tl_days):
        d = tl_start + datetime.timedelta(days=i)
        hol = _holiday_name(d)
        cls = " sun" if (hol or d.weekday() == 6) else (" sat" if d.weekday() == 5 else "")
        lbl = f'<b>{d.month}/{d.day}</b>' if (d.day == 1 or i == 0) else f'{d.day}'
        tip = f' title="{html_mod.escape(hol)}"' if hol else ""
        axis_cells.append(f'<span class="acell{cls}" style="width:{DAY_W}px"{tip}>{lbl}</span>')
        grid_cells.append(f'<span class="dcell{cls}" style="width:{DAY_W}px"{tip}></span>')
    gw = tl_days * DAY_W
    return (f'<div class="axis" style="width:{gw}px">{"".join(axis_cells)}</div>',
            f'<div class="dgrid">{"".join(grid_cells)}</div>', gw)


def _board_rows(tasks, tl_start, DAY_W, gw, day_grid):
    """WBS＋ガント行（tasklist と同じ体裁）。t['out'] にリンク先を持たせておく。"""
    def px(d):
        return (d - tl_start).days * DAY_W
    child_of = {}
    for t in tasks:
        if t["parent"]:
            child_of.setdefault(t["parent"], []).append(t)
    parent_ids = set(child_of)

    def leaves(tid):
        out = []
        for c in child_of.get(tid, []):
            (out.extend(leaves(c["id"])) if c["id"] in parent_ids else out.append(c))
        return out

    rows = []
    for t, depth in _wbs_order(tasks):
        plan = ""
        if t["start"] and t["due"]:
            pw = max((t["due"] - t["start"]).days + 1, 1) * DAY_W
            dlabel = f'{t["due"].month}/{t["due"].day}' if pw > 46 else ""
            plan = (f'<div class="gbar plan" style="left:{px(t["start"])}px;width:{pw}px" '
                    f'title="予定 {t["start"].isoformat()}〜{t["due"].isoformat()}">'
                    f'<span class="glabel">{dlabel}</span></div>')
        actual = ""
        if t["started_at"] and t["done_at"]:
            asd, aed = _as_date(t["started_at"]), _as_date(t["done_at"])
            aw = max((aed - asd).days + 1, 1) * DAY_W
            actual = (f'<div class="gbar actual st-{t["status"]}" '
                      f'style="left:{px(asd)}px;width:{aw}px" '
                      f'title="実績 {_fmt_dt(t["started_at"])}〜{_fmt_dt(t["done_at"])}"></div>')
        track = f'<div class="track" style="width:{gw}px">{day_grid}{plan}{actual}</div>'
        indent = f'style="padding-left:{12 + depth * 20}px"'
        tree = ('<span class="tw">└ </span>' if depth else "")
        sched = f'{t["start"].month}/{t["start"].day}' if t["start"] else "—"
        data_started = t["started_at"].isoformat() if t["started_at"] else ""
        kids = child_of.get(t["id"], [])
        prog = ""
        if kids:
            kdone = sum(1 for c in kids if c["status"] == "done")
            prog = (f'<div class="rowprog" title="子タスク {kdone}/{len(kids)} 完了">'
                    f'<div class="rowprog-fill" style="width:{kdone / len(kids) * 100:.0f}%"></div>'
                    f'<span class="rowprog-num">{kdone}/{len(kids)}</span></div>')
        is_parent = bool(kids)
        rcls = "task-row" + (" is-parent" if is_parent else "") + (" is-child" if depth else "")
        caret = (f'<span class="wbs-caret" data-toggle="{html_mod.escape(t["id"])}" '
                 f'title="子タスクの開閉">▾</span>' if is_parent
                 else '<span class="wbs-caret nochild"></span>')
        if is_parent:
            lv = leaves(t["id"])
            ptcell = (f'<span class="pt roll" title="子リーフ合計">'
                      f'Σ{sum(x["points"] for x in lv)}</span>')
        else:
            ptcell = f'<span class="pt">{t["points"]}</span>'
        rows.append(
            f'<tr class="{rcls}" data-status="{t["status"]}" data-depth="{depth}" '
            f'data-id="{html_mod.escape(t["id"])}" data-parent="{html_mod.escape(t["parent"])}" '
            f'data-started="{data_started}">'
            f'<td class="c-id"><a href="{t["out"]}">{html_mod.escape(t["id"])}</a></td>'
            f'<td class="c-title" {indent}>{caret}{tree}'
            f'<a href="{t["out"]}">{html_mod.escape(t["title"])}</a>{prog}</td>'
            f'<td class="c-prio">{_prio_badge(t["priority"])}</td>'
            f'<td class="c-size">{html_mod.escape(t["size"])}</td>'
            f'<td class="c-pt">{ptcell}</td>'
            f'<td class="c-status">{_status_badge(t["status"])}</td>'
            f'<td class="c-tags">{_tag_chips(t["tags"])}</td>'
            f'<td class="c-sched">{sched}</td>'
            f'<td class="c-gantt">{track}</td></tr>')
    return "".join(rows)


def _board_script(tl_start, DAY_W, gw):
    return f"""<script>
(function(){{
  var TL_START=new Date("{tl_start.isoformat()}T00:00:00"),DAYW={DAY_W},GW={gw},DAY=86400000;
  var now=new Date(),tx=Math.round((now-TL_START)/DAY*DAYW);
  if(tx>=0&&tx<=GW){{document.querySelectorAll('.track').forEach(function(tr){{
    var l=document.createElement('div');l.className='today-line';l.style.left=tx+'px';tr.appendChild(l);}});}}
  document.querySelectorAll('tr[data-status="doing"]').forEach(function(row){{
    var s=row.getAttribute('data-started');if(!s)return;
    var sd=new Date(s+"T00:00:00"),left=Math.round((sd-TL_START)/DAY*DAYW),
        w=Math.max(Math.round((now-sd)/DAY*DAYW),DAYW),tr=row.querySelector('.track');if(!tr)return;
    var b=document.createElement('div');b.className='gbar actual st-doing';
    b.style.left=left+'px';b.style.width=w+'px';tr.appendChild(b);}});
  var collapsed=new Set();
  function apply(){{document.querySelectorAll('tr.task-row').forEach(function(r){{
    var cur=r.getAttribute('data-parent'),hide=false;
    while(cur){{if(collapsed.has(cur)){{hide=true;break;}}
      var pr=document.querySelector('tr[data-id="'+cur+'"]');cur=pr?pr.getAttribute('data-parent'):null;}}
    r.style.display=hide?'none':'';}});}}
  document.querySelectorAll('.wbs-caret[data-toggle]').forEach(function(c){{
    c.addEventListener('click',function(e){{e.preventDefault();e.stopPropagation();
      var id=c.getAttribute('data-toggle');
      if(collapsed.has(id)){{collapsed.delete(id);c.classList.remove('collapsed');}}
      else{{collapsed.add(id);c.classList.add('collapsed');}}apply();}});}});
  var cbtn=document.getElementById('board-compact');
  if(cbtn){{cbtn.addEventListener('click',function(){{
    var on=cbtn.classList.toggle('on');
    document.querySelectorAll('.tl-board').forEach(function(b){{b.classList.toggle('compact',on);}});
  }});}}
}})();
</script>"""


def render_board():
    """全PJの未完了タスクを、プロジェクトごとに WBS＋ガントで縦に並べる。"""
    reg = os.path.join(DOCS, "projects.tsv")
    if not os.path.exists(reg):
        return "<h1>🎯 作業ボード</h1><p>projects.tsv がありません。</p>"
    base_root = os.path.abspath(os.path.dirname(DOCS))
    today = datetime.date.today()
    projects, all_dates, ci = [], [], 0
    with open(reg, encoding="utf-8") as f:
        for r in csv.DictReader(f, delimiter="\t"):
            label = (r.get("label") or "").strip()
            path = (r.get("path") or "").strip()
            if not label or not path:
                continue
            tasks = parse_tasks_dir(os.path.join(path, "docs", "tasks"))
            if not tasks:
                continue
            is_base = os.path.abspath(path) == base_root
            for t in tasks:
                if is_base:
                    t["out"] = f'tasks/{t["name"]}.html'
                else:
                    p = os.path.join(path, "docs", "HTML", "tasks", f'{t["name"]}.html')
                    t["out"] = "file:///" + p.replace("\\", "/")
            kept = _incomplete_with_ancestors(tasks)
            if not kept:
                continue
            projects.append({"label": label, "color": _PJ_COLORS[ci % len(_PJ_COLORS)],
                             "tasks": kept})
            ci += 1
            all_dates += [d for t in kept for d in (t["start"], t["due"]) if d]

    if not projects:
        return ('<h1>🎯 作業ボード（いま着手できる）</h1>'
                '<p class="muted">未完了タスクはありません 🎉</p>')

    tl_start = (min(all_dates) if all_dates else today) - datetime.timedelta(days=2)
    tl_end = ((max(all_dates) if all_dates else today + datetime.timedelta(days=12))
              + datetime.timedelta(days=2))
    tl_days = max((tl_end - tl_start).days, 1)
    DAY_W = 22
    axis, day_grid, gw = _board_axis(tl_start, tl_days, DAY_W)

    total = sum(sum(1 for t in p["tasks"] if t["status"] != "done") for p in projects)
    sections = ""
    for p in projects:
        n = sum(1 for t in p["tasks"] if t["status"] != "done")
        rows = _board_rows(p["tasks"], tl_start, DAY_W, gw, day_grid)
        sections += (
            f'<details class="brd-pj" open style="--pjc:{p["color"]}">'
            f'<summary class="brd-pjhead"><span class="brd-pjdot"></span>'
            f'{html_mod.escape(p["label"])}<span class="brd-pjn">未完了 {n}</span></summary>'
            f'<div class="tl-board compact"><table class="tl-table"><thead><tr>'
            f'<th>ID</th><th>タスク</th><th>優先</th><th>サイズ</th><th>pt</th>'
            f'<th>状態</th><th>タグ</th><th>着手予定</th>'
            f'<th class="th-gantt"><span class="ghead">ガント（1日=1マス）</span>{axis}</th>'
            f'</tr></thead><tbody>{rows}</tbody></table></div></details>')

    return (
        '<h1>🎯 作業ボード（いま着手できる）</h1>'
        f'<p class="lead">全プロジェクトの<b>未完了タスク</b>を、プロジェクトごとに WBS＋ガントで表示'
        f'（他PJは読み取りのみ）。未完了 <b>{total}</b> 件 / {len(projects)} プロジェクト。'
        ' クリックで各タスクへ、親の ▾ で子を開閉できます。</p>'
        '<div class="brd-toolbar">'
        '<button class="chip on" id="board-compact">▤ コンパクト</button>'
        '<span class="brd-tiptext">プロジェクト見出しをクリックで折りたたみ</span></div>'
        + sections + _board_script(tl_start, DAY_W, gw))


# =========================================================================
#  レビュー返信パネル（CR-007 / REQ-011）: RRQ の観点をチェック→返信をコピー
# =========================================================================

REPLY_PANEL_JS = r"""<script>
(function(){
  var panel=document.querySelector('.reply-panel'); if(!panel) return;
  var rrq=panel.getAttribute('data-rrq');
  var rows=panel.querySelectorAll('.rp-row');
  var out=document.getElementById('rp-out');
  function build(){
    var parts=[];
    rows.forEach(function(r){
      var n=r.getAttribute('data-n');
      var sel=r.querySelector('input[type=radio]:checked').value;
      var cm=r.querySelector('.rp-cm').value.trim();
      parts.push(n+sel+(cm?'（'+cm+'）':''));
    });
    out.value=rrq+' '+parts.join(' ');
  }
  panel.addEventListener('input',build);
  panel.addEventListener('change',build);
  document.getElementById('rp-allok').addEventListener('click',function(){
    rows.forEach(function(r){ r.querySelector('input[value=OK]').checked=true; });
    build();
  });
  document.getElementById('rp-copy').addEventListener('click',function(){
    build();
    var done=document.getElementById('rp-copied');
    function ok(){ done.hidden=false; setTimeout(function(){done.hidden=true;},1600); }
    if(navigator.clipboard&&navigator.clipboard.writeText){
      navigator.clipboard.writeText(out.value).then(ok,function(){out.select();ok();});
    } else { out.select(); try{document.execCommand('copy');}catch(e){} ok(); }
  });
  build();
})();
</script>"""

_RP_CIRC = "①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮"


def _reply_panel(text, rrq_id):
    """RRQ 本文の確認観点（番号付きリスト）を解析し、返信パネルを生成。"""
    def _nums(sec):
        out = []
        for line in sec.splitlines():
            mm = re.match(r'\s*\d+\.\s+(.*)', line)
            if mm:
                out.append(mm.group(1).strip())
        return out

    sections = re.split(r'\n(?=##\s)', text)
    pts = []
    # まず「観点／受入基準」の見出しを持つ節を優先
    for sec in sections:
        head = (sec.splitlines() or [""])[0]
        if re.search(r'観点|受入基準', head):
            n = _nums(sec)
            if n:
                pts = n
                break
    # なければ最初の番号付きリスト節
    if not pts:
        for sec in sections:
            n = _nums(sec)
            if n:
                pts = n
                break
    if not pts:
        return ""
    rows = ""
    for i, p in enumerate(pts):
        n = _RP_CIRC[i] if i < len(_RP_CIRC) else f"({i + 1})"
        disp = html_mod.escape(re.sub(r'\*\*', '', p))
        rows += (
            f'<div class="rp-row" data-n="{n}">'
            f'<div class="rp-q"><span class="rp-num">{n}</span>{disp}</div>'
            f'<label class="rp-opt"><input type="radio" name="rp{i}" value="OK" checked>OK</label>'
            f'<label class="rp-opt"><input type="radio" name="rp{i}" value="修正">修正</label>'
            f'<input class="rp-cm" type="text" placeholder="コメント（任意）"></div>')
    return (
        f'<section class="reply-panel" data-rrq="{html_mod.escape(rrq_id)}">'
        f'<h2>✍ レビュー返信パネル</h2>'
        f'<p class="muted">観点ごとに OK/修正 を選び、必要ならコメント。'
        f'「返信をコピー」でチャットに貼れる返信文を作ります（エディタ不要）。</p>'
        f'{rows}'
        f'<div class="rp-actions">'
        f'<button type="button" class="rp-btn" id="rp-allok">全部OK</button>'
        f'<button type="button" class="rp-btn primary" id="rp-copy">返信をコピー</button>'
        f'<span class="rp-copied" id="rp-copied" hidden>✓ コピーしました</span></div>'
        f'<textarea class="rp-out" id="rp-out" readonly rows="2" '
        f'title="この内容が返信です（手動コピーも可）"></textarea>'
        f'{REPLY_PANEL_JS}</section>')


def main():
    # 古い生成物を残さないよう毎回クリーンビルド（assets は後で再コピー）
    if os.path.isdir(OUT):
        shutil.rmtree(OUT, ignore_errors=True)
    os.makedirs(OUT, exist_ok=True)
    # CSS
    with open(os.path.join(OUT, "style.css"), "w", encoding="utf-8") as f:
        f.write(CSS)

    # 画像などの静的アセット: docs/assets/ -> docs/HTML/assets/
    assets_src = os.path.join(DOCS, "assets")
    if os.path.isdir(assets_src):
        assets_dst = os.path.join(OUT, "assets")
        shutil.rmtree(assets_dst, ignore_errors=True)
        shutil.copytree(assets_src, assets_dst)
    # 同梱ライブラリ（Cytoscape/dagre 等）: docs/vendor/ -> docs/HTML/vendor/
    vendor_src = os.path.join(DOCS, "vendor")
    if os.path.isdir(vendor_src):
        shutil.copytree(vendor_src, os.path.join(OUT, "vendor"))
    # 設計モック（生HTML）: docs/design/mockups/ -> docs/HTML/design/mockups/
    # 設計ページ（HTML/design/*.html）からの相対リンクを生かすため同じ階層に置く
    mock_src = os.path.join(DOCS, "design", "mockups")
    if os.path.isdir(mock_src):
        shutil.copytree(mock_src, os.path.join(OUT, "design", "mockups"),
                        dirs_exist_ok=True)
    # ファビコンに赤い残数バッジを重ねた画像を生成（成功で routines.js が差し替えに使う）
    fav_badge = gen_favicon_badges() if FAVICON == "favicon.png" else False

    # index
    write_page("index.html", "開発ドキュメント — 概要", md_page(INDEX_MD), 0, "index.html")

    # ガイド md
    for fn in GUIDE_MD:
        src = os.path.join(DOCS, fn)
        if not os.path.exists(src):
            continue
        text = open(src, encoding="utf-8").read()
        out = fn[:-3] + ".html"
        write_page(out, title_of(text, fn), md_page(text), 0, out)

    # テンプレート
    for fn in TEMPLATE_FILES:
        text = open(os.path.join(TEMPLATE_DIR, fn), encoding="utf-8").read()
        name = fn[:-3]
        write_page(f"templates/{name}.html", f"テンプレート: {name}",
                   md_page(text), 1, f"templates/{name}.html")

    # ToDo: タスク一覧（WBS＋ガント）
    tasks_by_out = {t["out"]: t for t in TASKS}
    if TASKS:
        write_page("tasklist.html", "タスク一覧（WBS / ガント）",
                   render_task_board(TASKS), 0, "tasklist.html")

    # AI画像生成 学習トラッカー
    if os.path.exists(os.path.join(DOCS, "assets", "data", "fanbox-posts.tsv")):
        write_page("study.html", "AI画像生成 学習トラッカー",
                   render_study_tracker(), 0, "study.html")

    # ルーティン（デイリー/曜日タスク）＋全ページ用 routines.js（赤バッジ）
    if HAS_ROUTINES:
        with open(os.path.join(OUT, "routines.js"), "w", encoding="utf-8") as f:
            f.write(gen_routines_js(fav_badge))
        write_page("routines.html", "ルーティン", render_routines(), 0, "routines.html")

    # プロジェクト進捗サマリ（ポートフォリオ集約用の自己申告）
    status = project_status()
    status["updated"] = datetime.datetime.now().isoformat(timespec="minutes")
    with open(os.path.join(OUT, "status.json"), "w", encoding="utf-8") as f:
        json.dump(status, f, ensure_ascii=False, indent=2)

    # 作業ボード（横断・いま着手できる / projects.tsv 登録時のみ）
    if os.path.exists(os.path.join(DOCS, "projects.tsv")):
        write_page("board.html", "作業ボード（いま着手できる）",
                   render_board(), 0, "board.html")

    # ポートフォリオ（projects.tsv 登録時のみ）
    if os.path.exists(os.path.join(DOCS, "projects.tsv")):
        write_page("portfolio.html", "ポートフォリオ", render_portfolio(), 0, "portfolio.html")

    # 技術ナレッジ（TIP）: マトリクス＋個別ページ
    if HAS_TIPS:
        write_page("knowledge.html", "技術ナレッジ", render_knowledge(), 0, "knowledge.html")
        kn_dir = os.path.join(DOCS, "knowledge")
        for fn in sorted(f for f in os.listdir(kn_dir) if f.endswith(".md")):
            name = fn[:-3]
            text = open(os.path.join(kn_dir, fn), encoding="utf-8").read()
            write_page(f"knowledge/{name}.html", title_of(text, name),
                       md_page(text), 1, f"knowledge/{name}.html")

    # 改修案件（CR）: 案件ボード＋個別パイプラインページ
    if HAS_CRS:
        write_page("changes.html", "改修案件", render_cr_board(), 0, "changes.html")
        crs_by_out = {c["out"]: c for c in CRS}
        cr_dir = os.path.join(DOCS, "changes")
        for fn in sorted(f for f in os.listdir(cr_dir) if f.endswith(".md")):
            name = fn[:-3]
            out_rel = f"changes/{name}.html"
            text = open(os.path.join(cr_dir, fn), encoding="utf-8").read()
            write_page(out_rel, title_of(text, name),
                       cr_page(text, crs_by_out[out_rel]), 1, out_rel)

    # トレーサビリティ・グラフ（成果物があれば / CR-002）
    if DELIVERABLES:
        write_page("graph.html", "トレーサビリティ・グラフ",
                   render_graph(), 0, "graph.html")

    # プロジェクト成果物（願い・要件・タスク など、人間レビュー対象）
    for src, out_rel, depth, label in DELIVERABLES:
        text = open(src, encoding="utf-8").read()
        if out_rel in tasks_by_out:
            body = task_page(text, tasks_by_out[out_rel])
        else:
            body = md_page(text)
            # レビュー依頼(RRQ)ページには返信パネルを付ける（CR-007）
            if out_rel.startswith("reviews/RRQ-"):
                body += _reply_panel(text, os.path.basename(out_rel)[:-5])
        write_page(out_rel, title_of(text, label), body, depth, out_rel)

    n = 1 + len(GUIDE_MD) + len(TEMPLATE_FILES) + len(DELIVERABLES) + (1 if TASKS else 0)
    print(f"generated {n} pages + style.css -> {OUT}")


CSS = """/* ============================================================================
   テーマ = CSS 変数セット（構造は全テーマ共有・色/質感のみ差し替え / FNC-001）
   :root       = 既定（default / 現行 GitHub 風ライト）。値は改修前と同一。
   html[data-theme="<name>"] = 変数の上書きブロック。
   ── テーマの追加手順 ──────────────────────────────────────────────
   (1) build-html.py の THEMES 辞書に 1 エントリ足す（label 等）。
   (2) ここに html[data-theme="<name>"]{ … } の変数上書きブロックを 1 つ足す。
   これだけで切替 UI・記憶・適用まで自動で通る（採用テーマ値は
   docs/design/mockups/theme-candidates.html から忠実に移植）。
   ============================================================================ */
:root{
  /* フォント（見出しフォント等をテーマで差し替え可能に）*/
  --font-body:-apple-system,BlinkMacSystemFont,"Segoe UI","Hiragino Kaku Gothic ProN",Meiryo,"Noto Sans JP",sans-serif;
  --font-head:var(--font-body);
  --font-mono:"SFMono-Regular",Consolas,Menlo,monospace;

  --fg:#24292f; --muted:#57606a; --bg:#ffffff; --side:#f6f8fa; --panel:#fbfcfd;
  --border:#d0d7de; --border-soft:#e6e9ec;
  --accent:#0969da; --accent-soft:#ddf4ff; --accent-fg:#ffffff; --accent-strong:#0a5aa6;
  --heading:#161b22; --th-fg:#1c2128; --h3:#30363d; --link:#0969da;
  --code:#eff1f3; --code-bg:#f6f8fa; --code-inline-bg:#eff1f3; --code-inline-fg:#b3335b; --code-border:#e6e9ec;
  --th:#eef1f4; --row-even:#fbfcfd; --row-hover:#ddf4ff; --mark:#0a7d33;
  --brand-bg:#ffffff; --brand-fg:#1c2430; --brand-border:#e6e9ec;

  --b-type-bg:#eaeef2; --b-type-fg:#3a4149;
  --b-status-bg:#fff8c5; --b-status-fg:#7a5d00; --b-status-bd:#eedc82;
  --b-must-bg:#ffe0de; --b-must-fg:#b3261e; --b-must-bd:#f7b3ad;

  --given-bg:#ddf0ff; --given-fg:#0a5aa6;
  --when-bg:#fff3cd; --when-fg:#7a5d00;
  --then-bg:#dcf6e3; --then-fg:#15723a;
  --ac-bg:#fbfcfd; --ac-bd:#e6e9ec;
  --normal-bd:#1f9d4d; --normal-bg:#f4fbf6; --normal-tbg:#d7f5e1; --normal-tfg:#15723a;
  --error-bd:#e0922f; --error-bg:#fffaf1; --error-tbg:#ffe7c4; --error-tfg:#9a5b00;

  --toast-bg:#f7fafe; --toast-bd:#cfe0f4; --toast-accent:#4a9eea; --toast-fg:#24292f; --toast-strong:#0a5aa6;

  --step-done-bg:#dcf6e3; --step-done-fg:#15723a; --step-done-bd:#a6e3b8;
  --step-cur-bg:#fff3cd; --step-cur-fg:#8a6d00; --step-cur-bd:#edd9a3; --step-cur-ring:#ffe8a3;
  --step-pend-bg:#eef1f4; --step-pend-fg:#8b939d; --step-pend-bd:#e1e4e8;
  --arw:#c0c7d0;

  /* タスク一覧の行状態（build-html 固有・テーマ追従用）*/
  --tr-parent:#d4e4fb; --tr-parent-h:#c7dbf7;
  --tr-done:#e9ebee; --tr-done-fg:#8b939d; --tr-done-a:#717a85;
  --tr-done-p:#dde8df; --tr-done-ph:#d2e1d4; --tr-done-pa:#3f5147;
  /* ガント（build-html 固有・テーマ追従用）*/
  --g-grid:#eef1f4; --g-sat:#e6f3fc; --g-sun:#fcefe2;
  --g-sat-h:#cfe8fa; --g-sat-hf:#0a5aa6; --g-sun-h:#fbdcc4; --g-sun-hf:#b5560a;
  --g-plan:#e9edf2; --g-plan-bd:#b3becd; --g-plan-fg:#5b6675;
}

/* --- ダーク（GitHub Dark 系 / 夜間の長時間閲覧向き）--- */
html[data-theme="dark"]{
  --fg:#c9d1d9; --muted:#8b949e; --bg:#0d1117; --side:#161b22; --panel:#161b22;
  --border:#30363d; --border-soft:#21262d;
  --accent:#58a6ff; --accent-soft:#132a45; --accent-fg:#0d1117;
  --heading:#e6edf3; --link:#58a6ff;
  --code-bg:#161b22; --code-inline-bg:#1f2733; --code-inline-fg:#ffa7ba; --code-border:#30363d;
  --th:#1c2431; --th-fg:#e6edf3; --row-even:#11161d; --row-hover:#1c2a3a;
  --brand-bg:#1c2431; --brand-fg:#e6edf3; --brand-border:#30363d;
  --b-type-bg:#2b333c; --b-type-fg:#c9d1d9;
  --b-status-bg:#3d3213; --b-status-fg:#e3b341; --b-status-bd:#5a4a1a;
  --b-must-bg:#3d1d1e; --b-must-fg:#ff9492; --b-must-bd:#5a2a2b;
  --given-bg:#132a45; --given-fg:#79c0ff;
  --when-bg:#3d3213; --when-fg:#e3b341;
  --then-bg:#132819; --then-fg:#56d364;
  --ac-bg:#161b22; --ac-bd:#21262d;
  --normal-bd:#2ea043; --normal-bg:#11201a; --normal-tbg:#16351f; --normal-tfg:#56d364;
  --error-bd:#bb8009; --error-bg:#211a10; --error-tbg:#3d2f12; --error-tfg:#e3b341;
  --toast-bg:#132030; --toast-bd:#233b53; --toast-accent:#388bfd; --toast-fg:#c9d1d9; --toast-strong:#79c0ff;
  --step-done-bg:#132819; --step-done-fg:#56d364; --step-done-bd:#238636;
  --step-cur-bg:#3d3213; --step-cur-fg:#e3b341; --step-cur-bd:#9e7b1a; --step-cur-ring:#5a4a1a;
  --step-pend-bg:#21262d; --step-pend-fg:#8b949e; --step-pend-bd:#30363d;
  --arw:#4d5560;
  /* build-html 固有の補助変数 */
  --accent-strong:#79c0ff; --h3:#adbac7; --mark:#2ea043;
  --tr-parent:#16304e; --tr-parent-h:#1c3a5c;
  --tr-done:#1a1f26; --tr-done-fg:#6e7681; --tr-done-a:#8b949e;
  --tr-done-p:#17251b; --tr-done-ph:#1d3024; --tr-done-pa:#7ea88c;
  --g-grid:#21262d; --g-sat:#111b28; --g-sun:#1f1a12;
  --g-sat-h:#132a45; --g-sat-hf:#79c0ff; --g-sun-h:#2a2113; --g-sun-hf:#e3b341;
  --g-plan:#2b333c; --g-plan-bd:#485058; --g-plan-fg:#adbac7;
}

/* --- 和モダン（生成り紙 × 藍 × 朱 / 見出しは明朝）--- */
html[data-theme="washi"]{
  --font-head:"Yu Mincho","YuMincho","Hiragino Mincho ProN","Hiragino Mincho Pro","Noto Serif JP",serif;
  --fg:#2b2620; --muted:#6b6152; --bg:#f7f3e9; --side:#efe9db; --panel:#fbf8f0;
  --border:#d8cfbb; --border-soft:#e4dcc9;
  --accent:#1f4e79; --accent-soft:#dde6f0; --accent-fg:#ffffff;
  --heading:#21374d; --link:#1f4e79;
  --code-bg:#f0ebde; --code-inline-bg:#ece5d4; --code-inline-fg:#b7282e; --code-border:#ddd3bf;
  --th:#e6ddc9; --th-fg:#21374d; --row-even:#fbf8f0; --row-hover:#e8eef4;
  --brand-bg:#fbf8f0; --brand-fg:#21374d; --brand-border:#ddd3bf;
  --b-type-bg:#e2dac7; --b-type-fg:#5c5340;
  --b-status-bg:#f0e4c8; --b-status-fg:#8a6a1e; --b-status-bd:#dcc998;
  --b-must-bg:#f3dcd8; --b-must-fg:#b7282e; --b-must-bd:#e2b3ae;
  --given-bg:#dde6f0; --given-fg:#1f4e79;
  --when-bg:#f0e4c8; --when-fg:#8a6a1e;
  --then-bg:#dde8dc; --then-fg:#3a6b3f;
  --ac-bg:#fbf8f0; --ac-bd:#e4dcc9;
  --normal-bd:#4a7c52; --normal-bg:#f0f4ec; --normal-tbg:#dbe8d8; --normal-tfg:#3a6b3f;
  --error-bd:#b7282e; --error-bg:#fbf1ee; --error-tbg:#f3dcd8; --error-tfg:#b7282e;
  --toast-bg:#eef2f7; --toast-bd:#c4d3e2; --toast-accent:#1f4e79; --toast-fg:#2b2620; --toast-strong:#1f4e79;
  --step-done-bg:#dde8dc; --step-done-fg:#3a6b3f; --step-done-bd:#b7cbb3;
  --step-cur-bg:#f0e4c8; --step-cur-fg:#8a6a1e; --step-cur-bd:#dcc998; --step-cur-ring:#e8d5a3;
  --step-pend-bg:#e6ddc9; --step-pend-fg:#8a8069; --step-pend-bd:#d8cfbb;
  --arw:#c0b49a;
  /* build-html 固有の補助変数 */
  --accent-strong:#1f4e79; --h3:#3a4a5c; --mark:#4a7c52;
  --tr-parent:#e2ebf4; --tr-parent-h:#d5e2ef;
  --tr-done:#ece7d9; --tr-done-fg:#8a8069; --tr-done-a:#6b6152;
  --tr-done-p:#e0e8dc; --tr-done-ph:#d5e0d0; --tr-done-pa:#4a6b4f;
  --g-grid:#e4dcc9; --g-sat:#e8eef4; --g-sun:#f3e9dc;
  --g-sat-h:#dde6f0; --g-sat-hf:#1f4e79; --g-sun-h:#f0e4c8; --g-sun-hf:#8a6a1e;
  --g-plan:#e6ddc9; --g-plan-bd:#c9bda3; --g-plan-fg:#6b6152;
}

/* --- ブループリント（設計図面 / 深い青地 × 白〜淡青の線と文字 / 方眼）--- */
html[data-theme="blueprint"]{
  --bp-grid:rgba(130,175,215,.16);
  --fg:#cfe2f5; --muted:#8fb0cc; --bg:#0f2a43; --side:#0c2338; --panel:#143a5a;
  --border:#2c5578; --border-soft:#234863;
  --accent:#5fb0e8; --accent-soft:#123a5c; --accent-fg:#0a1f33;
  --heading:#eaf3fb; --link:#8ccbf3;
  --code-bg:#0b2033; --code-inline-bg:#163a58; --code-inline-fg:#9fe0c8; --code-border:#2c5578;
  --th:#173d5c; --th-fg:#eaf3fb; --row-even:#123351; --row-hover:#1a4265;
  --brand-bg:#123a5c; --brand-fg:#eaf3fb; --brand-border:#2c5578;
  --b-type-bg:#1d4364; --b-type-fg:#bcd7ee;
  --b-status-bg:#3a3a18; --b-status-fg:#e6d15c; --b-status-bd:#5c5424;
  --b-must-bg:#4a2230; --b-must-fg:#ff9db3; --b-must-bd:#6e3547;
  --given-bg:#123a5c; --given-fg:#8ccbf3;
  --when-bg:#3a3a18; --when-fg:#e6d15c;
  --then-bg:#123a2f; --then-fg:#77d9b0;
  --ac-bg:#0f3050; --ac-bd:#234863;
  --normal-bd:#3f9d78; --normal-bg:#0e3040; --normal-tbg:#123a2f; --normal-tfg:#77d9b0;
  --error-bd:#d08a3a; --error-bg:#2a2415; --error-tbg:#3d3418; --error-tfg:#e6b45c;
  --toast-bg:#123a5c; --toast-bd:#2c5578; --toast-accent:#5fb0e8; --toast-fg:#cfe2f5; --toast-strong:#9fd4f7;
  --step-done-bg:#123a2f; --step-done-fg:#77d9b0; --step-done-bd:#2f6b52;
  --step-cur-bg:#3a3a18; --step-cur-fg:#e6d15c; --step-cur-bd:#6b6224; --step-cur-ring:#4a4a1e;
  --step-pend-bg:#173d5c; --step-pend-fg:#8fb0cc; --step-pend-bd:#2c5578;
  --arw:#4d6f8f;
  /* build-html 固有の補助変数 */
  --accent-strong:#9fd4f7; --h3:#b8d4ea; --mark:#3f9d78;
  --tr-parent:#143d61; --tr-parent-h:#17466f;
  --tr-done:#0d2438; --tr-done-fg:#7d97b0; --tr-done-a:#9fb8cf;
  --tr-done-p:#123a2f; --tr-done-ph:#164536; --tr-done-pa:#77d9b0;
  --g-grid:#234863; --g-sat:#123351; --g-sun:#1c2a1f;
  --g-sat-h:#123a5c; --g-sat-hf:#8ccbf3; --g-sun-h:#2a2415; --g-sun-hf:#e6d15c;
  --g-plan:#1d4364; --g-plan-bd:#37628a; --g-plan-fg:#bcd7ee;
}
/* ブループリント専用：図面ラベル調の見出し・方眼グリッド（当テーマのみ）*/
html[data-theme="blueprint"] article h1,
html[data-theme="blueprint"] article h2{letter-spacing:.06em;text-transform:uppercase;}
html[data-theme="blueprint"] article pre{
  background-image:linear-gradient(var(--bp-grid) 1px,transparent 1px),linear-gradient(90deg,var(--bp-grid) 1px,transparent 1px);
  background-size:22px 22px;background-position:-1px -1px;}
html[data-theme="blueprint"] article .tblwrap{
  background-image:linear-gradient(var(--bp-grid) 1px,transparent 1px),linear-gradient(90deg,var(--bp-grid) 1px,transparent 1px);
  background-size:22px 22px;}

*{box-sizing:border-box}
html{scroll-behavior:smooth;}
body{margin:0;
  font-family:var(--font-body);
  color:var(--fg);background:var(--bg);line-height:1.9;font-size:16px;
  -webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility;
  font-feature-settings:"palt" 1;
  transition:background .18s ease,color .18s ease;}

/* ---- sidebar ---- */
.sidebar{position:fixed;top:0;left:0;width:280px;height:100vh;overflow-y:auto;
  background:var(--side);border-right:1px solid var(--border);padding:20px 16px;
  font-size:13.5px;line-height:1.6;}
.sidebar .brand{display:flex;align-items:center;gap:9px;font-weight:800;font-size:15.5px;
  letter-spacing:.01em;margin:2px 2px 16px;padding:11px 13px;border-radius:11px;
  background:var(--brand-bg);border:1px solid var(--brand-border);color:var(--brand-fg);}

/* ---- テーマ切替（ナビ群の下・常設 / FNC-001, RVW-005 で下部へ移設）---- */
.theme-switch{position:relative;margin:16px 2px 6px;}
.theme-btn{display:flex;align-items:center;gap:6px;width:100%;cursor:pointer;
  padding:8px 11px;border-radius:9px;font-size:12.5px;font-weight:700;
  background:var(--brand-bg);color:var(--brand-fg);border:1px solid var(--border);
  font-family:inherit;line-height:1.5;transition:border-color .12s ease;}
.theme-btn:hover{border-color:var(--accent);}
.theme-btn .ts-label{color:var(--muted);font-weight:600;flex:0 0 auto;}
.theme-btn .ts-ico{font-size:14px;flex:0 0 auto;}
.theme-btn .ts-cur{flex:1;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.theme-btn .ts-chev{color:var(--muted);font-size:10px;flex:0 0 auto;}
.theme-menu{position:absolute;left:0;right:0;bottom:calc(100% + 4px);z-index:60;
  background:var(--brand-bg);border:1px solid var(--border);border-radius:9px;padding:5px;
  box-shadow:0 6px 22px rgba(0,0,0,.20);display:flex;flex-direction:column;gap:2px;}
.theme-menu[hidden]{display:none;}
.theme-opt{text-align:left;cursor:pointer;border:0;background:transparent;color:var(--fg);
  padding:7px 10px;border-radius:6px;font-size:12.5px;font-family:inherit;line-height:1.5;}
.theme-opt:hover{background:var(--th);}
.theme-opt.on{background:var(--accent);color:var(--accent-fg);font-weight:700;}

/* 常設リンク（一覧 / ルーティン）— アコーディオン外で目立たせる */
.sidebar .nav-top{display:flex;flex-direction:column;gap:6px;margin:4px 0 14px;
  padding-bottom:14px;border-bottom:1px solid var(--border);}
.sidebar .toplink{display:flex;align-items:center;gap:6px;padding:9px 12px;border-radius:8px;
  font-size:13.5px;font-weight:700;color:var(--fg);text-decoration:none;
  background:var(--brand-bg);border:1px solid var(--border);}
.sidebar .toplink:hover{background:var(--th);border-color:var(--accent);}
.sidebar .toplink.active{background:var(--accent);color:var(--accent-fg);border-color:var(--accent);}
.sidebar ul{list-style:none;margin:0;padding:0;}
.sidebar li{margin:1px 0;}
.sidebar a{display:block;padding:5px 10px;border-radius:6px;color:var(--fg);
  text-decoration:none;font-size:13px;transition:background .12s ease,color .12s ease;}
.sidebar a:hover{background:color-mix(in srgb,var(--accent) 12%,transparent);}
.sidebar li.active a{background:var(--gc,var(--accent));color:var(--accent-fg);font-weight:700;
  box-shadow:0 1px 2px color-mix(in srgb,var(--gc,var(--accent)) 35%,transparent);}
.sidebar .foot{margin-top:24px;font-size:11px;color:var(--muted);line-height:1.5;}
.sidebar .foot code{font-size:10.5px;}

/* ---- accordion nav groups ---- */
.sidebar .nav-group{margin:3px 0;border-radius:7px;}
.sidebar .nav-group>summary{list-style:none;cursor:pointer;display:flex;align-items:center;
  gap:8px;padding:7px 9px;border-radius:7px;font-size:12px;font-weight:700;
  letter-spacing:.03em;color:var(--gc);user-select:none;}
.sidebar .nav-group>summary::-webkit-details-marker{display:none;}
.sidebar .nav-group>summary:hover{background:var(--th);}
.sidebar .nav-group .dot{width:9px;height:9px;border-radius:3px;background:var(--gc);flex:0 0 auto;}
.sidebar .nav-group .gt{flex:1;}
.sidebar .nav-group .gcount{font-size:10.5px;font-weight:600;color:var(--muted);
  background:var(--brand-bg);border:1px solid var(--border-soft);border-radius:999px;padding:0 7px;}
.sidebar .nav-group .chev{font-size:10px;color:var(--muted);transition:transform .15s ease;}
.sidebar .nav-group[open]>summary .chev{transform:rotate(90deg);}
.sidebar .nav-group>ul{margin:2px 0 8px 4px;padding-left:9px;
  border-left:2px solid color-mix(in srgb,var(--gc) 28%,transparent);}
.sidebar .nav-group[open]>summary{background:color-mix(in srgb,var(--gc) 9%,transparent);}

/* ---- 設計グループ内の入れ子サブアコーディオン ---- */
.sidebar .nav-subgroup{margin:1px 0 1px 6px;}
.sidebar .nav-subgroup>summary{list-style:none;cursor:pointer;display:flex;
  align-items:center;gap:6px;padding:4px 8px;border-radius:6px;
  font-size:11.5px;font-weight:600;color:var(--gc);}
.sidebar .nav-subgroup>summary::-webkit-details-marker{display:none;}
.sidebar .nav-subgroup>summary:hover{background:var(--th);}
.sidebar .nav-subgroup .sgt{flex:1;}
.sidebar .nav-subgroup[open]>summary .chev{transform:rotate(90deg);}
.sidebar .nav-subgroup>ul{margin:1px 0 4px;padding-left:10px;
  border-left:2px solid color-mix(in srgb,var(--gc) 20%,transparent);}

/* ---- layout ---- */
.content{margin-left:280px;padding:44px 60px 100px;}
article{max-width:1100px;margin:0 auto;}

/* ---- headings ---- */
/* h1 = ページヘッダ。タイトル下にアクセントバーを敷いて「表紙」感を出す */
article h1{font-size:32px;line-height:1.3;font-weight:800;margin:0 0 .55em;
  padding:0 0 .5em;letter-spacing:.01em;color:var(--heading);position:relative;
  font-family:var(--font-head);}
article h1::after{content:"";position:absolute;left:0;bottom:0;width:100%;height:3px;
  border-radius:3px;background:var(--border);}
article h1::before{content:"";position:absolute;left:0;bottom:0;width:72px;height:3px;
  border-radius:3px;background:var(--accent);z-index:1;}
article h2{font-size:22px;line-height:1.4;font-weight:800;margin:2.6em 0 .85em;
  padding:.12em 0 .12em .72em;border-left:5px solid var(--accent);color:var(--th-fg);
  scroll-margin-top:20px;font-family:var(--font-head);}
article h3{font-size:17.5px;font-weight:700;margin:1.9em 0 .55em;color:var(--h3);
  scroll-margin-top:20px;font-family:var(--font-head);}
article h1+*,article h2+*,article h3+*{margin-top:0;}

/* ---- text ---- */
article p{margin:.9em 0;}
article strong{font-weight:700;color:var(--th-fg);}

/* ---- lists ---- */
article ul,article ol{margin:.8em 0;padding-left:1.5em;}
article li{margin:.5em 0;padding-left:.2em;}
article li::marker{color:var(--accent);}
article li>ul,article li>ol{margin:.45em 0 .55em;}
article li>ul>li::marker{color:var(--muted);font-size:.85em;}
/* "ラベル: 内容" 行を読みやすく */
article li>strong:first-child{color:var(--th-fg);}

/* ---- code ---- */
article code{background:var(--code-inline-bg);padding:.12em .42em;border-radius:5px;
  font-family:var(--font-mono);font-size:.86em;
  color:var(--code-inline-fg);border:1px solid var(--code-border);}
article pre{background:var(--code-bg);border:1px solid var(--border);border-radius:10px;
  padding:16px 18px;overflow-x:auto;line-height:1.6;margin:1.2em 0;color:var(--fg);}
article pre code{background:none;padding:0;color:inherit;border:0;}

/* ---- tables ---- */
/* 幅を超える表は潰さず横スクロール（1文字ずつの縦落ちを撲滅） */
article .tblwrap{overflow-x:auto;margin:1.5em 0;border:1px solid var(--border);
  border-radius:10px;}
article .tblwrap>table{margin:0;border-radius:0;box-shadow:none;}
article table{border-collapse:collapse;margin:1.5em 0;width:100%;font-size:14.5px;
  line-height:1.65;box-shadow:0 0 0 1px var(--border);border-radius:10px;overflow:hidden;}
article th,article td{border:1px solid var(--border-soft);padding:10px 15px;
  text-align:left;vertical-align:top;}
/* ヘッダ行の存在感を強める */
article th{background:var(--th);font-weight:800;color:var(--th-fg);white-space:nowrap;
  border-bottom:2px solid var(--border);letter-spacing:.01em;}
article tbody tr:nth-child(even) td{background:var(--row-even);}
article tbody tr:hover td{background:var(--row-hover);}
article td>strong:only-child,article td>strong:first-child{color:var(--th-fg);}

/* ---- links ---- */
article a{color:var(--accent);text-decoration:none;
  border-bottom:1px solid transparent;}
article a:hover{border-bottom-color:var(--accent);}

/* ---- blockquote ---- */
article blockquote{margin:1.4em 0;padding:.8em 1.2em;color:var(--muted);
  border-left:4px solid var(--accent);background:var(--panel);border-radius:0 8px 8px 0;
  font-size:14.5px;line-height:1.75;}
article blockquote p{margin:.4em 0;}

/* ---- 画面イメージ（ワイヤーフレーム / CR-008） ---- */
article .wireframe{display:block;width:100%;max-width:660px;height:auto;
  margin:1em 0 .3em;border-radius:8px;}
article .wireframe-cap{font-size:11.5px;color:var(--muted);margin:.1em 0 1.6em;}
/* ---- レビュー返信パネル（CR-007） ---- */
.reply-panel{margin:2.2em 0 1em;border:1px solid var(--border-soft);border-radius:10px;
  padding:14px 18px;background:var(--panel);}
.reply-panel h2{margin:.1em 0 .3em;font-size:16px;border:0;padding:0;}
.rp-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:8px 0;
  border-top:1px solid var(--border-soft);}
.rp-q{flex:1 1 320px;font-size:13px;line-height:1.5;}
.rp-num{color:var(--accent-strong);font-weight:700;margin-right:6px;}
.rp-opt{font-size:12.5px;display:inline-flex;align-items:center;gap:3px;cursor:pointer;
  color:var(--fg);}
.rp-cm{flex:1 1 180px;min-width:120px;border:1px solid var(--border-soft);border-radius:6px;
  padding:4px 9px;font-size:12.5px;font-family:inherit;background:var(--brand-bg);color:var(--fg);}
.rp-actions{display:flex;align-items:center;gap:10px;margin:14px 0 8px;flex-wrap:wrap;}
.rp-btn{border:1px solid var(--border);background:var(--brand-bg);color:var(--fg);border-radius:7px;padding:6px 15px;
  font-size:13px;cursor:pointer;}
.rp-btn:hover{background:var(--side);}
.rp-btn.primary{background:var(--accent);color:var(--accent-fg);border-color:var(--accent);}
.rp-btn.primary:hover{filter:brightness(.94);}
.rp-copied{color:var(--normal-tfg);font-size:12px;font-weight:600;}
.rp-out{width:100%;border:1px solid var(--border-soft);border-radius:7px;padding:8px 10px;
  font-size:13px;font-family:inherit;background:var(--code-bg);color:var(--fg);resize:vertical;}
/* ---- レビュー呼び出しトースト（CR-006） ---- */
.rrq-toasts{position:fixed;top:14px;right:14px;z-index:1000;
  display:flex;flex-direction:column;gap:8px;max-width:330px;}
.rrq-toast{display:flex;align-items:center;gap:8px;background:var(--toast-bg);
  border:1px solid var(--toast-bd);border-left:4px solid var(--toast-accent);border-radius:9px;
  padding:9px 11px;box-shadow:0 2px 8px rgba(31,41,55,.10);
  text-decoration:none;color:var(--toast-fg);font-size:12.5px;transition:transform .1s,box-shadow .1s;}
.rrq-toast:hover{transform:translateY(-1px);box-shadow:0 4px 12px rgba(31,41,55,.16);
  border-color:var(--toast-accent);}
.rrq-toast .rt-icon{font-size:14px;flex:0 0 auto;}
.rrq-toast .rt-body{flex:1;line-height:1.4;}
.rrq-toast .rt-body b{color:var(--toast-strong);}
.rrq-toast .rt-close{border:0;background:transparent;color:var(--muted);font-size:17px;
  cursor:pointer;line-height:1;padding:0 2px;flex:0 0 auto;}
.rrq-toast .rt-close:hover{color:var(--fg);}
@media(max-width:880px){.rrq-toasts{left:10px;right:10px;max-width:none;}}
/* ---- meta card (frontmatter) ---- */
article .meta-card{background:var(--panel);border:1px solid var(--border-soft);
  border-radius:10px;padding:14px 18px;margin:.2em 0 2em;}
/* 1行に凝縮＋アコーディオン（CR-005） */
article details.meta-card{padding:9px 16px;margin:.2em 0 1.4em;}
article details.meta-card>summary{display:flex;align-items:center;flex-wrap:wrap;gap:8px;
  cursor:pointer;list-style:none;}
article details.meta-card>summary::-webkit-details-marker{display:none;}
article details.meta-card>summary::marker{content:"";}
article details.meta-card[open]>summary{margin-bottom:12px;
  padding-bottom:10px;border-bottom:1px solid var(--border-soft);}
article details.meta-card>summary .meta-badges{margin:0 !important;padding:0 !important;
  border:0 !important;}
article .meta-more{font-size:11.5px;color:var(--muted);margin-left:auto;white-space:nowrap;}
article details.meta-card .meta-grid{margin-top:2px;}
article details.meta-card.task-card+.task-elapsed{margin:-1em 0 2em;}
article .meta-badges{display:flex;flex-wrap:wrap;gap:8px;}
article .meta-badges:not(:last-child){margin-bottom:12px;
  padding-bottom:12px;border-bottom:1px solid var(--border-soft);}
article .badge{display:inline-block;padding:3px 12px;border-radius:999px;
  font-size:12.5px;font-weight:700;line-height:1.6;border:1px solid transparent;
  letter-spacing:.02em;}
article .badge.type{background:var(--b-type-bg);color:var(--b-type-fg);}
article .badge.status{background:var(--b-status-bg);color:var(--b-status-fg);border-color:var(--b-status-bd);}
article .badge.prio-must{background:var(--b-must-bg);color:var(--b-must-fg);border-color:var(--b-must-bd);}
article .badge.prio-should{background:#ddf4ff;color:#0a5aa6;border-color:#a9d6f5;}
article .badge.prio-could{background:#dffbe6;color:#1a7f37;border-color:#a6e3b8;}
article .badge.prio-wont{background:#eceef0;color:#656d76;border-color:#d0d7de;}
article .meta-grid{display:grid;
  grid-template-columns:repeat(auto-fit,minmax(240px,1fr));
  gap:0 28px;margin:0;}
article .meta-row{display:flex;gap:10px;align-items:baseline;
  font-size:13.5px;line-height:1.7;padding:4px 0;
  border-bottom:1px dashed var(--border-soft);}
article .meta-row dt{color:var(--muted);min-width:92px;font-weight:600;margin:0;
  flex:0 0 auto;}
article .meta-row dd{margin:0;color:var(--fg);word-break:break-word;
  font-family:"SFMono-Regular",Consolas,Menlo,monospace;font-size:12.5px;}

/* ---- checkbox (task list) ---- */
article .ac-check{flex:0 0 auto;width:17px;height:17px;border:2px solid #aeb6bf;
  border-radius:5px;position:relative;margin-top:3px;background:var(--brand-bg);}
article .ac-check.checked{background:var(--mark);border-color:var(--mark);}
article .ac-check.checked::after{content:"✓";position:absolute;left:1px;top:-3px;
  color:#fff;font-size:13px;font-weight:800;line-height:1;}

/* 普通のチェックリスト項目（GWT でない） */
article li.task{list-style:none;display:flex;gap:9px;align-items:flex-start;
  margin:.35em 0 .35em -1.3em;padding:0;}
article li.task .task-text{line-height:1.7;}

/* 受入基準（Given/When/Then） */
article li.ac{list-style:none;display:flex;gap:11px;align-items:flex-start;
  margin:.55em 0 .55em -1.3em;padding:11px 15px;
  background:var(--ac-bg);border:1px solid var(--ac-bd);
  border-left:3px solid var(--accent);border-radius:8px;}
article li.ac .ac-body{display:flex;flex-direction:column;gap:5px;flex:1;}
article .ac-seg{line-height:1.65;}
article .ac-key{display:inline-block;min-width:52px;margin-right:10px;
  padding:1px 9px;border-radius:5px;font-size:11px;font-weight:800;
  text-transform:uppercase;letter-spacing:.05em;text-align:center;
  vertical-align:.08em;}
article .ac-key.given{background:var(--given-bg);color:var(--given-fg);}
article .ac-key.when{background:var(--when-bg);color:var(--when-fg);}
article .ac-key.then{background:var(--then-bg);color:var(--then-fg);}

/* 正常系 / 異常系 の区別 */
article li.ac.normal{border-left-color:var(--normal-bd);background:var(--normal-bg);}
article li.ac.error{border-left-color:var(--error-bd);background:var(--error-bg);}
article .ac-type{align-self:flex-start;display:inline-block;margin-bottom:3px;
  padding:1px 11px;border-radius:999px;font-size:11px;font-weight:800;
  letter-spacing:.06em;}
article li.ac.normal .ac-type{background:var(--normal-tbg);color:var(--normal-tfg);}
article li.ac.error .ac-type{background:var(--error-tbg);color:var(--error-tfg);}

/* ---- divider ---- */
article hr{border:0;border-top:1px solid var(--border-soft);margin:2.6em 0;}

/* ---- 超ワイドでも中央寄せ・間延び防止（本文は最大幅で頭打ち）---- */
@media(min-width:1600px){.content{padding:52px 72px 110px;}}

@media(max-width:880px){
  .sidebar{position:static;width:auto;height:auto;border-right:none;
    border-bottom:1px solid var(--border)}
  .content{margin-left:0;padding:24px 18px 60px}
  article{max-width:100%}
  article h1{font-size:26px}article h2{font-size:20px}
}

/* ========================================================================
   ToDo: タスク一覧（WBS / ガント / フィルタ / ポイント台帳）
   一覧ページは横幅を広く使う
   ======================================================================== */
body:has(.tl-board) article{max-width:min(1560px,100%);}
.muted{color:var(--muted);}
article .badge.size{background:#eef2f7;color:#3a4756;border-color:#d7dee7;}
article .badge.st-todo{background:#eef1f4;color:#57606a;border-color:#d7dee7;}
article .badge.st-doing{background:#fff3cd;color:#8a6d00;border-color:#edd9a3;}
article .badge.st-done{background:#dcf6e3;color:#15723a;border-color:#a6e3b8;}

/* ---- サマリーカード ---- */
.tl-summary{display:flex;flex-wrap:wrap;gap:14px;margin:1.4em 0 1.8em;}
.tl-summary .card{flex:1 1 130px;background:var(--panel);
  border:1px solid var(--border-soft);border-radius:12px;padding:16px 18px;text-align:center;}
.tl-summary .num{font-size:30px;font-weight:800;color:var(--accent);line-height:1.1;}
.tl-summary .lbl{font-size:12.5px;color:var(--muted);margin-top:6px;}

/* ---- フィルタ ---- */
.tl-filters{margin:1em 0 1.4em;display:flex;flex-direction:column;gap:8px;}
.tl-filters .frow{display:flex;flex-wrap:wrap;align-items:center;gap:7px;}
.tl-filters .flabel{font-size:12px;font-weight:700;color:var(--muted);
  min-width:36px;}
.chip{cursor:pointer;border:1px solid var(--border);background:var(--brand-bg);color:var(--fg);
  border-radius:999px;padding:4px 13px;font-size:12.5px;font-weight:600;
  font-family:inherit;line-height:1.6;transition:all .12s ease;}
.chip:hover{background:var(--th);}
.chip.on{background:var(--accent);color:var(--accent-fg);border-color:var(--accent);}
.chip.tagchip.on{background:#0f766e;border-color:#0f766e;}
.chip#compact-toggle.on{background:#5b3fa6;border-color:#5b3fa6;}
.tl-filters .fsep{width:1px;align-self:stretch;background:var(--border);margin:0 4px;}

/* ---- 一覧テーブル ---- */
.tl-board{overflow-x:auto;margin:1em 0 2em;}
.tl-table{border-collapse:collapse;width:100%;font-size:13.5px;line-height:1.5;
  box-shadow:0 0 0 1px var(--border);border-radius:8px;overflow:hidden;}
.tl-table th,.tl-table td{border:1px solid var(--border-soft);padding:7px 10px;
  text-align:left;vertical-align:middle;white-space:nowrap;}
.tl-table th{background:var(--th);font-weight:700;font-size:12.5px;}
.tl-table tbody tr:hover td{background:#f3f7fb;}
.tl-table .c-id a{font-family:"SFMono-Regular",Consolas,Menlo,monospace;
  font-size:12px;font-weight:700;}
.tl-table .c-title{white-space:normal;min-width:220px;}
.tl-table .c-title a{color:var(--fg);font-weight:600;}
.tl-table .c-title a:hover{color:var(--accent);}
.tl-table .tw{color:var(--muted);}
.tl-table .c-size,.tl-table .c-pt,.tl-table .c-prio{text-align:center;}
/* 優先度バッジ（一覧）= 小さめ・落ち着いた色みに */
.tl-table .c-prio .badge{padding:1px 8px;font-size:10.5px;font-weight:600;
  border-radius:5px;letter-spacing:0;line-height:1.7;border:1px solid transparent;}
.tl-table .c-prio .prio-must{background:#fbeceb;color:#b3463e;border-color:#f0d9d6;}
.tl-table .c-prio .prio-should{background:#edf3fa;color:#3a6ea0;border-color:#dbe7f3;}
.tl-table .c-prio .prio-could{background:#eef5ef;color:#3a7d46;border-color:#dceadd;}
.tl-table .c-prio .prio-wont{background:#eef0f2;color:#6b7280;border-color:#e0e3e7;}
.tl-table .pt{display:inline-block;min-width:26px;padding:1px 8px;border-radius:999px;
  background:var(--accent-soft);color:var(--accent-strong);font-weight:800;text-align:center;}
.pt.roll{background:#ece6fb;color:#5b3fa6;}
.tl-table .c-tags{white-space:normal;max-width:170px;}
.tl-table .tag{display:inline-block;margin:1px 3px 1px 0;padding:1px 8px;
  border-radius:5px;background:#eef2f7;color:#445;font-size:11px;border:1px solid #e0e6ee;}
.tl-table .c-sched{font-size:11.5px;color:var(--muted);
  font-family:"SFMono-Regular",Consolas,Menlo,monospace;}

/* ---- 親 / 子タスクの視認性 ---- */
/* 親タスク = はっきり区別（濃いめの青背景＋左アクセント＋太字） */
.tl-table tr.is-parent>td{background:var(--tr-parent);}
.tl-table tr.is-parent:hover>td{background:var(--tr-parent-h);}
.tl-table tr.is-parent .c-title a{font-weight:800;}
.tl-table tr.is-parent>td:first-child{border-left:4px solid var(--accent);}
/* 子タスク */
.tl-table tr.is-child .c-title{border-left:3px solid #cdd9e8;}
.tl-table tr.is-child .c-title a{font-weight:500;}
.tl-table .tw{color:#9aa9bd;}

/* WBS 折りたたみキャレット（親タスクの ▾） */
.tl-table .wbs-caret{display:inline-block;width:15px;margin-right:3px;text-align:center;
  color:var(--muted);font-size:11px;line-height:1;cursor:pointer;user-select:none;
  transition:transform .12s ease;}
.tl-table .wbs-caret:hover{color:var(--accent);}
.tl-table .wbs-caret.collapsed{transform:rotate(-90deg);}
.tl-table .wbs-caret.nochild{cursor:default;visibility:hidden;}

/* 完了タスク = グレー背景・文字控えめ（親の青より後に置いて上書き） */
.tl-table tr.task-row[data-status="done"]>td{background:var(--tr-done);color:var(--tr-done-fg);}
.tl-table tr.task-row[data-status="done"]:hover>td{background:var(--tr-done-ph);}
.tl-table tr.task-row[data-status="done"] .c-title a{color:var(--tr-done-a);}

/* 完了した親タスク = グレー基調＋緑の左アクセントで「親かつ完了」を明示 */
.tl-table tr.is-parent[data-status="done"]>td{background:var(--tr-done-p);}
.tl-table tr.is-parent[data-status="done"]:hover>td{background:var(--tr-done-ph);}
.tl-table tr.is-parent[data-status="done"]>td:first-child{border-left:4px solid var(--normal-bd);}
.tl-table tr.is-parent[data-status="done"] .c-title a{color:var(--tr-done-pa);font-weight:800;}

/* ガント凡例 */
.gantt-legend{font-size:12px;color:var(--muted);margin:.2em 0 1em;display:flex;
  flex-wrap:wrap;align-items:center;gap:6px 4px;}
.gantt-legend .lg{display:inline-block;width:22px;height:8px;border-radius:4px;
  margin-right:4px;vertical-align:middle;}
.gantt-legend .lg-plan{background:var(--g-plan);border:1px solid var(--g-plan-bd);}
.gantt-legend .lg-actual{background:linear-gradient(90deg,#1f9d4d,#37c46a);}
.gantt-legend .lg-today{width:3px;height:14px;background:#e5484d;border-radius:0;}

/* ---- ガント（1日 = 1マス）---- */
.th-gantt{position:relative;vertical-align:top;padding:6px 0 0 !important;}
.th-gantt .ghead{display:block;padding:0 0 4px 10px;font-size:12px;}
.axis{display:flex;height:18px;font-weight:600;border-bottom:1px solid var(--border-soft);}
.axis .acell{flex:0 0 auto;font-size:9.5px;color:var(--muted);text-align:center;
  line-height:18px;border-left:1px solid var(--border-soft);overflow:hidden;}
.axis .acell b{color:var(--fg);font-size:9.5px;}
.axis .acell.sat{background:var(--g-sat-h);color:var(--g-sat-hf);}
.axis .acell.sun{background:var(--g-sun-h);color:var(--g-sun-hf);}
.c-gantt{padding:4px 0 !important;vertical-align:middle;}
.track{position:relative;height:28px;}
.dgrid{position:absolute;inset:0;display:flex;}
.dgrid .dcell{flex:0 0 auto;border-left:1px solid var(--g-grid);height:100%;}
.dgrid .dcell.sat{background:var(--g-sat);}
.dgrid .dcell.sun{background:var(--g-sun);}
/* 予定バー（上段・枠線）／実績バー（下段・状態色） */
.track .gbar{position:absolute;height:8px;border-radius:5px;z-index:2;
  display:flex;align-items:center;justify-content:flex-end;padding:0 5px;
  min-width:5px;overflow:hidden;white-space:nowrap;}
.track .gbar.plan{top:4px;background:var(--g-plan);border:1px solid var(--g-plan-bd);}
.track .gbar.plan .glabel{font-size:9px;color:var(--g-plan-fg);font-weight:700;}
.track .gbar.actual{top:16px;box-shadow:0 1px 1px rgba(0,0,0,.12);}
.track .gbar.actual.st-todo{background:#9aa4b1;}
.track .gbar.actual.st-doing{background:linear-gradient(90deg,#f0a000,#ffba1a);}
.track .gbar.actual.st-done{background:linear-gradient(90deg,#1f9d4d,#37c46a);}
.track .gbar.actual .glabel{font-size:9px;color:#fff;font-weight:800;}
.track .today-line{position:absolute;top:-2px;height:32px;width:2px;
  background:#e5484d;z-index:4;}

/* ---- コンパクト表示 ---- */
.tl-board.compact .tl-table th,
.tl-board.compact .tl-table td{padding:2px 8px;font-size:12px;}
.tl-board.compact .track{height:20px;}
.tl-board.compact .dgrid{height:20px;}
.tl-board.compact .track .gbar{height:6px;padding:0 4px;}
.tl-board.compact .track .gbar.plan{top:2px;}
.tl-board.compact .track .gbar.actual{top:11px;}
.tl-board.compact .track .today-line{top:-1px;height:24px;}
.tl-board.compact .rowprog{display:none;}
.tl-board.compact .glabel{font-size:8px;}
/* コンパクト時は全行を1行の高さに固定（溢れはクリップ）*/
.tl-board.compact .tl-table tbody td{white-space:nowrap;overflow:hidden;
  height:30px;vertical-align:middle;}
.tl-board.compact .c-title{min-width:160px;max-width:260px;
  text-overflow:ellipsis;}
.tl-board.compact .c-tags{max-width:150px;text-overflow:ellipsis;}
.tl-board.compact .c-tags .tag{margin:0 3px 0 0;}
.tl-board.compact .c-gantt{overflow:visible;}

/* ---- ポイント台帳 ---- */
.tl-ledger{margin-top:2.4em;}
.ledger{border-collapse:collapse;width:100%;font-size:13.5px;
  box-shadow:0 0 0 1px var(--border);border-radius:8px;overflow:hidden;}
.ledger th,.ledger td{border:1px solid var(--border-soft);padding:8px 12px;text-align:left;}
.ledger th{background:var(--th);font-weight:700;}
.ledger .lg-date{font-family:"SFMono-Regular",Consolas,Menlo,monospace;
  font-size:12px;color:var(--muted);white-space:nowrap;}
.ledger .lg-pt{color:#15723a;font-weight:800;text-align:center;}
.ledger .lg-cum{font-weight:800;text-align:center;background:var(--panel);}

/* ---- 全体進捗バー ---- */
.tl-progress{margin:0 0 1.8em;display:flex;flex-direction:column;gap:10px;}
.pg-row{display:flex;align-items:center;gap:12px;}
.pg-label{font-size:12.5px;font-weight:700;color:var(--muted);min-width:110px;}
.pg-bar{flex:1;height:14px;background:var(--th);border-radius:999px;overflow:hidden;
  border:1px solid var(--border-soft);}
.pg-fill{height:100%;border-radius:999px;
  background:linear-gradient(90deg,#1f9d4d,#37c46a);transition:width .4s ease;}
.pg-fill.alt{background:linear-gradient(90deg,#0a5aa6,#3b82c4);}
.pg-num{font-size:12px;font-weight:700;color:var(--fg);min-width:130px;text-align:right;
  font-family:"SFMono-Regular",Consolas,Menlo,monospace;}

/* ---- 行内の子進捗バー（親タスク）---- */
.rowprog{position:relative;height:9px;margin-top:5px;background:var(--th);
  border-radius:999px;overflow:hidden;max-width:200px;border:1px solid var(--border-soft);}
.rowprog-fill{height:100%;background:linear-gradient(90deg,#1f9d4d,#37c46a);}
.rowprog-num{position:absolute;top:-1px;right:6px;font-size:8.5px;font-weight:800;
  color:#15723a;line-height:11px;}

/* ---- 週次ポイントグラフ ---- */
.tl-weekly{margin-top:2.4em;}
.wkchart{display:flex;align-items:flex-end;gap:14px;height:180px;padding:14px 6px 0;
  border-bottom:2px solid var(--border);overflow-x:auto;}
.wk{display:flex;flex-direction:column;align-items:center;gap:6px;min-width:46px;flex:0 0 auto;}
.wk-bar-wrap{flex:1;display:flex;flex-direction:column;justify-content:flex-end;
  align-items:center;width:100%;gap:3px;}
.wk-val{font-size:11px;font-weight:800;color:var(--accent);}
.wk-bar{width:30px;min-height:2px;border-radius:6px 6px 0 0;
  background:linear-gradient(180deg,#3b82c4,#0a5aa6);}
.wk-label{font-size:10.5px;color:var(--muted);white-space:nowrap;}

/* ---- 個別タスクページの経過バー ---- */
.task-card .te-label,.task-elapsed .te-label{font-size:12px;font-weight:700;
  color:#8a6d00;margin:12px 0 5px;}
.task-elapsed{margin-top:6px;}
.te-bar{height:10px;border-radius:999px;background:var(--th);overflow:hidden;
  border:1px solid var(--border-soft);}
.te-fill{height:100%;background:linear-gradient(90deg,#f0a000,#ffba1a);width:0;}

/* ---- タスクページ: レビュー依頼の状態バッジ ---- */
.meta-row .rrq-st{display:inline-block;margin-left:8px;padding:0 9px;border-radius:999px;
  font-size:10.5px;font-weight:800;vertical-align:.05em;}
.meta-row .rrq-st.st-doing{background:#fff3cd;color:#8a6d00;}
.meta-row .rrq-st.st-done{background:#dcf6e3;color:#15723a;}

/* ---- Mermaid 図 ---- */
article .mermaid{margin:1.6em 0;text-align:center;}
/* ---- トレーサビリティ・グラフ（SCR-001） ---- */
.graph-toolbar{margin:12px 0 6px;}
.lens-toggle{display:inline-flex;border:1px solid #d0d7de;border-radius:8px;overflow:hidden;}
.lens-toggle button{border:0;background:#fff;padding:7px 14px;font-size:13px;cursor:pointer;color:#57606a;}
.lens-toggle button+button{border-left:1px solid #d0d7de;}
.lens-toggle button.active{background:#0969da;color:#fff;}
.graph-legend{display:flex;flex-wrap:wrap;gap:6px 12px;margin:8px 0 10px;font-size:12px;color:#57606a;}
.graph-legend .lg{display:inline-flex;align-items:center;gap:4px;}
.graph-legend .lg i{width:11px;height:11px;border-radius:50%;display:inline-block;}
.graph-wrap{position:relative;border:1px solid #d0d7de;border-radius:10px;overflow:hidden;background:#fbfcfd;}
#cy{width:100%;height:72vh;min-height:420px;display:block;}
#cy-info{position:absolute;left:12px;bottom:12px;max-width:280px;background:#fff;
  border:1px solid #d0d7de;border-radius:8px;padding:10px 12px;font-size:12px;
  box-shadow:0 2px 10px rgba(0,0,0,.14);z-index:5;}
#cy-info .ci-type{color:#57606a;font-size:11px;}
#cy-info .ci-title{margin:3px 0 6px;color:#1f2328;}
.graph-hint{position:absolute;right:10px;top:8px;font-size:11px;color:#8b949e;
  background:rgba(255,255,255,.82);padding:2px 7px;border-radius:6px;pointer-events:none;}
/* ---- 作業ボード（SCR-002） ---- */
.brd-filters{display:flex;flex-direction:column;gap:6px;margin:12px 0;}
.brd-filter{display:flex;align-items:center;flex-wrap:wrap;gap:6px;}
.brd-filter .flab{font-size:11px;color:#8b949e;width:34px;}
.brd-filter button{border:1px solid #d0d7de;background:#eaf3ff;color:#0969da;
  border-radius:999px;padding:2px 10px;font-size:12px;cursor:pointer;}
.brd-filter button.off{background:#f6f8fa;color:#b0b6bd;text-decoration:line-through;}
table.board{width:100%;border-collapse:collapse;font-size:13px;margin:8px 0;}
table.board th{text-align:left;font-size:11px;color:#8b949e;font-weight:600;
  padding:4px 8px;border-bottom:1px solid #e1e4e8;}
table.board td{padding:5px 8px;border-bottom:1px solid #f0f2f4;vertical-align:middle;}
table.board .brd-head td{background:#f6f8fa;font-weight:700;color:#24292f;
  border-top:2px solid #e1e4e8;}
table.board .pjchip{font-size:11px;font-weight:500;color:#57606a;background:#eef1f4;
  border-radius:6px;padding:1px 7px;margin-left:6px;}
table.board .b-pj{color:#57606a;font-size:12px;white-space:nowrap;}
table.board .b-pt{text-align:right;color:#57606a;}
table.board .b-due{white-space:nowrap;color:#57606a;}
table.board .b-due.overdue{color:#cf222e;font-weight:600;}
table.board .b-wait{color:#9a6700;font-size:12px;}
.brd-blocked{margin:14px 0;border:1px solid #eac54f;border-radius:8px;
  background:#fffbe6;padding:4px 12px;}
.brd-blocked summary{cursor:pointer;font-size:13px;color:#7d4e00;padding:6px 0;}
.brd-blocked table.board .b-title a{color:#57606a;}
/* 作業ボード＝プロジェクト別 WBS＋ガント（tasklist を流用） */
body:has(.brd-pj) article{max-width:min(1600px,96vw);}
.brd-pj{margin:6px 0 30px;}
.brd-toolbar{display:flex;align-items:center;gap:10px;margin:8px 0 2px;}
.brd-tiptext{font-size:12px;color:var(--muted);}
.brd-pjhead{display:flex;align-items:center;gap:9px;font-size:16px;margin:22px 0 4px;
  padding-bottom:5px;border-bottom:2px solid var(--pjc);color:var(--pjc);
  cursor:pointer;list-style:none;}
details.brd-pj>summary.brd-pjhead::-webkit-details-marker{display:none;}
details.brd-pj>summary.brd-pjhead::marker{content:"";}
.brd-pjdot{width:12px;height:12px;border-radius:3px;background:var(--pjc);}
.brd-pjn{font-size:11px;font-weight:600;color:#fff;background:var(--pjc);
  border-radius:999px;padding:1px 9px;}

/* ---- ルーティン（赤バッジ＆ページ）---- */
/* アコーディオンの件数チップ（.gcount）と同じ控えめさで、色だけ赤系に */
.sidebar .nav-badge{display:inline-block;font-size:10.5px;font-weight:700;
  color:#b3261e;background:#fbeceb;border:1px solid #f0d9d6;border-radius:999px;
  padding:0 7px;margin-left:7px;vertical-align:middle;}
.sidebar .toplink .nav-badge{margin-left:auto;}  /* 右寄せ */
/* レビュー待ち（open RRQ）の控えめな印 */
.sidebar .rrq-open{color:#c99a00;font-size:8px;margin-left:6px;vertical-align:1px;}
.sidebar .gcount.open{color:#8a6d00;background:#fff3cd;border-color:#edd9a3;margin-right:4px;}
.routine-list{display:flex;flex-direction:column;gap:9px;margin:1em 0 1.6em;max-width:540px;}
.rt-item{display:flex;align-items:center;gap:13px;padding:13px 16px;border:1px solid var(--border-soft);
  border-radius:11px;cursor:pointer;background:#fff;user-select:none;transition:background .12s ease;}
.rt-item:hover{background:#f6f8fa;}
.rt-item input{width:21px;height:21px;cursor:pointer;flex:0 0 auto;accent-color:#1f9d4d;}
.rt-item .rt-title{flex:1;font-weight:600;font-size:15px;}
.rt-item .rt-pt{font-size:11px;color:var(--muted);font-weight:700;}
.rt-item.done{background:#eef1f4;color:#9aa1aa;border-color:#e1e4e8;}
.rt-item.done .rt-title{text-decoration:line-through;}
.rt-item.overdue{border-color:#f3b0ab;background:#fff5f4;}
.rt-od{font-size:10.5px;font-weight:800;color:#b3261e;background:#ffe0de;
  border:1px solid #f3b0ab;border-radius:999px;padding:1px 9px;margin-right:6px;}
.rt-sum{font-size:18px;margin:.4em 0 1.2em;}
.rt-sum .rt-rem{display:inline-block;margin-left:10px;padding:1px 12px;border-radius:999px;
  background:#ffe0de;color:#b3261e;font-size:13px;font-weight:800;}
.rt-week{display:flex;gap:12px;align-items:flex-end;margin:.6em 0;}
.rt-day{display:flex;flex-direction:column;align-items:center;gap:5px;}
.rt-bar{width:30px;height:72px;background:#eef1f4;border-radius:7px;display:flex;
  align-items:flex-end;overflow:hidden;border:1px solid var(--border-soft);}
.rt-fill{width:100%;background:linear-gradient(180deg,#37c46a,#1f9d4d);transition:height .3s ease;}
.rt-d{font-size:10px;color:var(--muted);font-family:"SFMono-Regular",Consolas,Menlo,monospace;}
.rt-dc{font-size:10.5px;font-weight:700;}

/* ---- ポートフォリオ（WBS＋ガントライク表）---- */
.pf-table .pf-c-name{white-space:normal;min-width:240px;font-weight:700;}
.pf-table .pf-c-name a{color:var(--fg);}
.pf-table .pf-c-name a:hover{color:var(--accent);}
.pf-table .pf-c-prog,.pf-table .pf-c-pt,.pf-table .pf-c-doing,
.pf-table .pf-c-recent{text-align:center;white-space:nowrap;}
.pf-table .pf-c-hot{white-space:nowrap;font-weight:800;}
.pf-table .pf-c-bar{min-width:220px;}
/* 行の左に温度の色帯 */
.pf-table tr.pf-tr td:first-child{border-left:5px solid var(--border);}
.pf-table tr.hot-hot td:first-child{border-left-color:#e5484d;}
.pf-table tr.hot-warm td:first-child{border-left-color:#f0a000;}
.pf-table tr.hot-cool td:first-child{border-left-color:#9aa4b1;}
.pf-table tr.hot-cold td:first-child{border-left-color:#7c93b8;}
.pf-table tr.hot-unknown td:first-child{border-left-color:#d0d7de;}
.pf-table td.pf-c-hot.hot-hot{color:#b3261e;}
.pf-table td.pf-c-hot.hot-warm{color:#8a6d00;}
.pf-table td.pf-c-hot.hot-cool,.pf-table td.pf-c-hot.hot-cold{color:#57606a;}
/* 進捗バー（ガントライク） */
.pf-track{position:relative;height:18px;border-radius:6px;background:#eef1f4;
  border:1px solid var(--border-soft);overflow:hidden;}
.pf-fill{position:absolute;left:0;top:0;bottom:0;
  background:linear-gradient(90deg,#1f9d4d,#37c46a);border-radius:6px 0 0 6px;}
.pf-pct{position:absolute;right:7px;top:0;line-height:18px;font-size:10.5px;
  font-weight:800;color:#3a4149;}
/* 放置アラート */
.pf-alert{margin:1.4em 0;padding:14px 18px;border:1px solid #cdd9e8;border-radius:12px;
  background:#f3f7fb;}
.pf-alert h2{margin:.2em 0 .3em;border:0;padding:0;font-size:16px;}
.pf-alert ul{margin:.4em 0 0;}

/* ---- 技術ナレッジ（TIP × プロジェクト マトリクス）---- */
.km-table .km-name{white-space:normal;min-width:280px;font-weight:600;}
.km-table .km-name a{font-family:"SFMono-Regular",Consolas,Menlo,monospace;
  font-size:12px;font-weight:700;}
.km-table .km-tags{white-space:normal;max-width:170px;}
.km-table .km-uses{text-align:center;font-weight:800;}
.km-table .km-ph{text-align:center;font-size:10.5px;color:#3a4756;
  writing-mode:horizontal-tb;white-space:nowrap;}
.km-table .km-cell{text-align:center;font-size:15px;font-weight:800;}
.km-table .km-origin{color:#b3261e;background:#fbeceb;}
.km-table .km-use{color:#1f9d4d;background:#eef7f0;}
.km-table .km-none{color:#cfd6de;}
.km-st{display:inline-block;padding:1px 9px;border-radius:999px;font-size:10.5px;font-weight:800;}
.km-st.captured{background:#eef1f4;color:#57606a;}
.km-st.promoted{background:#dcf6e3;color:#15723a;}
.km-r3{display:inline-block;margin-left:8px;padding:0 8px;border-radius:999px;
  font-size:10px;font-weight:800;background:#fff3cd;color:#8a6d00;border:1px solid #edd9a3;}

/* ---- 改修案件（CR）ボード＆工程ステッパー ---- */
.cr-table .cr-c-id a{font-family:"SFMono-Regular",Consolas,Menlo,monospace;
  font-size:12px;font-weight:700;}
.cr-table .cr-c-title{white-space:normal;min-width:220px;}
.cr-table .cr-c-title a{color:var(--fg);font-weight:600;}
.cr-table .cr-c-size{text-align:center;}
.cr-table .cr-c-cur{white-space:nowrap;font-weight:700;color:var(--accent-strong);}
.cr-table .cr-c-pipe{min-width:360px;}
.cr-pipe{display:flex;flex-wrap:wrap;align-items:center;gap:2px 3px;}
.cr-step{display:inline-block;padding:2px 9px;border-radius:999px;font-size:11px;
  font-weight:700;white-space:nowrap;border:1px solid transparent;}
.cr-step.done{background:var(--step-done-bg);color:var(--step-done-fg);border-color:var(--step-done-bd);}
.cr-step.cur{background:var(--step-cur-bg);color:var(--step-cur-fg);border-color:var(--step-cur-bd);
  box-shadow:0 0 0 2px var(--step-cur-ring);}
.cr-step.pend{background:var(--step-pend-bg);color:var(--step-pend-fg);border-color:var(--step-pend-bd);}
.cr-arw{color:var(--arw);font-size:11px;margin:0 1px;}
.cr-detail{background:var(--panel);border:1px solid var(--border-soft);border-radius:10px;
  padding:14px 18px;margin:.2em 0 1.6em;}
.cr-detail-lbl{font-size:12px;font-weight:800;color:var(--muted);margin-bottom:9px;}

/* ---- 学習トラッカー ---- */
.goal-banner{margin:1em 0 1.6em;padding:14px 18px;border-radius:12px;
  background:linear-gradient(90deg,#fff3cd,#ffe8b3);border:1px solid #edd9a3;
  font-size:15px;color:#7a5d00;}
.goal-banner .goal-sub{display:block;font-size:12.5px;color:#9a7b1a;margin-top:3px;font-weight:600;}
.tl-table.study .a-chk{text-align:center;width:46px;}
.tl-table.study .a-chk input{width:17px;height:17px;cursor:pointer;}
.tl-table.study .a-date{font-size:11.5px;color:var(--muted);white-space:nowrap;
  font-family:"SFMono-Regular",Consolas,Menlo,monospace;}
.tl-table.study .a-pt{text-align:center;}
.tl-table.study .a-title{white-space:normal;min-width:320px;}
.tl-table.study .a-title a{color:var(--fg);font-weight:600;}
.tl-table.study .a-title a:hover{color:var(--accent);}
.tl-table.study .a-tags{white-space:normal;max-width:220px;}
.tl-table.study .fee{display:inline-block;padding:1px 8px;border-radius:999px;
  font-size:10.5px;font-weight:800;}
.tl-table.study .fee.free{background:#dcf6e3;color:#15723a;}
.tl-table.study .fee.paid{background:#ffe7c4;color:#9a5b00;}
.tl-table.study tr.read>td{background:#eef1f4;color:#9aa1aa;}
.tl-table.study tr.read .a-title a{color:#8b939d;}
"""


if __name__ == "__main__":
    main()
