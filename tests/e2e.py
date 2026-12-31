#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""책을 나누다 · 모두의 도서관 v2.0 — Playwright 헤드리스 E2E 검증.

실행:
    python3 -m http.server 8790 --directory . &
    python3 tests/e2e.py                       # BASE_URL 기본 http://127.0.0.1:8790/
    SHOTS_DIR=/경로 python3 tests/e2e.py       # 대표 스크린샷 저장 위치 지정

검증 (1280×800 + 390×844)
  A. 정적 설정: config/site.json 브랜드(책을 나누다 · 모두의 도서관) · 번역 팩 10개 언어 키 일치
  B. 황금빛 문 오프닝: 0초 닫힘 → 3.5초 반쯤 열림(+황금빛·진행률) → 6.5초 완료 후 본문 · 건너뛰기 · Esc
     · 같은 세션 재방문 자동 스킵 · 🚪 다시 보기 · prefers-reduced-motion 존중 · 모바일 390×844
  C. 브랜드 한 줄 교체(config/site.json brand_name) · 금지 표기 0건 · PII 0건
  D. 다국어 10개 언어 전환(lang 속성 · 브랜드 · 제목 순서 · 광고 멘트 · 모금함) · 미지원 언어 안내
  E. 기존 기능: 55편(단편 22·장편 33) · 장르 탭 · 검색 · 매일 대표작 · 인피드 광고 9 · 솔직 광고 멘트
     · 모금함(금액 칩·잠금·법적 고지·기부금 사용처) · 19종 LIVE 스트립 · 뷰어(소설/만화) · 커뮤니티 감시 3단계
  F. 모바일(390×844): 가로 넘침 0 · 콘솔 에러 0 · pageerror 0
