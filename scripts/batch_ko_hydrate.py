#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""책을 나누다 · 구텐베르크 원문 학습관 — 이어받기 수화 배치 (0원 · 표준 라이브러리 전용)

용도
  1) state.json 에서 PENDING_HYDRATION(또는 미수화) 권을 예의 바르게 내려받아
     data/reader-glib/glib-<번호>.json 으로 만들고 catalog.json 에 추가한다.
  2) 오늘(Tier 1) 이미 반영된 441권은 건드리지 않으며, 남은 권·신규 배치만 처리한다.

실행
  python3 scripts/batch_ko_hydrate.py --state /workspace/work/gemini-hydration-ko/state.json --dry-run
  python3 scripts/batch_ko_hydrate.py --state /workspace/work/gemini-hydration-ko/state.json --publish --limit 50

원칙
  · 유료 API 0원 · User-Agent 는 HaebomLibraryHydrator/1.0 (서비스 식별용)
  · 요청 간 0.55초 간격 · 40초 타임아웃 · 3회 이내 재시도
  · 원문 전체 수록(요약·축약 금지) · 한국어 완역본 아님을 카탈로그에 정직 표기(ko_full=false)
"""
import argparse, json, os, re, sys, time, urllib.request, urllib.error, html

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UA = "HaebomLibraryHydrator/1.0 (https://wewinjps.github.io/haebom-library/; public-domain library curation)"
AI_KO = "본 도서의 기획·메타데이터 정리·한국어 안내 및 편집 보조 과정에는 2026년 시행 「인공지능 발전과 신뢰 기반 조성 등에 관한 기본법」에 따라 인공지능 기술이 활용되었으며, 원저작권이 만료된 퍼블릭 도메인 원문을 기반으로 해봄 (Haebom)이 단독 편집·검수하여 발행하였습니다."

def fetch_text(pg):
    urls = [
        f"https://www.gutenberg.org/cache/epub/{pg}/pg{pg}.txt",
        f"https://www.gutenberg.org/files/{pg}/{pg}-0.txt",
        f"https://www.gutenberg.org/files/{pg}/{pg}.txt",
        f"https://www.gutenberg.org/ebooks/{pg}.txt.utf-8",
        f"https://www.gutenberg.org/cache/epub/{pg}/pg{pg}-images.html",
    ]
    for u in urls:
        try:
            req = urllib.request.Request(u, headers={"User-Agent": UA, "Accept": "text/plain,text/html,*/*"})
            with urllib.request.urlopen(req, timeout=40) as r:
                data = r.read()
            if len(data) > 2000:
                txt = data.decode("utf-8", errors="replace")
                if u.endswith(".html"):
                    txt = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", txt, flags=re.S | re.I)
                    txt = re.sub(r"<br\s*/?>|</p>|</div>|</h\d>", "\n\n", txt, flags=re.I)
                    txt = re.sub(r"<[^>]+>", " ", txt)
                    txt = html.unescape(txt)
                return u, txt
        except urllib.error.HTTPError:
            continue
        except Exception:
            continue
        time.sleep(0.3)
    return None, None

def strip_pg(t):
    t = t.replace("\r\n", "\n").replace("\r", "\n")
    m = re.search(r"\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*\*\*\*", t, re.I)
    if m: t = t[m.end():]
    m = re.search(r"\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*", t, re.I)
    if m: t = t[:m.start()]
    return t.strip()

def build_blocks(body):
    chunks = [c.strip() for c in re.split(r"\n\s*\n+", body) if c.strip()]
    out, buf, blen, toc = [], [], 0, []
    def flush():
        nonlocal buf, blen
        if buf:
            out.append(["m", "\n\n".join(buf)]); buf = []; blen = 0
    for ch in chunks:
        one = " ".join(ch.split())
        if "\n" not in ch and len(one) <= 90 and re.match(r"^(chapter|book|part|act|scene|stave|letter|preface|introduction|prologue|epilogue)\b", one, re.I):
            flush(); out.append(["h", one]); toc.append({"i": len(out)-1, "t": one[:90]}); continue
        lines = [x.strip() for x in ch.split("\n") if x.strip()]
        p = "\n".join(lines) if len(lines) > 1 and (sum(len(x) for x in lines) / len(lines)) < 52 else " ".join(lines)
        buf.append(p); blen += len(p) + 2
        if blen >= 1500: flush()
    flush()
    return out, toc

def build_reader(rec, body):
    words = len(re.findall(r"[A-Za-z']+", body))
    blocks = [["s", "해봄 고전 학습판 · 구텐베르크 원문 시리즈"], ["h", rec["title_ko"]], ["p", rec["title_en"]],
              ["p", f"원작 · {rec.get('author') or rec.get('author_en','')}"], ["p", "편집·발행 · 해봄 (Haebom)"],
              ["s", "영문 원문 전체 수록 · 한국어 안내 학습판 (한국어 완역 본문 아님)"],
              ["h", "이 책에 대하여"], ["p", f"{rec.get('tagline') or ''} {rec.get('summary') or ''}".strip()],
              ["h", "판본 안내 — 영문 원문과 한국어 안내"],
              ["p", "이 책은 퍼블릭 도메인 영문 원문 전체를 수록한 ‘구텐베르크 원문 학습판’입니다. 한국어 완역 본문은 아직 수록되지 않았습니다. 원문은 Project Gutenberg 평문에서 머리말·꼬리말만 제거하고 삭제·축약 없이 수록했습니다."],
              ["h", "2026 AI 기본법 고지"], ["p", AI_KO],
              ["h", "ENGLISH ORIGINAL — " + rec["title_en"]]]
    toc = [{"i": 1, "t": "표지 · 판본 안내"}, {"i": 6, "t": "이 책에 대하여"}, {"i": 12, "t": "2026 AI 기본법 고지"}]
    en, et = build_blocks(body)
    off = len(blocks); blocks += en
    for x in et[:180]: toc.append({"i": x["i"] + off, "t": x["t"]})
    gid = rec.get("glib_id") or ("glib-%03d" % rec["catalog_no"])
    return gid, {"v": "2.2", "id": gid, "chars": sum(len(b[1]) for b in blocks), "toc": toc, "blocks": blocks}, words

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--state", default="/workspace/work/gemini-hydration-ko/state.json")
    ap.add_argument("--publish", action="store_true", help="catalog.json·reader 파일 실제 반영")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--limit", type=int, default=0)
    a = ap.parse_args()
    st = json.load(open(a.state, encoding="utf-8"))
    todo = [b for b in st["books"] if b["status"] == "PENDING_HYDRATION"]
    if a.limit: todo = todo[:a.limit]
    print("PENDING_HYDRATION", len(todo), "dry_run", a.dry_run or not a.publish)
    if a.dry_run or not a.publish:
        for b in todo: print(" -", b["batch"], b["book_id"], b["pg_id"], b["title_ko"])
        return
    catp = os.path.join(REPO, "data", "catalog.json")
    cat = json.load(open(catp, encoding="utf-8"))
    os.makedirs(os.path.join(REPO, "data", "reader-glib"), exist_ok=True)
    done = 0
    for b in todo:
        pg = b["pg_id"]
        url, txt = fetch_text(pg)
        time.sleep(0.55)
        if not txt: print("FAIL", b["book_id"], pg); continue
        body = strip_pg(txt)
        rec = {"catalog_no": b["catalog_no"], "title_ko": b["title_ko"], "title_en": b["title_en"], "author": b["author"],
               "author_en": b["author"], "tagline": "", "summary": "", "glib_id": b.get("glib_id") or ("glib-%03d" % b["catalog_no"])}
        gid, data, words = build_reader(rec, body)
        if words < 3000: print("SMALL", b["book_id"], words); continue
        json.dump(data, open(os.path.join(REPO, "data", "reader-glib", gid + ".json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
        entry = {"id": gid, "n": 57 + b["catalog_no"], "type": "gutenberg_guide", "wing": "glib", "cat_no": b["catalog_no"],
                 "title": b["title_ko"], "title_en": b["title_en"], "author": b["author"], "author_en": b["author"],
                 "year": None, "genre": "glib", "pages": max(12, round(words / 330)),
                 "cover": f"assets/covers/{gid}.webp", "toc": [x["t"] for x in data["toc"][:40]],
                 "blurb": " [영문 원문 전체 수록 · 한국어 안내 학습판 — 한국어 완역 본문은 아직 수록되지 않았습니다.]",
                 "reader": f"data/reader-glib/{gid}.json", "edition_label": "영문 원문 + 한국어 안내 학습판", "ko_full": False,
                 "lang_note": "영어 원문 + 한국어 안내 (한국어 완역 본문 미수록)", "pg_id": pg, "word_count_en": words,
                 "rights": "PUBLIC_DOMAIN_CLEARED", "ai_disclosure_ko": AI_KO}
        cat["books"] = [x for x in cat["books"] if x.get("id") != gid] + [entry]
        b["status"] = "PASS"; b["glib_id"] = gid; done += 1
        print("OK", b["book_id"], gid, words)
    json.dump(cat, open(catp, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    json.dump(st, open(a.state, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("published", done)

if __name__ == "__main__":
    main()
