# -*- coding: utf-8 -*-
"""해봄 공용 커뮤니티 API — haebom-community (Flask Blueprint · 격리 테이블 3종)

    GET  /api/community/health
    GET  /api/community/summary?site_id=haebom-library&work_id=<id>&visitor_id=<vid>
    POST /api/community/heart          {site_id, work_id, visitor_id, action:"like"|"unlike"}
    GET  /api/community/comments?site_id=..&work_id=..&limit=50
    POST /api/community/comments       {site_id, work_id, author, body, visitor_id}
    POST /api/community/warnings       {site_id, work_id, visitor_id, kind, reason, excerpt, warn_count}

저장: SQLite 파일 하나 (환경변수 HAEBOM_COMMUNITY_DB, 기본값 api/data/haebom_community.sqlite3)
      스키마: api/migrations/20261231_haebom_community.sql 과 동일 (CREATE IF NOT EXISTS).
      → donjul-api 같은 새 테이블도 필요 없다. 기존 martpop_*·captain_* 와 완전히 격리.
      (donjul-api 에 올릴 때는 app.py 에서 register_blueprint(app) 한 줄만 추가)

로컬 실행:
    python3 api/haebom_community_api.py            # 127.0.0.1:8791
    HAEBOM_COMMUNITY_CORS=* python3 api/haebom_community_api.py

보안·개인정보
  · 이메일·전화·계정·IP 저장 0건. visitor_id 는 브라우저가 만든 익명 난수 ID.
  · author(닉네임, 선택)는 16자·HTML 이스케이프 후 저장, body 는 600자 제한.
  · 욕설·비방·스팸은 서버에서 다시 한 번 검사(클라이언트 우회 방지).
  · 비밀번호·토큰 없음 — 계정 개념이 없는 공개 위젯.
"""
from __future__ import annotations

import os
import re
import sqlite3
import uuid
from datetime import datetime, timezone, timedelta

from flask import Flask, Blueprint, jsonify, request

KST = timezone(timedelta(hours=9))
HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_DB = os.path.join(HERE, "data", "haebom_community.sqlite3")
MAX_BODY = 600
MAX_AUTHOR = 16
MAX_PAGE = 50

SCHEMA = """
CREATE TABLE IF NOT EXISTS haebom_hearts (
  site_id TEXT NOT NULL, work_id TEXT NOT NULL, visitor_id TEXT NOT NULL, created_at TEXT NOT NULL,
  PRIMARY KEY (site_id, work_id, visitor_id)
);
CREATE INDEX IF NOT EXISTS ix_haebom_hearts_work ON haebom_hearts (site_id, work_id);
CREATE TABLE IF NOT EXISTS haebom_comments (
  id TEXT PRIMARY KEY, site_id TEXT NOT NULL, work_id TEXT NOT NULL, author TEXT NOT NULL,
  body TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'visible', reason TEXT, visitor_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_haebom_comments_work ON haebom_comments (site_id, work_id, created_at);
CREATE TABLE IF NOT EXISTS haebom_mod_warnings (
  id INTEGER PRIMARY KEY AUTOINCREMENT, site_id TEXT NOT NULL, work_id TEXT NOT NULL,
  visitor_id TEXT NOT NULL, kind TEXT NOT NULL, reason TEXT, excerpt TEXT,
  warn_count INTEGER, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_haebom_mod_warnings_visitor ON haebom_mod_warnings (site_id, visitor_id, created_at);
CREATE INDEX IF NOT EXISTS ix_haebom_mod_warnings_work ON haebom_mod_warnings (site_id, work_id, created_at);
"""

# 클라이언트 modules/haebom-community.js 와 같은 규칙(서버 2차 검사용)
BLOCK_RULES = [
    ("욕설(한국어)", re.compile(r"씨\s*발|시\s*발|씨\s*팔|씨빨|ㅅㅂ|ㅆㅂ|씹\s*(년|놈|새끼|창|탕|할)?|좆|좃|개\s*새끼|개\s*색끼|개\s*쌕|병신|ㅂㅅ|븅신|미친\s*(놈|년|새끼)|뒈져|뒤져|죽어라|죽어\s*버려|꺼져라?|지랄|닥쳐|엿\s*먹|창녀|걸레\s*년|쌍\s*년|쌍\s*놈|호로\s*새끼|빡대가리|왕따\s*시켜|자살\s*해")),
    ("욕설(영어)", re.compile(r"\b(f+u+c+k+|s+h+i+t+|b+i+t+c+h+|a+s+s+h+o+l+e+|b+a+s+t+a+r+d+|c+u+n+t+|d+i+c+k|w+h+o+r+e+|s+l+u+t+|n+i+g+g+(?:er|a)|f+a+g+g?(?:ot)?|r+e+t+a+r+d(?:ed)?|k+y+s|kill\s+yourself)\b", re.I)),
    ("스팸(링크·연락처)", re.compile(r"https?://|www\.[a-z0-9-]+\.[a-z]{2,}|(카톡|텔레그램|ㅋㅌ|ㅌㄹ)\s*(주세요|문의|주소|채널|방)|0\d{1,2}[-.\s]?\d{3,4}[-.\s]?\d{4}", re.I)),
    ("도배(반복 문자)", re.compile(r"(.)\1{19,}")),
]
HIDE_RULES = [
    ("비방·모욕 표현", re.compile(r"한심|멍청|무식|쓰레기|ㅉㅉ|수준\s*떨어|사기꾼|표절|훔쳐|베꼈|머저리|바보|호구|돌대가리|저능|극혐|혐오스럽")),
]


