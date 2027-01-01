#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""책을 나누다 v2.3.2 — 첫 페인트 딥그린 0초·헤더/푸터 노출 0% Playwright E2E + 스크린샷.

사용: python3 tests/e2e_v232_boot.py [base_url|local] [screenshot_dir]
기본: https://wewinjps.github.io/haebom-library/ , /workspace/work/v2.3.2

검증(모바일 390×844 · reduced_motion="reduce"):
  A. [local] 느린 네트워크 — intro.js · config/site.json · data/catalog.json 을 모두 1,200ms 지연
     - t≈100ms / 500ms / 1000ms 스크린샷(v232_slow_100ms/500ms/1000ms.png)
       · #intro-boot-curtain 이 뷰포트 100% 덮음(display≠none·opacity 1·rect=viewport) · html.intro-booting
       · header.topbar / main#view / footer.site-footer visibility:hidden (헤더·푸터 글자 0%)
       · #intro 아직 없음(intro.js 1.2s 지연) · meta theme-color #140d07
       · 픽셀 RGB: 평균 G ≤ R · 초록 픽셀(G>R+10) 비율 < 5% → 딥그린 깜빡임 0%
     - intro.js 도착 직후 #intro 재생 · 커튼 제거(null) · intro-booting 해제 · .intro 배경 rgb(20,13,7)·z-index 9999
     - 홈 렌더링은 문 연출 10초 동안 백그라운드 병렬 완료(4.5s 시점에 카드 50장+ 이미 렌더)
     - 4.5s 문 열림/버퍼링 · 8.0s 황금빛 폭발 100% · 10.6s 자동 종료 → 홈 히어로·scrollY 0
  B. 빠른 경로(로컬 fast / 라이브): commit 직후 0ms 캡처(v232_live_0ms.png) → 커튼 또는 인트로가 덮고 있음 · 녹색 0%
     → 10초 인트로 정상 종료·홈 표시
  C. #/book/vol001-o-henry 직접 진입: 커튼 display:none · intro-booting 없음 · 헤더 보임 · 오프닝 없이 도서 상세 → 📖 읽기 전용으로 리더 열림
