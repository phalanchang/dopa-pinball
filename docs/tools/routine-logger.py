#!/usr/bin/env python3
"""ルーティン達成の記録係（極小ローカルサーバー / 既定ポート 4321）。

- POST /log  {date, routine, done, ts}  → docs/assets/data/routine-log.jsonl に1行追記
- GET  /state?date=YYYY-MM-DD           → その日に done の routine id 一覧を返す
- GET  /health                          → {"ok": true}

起動: python tools/routine-logger.py
（チェックのたびにブラウザから呼ばれる。あなたは触らない「追記係」。）
"""
import json
import os
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import urlparse, parse_qs

# このファイルは docs/tools/ に置かれる。dirname 2 回で docs/ に到達する。
DOCS = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOG = os.path.join(DOCS, "assets", "data", "routine-log.jsonl")
PORT = 4321


def _state_for(date):
    """その日の最終状態（done な routine id の一覧）。"""
    state = {}
    if os.path.exists(LOG):
        with open(LOG, encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                try:
                    e = json.loads(line)
                except ValueError:
                    continue
                if e.get("date") == date:
                    state[e.get("routine")] = bool(e.get("done"))
    return [rid for rid, done in state.items() if done]


class H(BaseHTTPRequestHandler):
    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def _json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self._cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self):
        u = urlparse(self.path)
        if u.path == "/health":
            return self._json(200, {"ok": True})
        if u.path == "/state":
            date = (parse_qs(u.query).get("date") or [""])[0]
            return self._json(200, {"date": date, "done": _state_for(date)})
        self._json(404, {"error": "not found"})

    def do_POST(self):
        if urlparse(self.path).path != "/log":
            return self._json(404, {"error": "not found"})
        n = int(self.headers.get("Content-Length") or 0)
        try:
            e = json.loads(self.rfile.read(n) or b"{}")
        except ValueError:
            return self._json(400, {"error": "bad json"})
        rec = {"date": e.get("date"), "routine": e.get("routine"),
               "done": bool(e.get("done")), "ts": e.get("ts")}
        os.makedirs(os.path.dirname(LOG), exist_ok=True)
        with open(LOG, "a", encoding="utf-8") as f:
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")
        self._json(200, {"ok": True})

    def log_message(self, *a):  # アクセスログは静かに
        pass


if __name__ == "__main__":
    os.makedirs(os.path.dirname(LOG), exist_ok=True)
    print(f"routine-logger on http://localhost:{PORT}  ->  {LOG}")
    HTTPServer(("127.0.0.1", PORT), H).serve_forever()