def now_kst() -> str:
    return datetime.now(KST).isoformat(timespec="seconds")


def moderate(text: str) -> dict:
    t = text or ""
    for label, rx in BLOCK_RULES:
        if rx.search(t):
            return {"verdict": "block", "reason": label, "masked": t}
    masked = t
    hit = None
    for label, rx in HIDE_RULES:
        if rx.search(t):
            hit = hit or label
            masked = rx.sub(lambda m: "●" * len(m.group(0)), masked)
    if hit:
        return {"verdict": "hide", "reason": hit, "masked": masked}
    return {"verdict": "allow", "reason": "", "masked": t}


def db_path() -> str:
    return os.environ.get("HAEBOM_COMMUNITY_DB") or DEFAULT_DB


def connect() -> sqlite3.Connection:
    path = db_path()
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    con = sqlite3.connect(path, timeout=10)
    con.row_factory = sqlite3.Row
    con.executescript(SCHEMA)
    return con


def _clean(s, n):
    return re.sub(r"\s+", " ", str(s or "")).strip()[:n]


bp = Blueprint("haebom_community", __name__)


@bp.after_request
def _cors(resp):
    origin = os.environ.get("HAEBOM_COMMUNITY_CORS", "*")
    resp.headers["Access-Control-Allow-Origin"] = origin
    resp.headers["Access-Control-Allow-Headers"] = "Content-Type"
    resp.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    resp.headers["Cache-Control"] = "no-store"
    return resp


def _preflight():
    return ("", 204)


@bp.route("/health", methods=["GET"])
def health():
    con = connect()
    n = con.execute("SELECT COUNT(*) FROM haebom_comments").fetchone()[0]
    con.close()
    return jsonify({"ok": True, "service": "haebom-community", "backend": "sqlite", "comments": n})


@bp.route("/summary", methods=["GET"])
def summary():
    site = _clean(request.args.get("site_id"), 40)
    work = _clean(request.args.get("work_id"), 80)
    visitor = _clean(request.args.get("visitor_id"), 40)
    if not site or not work:
        return jsonify({"ok": False, "code": "BAD_REQUEST", "message": "site_id, work_id 필요"}), 400
    con = connect()
    hearts = con.execute("SELECT COUNT(*) FROM haebom_hearts WHERE site_id=? AND work_id=?", (site, work)).fetchone()[0]
    liked = False
    if visitor:
        liked = con.execute("SELECT 1 FROM haebom_hearts WHERE site_id=? AND work_id=? AND visitor_id=?",
                            (site, work, visitor)).fetchone() is not None
    comments = con.execute("SELECT COUNT(*) FROM haebom_comments WHERE site_id=? AND work_id=?", (site, work)).fetchone()[0]
    con.close()
    return jsonify({"ok": True, "site_id": site, "work_id": work,
                    "hearts": {"count": hearts}, "liked": liked, "comments": {"count": comments}})


@bp.route("/heart", methods=["POST", "OPTIONS"])
def heart():
    if request.method == "OPTIONS":
        return _preflight()
    j = request.get_json(silent=True) or {}
    site = _clean(j.get("site_id"), 40)
    work = _clean(j.get("work_id"), 80)
    visitor = _clean(j.get("visitor_id"), 40)
    action = (j.get("action") or "like").lower()
    if not (site and work and visitor) or action not in ("like", "unlike"):
        return jsonify({"ok": False, "code": "BAD_REQUEST", "message": "site_id, work_id, visitor_id, action(like|unlike)"}), 400
    con = connect()
    if action == "like":
        con.execute("INSERT OR IGNORE INTO haebom_hearts (site_id, work_id, visitor_id, created_at) VALUES (?,?,?,?)",
                    (site, work, visitor, now_kst()))
    else:
        con.execute("DELETE FROM haebom_hearts WHERE site_id=? AND work_id=? AND visitor_id=?", (site, work, visitor))
    con.commit()
    cnt = con.execute("SELECT COUNT(*) FROM haebom_hearts WHERE site_id=? AND work_id=?", (site, work)).fetchone()[0]
    con.close()
    return jsonify({"ok": True, "hearts": {"count": cnt}, "liked": action == "like"})