"""
import sys, os, json, time, threading, functools, urllib.request

# 이 작업 환경에는 Chromium 시스템 라이브러리(libnspr4 등)가 /workspace/.libs 에 풀려 있어 LD_LIBRARY_PATH 를 자동 지정한다.
_LIB = "/workspace/.libs/usr/lib/x86_64-linux-gnu"
if os.path.isfile(os.path.join(_LIB, "libnspr4.so")) and _LIB not in os.environ.get("LD_LIBRARY_PATH", "").split(":"):
    cur_ld = os.environ.get("LD_LIBRARY_PATH", "")
    os.environ["LD_LIBRARY_PATH"] = _LIB + ((":" + cur_ld) if cur_ld else "")
    os.execv(sys.executable, [sys.executable] + sys.argv)

from playwright.sync_api import sync_playwright

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = sys.argv[1] if len(sys.argv) > 1 else "https://wewinjps.github.io/haebom-library/"
OUT = sys.argv[2] if len(sys.argv) > 2 else "/workspace/work/v2.3.2"
os.makedirs(OUT, exist_ok=True)

# ── 로컬 정적 서버(지연 시뮬레이션용) ─────────────────────────────────────────
DELAY_MS = 1200
DELAY_PATHS = ("/assets/js/intro.js", "/config/site.json", "/data/catalog.json")
_srv = None


def start_local_server():
    from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

    class SlowHandler(SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def do_GET(self):
            path = self.path.split("?")[0]
            if DELAY_MS > 0 and any(path.endswith(p) for p in DELAY_PATHS):
                time.sleep(DELAY_MS / 1000.0)
            return super().do_GET()

    srv = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(SlowHandler, directory=REPO))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, "http://127.0.0.1:%d/" % srv.server_address[1]


IS_LOCAL = BASE == "local"
if IS_LOCAL:
    _srv, BASE = start_local_server()

results = []


def check(name, ok, detail=""):
    results.append({"name": name, "ok": bool(ok), "detail": detail if isinstance(detail, str) else str(detail)[:600]})
    print(("PASS " if ok else "FAIL ") + name + (" :: " + str(detail)[:320] if detail != "" else ""), flush=True)


def attach_console(page, bucket):
    page.on("console", lambda m: bucket["console_errors"].append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: bucket["page_errors"].append(str(e)))

    def _rf(r):
        f = str(r.failure)
        if "ERR_ABORTED" in f:
            return
        bucket["failed_requests"].append(r.url + " :: " + f)
    page.on("requestfailed", _rf)


def img_stats(path):
    from PIL import Image
    import numpy as np
    im = Image.open(path).convert("RGB")
    a = np.asarray(im).astype(float)
    r, g, b = a[..., 0].mean(), a[..., 1].mean(), a[..., 2].mean()
    frac = float((a[..., 1] > a[..., 0] + 10.0).mean()) * 100.0
    # 초록 화면(#0c2c22 = 12,44,34) 판별: 평균 G가 R보다 10 이상 크고 초록 픽셀 비율이 높음
    is_green = (g > r + 10.0)
    return {"file": os.path.basename(path), "w": im.size[0], "h": im.size[1],
            "r": round(float(r), 1), "g": round(float(g), 1), "b": round(float(b), 1),
            "green_frac_pct": round(frac, 2), "is_green_screen": bool(is_green)}


SNAP_JS = """() => {
  const c = document.getElementById('intro-boot-curtain');
  const cs = c ? getComputedStyle(c) : null;
  const rect = c ? c.getBoundingClientRect() : null;
  const i = document.getElementById('intro');
  const h = document.querySelector('header.topbar'), m = document.getElementById('view'), f = document.querySelector('footer.site-footer');
  const vis = el => el ? getComputedStyle(el).visibility : null;
  const hero = document.querySelector('[data-testid=hero]');
  return {
    now: Math.round(performance.now()),
    themeColor: (document.querySelector('meta[name=theme-color]') || {}).content || null,
    htmlClass: document.documentElement.className,
    curtain: c ? { exists: true, display: cs.display, opacity: cs.opacity, z: cs.zIndex, bg: cs.backgroundColor,
                   rect: { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) } } : null,
    intro: i ? { state: i.getAttribute('data-state'), hidden: i.hidden, bg: getComputedStyle(i).backgroundColor, z: getComputedStyle(i).zIndex } : null,
    topbarVis: vis(h), mainVis: vis(m), footerVis: vis(f),
    bodyBg: getComputedStyle(document.body).backgroundColor,
    hero: !!hero,
    cards: document.querySelectorAll("[data-testid^='card-read-']").length,
    introActive: !!(window.HaebomIntro && window.HaebomIntro.isActive && window.HaebomIntro.isActive()),
    vw: window.innerWidth, vh: window.innerHeight, sw: document.documentElement.scrollWidth, scrollY: window.scrollY
  };
}"""


def snap(page):
    return page.evaluate(SNAP_JS)


def page_ms(page):
    return page.evaluate("() => performance.now()")


def sleep_until_page_ms(page, target):
    while True:
        now = page_ms(page)
        if now >= target:
            return now
        time.sleep(min(0.03, max(0.003, (target - now) / 1000.0)))


def wait_intro_playing(page, timeout=20000):
    page.wait_for_function(
        "() => { const e = document.getElementById('intro'); return !!(e && !e.hidden && e.getAttribute('data-state') === 'playing'); }",
        timeout=timeout)
    page.wait_for_function(
        "() => { const e = document.getElementById('intro'); return !!(e && e.dataset.start); }", timeout=5000)
    return float(page.evaluate("() => parseFloat(document.getElementById('intro').dataset.start)"))


def intro_snap(page):
    return page.evaluate("""() => {
        const e = document.getElementById('intro');
        const d = window.HaebomIntro && window.HaebomIntro.debug ? window.HaebomIntro.debug() : null;
        const hero = document.querySelector('[data-testid=hero]');
        const brand = e ? e.querySelector('[data-testid=intro-brand]') : null;
        const tag = e ? e.querySelector('[data-testid=intro-tagline]') : null;
        return {
            exists: !!e, hidden: e ? e.hidden : null, state: e ? e.getAttribute('data-state') : null,
            active: !!(window.HaebomIntro && window.HaebomIntro.isActive && window.HaebomIntro.isActive()),
            dbg: d,
            open: e ? parseFloat(e.style.getPropertyValue('--open') || '0') : 0,
            p: e ? parseFloat(e.style.getPropertyValue('--p') || '0') : 0,
            title: e ? parseFloat(e.style.getPropertyValue('--title') || '0') : 0,
            burst: e ? parseFloat(e.style.getPropertyValue('--burst') || '0') : 0,
            pct: e ? (e.querySelector('[data-testid=intro-pct]') || {}).textContent : null,
            brand: brand ? brand.textContent : null, tag: tag ? tag.textContent : null,
            hero: !!hero, cards: document.querySelectorAll("[data-testid^='card-read-']").length,
            curtain: !!document.getElementById('intro-boot-curtain'),
            booting: document.documentElement.classList.contains('intro-booting'),
            scrollY: window.scrollY, lock: document.documentElement.classList.contains('intro-lock'),
            sw: document.documentElement.scrollWidth, iw: window.innerWidth
        };
    }""")


def is_cover(state):
    return bool(state["curtain"] and state["curtain"]["display"] != "none"
                and abs(float(state["curtain"]["opacity"]) - 1.0) < 0.01
                and state["curtain"]["rect"]["x"] <= 0 and state["curtain"]["rect"]["y"] <= 0
                and state["curtain"]["rect"]["w"] >= state["vw"] and state["curtain"]["rect"]["h"] >= state["vh"])


def header_footer_hidden(state):
    return state["topbarVis"] == "hidden" and state["mainVis"] == "hidden" and state["footerVis"] == "hidden"



def make_shooter(ctx, page):
    """CDP Page.captureScreenshot — Playwright screenshot 의 폰트/안정화 대기 없이 즉시 캡처."""
    import base64
    cdp = ctx.new_cdp_session(page)

    def shot(path):
        res = cdp.send("Page.captureScreenshot", {"format": "png", "captureBeyondViewport": False})
        with open(path, "wb") as f:
            f.write(base64.b64decode(res["data"]))
        return path
    return shot


# ══════════════════════ A. 느린 네트워크: 첫 페인트부터 0ms~1000ms (로컬 전용) ══════════════════════
def phase_slow(browser):
    global DELAY_MS
    DELAY_MS = 1200
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                              is_mobile=True, has_touch=True, reduced_motion="reduce")
    page = ctx.new_page()
    bucket = {"console_errors": [], "page_errors": [], "failed_requests": []}
    attach_console(page, bucket)
    shot = make_shooter(ctx, page)
    page.goto(BASE + "?v=232", wait_until="commit")
    frames = {}
    limits = {"100ms": 420, "500ms": 900, "1000ms": 1200}
    for target, tag in ((100, "100ms"), (500, "500ms"), (1000, "1000ms")):
        sleep_until_page_ms(page, target)
        t_before = page_ms(page)
        st_before = snap(page)
        path = os.path.join(OUT, "v232_slow_%s.png" % tag)
        shot(path)
        t_after = page_ms(page)
        px = img_stats(path)
        frames[tag] = {"t_before": round(t_before), "t_after": round(t_after), "png": px, "state": st_before}
        check("slow_boot_%s_curtain_covers_and_header_footer_hidden" % tag,
              st_before["intro"] is None and is_cover(st_before) and "intro-booting" in st_before["htmlClass"]
              and header_footer_hidden(st_before),
              {"t": round(t_before), "intro": st_before["intro"], "curtain": st_before["curtain"],
               "vis": [st_before["topbarVis"], st_before["mainVis"], st_before["footerVis"]], "htmlClass": st_before["htmlClass"]})
        check("slow_boot_%s_pixels_warm_no_green" % tag,
              (not px["is_green_screen"]) and px["green_frac_pct"] < 5.0 and px["r"] >= px["g"],
              px)
        check("slow_boot_%s_theme_color_walnut" % tag, st_before["themeColor"] == "#140d07", st_before["themeColor"])
        check("slow_boot_%s_capture_before_intro_js_delay" % tag, t_before < limits[tag],
              {"t_before": round(t_before), "t_after": round(t_after), "limit": limits[tag]})

    # intro.js 도착(1.2s) → 즉시 재생 · 커튼/부팅 숨김 해제
    start_ms = wait_intro_playing(page)
    page.wait_for_function(
        "() => !document.getElementById('intro-boot-curtain') && !document.documentElement.classList.contains('intro-booting')",
        timeout=2500)
    after = snap(page)
    check("slow_intro_starts_immediately_after_intro_js_arrives",
          after["intro"] is not None and after["intro"]["state"] == "playing" and after["introActive"] is True,
          {"intro": after["intro"], "active": after["introActive"]})
    check("slow_curtain_and_booting_released_after_first_frame",
          after["curtain"] is None and "intro-booting" not in after["htmlClass"],
          {"curtain": after["curtain"], "htmlClass": after["htmlClass"]})
    check("slow_intro_background_walnut_z9999",
          after["intro"] is not None and after["intro"]["bg"] == "rgb(20, 13, 7)" and after["intro"]["z"] == "9999",
          {"bg": after["intro"]["bg"] if after["intro"] else None, "z": after["intro"]["z"] if after["intro"] else None})

    # 타이틀 텍스트(i18n) 도착 확인
    try:
        page.wait_for_function(
            "() => { const b = document.querySelector('[data-testid=intro-brand]'); return !!(b && b.textContent === '책을 나누다'); }",
            timeout=4000)
        brand_ok = True
    except Exception:
        brand_ok = False
    # 4.5s: 문 열림·버퍼링·홈 백그라운드 렌더 확인
    sleep_until_page_ms(page, start_ms + 4500)
    s45 = intro_snap(page)
    shot(os.path.join(OUT, "v232_intro_4s.png"))
    px45 = img_stats(os.path.join(OUT, "v232_intro_4s.png"))
    check("slow_4_5s_door_opening_and_buffering",
          s45["state"] == "playing" and 0.35 * 82 < s45["open"] < 82 and 50 <= s45["p"] <= 82 and s45["title"] > 0.9,
          {"ms": s45["dbg"] and s45["dbg"].get("ms"), "open": round(s45["open"], 1), "p": round(s45["p"], 1), "title": s45["title"]})
    check("slow_4_5s_title_text_i18n_applied",
          brand_ok and s45["brand"] == "책을 나누다" and s45["tag"] == "모두의 도서관",
          {"brand": s45["brand"], "tag": s45["tag"]})
    check("slow_4_5s_home_rendered_in_background_during_intro",
          s45["hero"] is True and s45["cards"] >= 50, {"hero": s45["hero"], "cards": s45["cards"]})
    check("slow_4_5s_pixels_no_green", (not px45["is_green_screen"]) and px45["green_frac_pct"] < 8.0 and px45["r"] >= px45["g"], px45)

    # 8.0s: 황금빛 폭발 100%
    sleep_until_page_ms(page, start_ms + 8000)
    s80 = intro_snap(page)
    shot(os.path.join(OUT, "v232_intro_8s.png"))
    px80 = img_stats(os.path.join(OUT, "v232_intro_8s.png"))
    check("slow_8s_goldburst_100pct",
          s80["state"] == "playing" and s80["burst"] >= 0.5 and s80["p"] >= 99 and s80["pct"] == "100%" and s80["open"] >= 80,
          {"ms": s80["dbg"] and s80["dbg"].get("ms"), "burst": s80["burst"], "p": s80["p"], "pct": s80["pct"], "open": s80["open"]})
    check("slow_8s_pixels_no_green", (not px80["is_green_screen"]) and px80["green_frac_pct"] < 8.0, px80)

    # 10.6s: 자동 종료 → 홈
    sleep_until_page_ms(page, start_ms + 10600)
    fin = intro_snap(page)
    shot(os.path.join(OUT, "v232_home_after.png"))
    pxh = img_stats(os.path.join(OUT, "v232_home_after.png"))
    check("slow_10_6s_intro_done_home_visible",
          fin["hidden"] is True and fin["state"] == "done" and fin["active"] is False and fin["curtain"] is False
          and fin["booting"] is False and fin["hero"] is True and fin["cards"] >= 50
          and fin["scrollY"] == 0 and fin["lock"] is False,
          {"state": fin["state"], "hidden": fin["hidden"], "hero": fin["hero"], "cards": fin["cards"],
           "scrollY": fin["scrollY"], "curtain": fin["curtain"], "booting": fin["booting"]})
    check("slow_home_after_no_overflow", fin["sw"] <= fin["iw"] + 1, {"sw": fin["sw"], "iw": fin["iw"]})
    check("slow_no_console_or_page_errors",
          len(bucket["console_errors"]) == 0 and len(bucket["page_errors"]) == 0,
          {"console": bucket["console_errors"][:3], "page": bucket["page_errors"][:3], "failed": bucket["failed_requests"][:3]})
    ctx.close()
    return frames


# ══════════════════════ B. 빠른 경로: 0ms 캡처 + 10초 인트로 종료 (로컬·라이브 공용) ══════════════════════
def phase_fast(browser, prefix):
    global DELAY_MS
    DELAY_MS = 0
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                              is_mobile=True, has_touch=True, reduced_motion="reduce")
    page = ctx.new_page()
    bucket = {"console_errors": [], "page_errors": [], "failed_requests": []}
    attach_console(page, bucket)
    shot = make_shooter(ctx, page)
    page.goto(BASE + "?v=232", wait_until="commit")
    t_before = page_ms(page)
    st0 = snap(page)
    shot0 = os.path.join(OUT, "%s_0ms.png" % prefix)
    shot(shot0)
    t_after = page_ms(page)
    px0 = img_stats(shot0)
    covered = is_cover(st0) or (st0["intro"] is not None and st0["intro"]["state"] == "playing")
    check("%s_0ms_dark_cover_no_green" % prefix,
          covered and (not px0["is_green_screen"]) and px0["green_frac_pct"] < 5.0 and px0["r"] >= px0["g"],
          {"t_before": round(t_before), "t_after": round(t_after), "state": {"curtain": st0["curtain"], "intro": st0["intro"],
           "vis": [st0["topbarVis"], st0["mainVis"], st0["footerVis"]], "htmlClass": st0["htmlClass"]}, "png": px0})
    check("%s_0ms_hidden_content" % prefix,
          st0["intro"] is not None and st0["intro"]["state"] == "playing" or header_footer_hidden(st0),
          {"vis": [st0["topbarVis"], st0["mainVis"], st0["footerVis"]], "intro": st0["intro"]})

    start_ms = wait_intro_playing(page)
    page.wait_for_function(
        "() => !document.getElementById('intro-boot-curtain') && !document.documentElement.classList.contains('intro-booting')",
        timeout=2500)
    sleep_until_page_ms(page, start_ms + 4600)
    s46 = intro_snap(page)
    shot(os.path.join(OUT, "%s_intro_4s.png" % prefix))
    check("%s_4_6s_intro_playing_hero_ready" % prefix,
          s46["state"] == "playing" and 0.35 * 82 < s46["open"] < 82 and s46["hero"] is True and s46["cards"] >= 50
          and s46["brand"] == "책을 나누다" and s46["curtain"] is False and s46["booting"] is False,
          {"open": round(s46["open"], 1), "p": round(s46["p"], 1), "hero": s46["hero"], "cards": s46["cards"],
           "brand": s46["brand"], "curtain": s46["curtain"], "booting": s46["booting"]})
    sleep_until_page_ms(page, start_ms + 10600)
    fin = intro_snap(page)
    shot(os.path.join(OUT, "%s_home.png" % prefix))
    check("%s_intro_finishes_10s_home_visible" % prefix,
          fin["hidden"] is True and fin["state"] == "done" and fin["active"] is False and fin["hero"] is True
          and fin["curtain"] is False and fin["booting"] is False and fin["scrollY"] == 0 and fin["lock"] is False,
          {"state": fin["state"], "hidden": fin["hidden"], "hero": fin["hero"], "curtain": fin["curtain"],
           "booting": fin["booting"], "scrollY": fin["scrollY"]})
    if prefix == "v232_live":
        dur = None
        try:
            dur = page.evaluate("""() => { const e = document.getElementById('intro');
                return (e && e.dataset.end && e.dataset.start) ? (parseFloat(e.dataset.end) - parseFloat(e.dataset.start)) : null; }""")
        except Exception:
            pass
        if dur is not None:
            check("%s_measured_duration_around_10s" % prefix, 9800 <= dur <= 10600, {"duration_ms": round(dur, 1)})
    check("%s_no_console_or_page_errors" % prefix,
          len(bucket["console_errors"]) == 0 and len(bucket["page_errors"]) == 0,
          {"console": bucket["console_errors"][:3], "page": bucket["page_errors"][:3], "failed": bucket["failed_requests"][:3]})
    ctx.close()


# ══════════════════════ C. #/book/<id> 직접 진입 ══════════════════════
def phase_direct(browser, prefix):
    global DELAY_MS
    DELAY_MS = 0
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                              is_mobile=True, has_touch=True, reduced_motion="reduce")
    page = ctx.new_page()
    bucket = {"console_errors": [], "page_errors": [], "failed_requests": []}
    attach_console(page, bucket)
    shot = make_shooter(ctx, page)
    page.goto(BASE + "?v=232#/book/vol001-o-henry", wait_until="commit")
    sleep_until_page_ms(page, 120)
    early = snap(page)
    check("%s_direct_book_curtain_not_displayed_no_booting" % prefix,
          "is-direct-book" in early["htmlClass"] and "intro-booting" not in early["htmlClass"]
          and (early["curtain"] is None or early["curtain"]["display"] == "none"),
          {"htmlClass": early["htmlClass"], "curtain": early["curtain"], "topbarVis": early["topbarVis"]})
    page.wait_for_selector("[data-testid='book']", timeout=15000)
    page.wait_for_timeout(700)
    db = snap(page)
    book = page.evaluate("""() => ({ book: !!document.querySelector('[data-testid=book]'),
        introEl: !!document.getElementById('intro'),
        introHidden: document.getElementById('intro') ? document.getElementById('intro').hidden : null,
        introActive: !!(window.HaebomIntro && window.HaebomIntro.isActive && window.HaebomIntro.isActive()) })""")
    shot(os.path.join(OUT, "%s_direct_book.png" % prefix))
    check("%s_direct_book_skips_intro_header_visible" % prefix,
          book["book"] is True and book["introActive"] is False
          and (book["introEl"] is False or book["introHidden"] is True)
          and db["curtain"] is None and "intro-booting" not in db["htmlClass"] and db["topbarVis"] == "visible",
          {"book": book, "curtain": db["curtain"], "htmlClass": db["htmlClass"], "topbarVis": db["topbarVis"]})
    page.click("[data-testid='book-read']")
    page.wait_for_selector("#haebom-reader.is-open", timeout=8000)
    page.wait_for_function("() => window.HaebomReader.debug().blocks > 100", timeout=15000)
    rd = page.evaluate("() => ({ open: window.HaebomReader.debug().open, introActive: window.HaebomIntro.isActive(), introExists: !!document.getElementById('intro') && !document.getElementById('intro').hidden })")
    check("%s_direct_book_read_button_opens_reader_without_intro" % prefix,
          rd["open"] is True and rd["introActive"] is False and rd["introExists"] is False, rd)
    check("%s_direct_no_console_or_page_errors" % prefix,
          len(bucket["console_errors"]) == 0 and len(bucket["page_errors"]) == 0,
          {"console": bucket["console_errors"][:3], "page": bucket["page_errors"][:3], "failed": bucket["failed_requests"][:3]})
    ctx.close()



# ══════════════════════ D. 안전장치: intro.js가 아예 로드되지 않아도 3초 후 커튼·숨김 해제 ══════════════════════
def phase_safety(browser, prefix):
    global DELAY_MS
    DELAY_MS = 0
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                              is_mobile=True, has_touch=True, reduced_motion="reduce")
    page = ctx.new_page()
    bucket = {"console_errors": [], "page_errors": [], "failed_requests": []}
    attach_console(page, bucket)
    page.route("**/assets/js/intro.js*", lambda r: r.abort())
    page.goto(BASE + "?v=232", wait_until="domcontentloaded")
    page.wait_for_timeout(3600)
    st = snap(page)
    check("%s_safety_net_removes_curtain_when_intro_js_missing" % prefix,
          st["curtain"] is None and "intro-booting" not in st["htmlClass"]
          and st["topbarVis"] == "visible" and st["mainVis"] == "visible" and st["footerVis"] == "visible" and st["hero"] is True,
          {"curtain": st["curtain"], "htmlClass": st["htmlClass"], "vis": [st["topbarVis"], st["mainVis"], st["footerVis"]], "hero": st["hero"]})
    ctx.close()


def main():
    frames = {}
    with sync_playwright() as p:
        browser = p.chromium.launch()
        if IS_LOCAL:
            frames = phase_slow(browser)
        prefix = "v232_live" if not IS_LOCAL else "v232_fast"
        phase_fast(browser, prefix)
        phase_direct(browser, prefix)
        phase_safety(browser, prefix)
        browser.close()

    if _srv:
        _srv.shutdown()

    npass = sum(1 for r in results if r["ok"])
    nfail = len(results) - npass
    report = {"base": BASE, "out": OUT, "local": IS_LOCAL, "passed": npass, "failed": nfail,
              "slow_frames": frames, "results": results}
    rp = os.path.join(OUT, "e2e_v232_report.json")
    with open(rp, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=1)
    print("\n== E2E v2.3.2 첫 페인트 딥그린 0%% %d/%d PASS, %d FAIL -> %s" % (npass, len(results), nfail, rp))
    sys.exit(1 if nfail else 0)


if __name__ == "__main__":
    main()
