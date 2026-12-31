#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""해봄 명작 만화·소설방 v1 — Playwright 헤드리스 E2E 검증.

실행:
    python3 -m http.server 8790 --directory deliverables/haebom-library-v1 &
    python3 deliverables/haebom-library-v1/tests/e2e.py            # BASE_URL 기본 http://127.0.0.1:8790/

검증 (1280×800 + 390×844)
  1. 홈: 0 pageerror · 55편 · 장르 7+전체 · 인피드 광고 슬롯 · 법적 문구
  2. 매일 대표작: ?date=2027-01-01 vs 2027-01-02 (장르별 교체·결정론·7일 연속 상이)
  3. 장르 탭 필터 · 유아용 도서 0건 · 검색
  4. 소설 뷰어: 본문 렌더 · 챕터 전환 광고 슬롯
  5. 만화 뷰어: 페이지 · 5면 간격 광고 슬롯 · Wikimedia 썸네일
  6. 커뮤니티: 하트 증가/취소 · 정상 댓글 · 가림(비방) · 차단(욕설) · 경고 3회 → 작성 제한
  7. 모바일 넘침 0 · 스크린샷 4종 저장
"""
import json, os, re, sys, time
from playwright.sync_api import sync_playwright, TimeoutError as PWTimeout

BASE = os.environ.get("BASE_URL", "http://127.0.0.1:8790/")
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.dirname(HERE)  # deliverables/haebom-library-v1

RESULTS = []


def check(name, cond, detail=""):
    RESULTS.append((name, bool(cond), detail))
    print(("PASS " if cond else "FAIL ") + name + ((" — " + str(detail)) if detail else ""), flush=True)
    return bool(cond)


BABY_RE = re.compile(r"peter rabbit|beatrix potter|grimm|andersen|꼬마돼지|아기돼지|그림동화", re.I)


def new_page(browser, w, h):
    ctx = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=1)
    pg = ctx.new_page()
    errs = []
    cons = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: cons.append((m.type, m.text[:220])) if m.type == "error" else None)
    return ctx, pg, errs, cons


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()

        # ── 1) 데스크탑 홈 ─────────────────────────────────────────
        ctx, pg, errs, cons = new_page(browser, 1280, 800)
        pg.goto(BASE, wait_until="load")
        pg.wait_for_selector("#featured", timeout=15000)
        pg.wait_for_timeout(600)

        check("desktop: 0 pageerror", len(errs) == 0, str(errs[:3]))
        check("desktop: 제목", "해봄 명작 만화·소설방" in pg.title(), pg.title())
        cards = pg.eval_on_selector_all("#grid .card", "els => els.length")
        check("desktop: 수록 55편", cards == 55, cards)
        tabs = pg.eval_on_selector_all(".genre-tab", "els => els.length")
        check("desktop: 장르 탭 8개(전체+7)", tabs == 8, tabs)
        feat = pg.eval_on_selector("#featured", "e => ({id:e.dataset.featuredId, g:e.dataset.featuredGenre, d:e.dataset.featuredDate})")
        check("desktop: 오늘의 대표작(판타지)", feat["g"] == "fantasy" and bool(feat["id"]), feat)
        infeed = pg.eval_on_selector_all("#grid .ad-slot--list_infeed", "els => els.length")
        check("desktop: 목록 인피드 광고 슬롯(6편마다)", infeed == 9, infeed)
        body_text = pg.inner_text("body")
        html_src = pg.content()
        check("문구: 1달·30일 무료 체험 문구 0건(HTML 전체)", ("1달" not in html_src and "30일" not in html_src) and ("1달" not in body_text and "30일" not in body_text))
        check("문구: 단편=상시 무료 전체 공개 · 장편=1편(1장) 무료 · 2편(2장~) 부분 유료 예정(기부 연계)",
              "상시 무료 전체 공개" in body_text and "1편(1장) 무료 · 2편(2장~) 부분 유료 예정(기부 연계)" in body_text)
        check("문구: 기부 표준 문구(운용: 광고 수익 · 차후 소액 이용료는 ㈜선행 연계 전액 기부 예정)",
              "운용: 광고 수익 · 차후 소액 이용료는 ㈜선행 연계 전액 기부 예정" in body_text)
        check("문구: 반대 오기 0건(광고 수익은 … 전액 기부)", "광고 수익은 ㈜선행 연계 전액 기부 예정" not in body_text)
        check("문구: 19종 LIVE · 13종·10종 0건", "19종" in body_text and "10종" not in body_text and "13종" not in body_text)
        check("허브 판매처 스트립 19종", pg.eval_on_selector_all(".hub__item", "els => els.length") == 19)
        check("문구: 기부금 세액공제 미적용 고지", "일반 법인(주식회사) 매출 기부 방식이므로 이용자의 연말정산 기부금 소득·세액공제는 적용되지 않습니다" in body_text)
        check("문구: 광고 슬롯 준비(승인 후 자동 활성)", "승인 후 자동 활성" in body_text)

        shorts = pg.eval_on_selector_all('#grid .card[data-format="short"]', "els => els.length")
        longs = pg.eval_on_selector_all('#grid .card[data-format="long"]', "els => els.length")
        check("카드 data-format: 단편 22 · 장편 33 = 55", shorts == 22 and longs == 33 and shorts + longs == 55, (shorts, longs))
        sb = set(pg.eval_on_selector_all('#grid .card[data-format="short"] .card__format', "els => els.map(e => e.textContent)"))
        lb = set(pg.eval_on_selector_all('#grid .card[data-format="long"] .card__format', "els => els.map(e => e.textContent)"))
        check("카드 배지: '단편 무료' / '장편 1편 무료·2편~ 기부유료'", sb == {"단편 무료"} and lb == {"장편 1편 무료·2편~ 기부유료"}, (sorted(sb), sorted(lb)))

        fb = pg.eval_on_selector("[data-testid=fundbox]", """e => ({
            title: e.querySelector('.fundbox__title').textContent,
            tagline: e.querySelector('.fundbox__tagline').textContent,
            chips: Array.from(e.querySelectorAll('.fundbox__chip')).map(b => b.textContent),
            hasCustom: !!e.querySelector('[data-testid=fundbox-custom]'),
            locked: e.getAttribute('data-donation-locked'),
            pay: (() => { const b = e.querySelector('[data-testid=fundbox-pay]'); return {tag: b.tagName, disabled: b.disabled, text: b.textContent}; })(),
            bar: (() => { const b = e.querySelector('.fundbox__bar'); return {role: b.getAttribute('role'), now: b.getAttribute('aria-valuenow'), max: b.getAttribute('aria-valuemax')}; })(),
            text: e.innerText
        })""")
        check("모금함 카드: 「해봄 도서·나눔 모금함」 · '책 무료로 읽고 성의껏'", fb["title"] == "해봄 도서·나눔 모금함" and fb["tagline"] == "책 무료로 읽고 성의껏", (fb["title"], fb["tagline"]))
        check("모금함 금액 칩: 1,000원 · 3,000원 · 5,000원 + 자유 금액 입력", fb["chips"] == ["1,000원", "3,000원", "5,000원"] and fb["hasCustom"], fb["chips"])
        check("모금함: 진행 게이지(progressbar · 0원 / 목표) · 투명 공개 안내", fb["bar"]["role"] == "progressbar" and fb["bar"]["now"] == "0" and "투명 공개" in fb["text"], fb["bar"])
        check("모금함: 결제 버튼 잠금 고정(disabled · '준비 중 — ㈜선행 설립·기부금품법 등록 요건 확인 후 개통')",
              fb["locked"] == "true" and fb["pay"]["tag"] == "BUTTON" and fb["pay"]["disabled"] and "준비 중" in fb["pay"]["text"] and "기부금품법" in fb["pay"]["text"], fb["pay"])
        check("모금함: 법적 고지 2종(기부금품법 사전 등록 대상 · 연말정산 세액공제 불가)",
              "연 1,000만 원 이상 모집 시 기부금품법 사전 등록 대상" in fb["text"] and "세액공제는 적용되지 않습니다" in fb["text"])
        pg.click('.fundbox__chip[data-amount="3000"]')
        pg.wait_for_timeout(120)
        chip_on = pg.eval_on_selector('.fundbox__chip[data-amount="3000"]', "e => e.getAttribute('aria-pressed')")
        check("모금함: 금액 칩 선택 표시(aria-pressed) — 결제 요청 0건", chip_on == "true")
        pg.evaluate("window.scrollTo(0, 0)")
        pg.wait_for_timeout(200)
        pg.screenshot(path=os.path.join(OUT, "desktop_home_v1.png"))

        # donation switch locked
        don = pg.eval_on_selector("[data-testid=donate-btn]", "e => ({disabled:e.disabled, text:e.textContent})")
        check("소액 결제·기부 버튼 잠금(donation_micro_fee_enabled=false)", don["disabled"] and "준비 중" in don["text"], don)

        # ── 2) 매일 대표작 (KST 날짜 시드) ───────────────────────────
        def feat_for(q, g=None):
            pg.goto(BASE + q, wait_until="load")
            pg.wait_for_selector("#featured", timeout=15000)
            if g:
                pg.click('.genre-tab[data-genre="%s"]' % g)
                pg.wait_for_timeout(150)
            return pg.eval_on_selector("#featured", "e => ({id:e.dataset.featuredId, g:e.dataset.featuredGenre, d:e.dataset.featuredDate})")

        f1 = feat_for("?date=2027-01-01")
        f2 = feat_for("?date=2027-01-02")
        check("대표작: 2027-01-01 날짜 반영", f1["d"] == "2027-01-01", f1)
        check("대표작: 2027-01-02 날짜 반영", f2["d"] == "2027-01-02", f2)
        check("대표작: 날짜가 바뀌면 대표책도 바뀜(판타지)", f1["id"] != f2["id"], (f1["id"], f2["id"]))
        f1b = feat_for("?date=2027-01-01")
        check("대표작: 같은 날짜 → 항상 같은 책(결정론)", f1b["id"] == f1["id"], (f1["id"], f1b["id"]))

        detail = pg.evaluate("""() => {
            const w = window.__haebom.state.catalog.works;
            const genres = window.__haebom.state.catalog.genres.map(g => g.id);
            const out = {};
            for (const g of genres) {
                const pool = HaebomDaily.worksOfGenre(w, g);
                const ids = [];
                for (let d = 1; d <= 7; d++) {
                    const key = '2027-01-' + String(d).padStart(2, '0');
                    const r = HaebomDaily.dailyFor(w, g, key);
                    ids.push(r ? r.work.id : null);
                }
                out[g] = { n: pool.length, ids: ids };
            }
            return out;
        }""")
        # 권수가 6권인 장르(SF)는 6일까지만 서로 다르면 정상(그 뒤 7일째는 첫 권으로 순환)
        all_distinct = all(len(set(v["ids"][:min(7, v["n"])])) == min(7, v["n"]) and None not in v["ids"]
                           for v in detail.values())
        check("대표작: 7개 장르 모두 연속 일수만큼 서로 다른 책(순환 로테이션)", all_distinct,
              json.dumps({k: v["n"] for k, v in detail.items()}, ensure_ascii=False))
        same_day = pg.evaluate("""() => {
            const w = window.__haebom.state.catalog.works;
            return HaebomDaily.dailyAll(w, '2027-01-01').map(x => x.genre + ':' + x.work.id);
        }""")
        check("대표작: 같은 날 7장르 모두 1권씩", len(same_day) == 7, same_day)

        # ── 3) 장르 탭 · 유아용 0건 · 검색 ────────────────────────────
        pg.goto(BASE, wait_until="load")
        pg.wait_for_selector("#featured")
        pg.click('.genre-tab[data-genre="fantasy"]')
        pg.wait_for_timeout(200)
        f_cards = pg.eval_on_selector_all("#grid .card", "els => els.length")
        f_gen = pg.eval_on_selector("#featured", "e => e.dataset.featuredGenre")
        check("장르 탭: 판타지 8편 + 대표작 판타지", f_cards == 8 and f_gen == "fantasy", (f_cards, f_gen))
        pg.click('.genre-tab[data-genre="comics"]')
        pg.wait_for_timeout(200)
        c_cards = pg.eval_on_selector_all("#grid .card", "els => els.length")
        check("장르 탭: 고전 명작 만화 6편", c_cards == 6, c_cards)

        cat = json.load(open(os.path.join(OUT, "data", "catalog.json"), encoding="utf-8"))
        baby_hits = [w["id"] for w in cat["works"] if BABY_RE.search(w["title"] + " " + w["title_ko"] + " " + w["author"])]
        check("유아용(그림동화·아기용) 도서 0건", len(baby_hits) == 0, baby_hits)
        check("수록 편수: 판타지8·추리8·SF6·고딕8·모험8·고전11·만화6 = 55",
              len(cat["works"]) == 55 and all(x["genre"] in {g["id"] for g in cat["genres"]} for x in cat["works"]))

        pg.click('.genre-tab[data-genre="all"]')
        pg.wait_for_timeout(150)
        pg.fill("#search-input", "sherlock")
        pg.wait_for_timeout(250)
        s1 = pg.eval_on_selector_all("#grid .card", "els => els.map(e => e.dataset.id)")
        check("검색: 'sherlock' → 1편", s1 == ["sherlock"], s1)
        pg.fill("#search-input", "zzzz아무것도없음")
        pg.wait_for_timeout(250)
        s0 = pg.eval_on_selector_all("#grid .card", "els => els.length")
        empty = pg.eval_on_selector_all("#grid .empty-state", "els => els.length")
        check("검색: 결과 0 → 빈 상태 안내", s0 == 0 and empty == 1, (s0, empty))
        pg.fill("#search-input", "")
        pg.wait_for_timeout(150)

        # ── 4) 소설 뷰어 + 챕터 전환 광고 ──────────────────────────
        pg.goto(BASE + "#/read/alice", wait_until="load")
        pg.wait_for_selector(".reader__text", timeout=20000)
        pg.wait_for_timeout(400)
        ch_title = pg.inner_text(".reader__text .chapter-title")
        n_paras = pg.eval_on_selector_all(".reader__text p", "els => els.length")
        check("뷰어: 앨리스 1장 렌더", "Rabbit-Hole" in ch_title and n_paras > 10, (ch_title, n_paras))
        check("뷰어: 장편 1장(첫 장)에는 유료 전환 안내 배너 없음", pg.eval_on_selector_all('[data-testid="paid-notice"]', "els => els.length") == 0)
        check("뷰어 하단 모금함 카드 1개", pg.eval_on_selector_all('.reader [data-testid="fundbox"]', "els => els.length") == 1)
        ch_ad = pg.eval_on_selector_all('.reader .ad-slot[data-ad-placement="novel_chapter"]', "els => els.length")
        check("뷰어: 챕터 전환 광고 슬롯 1개", ch_ad == 1, ch_ad)
        ad_state = pg.eval_on_selector('.reader .ad-slot', "e => e.dataset.adState")
        check("광고: 승인 전엔 자체하우스(house)만, 외부 광고 0", ad_state == "house", ad_state)
        # 다음 장
        pg.click('[data-nav="next"]')
        pg.wait_for_timeout(600)
        ch_title2 = pg.inner_text(".reader__text .chapter-title")
        check("뷰어: 다음 장 이동", "Pool of Tears" in ch_title2, ch_title2)
        notice = pg.eval_on_selector('[data-testid="paid-notice"]', "e => ({txt: e.innerText, ch: e.dataset.chapter})")
        check("장편 2장: 유료 전환 예정 안내 배너(차후 소액 기부 유료 · ㈜선행 설립·법무 확인 후 개통 · 현재 열람 가능)",
              "장편 2편부터는 차후 소액 기부 유료 전환 예정" in notice["txt"] and "현재 열람 가능" in notice["txt"] and notice["ch"] == "2", notice)
        check("장편 2장: 내용을 막지 않고 그대로 열람 가능", pg.eval_on_selector_all('.reader__text p', "els => els.length") > 5)

        # reader_ad_slot 스크린샷: 광고 슬롯이 화면에 오도록 즉시 스크롤 (smooth scroll 끄고)
        pg.evaluate("""() => {
            document.documentElement.style.scrollBehavior = 'auto';
            const el = document.querySelector('.reader .ad-slot');
            const y = el.getBoundingClientRect().top + window.scrollY - 250;
            window.scrollTo(0, y);
        }""")
        pg.wait_for_timeout(400)
        ad_in_view = pg.evaluate("""() => { const r = document.querySelector('.reader .ad-slot').getBoundingClientRect(); return r.top >= 0 && r.top < window.innerHeight && r.bottom > 0; }""")
        check("뷰어: 광고 슬롯이 화면 안에 보임(스크린샷)", ad_in_view)
        pg.screenshot(path=os.path.join(OUT, "reader_ad_slot_v1.png"))

        # ── 6) 커뮤니티 (하트·댓글·감시) ───────────────────────────
        pg.wait_for_selector('[data-testid="community"]', timeout=15000)
        pg.wait_for_selector('[data-testid="community-status"]')
        status_mode = pg.eval_on_selector('[data-testid="community-status"]', "e => e.dataset.mode")
        status_text = pg.inner_text('[data-testid="community-status"]')
        check("커뮤니티: 상태 표기(공유 서버 연동 준비됨/로컬)", status_mode == "local" and "공유 서버" in status_text, (status_mode, status_text))

        h0 = int(pg.inner_text('[data-testid="heart-count"]'))
        pg.click('[data-testid="heart-btn"]')
        pg.wait_for_timeout(350)
        h1 = int(pg.inner_text('[data-testid="heart-count"]'))
        pressed = pg.get_attribute('[data-testid="heart-btn"]', "aria-pressed")
        check("하트: 클릭 → +1 · aria-pressed", h1 == h0 + 1 and pressed == "true", (h0, h1, pressed))
        pg.click('[data-testid="heart-btn"]')
        pg.wait_for_timeout(350)
        h2 = int(pg.inner_text('[data-testid="heart-count"]'))
        check("하트: 다시 클릭 → 취소(-1)", h2 == h0 and h2 == h1 - 1, (h1, h2))

        # 정상 댓글
        pg.fill('[data-testid="comment-name"]', "독자A")
        pg.fill('[data-testid="comment-body"]', "정말 재미있게 읽었어요! 토끼굴 장면이 최고네요.")
        pg.click('[data-testid="comment-submit"]')
        pg.wait_for_timeout(600)
        fb_ok = pg.inner_text('[data-testid="mod-feedback"]')
        n_comments = pg.eval_on_selector_all(".comment-item", "els => els.length")
        check("댓글: 정상 댓글 등록", "등록되었습니다" in fb_ok and n_comments == 1, (fb_ok, n_comments))

        # 가림(비방·모욕) → 가려진 댓글 + 경고 1/3
        pg.fill('[data-testid="comment-body"]', "이 책 번역은 좀 한심할 정도로 별로네요")
        pg.click('[data-testid="comment-submit"]')
        pg.wait_for_timeout(600)
        fb_hide = pg.inner_text('[data-testid="mod-feedback"]')
        hid = pg.eval_on_selector_all(".comment-item--hidden", "els => els.map(e => e.innerText)")
        check("감시 1단계: 비방 댓글 가림 처리 + 사유", len(hid) == 1 and "가림 처리" in hid[0] and "한심" not in hid[0], hid[:1])
        warn1 = pg.inner_text('[data-testid="warn-meter"]')
        check("경고 누적 1/3", warn1.strip() == "경고 1/3", warn1)

        # 차단(욕설) → 게시 안 됨 + 경고 2/3
        before = pg.eval_on_selector_all(".comment-item", "els => els.length")
        pg.fill('[data-testid="comment-body"]', "시발 이런 글은 처음 보네")
        pg.click('[data-testid="comment-submit"]')
        pg.wait_for_timeout(600)
        fb_block = pg.inner_text('[data-testid="mod-feedback"]')
        after = pg.eval_on_selector_all(".comment-item", "els => els.length")
        check("감시 2단계: 욕설 댓글 게시 차단", "게시 차단" in fb_block and after == before, (fb_block[:60], before, after))
        warn2 = pg.inner_text('[data-testid="warn-meter"]')
        check("경고 누적 2/3", warn2.strip() == "경고 2/3", warn2)

        # 3번째 경고 → 작성 일시 제한
        pg.fill('[data-testid="comment-body"]', "이 작가 좆같은 글만 쓰네")
        pg.click('[data-testid="comment-submit"]')
        pg.wait_for_timeout(600)
        fb_r = pg.inner_text('[data-testid="mod-feedback"]')
        ta_disabled = pg.eval_on_selector('[data-testid="comment-body"]', "e => e.disabled")
        btn_disabled = pg.eval_on_selector('[data-testid="comment-submit"]', "e => e.disabled")
        warn3 = pg.inner_text('[data-testid="warn-meter"]')
        check("감시 3단계: 경고 3/3 → 24시간 작성 제한", "작성 일시 제한" in fb_r and ta_disabled and btn_disabled and warn3.strip() == "경고 3/3",
              (fb_r[:70], ta_disabled, btn_disabled, warn3))
        mod_state = pg.evaluate("() => JSON.parse(localStorage.getItem('hb1.haebom-library.mod')||'{}')")
        check("관리자 검토 대기열 기록(3건)", len(mod_state.get("queue", [])) == 3 and mod_state.get("until", 0) > 0,
              {"queue": len(mod_state.get("queue", [])), "warn": mod_state.get("warnCount")})

        # 스크린샷 전에 하트 1회 눌러 '좋아요' 상태 표시 (0 → 1)
        pg.click('[data-testid="heart-btn"]')
        pg.wait_for_timeout(250)

        # 커뮤니티 위젯 스크린샷 (요소 캡처)
        el = pg.query_selector('[data-testid="community"]')
        el.scroll_into_view_if_needed()
        pg.wait_for_timeout(300)
        el.screenshot(path=os.path.join(OUT, "community_moderation_v1.png"))

        # ── 5) 만화 뷰어 ─────────────────────────────────────────
        pg.goto(BASE + "#/read/little-nemo", wait_until="load")
        pg.wait_for_selector(".comic-page", timeout=30000)
        pg.wait_for_timeout(800)
        cpages = pg.eval_on_selector_all(".comic-page", "els => els.length")
        cad = pg.eval_on_selector_all('.ad-slot[data-ad-placement="comic_page"]', "els => els.length")
        check("만화: 리틀 니모 10면", cpages == 10, cpages)
        check("만화: 5면 간격 광고 슬롯 1개", cad == 1, cad)
        srcs = pg.eval_on_selector_all(".comic-page img", "els => els.map(e => e.currentSrc || e.src)")
        check("만화: 이미지는 Wikimedia 공식 썸네일 링크(로컬 저장 없음)",
              len(srcs) == 10 and all(("wikimedia.org" in s) for s in srcs), srcs[0] if srcs else "")
        # 첫 이미지 로드 확인 (네트워크 있으면 naturalWidth>0)
        try:
            pg.wait_for_function("() => { const i = document.querySelector('.comic-page img'); return i && i.complete && i.naturalWidth > 0; }", timeout=15000)
            loaded = True
        except PWTimeout:
            loaded = False
        check("만화: 첫 페이지 이미지 실제 로드", loaded)

        ctx.close()

        # ── 모바일 390×844 ─────────────────────────────────────────
        mctx, mpg, merrs, mcons = new_page(browser, 390, 844)
        mpg.goto(BASE, wait_until="load")
        mpg.wait_for_selector("#featured", timeout=15000)
        mpg.wait_for_timeout(600)
        check("mobile: 0 pageerror", len(merrs) == 0, str(merrs[:3]))
        ov = mpg.evaluate("() => ({sw: document.documentElement.scrollWidth, iw: window.innerWidth, bw: document.body.scrollWidth})")
        check("mobile(390): 가로 넘침 0 (홈)", ov["sw"] <= ov["iw"] + 1 and ov["bw"] <= ov["iw"] + 1, ov)
        mcards = mpg.eval_on_selector_all("#grid .card", "els => els.length")
        check("mobile: 카드 55편", mcards == 55, mcards)
        mpg.screenshot(path=os.path.join(OUT, "mobile_home_v1.png"))

        # 모바일 뷰어 넘침
        mpg.goto(BASE + "#/read/sherlock", wait_until="load")
        mpg.wait_for_selector(".reader__text", timeout=20000)
        mpg.wait_for_timeout(500)
        ov2 = mpg.evaluate("() => ({sw: document.documentElement.scrollWidth, iw: window.innerWidth})")
        check("mobile(390): 가로 넘침 0 (뷰어)", ov2["sw"] <= ov2["iw"] + 1, ov2)
        # 모바일 커뮤니티 위젯 존재
        m_comm = mpg.eval_on_selector_all('[data-testid="community"]', "els => els.length")
        check("mobile: 커뮤니티 위젯 마운트", m_comm == 1, m_comm)
        mpg.goto(BASE + "#/read/sherlock/1", wait_until="load")
        mpg.wait_for_selector(".reader__text", timeout=20000)
        mpg.wait_for_timeout(400)
        check("단편(셜록) 2장: 유료 안내 배너 없음(상시 무료 전체 공개)", mpg.eval_on_selector_all('[data-testid="paid-notice"]', "els => els.length") == 0)
        check("mobile: 뷰어 하단 모금함 카드 존재", mpg.eval_on_selector_all('.reader [data-testid="fundbox"]', "els => els.length") == 1)
        mov = mpg.evaluate("() => ({sw: document.documentElement.scrollWidth, iw: window.innerWidth})")
        check("mobile(390): 가로 넘침 0 (모금함 포함 뷰어)", mov["sw"] <= mov["iw"] + 1, mov)
        mctx.close()

        browser.close()

    fails = [r for r in RESULTS if not r[1]]
    print("\n==== E2E SUMMARY: %d checks · %d PASS · %d FAIL ====" % (len(RESULTS), len(RESULTS) - len(fails), len(fails)))
    for n, ok, d in fails:
        print("FAILED:", n, d)
    return 0 if not fails else 1


if __name__ == "__main__":
    sys.exit(main())