@bp.route("/comments", methods=["GET", "POST", "OPTIONS"])
def comments():
    if request.method == "OPTIONS":
        return _preflight()
    if request.method == "GET":
        site = _clean(request.args.get("site_id"), 40)
        work = _clean(request.args.get("work_id"), 80)
        try:
            limit = max(1, min(MAX_PAGE, int(request.args.get("limit") or 50)))
        except ValueError:
            limit = 50
        if not (site and work):
            return jsonify({"ok": False, "code": "BAD_REQUEST", "message": "site_id, work_id 필요"}), 400
        con = connect()
        rows = con.execute(
            "SELECT id, author, body, status, reason, created_at FROM haebom_comments "
            "WHERE site_id=? AND work_id=? ORDER BY created_at DESC LIMIT ?", (site, work, limit)).fetchall()
        con.close()
        items = [dict(r) for r in rows]
        return jsonify({"ok": True, "comments": items, "count": len(items)})

    # POST — 서버 2차 감시
    j = request.get_json(silent=True) or {}
    site = _clean(j.get("site_id"), 40)
    work = _clean(j.get("work_id"), 80)
    visitor = _clean(j.get("visitor_id"), 40)
    author = _clean(j.get("author") or "익명 독자", MAX_AUTHOR) or "익명 독자"
    body = str(j.get("body") or "").strip()[:MAX_BODY]
    if not (site and work and visitor) or len(body) < 2:
        return jsonify({"ok": False, "code": "BAD_REQUEST", "message": "site_id, work_id, visitor_id, body(2자 이상) 필요"}), 400
    mod = moderate(body)
    if mod["verdict"] == "block":
        con = connect()
        con.execute("INSERT INTO haebom_mod_warnings (site_id, work_id, visitor_id, kind, reason, excerpt, warn_count, created_at) "
                    "VALUES (?,?,?,?,?,?,?,?)",
                    (site, work, visitor, "block", mod["reason"], body[:80], 1, now_kst()))
        con.commit(); con.close()
        return jsonify({"ok": False, "code": "BLOCKED", "reason": mod["reason"],
                        "message": "욕설·비방·스팸 표현이 감지되어 게시할 수 없습니다."})
    cid = "c" + uuid.uuid4().hex[:12]
    status = "hidden" if mod["verdict"] == "hide" else "visible"
    reason = mod["reason"] if status == "hidden" else ""
    stored = mod["masked"] if status == "hidden" else body
    con = connect()
    con.execute("INSERT INTO haebom_comments (id, site_id, work_id, author, body, status, reason, visitor_id, created_at) "
                "VALUES (?,?,?,?,?,?,?,?,?)", (cid, site, work, author, stored, status, reason, visitor, now_kst()))
    if status == "hidden":
        con.execute("INSERT INTO haebom_mod_warnings (site_id, work_id, visitor_id, kind, reason, excerpt, warn_count, created_at) "
                    "VALUES (?,?,?,?,?,?,?,?)", (site, work, visitor, "hide", reason, body[:80], 1, now_kst()))
    con.commit(); con.close()
    return jsonify({"ok": True, "comment": {"id": cid, "author": author, "body": stored, "status": status,
                                             "reason": reason, "created_at": now_kst()},
                    "moderation": {"verdict": mod["verdict"], "reason": mod["reason"]}})


@bp.route("/warnings", methods=["POST", "OPTIONS"])
def warnings_ep():
    if request.method == "OPTIONS":
        return _preflight()
    j = request.get_json(silent=True) or {}
    site = _clean(j.get("site_id"), 40); work = _clean(j.get("work_id"), 80)
    visitor = _clean(j.get("visitor_id"), 40); kind = _clean(j.get("kind") or "block", 12)
    if not (site and work and visitor):
        return jsonify({"ok": False, "code": "BAD_REQUEST"}), 400
    con = connect()
    con.execute("INSERT INTO haebom_mod_warnings (site_id, work_id, visitor_id, kind, reason, excerpt, warn_count, created_at) "
                "VALUES (?,?,?,?,?,?,?,?)",
                (site, work, visitor, kind, _clean(j.get("reason"), 40), _clean(j.get("excerpt"), 80),
                 int(j.get("warn_count") or 0), now_kst()))
    con.commit(); con.close()
    return jsonify({"ok": True})


def register_blueprint(app, url_prefix="/api/community"):
    """donjul-api(app.py)에 장착할 때: import haebom_community_api; haebom_community_api.register_blueprint(app)"""
    app.register_blueprint(bp, url_prefix=url_prefix)
    return [url_prefix + p for p in ("/health", "/summary", "/heart", "/comments", "/warnings")]


if __name__ == "__main__":
    app = Flask(__name__)
    register_blueprint(app)
    app.run(host="127.0.0.1", port=int(os.environ.get("PORT") or 8791), debug=False)
