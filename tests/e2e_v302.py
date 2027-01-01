#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""책을 나누다 v3.0.2 — 빠른 가동(오프닝 3.8초 · 바로 입장 › · 사전연결/조용한 예열) 라이브 E2E + 스크린샷

사용: python3 tests/e2e_v302.py [base_url|local] [screenshot_dir]
기본: https://wewinjps.github.io/haebom-library/ · /workspace/work/v3.0.2

검증
  A. [데스크톱 1280×800] ?v=302
     - 0ms 닫힌 황금문 캡처(녹색 픽셀 0.0%) · preconnect(crossorigin)/dns-prefetch 태그 실존
     - 오프닝: 2.0s 시점 문 열림 + 타이틀 + 우측 하단 "바로 입장 ›" 버튼 · 황금빛 폭발 구간(--burst>=0.5)
     - 총 재생 시간 실측 3.5s~4.3s (data-end - data-start)
     - 종료 후 홈 히어로·카드 50장+·scrollY 0 · intro-lock 해제
     - 공유 서버 워밍 요청(GET /api/haebom/v3/health) 1회 · 인트로 종료 전 발송 · HTTP 200
     - 회귀: 리더 책갈피 → 홈 내 책갈피 코너 · 🚪 다시 보기(3.8초) · 가입 화면 "회원가입" 버튼 · 내 서재 · 대구 달빛 작은도서관 7섹션 12건 · #/book 직접 진입 오프닝 생략
  B. [모바일 390×844] ?v=302
     - 2.0s 스크린샷(v302_intro_mobile.png) · 오버플로우 0px · "바로 입장 ›" 버튼 안전 영역 안
     - 버튼 탭 → 즉시(0ms) 메인 진입 · 콘솔 오류 0
  C. Enter / Escape → 즉시 0ms 메인 진입
  D. prefers-reduced-motion: reduce 에서도 3.8초 재생(기존 v2.3.1 유지)
  E. 정적: ?v=302 캐시버스트 · intro.js/app.js/config/site.json 값 · i18n intro.enter 10개 언어