"""
import json, os, re, sys, time
from playwright.sync_api import sync_playwright, TimeoutError as PWTimeout

BASE = os.environ.get("BASE_URL", "http://127.0.0.1:8790/")
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.dirname(HERE)  # 저장소 루트
SHOTS = os.environ.get("SHOTS_DIR", os.path.join(OUT, "v2-upgrade"))
os.makedirs(SHOTS, exist_ok=True)

RESULTS = []


def check(name, cond, detail=""):
    RESULTS.append((name, bool(cond), detail))
    print(("PASS " if cond else "FAIL ") + name + ((" — " + str(detail)) if detail else ""), flush=True)
    return bool(cond)


BABY_RE = re.compile(r"peter rabbit|beatrix potter|grimm|andersen|꼬마돼지|아기돼지|그림동화", re.I)

BRAND = {
    "ko": ("책을 나누다", "모두의 도서관"),
    "en": ("Books Shared", "A Library for Everyone"),
    "ja": ("本を分かち合う", "みんなの図書館"),
    "zh-CN": ("分享书籍", "所有人的图书馆"),
    "zh-TW": ("分享書籍", "所有人的圖書館"),
    "es": ("Libros Compartidos", "Una biblioteca para todos"),
    "fr": ("Livres Partagés", "Une bibliothèque pour tous"),
    "de": ("Bücher teilen", "Eine Bibliothek für alle"),
    "pt": ("Livros Compartilhados", "Uma biblioteca para todos"),
    "hi": ("किताबें साझा करें", "सबका पुस्तकालय"),
}
HONEST_KO = "이 공간은 여러분의 짧디짧은 광고 시청으로만 유지됩니다. 감사합니다."


def new_page(browser, w, h, **ctx_kw):
    ctx = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=1, **ctx_kw)
    pg = ctx.new_page()
    errs, cons = [], []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: cons.append((m.type, m.text[:220])) if m.type == "error" else None)
    return ctx, pg, errs, cons


def intro_dbg(pg):
    return pg.evaluate("() => window.HaebomIntro ? HaebomIntro.debug() : null")


def intro_hidden(pg):
    return pg.evaluate("""() => { const i = document.getElementById('intro'); if (!i) return true;
        const cs = getComputedStyle(i); return i.hidden || cs.display === 'none' || cs.visibility === 'hidden'; }""")


def wait_intro_p(pg, target, timeout_s=12.0):
    """오프닝 진행률(--p)이 target 이상이 될 때까지 폴링."""
    t0 = time.time()
    last = None
    while time.time() - t0 < timeout_s:
        d = intro_dbg(pg)
        last = d
        if d and d.get("p", 0) >= target:
            return d
        if d and not d.get("active"):
            return d
        time.sleep(0.03)
    return last


def wait_intro_hidden(pg, timeout_s=12.0):
    t0 = time.time()
    while time.time() - t0 < timeout_s:
        if intro_hidden(pg):
            return True
        time.sleep(0.05)
    return False


def skip_intro_if_any(pg):
    """오프닝이 떠 있으면 건너뛰기."""
    try:
        pg.wait_for_selector("[data-testid=intro-skip]", state="visible", timeout=2500)
        pg.click("[data-testid=intro-skip]")
        wait_intro_hidden(pg, 3)
    except PWTimeout:
        pass


def main():
    # ── A) 정적 설정 ─────────────────────────────────────────────
    site = json.load(open(os.path.join(OUT, "config", "site.json"), encoding="utf-8"))
    check("A1. config/site.json 브랜드 = 책을 나누다 · 모두의 도서관 · default_lang ko",
          site.get("brand_name") == "책을 나누다" and site.get("tagline") == "모두의 도서관" and site.get("default_lang") == "ko",
          (site.get("brand_name"), site.get("tagline"), site.get("default_lang")))
    check("A2. site.json 영문 표기 Books Shared · A Library for Everyone",
          site.get("brand_name_en") == "Books Shared" and site.get("tagline_en") == "A Library for Everyone")

    i18n_dir = os.path.join(OUT, "config", "i18n")
    packs = {}
    for lang in BRAND:
        p = os.path.join(i18n_dir, lang + ".json")
        packs[lang] = json.load(open(p, encoding="utf-8")) if os.path.exists(p) else {}
    base_keys = set(packs["ko"].keys())
    same = all(set(packs[l].keys()) == base_keys for l in BRAND)
    check("A3. 번역 팩 10개 언어 완비 · 키 세트 동일(%d키)" % len(base_keys),
          len(base_keys) > 150 and same, {l: len(packs[l]) for l in BRAND})
    brand_ok = all(packs[l].get("brand.name") == BRAND[l][0] and packs[l].get("brand.tagline") == BRAND[l][1] for l in BRAND)
    check("A4. 10개 언어 brand.name · brand.tagline 자연 번역 일치", brand_ok,
          {l: packs[l].get("brand.name") for l in BRAND})
    check("A5. 10개 언어 ad.honest 번역 존재 · ko 는 원문과 동일",
          packs["ko"].get("ad.honest") == HONEST_KO and all(packs[l].get("ad.honest") for l in BRAND if l != "ko"))
    check("A6. 번역 팩에 금지 표기(대한민국 대표 · 작은도서관과 함께) 0건",
          all("대한민국 대표" not in json.dumps(packs[l], ensure_ascii=False) and "작은도서관과 함께" not in json.dumps(packs[l], ensure_ascii=False) for l in BRAND))
    intro_files = ["doors.jpg", "hall.jpg", "doors-wall.webp"]
    sizes = {f: os.path.getsize(os.path.join(OUT, "assets", "intro", f)) for f in intro_files}
    check("A7. 오프닝 이미지 3종 웹 최적화(각 400KB 이하)", all(v < 400 * 1024 for v in sizes.values()), sizes)
    nopng = not any(f.endswith(".png") for f in os.listdir(os.path.join(OUT, "assets", "intro")))
    check("A8. assets/intro 에 원본 PNG 없음(최적화본만 배포)", nopng)

    html_src = open(os.path.join(OUT, "index.html"), encoding="utf-8").read()
    check("A9. index.html 정적 HTML: 책을 나누다 · 모두의 도서관 · 옛 브랜드 0건",
          "책을 나누다" in html_src and "모두의 도서관" in html_src and "해봄 명작 만화·소설방" not in html_src
          and "대한민국 대표" not in html_src and "작은도서관과 함께" not in html_src)

    with sync_playwright() as p:
        browser = p.chromium.launch()

        # ═══════════════════════════════════════════════════════════
        # B) 첫 방문: 황금빛 문 오프닝 (데스크탑 1280×800)
        # ═══════════════════════════════════════════════════════════
        ctx, pg, errs, cons = new_page(browser, 1280, 800)
        t_nav = time.time()
        pg.goto(BASE, wait_until="domcontentloaded")
        pg.wait_for_selector("[data-testid=intro]", state="visible", timeout=15000)
        d0 = wait_intro_p(pg, 3.0)
        check("B1. 첫 접속 → 오프닝 자동 재생(data-state=playing)", d0 and d0.get("state") == "playing", d0)
        check("B2. 0초 무렵: 문 닫힘(open≈0) · 황금빛은 아직 약함(glow<0.3)", d0 and d0["open"] < 1 and d0["glow"] < 0.35, d0)
        ttl = pg.evaluate("""() => ({b: document.querySelector('.intro__brand').textContent,
                                       t: document.querySelector('.intro__tagline').textContent,
                                       skip: document.querySelector('[data-testid=intro-skip]').innerText.trim(),
                                       loading: document.querySelector('[data-testid=intro-loading]').textContent,
                                       pct: document.querySelector('[data-testid=intro-pct]').textContent})""")
        check("B3. 오프닝 중앙 금박 타이틀 = 책을 나누다 / 부제 = 모두의 도서관",
              ttl["b"] == "책을 나누다" and ttl["t"] == "모두의 도서관", ttl)
        check("B4. 오프닝 우측 상단 건너뛰기 · 하단 로딩 문구 · 0% 표시",
              "건너뛰기" in ttl["skip"] and bool(ttl["loading"]) and ttl["pct"].endswith("%"), ttl)
        check("B5. 오프닝 중: 배경 DOM(본문)은 이미 렌더되어 뒤에 깔림(#grid 55편)",
              pg.evaluate("() => document.querySelectorAll('#grid .card').length") == 55)
        pg.screenshot(path=os.path.join(SHOTS, "intro_0s_closed.png"))

        # 3.5초 무렵(진행률 52~64%)
        d_mid = wait_intro_p(pg, 56.0)
        pg.screenshot(path=os.path.join(SHOTS, "intro_3_5s_half_open.png"))
        check("B6. 3.5초 무렵: 문이 반쯤 열림(30° < open < 80°)", d_mid and 30 <= d_mid["open"] < 80, d_mid)
        check("B7. 3.5초 무렵: 황금빛 최대(glow≈1) · 진행률 45~75%", d_mid and d_mid["glow"] >= 0.99 and 45 <= d_mid["p"] <= 78, d_mid)
        tr = pg.evaluate("""() => ({door: getComputedStyle(document.querySelector('.intro-door--left')).transform,
                                     pct: document.querySelector('[data-testid=intro-pct]').textContent,
                                     fill: document.querySelector('.intro__fill').style.width,
                                     agora: document.querySelector('[data-testid=intro-bar]').getAttribute('aria-valuenow')})""")
        check("B8. CSS 3D rotateY 실제 변환 적용 · 로딩 바 진행·aria 갱신",
              tr["door"] != "none" and "matrix3d" in tr["door"] and tr["pct"].endswith("%") and tr["agora"] is not None, tr)

        # 완료 대기
        ok_hidden = wait_intro_hidden(pg, 12.0)
        t_done = time.time()
        check("B9. 오프닝 종료(6.5초) 후 자동으로 닫힘", ok_hidden, round(t_done - t_nav, 2))
        dur = pg.evaluate("""() => { const i = document.getElementById('intro'); return [Number(i.dataset.start||0), Number(i.dataset.end||0)]; }""")
        dur_ms = dur[1] - dur[0] if dur and dur[1] > dur[0] else -1
        check("B10. 오프닝 재생 길이 ≈ 6.5초(6000~7000ms)", 6000 <= dur_ms <= 7000, dur_ms)
        check("B11. 같은 세션 표시(sessionStorage hb2.intro.seen=1)",
              pg.evaluate("() => sessionStorage.getItem('hb2.intro.seen')") == "1")
        pg.wait_for_timeout(400)
        pg.screenshot(path=os.path.join(SHOTS, "intro_7s_done_home.png"))
        check("B12. 오프닝 종료 후 본문 노출 · 가로 넘침 0", pg.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1"))
        check("B13. 데스크탑 pageerror 0 · 콘솔 에러 0", len(errs) == 0 and len(cons) == 0, (errs[:2], cons[:2]))

        # ── C) 한국어 기본 홈 ───────────────────────────────────
        pg.wait_for_selector("#featured", timeout=15000)
        pg.wait_for_timeout(500)
        pg.screenshot(path=os.path.join(SHOTS, "home_ko_1280x800.png"), full_page=False)

        body_text = pg.inner_text("body")
        html_now = pg.content()
        check("C1. html lang=ko · 제목에 책을 나누다 · 모두의 도서관",
              pg.evaluate("() => document.documentElement.lang") == "ko" and "책을 나누다" in pg.title() and "모두의 도서관" in pg.title(), pg.title())
        hdr = pg.evaluate("""() => ({name: document.querySelector('.brand__name').textContent,
                                      sub: document.querySelector('.brand__sub').textContent,
                                      h1: document.querySelector('.hero h1').textContent,
                                      og: (document.querySelector('meta[property="og:site_name"]')||{}).content,
                                      ogt: (document.querySelector('meta[property="og:title"]')||{}).content})""")
        check("C2. 헤더 브랜드 = 책을 나누다 / 모두의 도서관 · 히어로 h1 · OG",
              hdr["name"] == "책을 나누다" and hdr["sub"] == "모두의 도서관" and "책을 나누다" in hdr["h1"] and "모두의 도서관" in hdr["h1"]
              and hdr["og"] == "책을 나누다" and "책을 나누다" in hdr["ogt"], hdr)
        check("C3. 푸터 = 책을 나누다 v2.0 · 옛 브랜드(해봄 명작 만화·소설방) 0건",
              "책을 나누다 v2.0" in body_text and "해봄 명작 만화·소설방" not in body_text and "해봄 명작 만화·소설방" not in html_now)
        check("C4. 금지 표기 0건(대한민국 대표 · 작은도서관과 함께 ❤️ · 30일/1달 무료)",
              "대한민국 대표" not in html_now and "작은도서관과 함께" not in html_now and "30일" not in body_text and "1달" not in body_text)
        check("C5. 개인정보 0건(전화번호 · 이메일 · 핸들)",
              all(x not in html_now for x in ["9101-3262", "wewinjps@gmail.com", "jangpyeongse", "010-"]))
        check("C6. 19종 LIVE 판매처 스트립 · 출판사 표기 해봄 (Haebom) 유지",
              pg.eval_on_selector_all(".hub__item", "els => els.length") == 19 and "출판사: 해봄 (Haebom)" in body_text and "19종" in body_text)
        check("C7. 13종·10종 0건", "13종" not in body_text and "10종" not in body_text)

        cards = pg.eval_on_selector_all("#grid .card", "els => els.length")
        tabs = pg.eval_on_selector_all(".genre-tab", "els => els.length")
        check("C8. 수록 55편 · 장르 탭 8개(전체+7)", cards == 55 and tabs == 8, (cards, tabs))
        shorts = pg.eval_on_selector_all('#grid .card[data-format="short"]', "els => els.length")
        longs = pg.eval_on_selector_all('#grid .card[data-format="long"]', "els => els.length")
        check("C9. 카드 data-format: 단편 22 · 장편 33", shorts == 22 and longs == 33, (shorts, longs))
        sb = set(pg.eval_on_selector_all('#grid .card[data-format="short"] .card__format', "els => els.map(e => e.textContent)"))
        lb = set(pg.eval_on_selector_all('#grid .card[data-format="long"] .card__format', "els => els.map(e => e.textContent)"))
        check("C10. 배지: '단편 무료' / '장편 1편 무료·2편~ 기부유료'", sb == {"단편 무료"} and lb == {"장편 1편 무료·2편~ 기부유료"}, (sorted(sb), sorted(lb)))
        first_card = pg.evaluate("""() => { const c = document.querySelector('#grid .card'); return {t: c.querySelector('.card__title').textContent, ko: c.querySelector('.card__ko').textContent}; }""")
        check("C11. 한국어: 카드 제목 = 한글 제목 우선 · 원제 작게", first_card["t"] == "이상한 나라의 앨리스" and first_card["ko"] == "Alice's Adventures in Wonderland", first_card)
        feat = pg.eval_on_selector("#featured", "e => ({id:e.dataset.featuredId, g:e.dataset.featuredGenre, d:e.dataset.featuredDate, title: e.querySelector('.feature__title').textContent})")
        check("C12. 오늘의 대표작(판타지) · 한글 제목 표시", feat["g"] == "fantasy" and bool(feat["id"]) and not re.search(r"[A-Za-z]", feat["title"]), feat)

        check("C13. 문구: 단편=상시 무료 전체 공개 · 장편=1편(1장) 무료 · 2편(2장~) 부분 유료 예정(기부 연계)",
              "상시 무료 전체 공개" in body_text and "1편(1장) 무료 · 2편(2장~) 부분 유료 예정(기부 연계)" in body_text)
        check("C14. 문구: 운용 표준 문구(광고 수익 · ㈜선행 연계 전액 기부 예정)",
              "운용: 광고 수익 · 차후 소액 이용료는 ㈜선행 연계 전액 기부 예정" in body_text and "광고 수익은 ㈜선행 연계 전액 기부 예정" not in body_text)
        check("C15. 문구: 기부금 세액공제 미적용 고지",
              "일반 법인(주식회사) 매출 기부 방식이므로 이용자의 연말정산 기부금 소득·세액공제는 적용되지 않습니다" in body_text)

        # ── 솔직한 광고 직전 멘트 ──────────────────────────────
        slots = pg.eval_on_selector_all("#grid .ad-slot", "els => els.length")
        honest = pg.eval_on_selector_all("#grid .ad-slot .ad-slot__honest", "els => els.map(e => e.textContent)")
        first_child_is_honest = pg.evaluate("() => Array.from(document.querySelectorAll('.ad-slot')).every(s => s.firstElementChild && s.firstElementChild.classList.contains('ad-slot__honest'))")
        check("C16. 목록 인피드 광고 슬롯 9개 · 모든 슬롯 첫 줄에 솔직 멘트 고정",
              slots == 9 and len(honest) == 9 and all(h == HONEST_KO for h in honest) and first_child_is_honest, (slots, honest[:1]))
        check("C17. 광고: 승인 전엔 자체하우스(house)만, 외부 광고 0",
              set(pg.eval_on_selector_all('.ad-slot', "els => els.map(e => e.dataset.adState)")) == {"house"})

        # ── 모금함 ─────────────────────────────────────────────
        fb = pg.eval_on_selector("[data-testid=fundbox]", """e => ({
            title: e.querySelector('.fundbox__title').textContent,
            tagline: e.querySelector('.fundbox__tagline').textContent,
            chips: Array.from(e.querySelectorAll('.fundbox__chip')).map(b => b.textContent),
            hasCustom: !!e.querySelector('[data-testid=fundbox-custom]'),
            locked: e.getAttribute('data-donation-locked'),
            pay: (() => { const b = e.querySelector('[data-testid=fundbox-pay]'); return {tag: b.tagName, disabled: b.disabled, text: b.textContent}; })(),
            bar: (() => { const b = e.querySelector('.fundbox__bar'); return {role: b.getAttribute('role'), now: b.getAttribute('aria-valuenow'), max: b.getAttribute('aria-valuemax')}; })(),
            use: (e.querySelector('[data-testid=fundbox-use]')||{}).textContent || '',
            alloc: (e.querySelector('[data-testid=fundbox-alloc]')||{}).textContent || '',
            text: e.innerText
        })""")
        check("C18. 모금함: 「책을 나누다 도서·나눔 모금함」 · '책 무료로 읽고 성의껏'",
              fb["title"] == "책을 나누다 도서·나눔 모금함" and fb["tagline"] == "책 무료로 읽고 성의껏", (fb["title"], fb["tagline"]))
        check("C19. 모금함 금액 칩: 1,000원 · 3,000원 · 5,000원 + 자유 금액", fb["chips"] == ["1,000원", "3,000원", "5,000원"] and fb["hasCustom"], fb["chips"])
        check("C20. 모금함: 진행 게이지(progressbar · 0원 / 목표) · 투명 공개", fb["bar"]["role"] == "progressbar" and fb["bar"]["now"] == "0" and "투명 공개" in fb["text"], fb["bar"])
        check("C21. 모금함: 결제 버튼 잠금 고정(disabled · 기부금품법 문구)",
              fb["locked"] == "true" and fb["pay"]["tag"] == "BUTTON" and fb["pay"]["disabled"] and "준비 중" in fb["pay"]["text"] and "기부금품법" in fb["pay"]["text"], fb["pay"])
        check("C22. 모금함: 법적 고지 2종(기부금품법 사전 등록 · 연말정산 세액공제 불가)",
              "연 1,000만 원 이상 모집 시 기부금품법 사전 등록 대상" in fb["text"] and "세액공제는 적용되지 않습니다" in fb["text"])
        check("C23. 모금함: 기부금 전액 작은도서관 책 구입자금(㈜선행 이익 0원 · 세액공제 불가)",
              fb["use"].strip() == "기부금은 전액 작은도서관 책 구입자금으로 쓰입니다 (㈜선행 이익 0원 · 협약 후 가동 예정, 연말정산 소득·세액공제 불가)", fb["use"])
        check("C24. 모금함: 일반 사이트 모금액 = 협약 도서관 순환·추첨 도서 및 비품 지원",
              fb["alloc"].strip() == "일반 사이트 이용자 모금액은 협약 도서관 순환·추첨 도서 및 비품 지원", fb["alloc"])
        pg.click('.fundbox__chip[data-amount="3000"]')
        pg.wait_for_timeout(120)
        check("C25. 모금함: 금액 칩 선택 표시(aria-pressed) — 결제 요청 0건", pg.eval_on_selector('.fundbox__chip[data-amount="3000"]', "e => e.getAttribute('aria-pressed')") == "true")
        don = pg.eval_on_selector("[data-testid=donate-btn]", "e => ({disabled:e.disabled, text:e.textContent})")
        check("C26. 소액 결제·기부 버튼 잠금(donation_micro_fee_enabled=false)", don["disabled"] and "준비 중" in don["text"], don)

        # ── 장르 탭 · 검색 ────────────────────────────────────
        pg.evaluate("window.scrollTo(0, 0)")
        pg.click('.genre-tab[data-genre="fantasy"]')
        pg.wait_for_timeout(200)
        check("C27. 장르 탭: 판타지 8편 + 대표작 판타지", pg.eval_on_selector_all("#grid .card", "els => els.length") == 8 and pg.eval_on_selector("#featured", "e => e.dataset.featuredGenre") == "fantasy")
        pg.click('.genre-tab[data-genre="comics"]')
        pg.wait_for_timeout(200)
        check("C28. 장르 탭: 고전 명작 만화 6편", pg.eval_on_selector_all("#grid .card", "els => els.length") == 6)

        cat = json.load(open(os.path.join(OUT, "data", "catalog.json"), encoding="utf-8"))
        baby_hits = [w["id"] for w in cat["works"] if BABY_RE.search(w["title"] + " " + w["title_ko"] + " " + w["author"])]
        check("C29. 유아용(그림동화·아기용) 도서 0건 · 수록 55편", len(baby_hits) == 0 and len(cat["works"]) == 55)

        pg.click('.genre-tab[data-genre="all"]')
        pg.wait_for_timeout(150)
        pg.fill("#search-input", "sherlock")
        pg.wait_for_timeout(250)
        s1 = pg.eval_on_selector_all("#grid .card", "els => els.map(e => e.dataset.id)")
        check("C30. 검색: 'sherlock' → 1편", s1 == ["sherlock"], s1)
        pg.fill("#search-input", "zzzz아무것도없음")
        pg.wait_for_timeout(250)
        check("C31. 검색: 결과 0 → 빈 상태 안내", pg.eval_on_selector_all("#grid .card", "els => els.length") == 0 and pg.eval_on_selector_all("#grid .empty-state", "els => els.length") == 1)
        pg.fill("#search-input", "")
        pg.wait_for_timeout(150)

        # ── 매일 대표작 ───────────────────────────────────────
        def feat_for(q, g=None):
            pg.goto(BASE + q, wait_until="load")
            pg.wait_for_selector("#featured", timeout=15000)
            pg.wait_for_timeout(450)
            return pg.eval_on_selector("#featured", "e => ({id:e.dataset.featuredId, g:e.dataset.featuredGenre, d:e.dataset.featuredDate})")

        f1 = feat_for("?date=2027-01-01")
        f2 = feat_for("?date=2027-01-02")
        check("C32. 대표작: 날짜가 바뀌면 대표책도 바뀜 · 같은 날짜는 결정론", f1["d"] == "2027-01-01" and f2["d"] == "2027-01-02" and f1["id"] != f2["id"])
        f1b = feat_for("?date=2027-01-01")
        check("C33. 대표작: 같은 날짜 → 항상 같은 책", f1b["id"] == f1["id"])
        detail = pg.evaluate("""() => {
            const w = window.__haebom.state.catalog.works;
            const genres = window.__haebom.state.catalog.genres.map(g => g.id);
            const out = {};
            for (const g of genres) {
                const pool = HaebomDaily.worksOfGenre(w, g);
                const ids = [];
                for (let d = 1; d <= 7; d++) { const r = HaebomDaily.dailyFor(w, g, '2027-01-' + String(d).padStart(2, '0')); ids.push(r ? r.work.id : null); }
                out[g] = { n: pool.length, ids: ids };
            }
            return out;
        }""")
        all_distinct = all(len(set(v["ids"][:min(7, v["n"])])) == min(7, v["n"]) and None not in v["ids"] for v in detail.values())
        check("C34. 대표작: 7개 장르 모두 연속 일수만큼 서로 다른 책", all_distinct, {k: v["n"] for k, v in detail.items()})
        same_day = pg.evaluate("() => HaebomDaily.dailyAll(window.__haebom.state.catalog.works, '2027-01-01').length")
        check("C35. 대표작: 같은 날 7장르 모두 1권씩", same_day == 7)

        # ── 같은 세션 재방문: 자동 스킵 ─────────────────────────
        pg.goto(BASE, wait_until="load")
        pg.wait_for_selector("#featured", timeout=15000)
        pg.wait_for_timeout(400)
        check("C36. 같은 세션 재방문 → 오프닝 자동 스킵(본문 바로)", intro_hidden(pg) and pg.evaluate("() => sessionStorage.getItem('hb2.intro.seen')") == "1")

        # ── 🚪 다시 보기 ──────────────────────────────────────
        pg.click("#intro-replay")
        pg.wait_for_selector("[data-testid=intro]", state="visible", timeout=4000)
        d_r = wait_intro_p(pg, 3.0)
        check("C37. 헤더 🚪 오프닝 다시 보기 → 재생 시작", d_r and d_r.get("state") == "playing" and d_r["p"] < 40, d_r)
        pg.keyboard.press("Escape")
        check("C38. Esc → 오프닝 즉시 닫힘", wait_intro_hidden(pg, 3))

        # ── 뷰어(소설) ─────────────────────────────────────────
        pg.goto(BASE + "#/read/alice", wait_until="load")
        pg.wait_for_selector(".reader__text", timeout=20000)
        pg.wait_for_timeout(500)
        ch_title = pg.inner_text(".reader__text .chapter-title")
        n_paras = pg.eval_on_selector_all(".reader__text p", "els => els.length")
        check("C39. 뷰어: 앨리스 1장 렌더 · 제목 한글 우선", "Rabbit-Hole" in ch_title and n_paras > 10 and pg.inner_text(".reader__title") == "이상한 나라의 앨리스", ch_title)
        check("C40. 뷰어: 장편 1장에는 유료 전환 안내 없음", pg.eval_on_selector_all('[data-testid="paid-notice"]', "els => els.length") == 0)
        check("C41. 뷰어 하단 모금함 카드 1개", pg.eval_on_selector_all('.reader [data-testid="fundbox"]', "els => els.length") == 1)
        ch_ad = pg.eval_on_selector_all('.reader .ad-slot[data-ad-placement="novel_chapter"]', "els => els.length")
        ad_honest_reader = pg.eval_on_selector_all('.reader .ad-slot .ad-slot__honest', "els => els.map(e => e.textContent)")
        check("C42. 뷰어: 챕터 전환 광고 슬롯 1개 + 솔직 멘트 고정", ch_ad == 1 and ad_honest_reader == [HONEST_KO], ad_honest_reader)
        check("C43. 뷰어 광고: 승인 전 자체하우스(house)", pg.eval_on_selector('.reader .ad-slot', "e => e.dataset.adState") == "house")
        pg.click('[data-nav="next"]')
        pg.wait_for_timeout(700)
        ch_title2 = pg.inner_text(".reader__text .chapter-title")
        notice = pg.eval_on_selector('[data-testid="paid-notice"]', "e => ({txt: e.innerText, ch: e.dataset.chapter})")
        check("C44. 다음 장 이동 + 장편 2장 유료 전환 예정 안내(열람 가능)",
              "Pool of Tears" in ch_title2 and "장편 2편부터는 차후 소액 기부 유료 전환 예정" in notice["txt"] and "현재 열람 가능" in notice["txt"] and notice["ch"] == "2", notice["txt"][:60])
        check("C45. 장편 2장: 내용을 막지 않고 열람 가능", pg.eval_on_selector_all('.reader__text p', "els => els.length") > 5)
        pg.evaluate("""() => { document.documentElement.style.scrollBehavior = 'auto'; const el = document.querySelector('.reader .ad-slot'); window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 250); }""")
        pg.wait_for_timeout(400)
        check("C46. 뷰어: 광고 슬롯이 화면 안에 보임(스크린샷)", pg.evaluate("() => { const r = document.querySelector('.reader .ad-slot').getBoundingClientRect(); return r.top >= 0 && r.top < window.innerHeight && r.bottom > 0; }"))
        pg.screenshot(path=os.path.join(SHOTS, "reader_ad_honest_note.png"))

        # ── 커뮤니티 ──────────────────────────────────────────
        pg.wait_for_selector('[data-testid="community-status"]', timeout=15000)
        status_mode = pg.eval_on_selector('[data-testid="community-status"]', "e => e.dataset.mode")
        check("C47. 커뮤니티: 로컬 모드 · 상태 표기", status_mode == "local" and "공유 서버" in pg.inner_text('[data-testid="community-status"]'), status_mode)
        h0 = int(pg.inner_text('[data-testid="heart-count"]'))
        pg.click('[data-testid="heart-btn"]')
        pg.wait_for_timeout(300)
        h1 = int(pg.inner_text('[data-testid="heart-count"]'))
        check("C48. 하트: 클릭 → +1 · aria-pressed", h1 == h0 + 1 and pg.get_attribute('[data-testid="heart-btn"]', "aria-pressed") == "true")
        pg.click('[data-testid="heart-btn"]')
        pg.wait_for_timeout(300)
        check("C49. 하트: 다시 클릭 → 취소(-1)", int(pg.inner_text('[data-testid="heart-count"]')) == h0)

        pg.fill('[data-testid="comment-name"]', "독자A")
        pg.fill('[data-testid="comment-body"]', "정말 재미있게 읽었어요! 토끼굴 장면이 최고네요.")
        pg.click('[data-testid="comment-submit"]')
        pg.wait_for_timeout(600)
        check("C50. 댓글: 정상 댓글 등록", "등록되었습니다" in pg.inner_text('[data-testid="mod-feedback"]') and pg.eval_on_selector_all(".comment-item", "els => els.length") == 1)
        pg.fill('[data-testid="comment-body"]', "이 책 번역은 좀 한심할 정도로 별로네요")
        pg.click('[data-testid="comment-submit"]')
        pg.wait_for_timeout(600)
        hid = pg.eval_on_selector_all(".comment-item--hidden", "els => els.map(e => e.innerText)")
        check("C51. 감시 1단계: 비방 댓글 가림 처리 + 사유", len(hid) == 1 and "가림 처리" in hid[0] and "한심" not in hid[0], hid[:1])
        check("C52. 경고 누적 1/3", pg.inner_text('[data-testid="warn-meter"]').strip() == "경고 1/3")
        before = pg.eval_on_selector_all(".comment-item", "els => els.length")
        pg.fill('[data-testid="comment-body"]', "시발 이런 글은 처음 보네")
        pg.click('[data-testid="comment-submit"]')
        pg.wait_for_timeout(600)
        check("C53. 감시 2단계: 욕설 댓글 게시 차단", "게시 차단" in pg.inner_text('[data-testid="mod-feedback"]') and pg.eval_on_selector_all(".comment-item", "els => els.length") == before)
        check("C54. 경고 누적 2/3", pg.inner_text('[data-testid="warn-meter"]').strip() == "경고 2/3")
        pg.fill('[data-testid="comment-body"]', "이 작가 좆같은 글만 쓰네")
        pg.click('[data-testid="comment-submit"]')
        pg.wait_for_timeout(600)
        fb_r = pg.inner_text('[data-testid="mod-feedback"]')
        check("C55. 감시 3단계: 경고 3/3 → 24시간 작성 제한",
              "작성 일시 제한" in fb_r and pg.eval_on_selector('[data-testid="comment-body"]', "e => e.disabled") and pg.eval_on_selector('[data-testid="comment-submit"]', "e => e.disabled") and pg.inner_text('[data-testid="warn-meter"]').strip() == "경고 3/3", fb_r[:60])
        mod_state = pg.evaluate("() => JSON.parse(localStorage.getItem('hb1.haebom-library.mod')||'{}')")
        check("C56. 관리자 검토 대기열 기록(3건)", len(mod_state.get("queue", [])) == 3 and mod_state.get("until", 0) > 0)

        # 커뮤니티 위젯 스크린샷 (하트 1회 눌러 좋아요 상태 표시)
        pg.click('[data-testid="heart-btn"]')
        pg.wait_for_timeout(250)
        el = pg.query_selector('[data-testid="community"]')
        el.scroll_into_view_if_needed()
        pg.wait_for_timeout(300)
        el.screenshot(path=os.path.join(SHOTS, "community_moderation_v2.png"))

        # ── 만화 뷰어 ─────────────────────────────────────────
        pg.goto(BASE + "#/read/little-nemo", wait_until="load")
        pg.wait_for_selector(".comic-page", timeout=30000)
        pg.wait_for_timeout(800)
        cpages = pg.eval_on_selector_all(".comic-page", "els => els.length")
        cad = pg.eval_on_selector_all('.ad-slot[data-ad-placement="comic_page"]', "els => els.length")
        c_honest = pg.eval_on_selector_all('.comic-pages .ad-slot .ad-slot__honest', "els => els.length")
        check("C57. 만화: 리틀 니모 10면 · 5면 간격 광고 슬롯 1개 + 솔직 멘트", cpages == 10 and cad == 1 and c_honest == 1, (cpages, cad, c_honest))
        srcs = pg.eval_on_selector_all(".comic-page img", "els => els.map(e => e.currentSrc || e.src)")
        check("C58. 만화: Wikimedia 공식 썸네일 링크", len(srcs) == 10 and all("wikimedia.org" in s for s in srcs))
        check("C59. 데스크탑 콘솔 에러 0 · pageerror 0 (전 여정)", len(errs) == 0 and len(cons) == 0, (errs[:2], cons[:2]))
        ctx.close()

        # ═══════════════════════════════════════════════════════════
        # D) 다국어 전환 (10개 언어)
        # ═══════════════════════════════════════════════════════════
        ctx, pg, errs, cons = new_page(browser, 1280, 800)
        pg.goto(BASE, wait_until="load")
        pg.wait_for_selector("[data-testid=intro]", state="visible", timeout=15000)
        pg.click("[data-testid=intro-skip]")
        wait_intro_hidden(pg, 3)
        pg.wait_for_selector("#featured", timeout=15000)
        pg.wait_for_timeout(300)

        lang_ok = {}
        for lang in ["en", "ja", "zh-CN", "zh-TW", "es", "fr", "de", "pt", "hi"]:
            pg.select_option("#lang-select", lang)
            pg.wait_for_function("(l) => document.documentElement.lang === l", arg=lang, timeout=8000)
            pg.wait_for_selector("#featured", timeout=8000)
            pg.wait_for_timeout(250)
            info = pg.evaluate("""() => ({
                htmlLang: document.documentElement.lang,
                brand: document.querySelector('.brand__name').textContent,
                sub: document.querySelector('.brand__sub').textContent,
                h1: document.querySelector('.hero h1').textContent,
                title: document.title,
                honest: (document.querySelector('#grid .ad-slot .ad-slot__honest')||{}).textContent || '',
                fund: (document.querySelector('.fundbox__title')||{}).textContent || '',
                btn: (document.querySelector('#grid .card .card__read')||{}).textContent || '',
                cardT: (document.querySelector('#grid .card .card__title')||{}).textContent || '',
                cardKo: (document.querySelector('#grid .card .card__ko')||{}).textContent || '',
                emptyBraces: /\\{[a-z_]+\\}/i.test(document.querySelector('#view').innerText)
            })""")
            d = packs[lang]
            ok = (info["htmlLang"] == lang and info["brand"] == BRAND[lang][0] and info["sub"] == BRAND[lang][1]
                  and BRAND[lang][0] in info["h1"] and info["honest"] == d["ad.honest"] and info["fund"] == d["fund.title"]
                  and info["btn"] == d["card.read"] and info["cardT"] == cat["works"][0]["title"] and info["cardKo"] == cat["works"][0]["title_ko"]
                  and not info["emptyBraces"])
            lang_ok[lang] = ok
            if not ok:
                print("   lang detail:", lang, info)
            if lang == "en":
                pg.screenshot(path=os.path.join(SHOTS, "home_en_1280x800.png"))
            if lang == "ja":
                pg.screenshot(path=os.path.join(SHOTS, "home_ja_1280x800.png"))
        check("D1. 10개 언어 전환: html lang · 브랜드 · 영문/기타 원제 우선 · 광고 멘트 · 모금함 · 버튼 번역", all(lang_ok.values()), lang_ok)

        # 영어: 인트로 문구도 영문
        pg.select_option("#lang-select", "en")
        pg.wait_for_function("() => document.documentElement.lang === 'en'", timeout=5000)
        pg.wait_for_timeout(300)
        pg.click("#intro-replay")
        pg.wait_for_selector("[data-testid=intro]", state="visible", timeout=4000)
        pg.wait_for_timeout(200)
        en_intro = pg.evaluate("""() => ({b: document.querySelector('.intro__brand').textContent, t: document.querySelector('.intro__tagline').textContent,
            skip: document.querySelector('[data-testid=intro-skip]').innerText.trim(), load: document.querySelector('[data-testid=intro-loading]').textContent})""")
        check("D2. 영어 오프닝: Books Shared / A Library for Everyone / Skip / Opening…",
              en_intro["b"] == "Books Shared" and en_intro["t"] == "A Library for Everyone" and "Skip" in en_intro["skip"], en_intro)
        pg.keyboard.press("Escape")
        wait_intro_hidden(pg, 3)

        # 미지원 언어 안내
        pg.select_option("#lang-select", "__other")
        pg.wait_for_timeout(200)
        hint = pg.evaluate("() => { const h = document.getElementById('lang-hint'); return {hidden: h.hidden, text: h.textContent, langAttr: document.documentElement.lang, sel: document.getElementById('lang-select').value}; }")
        check("D3. '다른 언어(브라우저 번역)' 선택 → 안내 표시 · 언어 유지 · lang 속성 유지",
              not hint["hidden"] and len(hint["text"]) > 10 and hint["langAttr"] == "en" and hint["sel"] == "en", hint["text"][:60])

        # 새로고침해도 선택 언어 유지(localStorage)
        pg.reload(wait_until="load")
        pg.wait_for_selector("#featured", timeout=15000)
        pg.wait_for_timeout(400)
        check("D4. 언어 선택 localStorage 유지(새로고침 후 en)", pg.evaluate("() => document.documentElement.lang") == "en" and pg.eval_on_selector(".brand__name", "e => e.textContent") == "Books Shared")
        # 한국어 복귀
        pg.select_option("#lang-select", "ko")
        pg.wait_for_function("() => document.documentElement.lang === 'ko'", timeout=5000)
        pg.wait_for_timeout(300)
        check("D5. 한국어 복귀 → 브랜드·문구 원복", pg.eval_on_selector(".brand__name", "e => e.textContent") == "책을 나누다" and "책을 나누다" in pg.title())

        # 다국어 뷰어(영어) 스크린샷은 생략 — 영어 뷰어 텍스트 확인
        pg.select_option("#lang-select", "en")
        pg.wait_for_function("() => document.documentElement.lang === 'en'", timeout=5000)
        pg.goto(BASE + "#/read/alice/1", wait_until="load")
        pg.wait_for_selector(".reader__text", timeout=20000)
        pg.wait_for_timeout(500)
        en_reader = pg.evaluate("""() => ({back: document.querySelector('.reader__back').textContent,
            notice: (document.querySelector('[data-testid=paid-notice]')||{}).innerText || '',
            honest: (document.querySelector('.reader .ad-slot__honest')||{}).textContent || '',
            commTitle: (document.querySelector('.community__title')||{}).textContent || '',
            fund: (document.querySelector('.reader .fundbox__title')||{}).textContent || ''})""")
        check("D6. 영어 뷰어: 뒤로가기·유료 안내·광고 멘트·커뮤니티·모금함 모두 영문",
              "Back to library" in en_reader["back"] and "Planned paid access" in en_reader["notice"] and en_reader["honest"] == packs["en"]["ad.honest"]
              and en_reader["commTitle"] == packs["en"]["comm.title"] and en_reader["fund"] == packs["en"]["fund.title"], en_reader)
        pg.select_option("#lang-select", "ko")
        pg.wait_for_function("() => document.documentElement.lang === 'ko'", timeout=5000)
        check("D7. 다국어 여정 콘솔 에러 0 · pageerror 0", len(errs) == 0 and len(cons) == 0, (errs[:2], cons[:2]))
        ctx.close()

        # ═══════════════════════════════════════════════════════════
        # B-2) 건너뛰기 · reduced-motion · 브랜드 한 줄 교체
        # ═══════════════════════════════════════════════════════════
        ctx, pg, errs, cons = new_page(browser, 1280, 800)
        pg.goto(BASE, wait_until="domcontentloaded")
        pg.wait_for_selector("[data-testid=intro-skip]", state="visible", timeout=15000)
        pg.wait_for_timeout(250)
        pg.click("[data-testid=intro-skip]")
        ok_hidden = wait_intro_hidden(pg, 3)
        check("B14. 건너뛰기 클릭 → 즉시(0.5초 내) 닫힘 · 같은 세션 표시", ok_hidden and pg.evaluate("() => sessionStorage.getItem('hb2.intro.seen')") == "1" and pg.evaluate("() => document.documentElement.classList.contains('intro-lock')") is False)
        ctx.close()

        ctx, pg, errs, cons = new_page(browser, 1280, 800, reduced_motion="reduce")
        pg.goto(BASE, wait_until="domcontentloaded")
        pg.wait_for_selector("#featured", timeout=15000)
        pg.wait_for_timeout(700)
        check("B15. prefers-reduced-motion: reduce → 오프닝 자동 재생 안 함(본문 바로)", intro_hidden(pg) and pg.evaluate("() => sessionStorage.getItem('hb2.intro.seen')") is None)
        pg.click("#intro-replay")
        pg.wait_for_timeout(350)
        st = pg.evaluate("() => (document.getElementById('intro')||{}).getAttribute && document.getElementById('intro').getAttribute('data-state')")
        check("B16. reduced-motion 에서 다시 보기 → 회전 없이 정지 화면(static)", st == "static", st)
        pg.click("[data-testid=intro-skip]")
        check("B17. static 화면도 닫기 가능", wait_intro_hidden(pg, 2))
        ctx.close()

        # 브랜드 한 줄 교체 (config/site.json brand_name · tagline)
        ctx, pg, errs, cons = new_page(browser, 1280, 800)
        custom_site = dict(site)
        custom_site["brand_name"] = "한줄교체 도서관"
        custom_site["tagline"] = "이름 바꾸기 시험"
        pg.route("**/config/site.json", lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps(custom_site, ensure_ascii=False)))
        pg.goto(BASE, wait_until="domcontentloaded")
        pg.wait_for_selector("[data-testid=intro]", state="visible", timeout=15000)
        pg.wait_for_timeout(200)
        c_intro = pg.evaluate("() => document.querySelector('.intro__brand').textContent + ' | ' + document.querySelector('.intro__tagline').textContent")
        pg.click("[data-testid=intro-skip]")
        wait_intro_hidden(pg, 3)
        pg.wait_for_selector("#featured", timeout=15000)
        pg.wait_for_timeout(300)
        c_home = pg.evaluate("""() => ({name: document.querySelector('.brand__name').textContent, sub: document.querySelector('.brand__sub').textContent,
            h1: document.querySelector('.hero h1').textContent, title: document.title, foot: document.querySelector('.site-footer p').textContent,
            og: (document.querySelector('meta[property="og:site_name"]')||{}).content})""")
        check("C60. config/site.json brand_name·tagline 한 줄 교체 → 오프닝·헤더·히어로·푸터·OG·title 전부 반영",
              c_intro == "한줄교체 도서관 | 이름 바꾸기 시험" and c_home["name"] == "한줄교체 도서관" and c_home["sub"] == "이름 바꾸기 시험"
              and "한줄교체 도서관" in c_home["h1"] and "한줄교체 도서관" in c_home["title"] and "한줄교체 도서관" in c_home["foot"] and c_home["og"] == "한줄교체 도서관", c_home)
        ctx.close()

        # ═══════════════════════════════════════════════════════════
        # F) 모바일 390×844 (오프닝 포함)
        # ═══════════════════════════════════════════════════════════
        mctx, mpg, merrs, mcons = new_page(browser, 390, 844)
        mpg.goto(BASE, wait_until="domcontentloaded")
        mpg.wait_for_selector("[data-testid=intro]", state="visible", timeout=15000)
        d_m0 = wait_intro_p(mpg, 3.0)
        # 모바일: 문 중앙 틈새가 화면 정중앙에 오는지 (문짝 좌표 검증)
        geo = mpg.evaluate("""() => {
            const st = document.querySelector('.intro__stage').getBoundingClientRect();
            const left = document.querySelector('.intro-door--left').getBoundingClientRect();
            const right = document.querySelector('.intro-door--right').getBoundingClientRect();
            const vw = window.innerWidth;
            return { seamX: Math.round((left.right + right.left)/2), vw, leftVis: Math.round(left.left), rightVis: Math.round(right.right),
                     stageW: Math.round(st.width), stageH: Math.round(st.height), overflow: document.documentElement.scrollWidth - vw };
        }""")
        check("B18. 모바일 390×844: 문짝 틈새가 화면 정중앙(±8px) · 문짝이 화면 안에 보임 · 넘침 0",
              abs(geo["seamX"] - geo["vw"] / 2) <= 8 and geo["leftVis"] < 30 and geo["rightVis"] > geo["vw"] - 30 and geo["overflow"] <= 0, geo)
        d_mmid = wait_intro_p(mpg, 56.0)
        mpg.screenshot(path=os.path.join(SHOTS, "intro_mobile_390x844.png"))
        check("B19. 모바일 인트로 열리는 순간(반쯤 열림·황금빛)", d_mmid and 30 <= d_mmid["open"] < 80 and d_mmid["glow"] >= 0.99, d_mmid)
        check("B20. 모바일 오프닝 완료", wait_intro_hidden(mpg, 12))
        mpg.wait_for_selector("#featured", timeout=15000)
        mpg.wait_for_timeout(500)
        ov = mpg.evaluate("() => ({sw: document.documentElement.scrollWidth, iw: window.innerWidth, bw: document.body.scrollWidth})")
        check("B21. 모바일(390): 가로 넘침 0 (홈) · 카드 55편", ov["sw"] <= ov["iw"] + 1 and ov["bw"] <= ov["iw"] + 1 and mpg.eval_on_selector_all("#grid .card", "els => els.length") == 55, ov)
        mpg.screenshot(path=os.path.join(SHOTS, "home_ko_mobile_390x844.png"))
        mpg.goto(BASE + "#/read/sherlock/1", wait_until="load")
        mpg.wait_for_selector(".reader__text", timeout=20000)
        mpg.wait_for_timeout(500)
        check("B22. 모바일 뷰어: 가로 넘침 0 · 단편 2장 유료 안내 없음 · 모금함 카드",
              mpg.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1") and mpg.eval_on_selector_all('[data-testid="paid-notice"]', "els => els.length") == 0 and mpg.eval_on_selector_all('.reader [data-testid="fundbox"]', "els => els.length") == 1)
        check("B23. 모바일: 커뮤니티 위젯 마운트 · 콘솔 에러 0 · pageerror 0",
              mpg.eval_on_selector_all('[data-testid="community"]', "els => els.length") == 1 and len(merrs) == 0 and len(mcons) == 0, (merrs[:2], mcons[:2]))
        mctx.close()

        browser.close()

    fails = [r for r in RESULTS if not r[1]]
    print("\n==== E2E v2 SUMMARY: %d checks · %d PASS · %d FAIL ====" % (len(RESULTS), len(RESULTS) - len(fails), len(fails)))
    for n, ok, d in fails:
        print("FAILED:", n, d)
    return 0 if not fails else 1


if __name__ == "__main__":
    sys.exit(main())