"""
import sys, os, json, time, threading, functools, re

_LIB = "/workspace/.libs/usr/lib/x86_64-linux-gnu"
if os.path.isfile(os.path.join(_LIB, "libnspr4.so")) and _LIB not in os.environ.get("LD_LIBRARY_PATH", "").split(":"):
    cur_ld = os.environ.get("LD_LIBRARY_PATH", "")
    os.environ["LD_LIBRARY_PATH"] = _LIB + ((":" + cur_ld) if cur_ld else "")
    os.execv(sys.executable, [sys.executable] + sys.argv)

from playwright.sync_api import sync_playwright

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = sys.argv[1] if len(sys.argv) > 1 else "https://wewinjps.github.io/haebom-library/"
OUT = sys.argv[2] if len(sys.argv) > 2 else "/workspace/work/v3.0.2"
API_HOST = "https://donjul-api.onrender.com"
HEALTH = API_HOST + "/api/haebom/v3/health"
os.makedirs(OUT, exist_ok=True)

IS_LOCAL = BASE == "local"
_srv = None
if IS_LOCAL:
    from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

    class _Q(SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

    _srv = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(_Q, directory=REPO))
    threading.Thread(target=_srv.serve_forever, daemon=True).start()
    BASE = "http://127.0.0.1:%d/" % _srv.server_address[1]

results = []


def check(name, ok, detail=""):
    results.append({"name": name, "ok": bool(ok), "detail": detail if isinstance(detail, str) else str(detail)[:700]})
    print(("PASS " if ok else "FAIL ") + name + (" :: " + str(detail)[:340] if detail != "" else ""), flush=True)


def attach(page, bucket):
    page.on("console", lambda m: bucket["console_errors"].append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: bucket["page_errors"].append(str(e)))

    def _rf(r):
        f = str(r.failure)
        if "ERR_ABORTED" in f:
            return
        bucket["failed_requests"].append(r.url + " :: " + f)
    page.on("requestfailed", _rf)

    def _req(r):
        bucket["requests"].append({"url": r.url, "method": r.method, "t": round(time.time() - bucket["t0"], 3)})
    page.on("request", _req)

    def _res(r):
        try:
            if r.url.split("?")[0].rstrip("/") == HEALTH:
                bucket["health"].append({"status": r.status, "t": round(time.time() - bucket["t0"], 3)})
        except Exception:
            pass
    page.on("response", _res)
    return bucket


def new_bucket():
    return {"console_errors": [], "page_errors": [], "failed_requests": [], "requests": [], "health": [], "t0": time.time()}


def img_stats(path):
    from PIL import Image
    import numpy as np
    im = Image.open(path).convert("RGB")
    a = np.asarray(im).astype(float)
    r, g, b = a[..., 0].mean(), a[..., 1].mean(), a[..., 2].mean()
    frac = float((a[..., 1] > a[..., 0] + 10.0).mean()) * 100.0
    return {"file": os.path.basename(path), "w": im.size[0], "h": im.size[1],
            "r": round(float(r), 1), "g": round(float(g), 1), "b": round(float(b), 1),
            "green_frac_pct": round(frac, 3)}


INTRO_PLAYING_JS = "() => { const i = document.getElementById('intro'); return !!(i && !i.hidden && i.getAttribute('data-state') === 'playing' && window.HaebomIntro && window.HaebomIntro.isActive()); }"
INTRO_MS_JS = "() => { const d = window.HaebomIntro && window.HaebomIntro.debug ? window.HaebomIntro.debug() : null; return d ? d.ms : -1; }"


def wait_playing(page, timeout=15000):
    page.wait_for_selector("[data-testid='intro']", timeout=timeout)
    page.wait_for_function(INTRO_PLAYING_JS, timeout=timeout)


def wait_ms(page, target, timeout=9000):
    page.wait_for_function("() => { const d = window.HaebomIntro.debug(); return d && d.active && d.ms >= %d; }" % target, timeout=timeout)
    return page.evaluate(INTRO_MS_JS)


def snap_intro(page):
    return page.evaluate("""() => {
      const i = document.getElementById('intro');
      if (!i) return { exists: false };
      const rb = el => { if (!el) return null; const r = el.getBoundingClientRect();
        return { x: Math.round(r.x), y: Math.round(r.y), left: Math.round(r.left), top: Math.round(r.top),
                 w: Math.round(r.width), h: Math.round(r.height),
                 right: Math.round(r.right), bottom: Math.round(r.bottom) }; };
      const en = i.querySelector('[data-testid=intro-enter]');
      const sk = i.querySelector('[data-testid=intro-skip]');
      const enCs = en ? getComputedStyle(en) : null;
      const d = window.HaebomIntro.debug();
      return {
        exists: true, hidden: i.hidden, state: i.getAttribute('data-state'),
        active: window.HaebomIntro.isActive(), dbg: d, version: window.HaebomIntro.version, DURATION: window.HaebomIntro.DURATION,
        enter: en ? { text: en.innerText.trim(), rect: rb(en), display: enCs.display, visibility: enCs.visibility,
                      bg: enCs.backgroundColor, bgi: enCs.backgroundImage, border: enCs.borderTopColor, color: enCs.color,
                      fontSize: enCs.fontSize, backdrop: enCs.backdropFilter || enCs.webkitBackdropFilter } : null,
        skip: sk ? { rect: rb(sk), text: sk.innerText.replace(/\\s+/g, ' ').trim() } : null,
        titleOpacity: i.querySelector('.intro__title') ? parseFloat(getComputedStyle(i.querySelector('.intro__title')).opacity) : null,
        brand: (i.querySelector('[data-testid=intro-brand]') || {}).textContent || '',
        tagline: (i.querySelector('[data-testid=intro-tagline]') || {}).textContent || '',
        pct: (i.querySelector('[data-testid=intro-pct]') || {}).textContent || '',
        loading: (i.querySelector('[data-testid=intro-loading]') || {}).textContent || '',
        barNow: i.querySelector('[data-testid=intro-bar]') ? i.querySelector('[data-testid=intro-bar]').getAttribute('aria-valuenow') : null,
        scrollLock: document.documentElement.classList.contains('intro-lock'),
        sw: document.documentElement.scrollWidth, iw: window.innerWidth, ih: window.innerHeight
      };
    }""")


def finish_state(page):
    return page.evaluate("""() => {
      const i = document.getElementById('intro');
      const hero = document.querySelector('[data-testid=hero]');
      const hr = hero ? hero.getBoundingClientRect() : null;
      const c = document.getElementById('intro-boot-curtain');
      const start = i ? parseFloat(i.dataset.start) : null, end = i ? parseFloat(i.dataset.end) : null;
      const links = [...document.querySelectorAll('link')].map(l => ({ rel: l.getAttribute('rel'), href: l.getAttribute('href'), crossorigin: l.hasAttribute('crossorigin') }));
      return {
        hidden: i ? i.hidden : null, state: i ? i.getAttribute('data-state') : null,
        start: start, end: end, dur: (start !== null && end !== null) ? Math.round((end - start) * 10) / 10 : null,
        heroVisible: !!(hr && hr.top < window.innerHeight && hr.bottom > 0),
        heroTitle: (document.querySelector('[data-testid=hero-title]') || {}).textContent || '',
        cards: document.querySelectorAll("[data-testid^='card-read-']").length,
        scrollY: window.scrollY, scrollLock: document.documentElement.classList.contains('intro-lock'),
        active: window.HaebomIntro.isActive(),
        curtain: c ? getComputedStyle(c).display : null,
        htmlClass: document.documentElement.className,
        now: Math.round(performance.now()),
        warm: { state: (window.__haebom && window.__haebom.state) ? window.__haebom.state.apiWarmState : null },
        preconnect: links.filter(l => l.rel === 'preconnect' || l.rel === 'dns-prefetch'),
        sw: document.documentElement.scrollWidth, iw: window.innerWidth
      };
    }""")


def make_shooter(ctx, page):
    """CDP Page.captureScreenshot — Playwright screenshot 의 폰트/안정화 대기 없이 그 프레임을 즉시 캡처."""
    import base64
    cdp = ctx.new_cdp_session(page)

    def shot(path, retries=3):
        for i in range(retries):
            try:
                res = cdp.send("Page.captureScreenshot", {"format": "png", "captureBeyondViewport": False})
                with open(path, "wb") as f:
                    f.write(base64.b64decode(res["data"]))
                return path
            except Exception:
                if i == retries - 1:
                    raise
                page.wait_for_timeout(60)
    return shot


# ───────────────────────── A. 데스크톱 ─────────────────────────
def phase_desktop(browser):
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    page = ctx.new_page()
    b = attach(page, new_bucket())
    shot = make_shooter(ctx, page)
    url = BASE + "?v=302"

    page.goto(url, wait_until="commit")
    p0 = os.path.join(OUT, "v302_intro_0ms.png")
    shot(p0)
    st0 = img_stats(p0)
    check("v302_0ms_closed_golden_door_green_pixels_0", st0["green_frac_pct"] <= 0.05,
          {"green_pct": st0["green_frac_pct"], "rgb": [st0["r"], st0["g"], st0["b"]]})

    wait_playing(page)
    s0 = snap_intro(page)
    check("v302_intro_version_duration_phases",
          s0["version"] == "3.0.2" and s0["dbg"]["duration"] == 3800 and s0["DURATION"] == 3800
          and s0["dbg"]["phases"] == {"open": 2400, "burst": 2400, "out": 3350, "end": 3800},
          {"version": s0["version"], "duration": s0["dbg"]["duration"], "phases": s0["dbg"]["phases"]})

    ms2 = wait_ms(page, 1950)
    s2 = snap_intro(page)
    shot(os.path.join(OUT, "v302_intro_2s.png"))
    post2 = snap_intro(page)
    check("v302_2s_door_open_progress_title",
          s2["state"] == "playing" and s2["active"] and s2["dbg"]["open"] > 60 and s2["dbg"]["open"] <= 82.01
          and 70 <= s2["dbg"]["p"] <= 100 and s2["titleOpacity"] is not None and s2["titleOpacity"] > 0.9
          and s2["brand"] == "책을 나누다" and s2["tagline"] == "모두의 도서관"
          and "서재의 문을 여는 중" in s2["loading"] and s2["scrollLock"],
          {"ms": round(s2["dbg"]["ms"]), "ms_post_shot": round(post2["dbg"]["ms"]), "open": round(s2["dbg"]["open"], 1), "p": round(s2["dbg"]["p"], 1),
           "title": s2["titleOpacity"], "brand": s2["brand"], "tag": s2["tagline"], "pct": s2["pct"]})
    check("v302_2s_enter_button_bottom_right_gold",
          s2["enter"] is not None and s2["enter"]["text"] == "바로 입장 ›"
          and s2["enter"]["display"] != "none" and s2["enter"]["visibility"] == "visible"
          and s2["enter"]["rect"]["right"] <= s2["iw"] and s2["enter"]["rect"]["bottom"] <= s2["ih"]
          and s2["enter"]["rect"]["left"] > s2["iw"] * 0.55 and s2["enter"]["rect"]["top"] > s2["ih"] * 0.7
          and s2["enter"]["rect"]["w"] >= 70 and s2["enter"]["rect"]["h"] >= 32,
          s2["enter"])
    check("v302_2s_skip_button_still_present",
          s2["skip"] is not None and "건너뛰기" in s2["skip"]["text"] and s2["skip"]["rect"]["right"] <= s2["iw"]
          and s2["skip"]["rect"]["top"] < s2["ih"] * 0.2,
          s2["skip"])

    # 황금빛 폭발 클라이맥스(2.4~3.35s)
    page.wait_for_function("() => { const d = window.HaebomIntro.debug(); return d && d.active && d.burst >= 0.5; }", timeout=4000)
    bst = page.evaluate("() => window.HaebomIntro.debug()")
    check("v302_goldburst_phase_2400_3350",
          2400 <= bst["ms"] <= 3450 and bst["burst"] >= 0.5 and bst["open"] >= 80 and bst["p"] >= 99,
          {"ms": round(bst["ms"]), "burst": round(bst["burst"], 2), "open": round(bst["open"], 1), "pct": round(bst["p"], 1)})

    page.wait_for_function("() => { const i = document.getElementById('intro'); return i && i.hidden === true && i.getAttribute('data-state') === 'done'; }", timeout=8000)
    fin = finish_state(page)
    check("v302_total_play_time_3_5_to_4_3s",
          fin["dur"] is not None and 3500 <= fin["dur"] <= 4300 and fin["hidden"] and fin["state"] == "done" and fin["active"] is False,
          {"measured_ms": fin["dur"], "start": fin["start"], "end": fin["end"]})
    check("v302_after_intro_home_hero_cards_scroll_top",
          fin["heroVisible"] and fin["cards"] >= 50 and fin["scrollY"] == 0 and fin["scrollLock"] is False
          and fin["heroTitle"] != "" and fin["curtain"] is None and "intro-booting" not in fin["htmlClass"],
          {"hero": fin["heroVisible"], "cards": fin["cards"], "scrollY": fin["scrollY"], "lock": fin["scrollLock"],
           "heroTitle": fin["heroTitle"][:40], "curtain": fin["curtain"], "html": fin["htmlClass"]})

    # 사전연결 + 조용한 예열
    pre = [l for l in fin["preconnect"]]
    pc = [l for l in pre if l["rel"] == "preconnect" and l["href"] == API_HOST and l["crossorigin"]]
    dp = [l for l in pre if l["rel"] == "dns-prefetch" and l["href"] == API_HOST]
    check("v302_preconnect_crossorigin_and_dns_prefetch_in_dom",
          len(pc) == 1 and len(dp) == 1, {"preconnect": pc, "dns_prefetch": dp})

    # 워밍 응답이 아직이면 최대 30초까지 대기(서버 콜드스타트 대비)
    t_wait = time.time()
    while not b["health"] and time.time() - t_wait < 30:
        page.wait_for_timeout(300)
    hreq = [r for r in b["requests"] if r["url"].split("?")[0].rstrip("/") == HEALTH and r["method"] == "GET"]
    check("v302_warm_health_request_sent_once_nonblocking",
          len(hreq) == 1 and hreq[0]["t"] < 1.5,
          {"count": len(hreq), "first_t_s": hreq[0]["t"] if hreq else None})
    check("v302_warm_health_response_200",
          len(b["health"]) >= 1 and b["health"][0]["status"] == 200,
          {"health": b["health"][:2], "warm_state": fin["warm"]})

    # 회귀 1) 리더 책갈피 → 홈 내 책갈피 코너
    page.click("[data-testid='card-read-vol001-o-henry']")
    page.wait_for_selector("#haebom-reader.is-open", timeout=8000)
    page.wait_for_function("() => window.HaebomReader.debug().blocks > 100", timeout=15000)
    page.wait_for_timeout(500)
    page.click("[data-testid='reader-next']")
    page.wait_for_timeout(500)
    page.click("[data-testid='reader-bookmark']")
    page.wait_for_timeout(260)
    page.click("[data-testid='reader-close']")
    page.wait_for_timeout(450)
    bm = page.evaluate("""() => ({ corner: !!document.querySelector('[data-testid=home-bookmarks]'),
        cards: document.querySelectorAll('[data-testid=home-bm-card]').length,
        readerOpen: window.HaebomReader.debug().open })""")
    check("v302_regress_reader_bookmark_home_corner", bm["corner"] and bm["cards"] >= 1 and bm["readerOpen"] is False, bm)

    # 회귀 2) 🚪 다시 보기 → 3.8초 오프닝 재생 → 바로 입장 즉시 종료
    page.click("[data-testid='intro-replay']")
    wait_playing(page, timeout=6000)
    rp = snap_intro(page)
    page.evaluate("() => { window.__clk = 0; document.querySelector('[data-testid=intro-enter]').addEventListener('click', () => { window.__clk = performance.now(); }, true); }")
    page.click("[data-testid='intro-enter']")
    page.wait_for_function("() => document.getElementById('intro').hidden === true", timeout=1500)
    fast = page.evaluate("() => ({ el: Math.round(performance.now() - window.__clk), state: document.getElementById('intro').getAttribute('data-state'), active: window.HaebomIntro.isActive(), scrollY: window.scrollY, hero: !!document.querySelector('[data-testid=hero]') })")
    check("v302_replay_button_replays_3800ms_and_enter_instant",
          rp["state"] == "playing" and rp["dbg"]["duration"] == 3800 and rp["enter"] is not None and rp["enter"]["text"] == "바로 입장 ›"
          and fast["el"] <= 150 and fast["state"] == "done" and fast["active"] is False and fast["scrollY"] == 0 and fast["hero"],
          {"replay_ms": rp["dbg"]["duration"], "instant_elapsed_ms": fast["el"], "state": fast["state"]})

    # 회귀 3) v3.0.1 가입 화면 "회원가입" 버튼 (가입은 하지 않음)
    page.goto(BASE + "?v=302#/account", wait_until="domcontentloaded")
    page.wait_for_selector("[data-testid=account-page]", timeout=30000)
    page.click("[data-testid=auth-tab-register]")
    page.wait_for_selector("[data-testid=register-form]", timeout=8000)
    reg = page.evaluate("""() => ({ btn: (document.querySelector('[data-testid=reg-submit]') || {}).innerText || '',
        introActive: window.HaebomIntro.isActive(), lead: (document.querySelector('[data-testid=register-lead]') || {}).innerText || '',
        sw: document.documentElement.scrollWidth, iw: window.innerWidth })""")
    check("v302_regress_v301_register_screen",
          reg["btn"].strip() == "회원가입" and reg["introActive"] is False and "10초 가입" in reg["lead"],
          {"btn": reg["btn"].strip(), "lead": reg["lead"][:50], "introActive": reg["introActive"]})

    # 회귀 4) 내 서재 (비로그인)
    page.goto(BASE + "?v=302#/my-library", wait_until="domcontentloaded")
    page.wait_for_selector("[data-testid=my-library-page]", timeout=20000)
    ml = page.evaluate("() => ({ introActive: window.HaebomIntro.isActive(), text: document.getElementById('view').innerText.length, sw: document.documentElement.scrollWidth, iw: window.innerWidth })")
    check("v302_regress_my_library_logged_out_renders",
          ml["introActive"] is False and ml["text"] > 20 and ml["sw"] <= ml["iw"] + 1, ml)

    # 회귀 5) 대구 달빛 작은도서관 7섹션 12건
    page.goto(BASE + "?v=302#/lib/dg-dalbit", wait_until="domcontentloaded")
    page.wait_for_selector("[data-testid=lib-page]", timeout=40000)
    page.wait_for_timeout(800)
    lib = page.evaluate("""() => {
      const secs = [...document.querySelectorAll('[data-testid^=lib-section-]')];
      return { kinds: secs.map(s => s.getAttribute('data-kind')), total: secs.reduce((n, s) => n + s.querySelectorAll('[data-testid=cms-item]').length, 0),
               introActive: window.HaebomIntro.isActive(), sw: document.documentElement.scrollWidth, iw: window.innerWidth,
               name: (document.querySelector('[data-testid=lib-name]') || {}).textContent || '' };
    }""")
    check("v302_regress_dalbit_library_7_sections_12_items",
          lib["total"] == 12 and len(lib["kinds"]) == 7 and lib["introActive"] is False and lib["sw"] <= lib["iw"] + 1,
          {"secs": len(lib["kinds"]), "items": lib["total"], "name": lib["name"]})

    # 회귀 6) #/book 직접 진입 → 오프닝 생략
    page.goto(BASE + "?v=302#/book/vol001-o-henry", wait_until="domcontentloaded")
    page.wait_for_selector("[data-testid='book']", timeout=20000)
    page.wait_for_timeout(700)
    db = page.evaluate("""() => ({ introActive: window.HaebomIntro.isActive(),
        introShown: !!(document.getElementById('intro') && !document.getElementById('intro').hidden),
        curtain: document.getElementById('intro-boot-curtain') ? getComputedStyle(document.getElementById('intro-boot-curtain')).display : null,
        html: document.documentElement.className, book: !!document.querySelector('[data-testid=book]') })""")
    check("v302_regress_direct_book_skips_intro",
          db["book"] and db["introActive"] is False and db["introShown"] is False and db["curtain"] in (None, "none")
          and "intro-booting" not in db["html"], db)

    # 콘솔/페이지 오류 0 (라이브)
    cerr = [e for e in b["console_errors"] if not (IS_LOCAL and "donjul-api" in e)]
    ferr = [e for e in b["failed_requests"] if not (IS_LOCAL and "donjul-api" in e)]
    check("v302_desktop_console_page_errors_0", len(cerr) == 0 and len(b["page_errors"]) == 0 and len(ferr) == 0,
          {"c": b["console_errors"][:4], "p": b["page_errors"][:4], "f": b["failed_requests"][:4]})
    ctx.close()
    return fin


# ───────────────────────── B. 모바일 ─────────────────────────
def phase_mobile(browser):
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    page = ctx.new_page()
    b = attach(page, new_bucket())
    shot = make_shooter(ctx, page)
    page.goto(BASE + "?v=302", wait_until="commit")
    wait_playing(page)
    ms_m = wait_ms(page, 1950)
    s = snap_intro(page)
    shot(os.path.join(OUT, "v302_intro_mobile.png"))
    en = s["enter"]
    safe = {"right": s["iw"] - en["rect"]["right"] if en else None, "bottom": s["ih"] - en["rect"]["bottom"] if en else None}
    check("v302_mobile_2s_enter_button_inside_safe_area_no_overflow",
          s["state"] == "playing" and en is not None and en["text"] == "바로 입장 ›"
          and en["rect"]["x"] >= 0 and en["rect"]["y"] >= 0 and en["rect"]["right"] <= s["iw"] and en["rect"]["bottom"] <= s["ih"]
          and en["rect"]["left"] > s["iw"] * 0.5 and en["rect"]["top"] > s["ih"] * 0.75
          and en["rect"]["h"] >= 36 and s["sw"] <= s["iw"] + 1,
          {"enter": en["rect"] if en else None, "safe_margin": safe, "sw": s["sw"], "iw": s["iw"], "font": en["fontSize"] if en else None, "ms_at_shot": round(ms_m)})
    # 겹침 없음: 상단 건너뛰기 vs 하단 바로 입장
    no_overlap = bool(s["skip"]) and s["skip"]["rect"]["bottom"] < en["rect"]["top"]
    check("v302_mobile_skip_and_enter_no_overlap", no_overlap, {"skip": s["skip"], "enter": en["rect"]})

    # 탭 → 즉시(0ms) 진입
    page.evaluate("() => { window.__clk = 0; document.querySelector('[data-testid=intro-enter]').addEventListener('click', () => { window.__clk = performance.now(); }, true); }")
    page.click("[data-testid=intro-enter]")
    page.wait_for_function("() => document.getElementById('intro').hidden === true", timeout=1500)
    fast = page.evaluate("""() => ({ el: Math.round(performance.now() - window.__clk), state: document.getElementById('intro').getAttribute('data-state'),
        active: window.HaebomIntro.isActive(), scrollY: window.scrollY, lock: document.documentElement.classList.contains('intro-lock'),
        hero: !!document.querySelector('[data-testid=hero]'), cards: document.querySelectorAll("[data-testid^='card-read-']").length,
        sw: document.documentElement.scrollWidth, iw: window.innerWidth })""")
    check("v302_mobile_tap_enter_instant_home",
          fast["el"] <= 150 and fast["state"] == "done" and fast["active"] is False and fast["hero"] and fast["scrollY"] == 0 and fast["lock"] is False,
          fast)
    check("v302_mobile_home_no_horizontal_overflow", fast["sw"] <= fast["iw"] + 1, {"sw": fast["sw"], "iw": fast["iw"], "cards": fast["cards"]})
    check("v302_mobile_console_page_errors_0",
          len([e for e in b["console_errors"] if not (IS_LOCAL and "donjul-api" in e)]) == 0 and len(b["page_errors"]) == 0
          and len([e for e in b["failed_requests"] if not (IS_LOCAL and "donjul-api" in e)]) == 0,
          {"c": b["console_errors"][:4], "p": b["page_errors"][:4], "f": b["failed_requests"][:4]})
    ctx.close()


# ───────────────────────── C. Enter / Escape ─────────────────────────
def phase_keys(browser):
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    for key in ("Enter", "Escape"):
        page = ctx.new_page()
        b = attach(page, new_bucket())
        page.goto(BASE + "?v=302", wait_until="commit")
        wait_playing(page)
        page.wait_for_timeout(300)
        page.evaluate("() => { window.__k0 = 0; document.addEventListener('keydown', () => { window.__k0 = performance.now(); }, true); }")
        page.keyboard.press(key)
        page.wait_for_function("() => document.getElementById('intro').hidden === true", timeout=1500)
        k = page.evaluate("""() => ({ el: Math.round(performance.now() - window.__k0), state: document.getElementById('intro').getAttribute('data-state'),
            active: window.HaebomIntro.isActive(), hero: !!document.querySelector('[data-testid=hero]'), scrollY: window.scrollY })""")
        check("v302_key_%s_instant_0ms_home" % key.lower(),
              k["el"] <= 200 and k["state"] == "done" and k["active"] is False and k["hero"] and k["scrollY"] == 0, k)
        page.close()
    ctx.close()


# ───────────────────────── D. reduced-motion ─────────────────────────
def phase_reduced(browser):
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, reduced_motion="reduce")
    page = ctx.new_page()
    b = attach(page, new_bucket())
    page.goto(BASE + "?v=302", wait_until="domcontentloaded")
    wait_playing(page)
    s = snap_intro(page)
    page.wait_for_function("() => { const i = document.getElementById('intro'); return i && i.hidden === true && i.getAttribute('data-state') === 'done'; }", timeout=8000)
    fin = finish_state(page)
    check("v302_reduced_motion_still_plays_3800ms",
          s["state"] == "playing" and s["dbg"]["duration"] == 3800 and fin["dur"] is not None and 3500 <= fin["dur"] <= 4300 and fin["heroVisible"],
          {"measured_ms": fin["dur"], "hero": fin["heroVisible"]})
    check("v302_reduced_motion_no_console_errors",
          len([e for e in b["console_errors"] if not (IS_LOCAL and "donjul-api" in e)]) == 0 and len(b["page_errors"]) == 0,
          {"c": b["console_errors"][:3], "p": b["page_errors"][:3]})
    ctx.close()


# ───────────────────────── E. 정적 ─────────────────────────
def phase_repo():
    html = open(os.path.join(REPO, "index.html"), encoding="utf-8").read()
    check("repo_v302_cache_bust",
          any(("app.css?v=" + v) in html for v in ("302", "303", "304")) and any(("intro.js?v=" + v) in html for v in ("302", "303", "304"))
          and any(("app.js?v=" + v) in html for v in ("302", "303", "304")), None)
    check("repo_v302_preconnect_head",
          '<link rel="preconnect" href="https://donjul-api.onrender.com" crossorigin>' in html
          and '<link rel="dns-prefetch" href="https://donjul-api.onrender.com">' in html, None)
    site = json.load(open(os.path.join(REPO, "config/site.json"), encoding="utf-8"))
    check("repo_v302_site_intro_duration_3800", site.get("intro", {}).get("duration_ms") == 3800, site.get("intro"))
    intro = open(os.path.join(REPO, "assets/js/intro.js"), encoding="utf-8").read()
    check("repo_v302_intro_js",
          "var DUR = 3800;" in intro and 'data-testid="intro-enter"' in intro and 'T("intro.enter", "바로 입장 ›")' in intro
          and 'e.key === "Enter"' in intro and 'version: "3.0.2"' in intro and "dismiss(true)" in intro, None)
    app = open(os.path.join(REPO, "assets/js/app.js"), encoding="utf-8").read()
    check("repo_v302_app_js_warm_nonblocking",
          "var INTRO_MS = 3800;" in app and '"https://donjul-api.onrender.com/api/haebom/v3/health"' in app
          and 'mode: "cors", cache: "no-store"' in app and "warmApi();" in app
          and "duration_ms: 10000" not in app, None)
    css = open(os.path.join(REPO, "assets/css/app.css"), encoding="utf-8").read()
    check("repo_v302_css_enter_button", ".intro__enter {" in css and ".intro__enter:hover" in css, None)
    ok_i18n = True
    bad = []
    for lang in ("ko", "en", "ja", "zh-CN", "zh-TW", "es", "fr", "de", "pt", "hi"):
        d = json.load(open(os.path.join(REPO, "config/i18n/%s.json" % lang), encoding="utf-8"))
        if "›" not in (d.get("intro.enter") or ""):
            ok_i18n = False
            bad.append(lang)
    ko = json.load(open(os.path.join(REPO, "config/i18n/ko.json"), encoding="utf-8"))
    check("repo_v302_i18n_intro_enter_10_langs", ok_i18n and ko["intro.enter"] == "바로 입장 ›", {"bad": bad, "ko": ko.get("intro.enter")})


def main():
    t0 = time.time()
    with sync_playwright() as p:
        browser = p.chromium.launch()
        fin = phase_desktop(browser)
        phase_mobile(browser)
        phase_keys(browser)
        phase_reduced(browser)
        browser.close()
    phase_repo()
    npass = sum(1 for r in results if r["ok"])
    nfail = len(results) - npass
    report = {"base": BASE, "out": OUT, "local": IS_LOCAL, "passed": npass, "failed": nfail,
              "elapsed_s": round(time.time() - t0, 1), "measured_duration_ms": fin.get("dur") if fin else None,
              "results": results}
    rp = os.path.join(OUT, "e2e_v302_report.json")
    with open(rp, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=1)
    if _srv:
        _srv.shutdown()
    print("\n== E2E v3.0.2 %d/%d PASS, %d FAIL (%.1fs) -> %s" % (npass, len(results), nfail, time.time() - t0, rp))
    sys.exit(1 if nfail else 0)


if __name__ == "__main__":
    main()
