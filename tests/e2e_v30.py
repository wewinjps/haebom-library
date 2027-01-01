#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""책을 나누다 v3.0 Phase 2 — 라이브 E2E (회귀 + v3.0 신규 + 스크린샷 4장)

사용: python3 tests/e2e_v30.py [base_url|local] [screenshot_dir]
기본: https://wewinjps.github.io/haebom-library/  ·  /workspace/work/v3.0/screenshots

검증
  A. [모바일 390×844] v2.3.2 회귀: 0ms 커튼(딥그린 0%) · 10초 오프닝(축소모션 무시) · 홈 56권 · 리더(풀스크린·19px·1장씩) ·
     웹 보호(contextmenu·Ctrl+S) · v2.3 비로그인 책갈피(hb23.bookmarks.v1)·홈 코너 · 콘솔 에러 0 · 오버플로우 0
  B. [데스크톱 1280×800] v3.0: 직접 진입 오프닝 스킵 · QR 가입 → 1회용 복구코드(1회 표시·복사·체크 후 닫기) →
     로그인 자동 병합(localStorage → 서버 내 서재) · 즐겨찾기 토글/1탭 해제 · 책갈피 1탭 해제 · 이어읽기 ·
     QR 연결(link-qr) · 새로고침 세션 유지 · 로그아웃/재로그인 · 이메일 재설정 정직 안내(provider none) ·
     복구코드 재설정(새 코드·이전 코드 무효) · 회원 탈퇴(DELETE /auth/account → 삭제 확인) ·
     대구 달빛 작은도서관(가상 예시): 최상단 가상 배지 · 7종 섹션 12건 · QR 2종 SVG · 공익 적립금 원장 요약 ·
     도서지원 원장 상세 · 일반 회원 관리자 화면 읽기 전용 · 법적 고지 모달(원문 그대로) · '기부' 단어 0건 ·
     스크린샷 4장(v30_account_login / v30_my_library / v30_dalbit_library / v30_dalbit_ledger)
  C. [모바일 390×844] v3.0 페이지 오버플로우 0 · 헤더 1줄 유지 · 콘솔 에러 0
  D. 저장소: 공개 PDF 0 · 기부 단어 0 · v=300 캐시버스트 · 푸터 v3.0
"""
import sys, os, json, time, threading, functools, urllib.request, urllib.error, random, string, re

_LIB = "/workspace/.libs/usr/lib/x86_64-linux-gnu"
if os.path.isfile(os.path.join(_LIB, "libnspr4.so")) and _LIB not in os.environ.get("LD_LIBRARY_PATH", "").split(":"):
    cur_ld = os.environ.get("LD_LIBRARY_PATH", "")
    os.environ["LD_LIBRARY_PATH"] = _LIB + ((":" + cur_ld) if cur_ld else "")
    os.execv(sys.executable, [sys.executable] + sys.argv)

from playwright.sync_api import sync_playwright

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = sys.argv[1] if len(sys.argv) > 1 else "https://wewinjps.github.io/haebom-library/"
OUT = sys.argv[2] if len(sys.argv) > 2 else "/workspace/work/v3.0/screenshots"
API = "https://donjul-api.onrender.com/api/haebom/v3"
os.makedirs(OUT, exist_ok=True)

IS_LOCAL = BASE == "local"
_srv = None
if IS_LOCAL:
    from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
    class _Q(SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    _srv = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(_Q, directory=REPO))
    threading.Thread(target=_srv.serve_forever, daemon=True).start()
    BASE = "http://127.0.0.1:%d/" % _srv.server_address[1]

results = []


def check(name, ok, detail=""):
    results.append({"name": name, "ok": bool(ok), "detail": detail if isinstance(detail, str) else str(detail)[:700]})
    print(("PASS " if ok else "FAIL ") + name + (" :: " + str(detail)[:340] if detail != "" else ""), flush=True)


def attach_console(page, bucket):
    page.on("console", lambda m: bucket["console_errors"].append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: bucket["page_errors"].append(str(e)))

    def _rf(r):
        f = str(r.failure)
        if "ERR_ABORTED" in f:
            return
        bucket["failed_requests"].append(r.url + " :: " + f)
    page.on("requestfailed", _rf)


def api_call(method, path, body=None, token=None, timeout=30):
    req = urllib.request.Request(API + path, method=method)
    req.add_header("Accept", "application/json")
    data = None
    if body is not None:
        data = json.dumps(body).encode("utf-8")
        req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", "Bearer " + token)
    try:
        with urllib.request.urlopen(req, data=data, timeout=timeout) as r:
            txt = r.read().decode("utf-8", "replace")
            try:
                return r.status, json.loads(txt)
            except Exception:
                return r.status, {"raw": txt[:300]}
    except urllib.error.HTTPError as e:
        txt = e.read().decode("utf-8", "replace")
        try:
            return e.code, json.loads(txt)
        except Exception:
            return e.code, {"raw": txt[:300]}
    except Exception as e:
        return 0, {"error": "network", "message": str(e)}


def wait_fav_sync(page, want, timeout=12):
    """라이브 지연으로 즐겨찾기 PUT/DELETE 가 아직 비행 중일 수 있어 서버 상태가 기대값이 될 때까지 기다린다."""
    tok = page.evaluate("() => { const s = JSON.parse(localStorage.getItem('hb3.session.v1') || 'null'); return s ? s.token : null; }")
    t0 = time.time()
    last = None
    while time.time() - t0 < timeout:
        st, lib = api_call("GET", "/me/library", token=tok)
        last = lib.get("favorites")
        if st == 200 and sorted(last or []) == sorted(want):
            return True
        time.sleep(0.35)
    print("wait_fav_sync timeout last=", last, "want=", want, flush=True)
    return False


def img_stats(path):
    from PIL import Image
    import numpy as np
    im = Image.open(path).convert("RGB")
    a = np.asarray(im).astype(float)
    r, g = a[..., 0].mean(), a[..., 1].mean()
    frac = float((a[..., 1] > a[..., 0] + 10.0).mean()) * 100.0
    return {"w": im.size[0], "h": im.size[1], "r": round(float(r), 1), "g": round(float(g), 1), "green_pct": round(frac, 2)}


SNAP_JS = """() => {
  const c = document.getElementById('intro-boot-curtain');
  const cs = c ? getComputedStyle(c) : null;
  const rect = c ? c.getBoundingClientRect() : null;
  const i = document.getElementById('intro');
  const h = document.querySelector('header.topbar'), m = document.getElementById('view'), f = document.querySelector('footer.site-footer');
  const vis = el => el ? getComputedStyle(el).visibility : null;
  return {
    htmlClass: document.documentElement.className,
    curtain: c ? { display: cs.display, opacity: cs.opacity, z: cs.zIndex, rect: {x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height)} } : null,
    intro: i ? { state: i.getAttribute('data-state'), hidden: i.hidden } : null,
    introActive: !!(window.HaebomIntro && window.HaebomIntro.isActive && window.HaebomIntro.isActive()),
    topbarVis: vis(h), mainVis: vis(m), footerVis: vis(f),
    hero: !!document.querySelector('[data-testid=hero]'),
    cards: document.querySelectorAll("[data-testid^='card-read-']").length,
    vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth, scrollY: window.scrollY
  };
}"""


def intro_debug(page):
    return page.evaluate("() => window.HaebomIntro && window.HaebomIntro.debug ? window.HaebomIntro.debug() : null")


# ══════════════════════════════ A. 모바일 회귀 (v2.2 / v2.3 / v2.3.2) ══════════════════════════════
def phase_regression_mobile(browser):
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                              is_mobile=True, has_touch=True, reduced_motion="reduce")
    page = ctx.new_page()
    b = {"console_errors": [], "page_errors": [], "failed_requests": []}
    attach_console(page, b)
    cdp = ctx.new_cdp_session(page)

    def shot(path):
        import base64
        res = cdp.send("Page.captureScreenshot", {"format": "png", "captureBeyondViewport": False})
        open(path, "wb").write(base64.b64decode(res["data"]))

    # 1) 0ms 커튼 (딥그린 0%) — v2.3.2 회귀
    page.goto(BASE + "?v=300", wait_until="commit")
    st0 = page.evaluate(SNAP_JS)
    p0 = os.path.join(OUT, "v30_reg_0ms.png")
    shot(p0)
    px0 = img_stats(p0)
    cover = bool(st0["curtain"] and st0["curtain"]["display"] != "none" and abs(float(st0["curtain"]["opacity"]) - 1.0) < 0.01
                 and st0["curtain"]["rect"]["w"] >= st0["vw"] and st0["curtain"]["rect"]["h"] >= st0["vh"])
    check("reg_0ms_boot_curtain_covers_and_content_hidden",
          cover and "intro-booting" in st0["htmlClass"] and st0["topbarVis"] == "hidden" and st0["mainVis"] == "hidden" and st0["footerVis"] == "hidden",
          {"curtain": st0["curtain"], "htmlClass": st0["htmlClass"], "vis": [st0["topbarVis"], st0["mainVis"], st0["footerVis"]]})
    check("reg_0ms_pixels_warm_no_deep_green", (not (px0["g"] > px0["r"] + 10.0)) and px0["green_pct"] < 5.0, px0)

    # 2) 10초 오프닝 (prefers-reduced-motion: reduce 여도 재생)
    page.wait_for_function("() => { const e = document.getElementById('intro'); return !!(e && !e.hidden && e.getAttribute('data-state') === 'playing'); }", timeout=20000)
    page.wait_for_function("() => { const e = document.getElementById('intro'); return !!(e && e.dataset.start); }", timeout=5000)
    start_ms = float(page.evaluate("() => parseFloat(document.getElementById('intro').dataset.start)"))
    page.wait_for_function("() => window.HaebomIntro && window.HaebomIntro.debug().state === 'done'", timeout=20000)
    page.wait_for_timeout(350)
    st_done = page.evaluate(SNAP_JS)
    dur = page.evaluate("() => { const e = document.getElementById('intro'); return (e.dataset.end && e.dataset.start) ? parseFloat(e.dataset.end) - parseFloat(e.dataset.start) : -1; }")
    check("reg_intro_plays_10s_even_reduced_motion_and_ends_home",
          st_done["introActive"] is False and st_done["hero"] is True and st_done["cards"] == 56
          and st_done["curtain"] is None and "intro-booting" not in st_done["htmlClass"]
          and st_done["scrollY"] == 0 and 9800 <= dur <= 10600,
          {"duration_ms": round(dur, 1), "hero": st_done["hero"], "cards": st_done["cards"], "curtain": st_done["curtain"], "scrollY": st_done["scrollY"]})

    # 3) 홈 회귀 (v2.2 카드 버튼 2개 유지 · PDF/저장 0건 · 외부 링크 0건 · 2열 · v3 링크/즐겨찾기 추가)
    home = page.evaluate("""() => {
      const cards = [...document.querySelectorAll('#grid .card')];
      const first = cards[0];
      const read = first.querySelector('.card__act--read'), listen = first.querySelector('.card__act--listen');
      const body = document.body.innerText;
      return { cards: cards.length, readText: read.textContent.trim(), listenText: listen.textContent.trim(),
               cardActs: first.querySelectorAll('.card__acts > *').length,
               pdfCount: (body.match(/PDF/g) || []).length, saveCount: (body.match(/저장/g) || []).length,
               extLinks: document.querySelectorAll('a[href^="http"]').length,
               pdfLinks: document.querySelectorAll('a[href$=".pdf"]').length,
               sw: document.documentElement.scrollWidth, iw: innerWidth,
               cols: getComputedStyle(document.querySelector('#grid')).gridTemplateColumns.split(' ').length,
               heroMyLib: !!document.querySelector('[data-testid=hero-link-my-library]'),
               heroLib: !!document.querySelector('[data-testid=hero-link-lib]'),
               cardFav: document.querySelectorAll('[data-testid^=card-fav-]').length,
               acctBtn: !!document.querySelector('[data-testid=account-btn]'),
               legalBtn: !!document.querySelector('[data-testid=legal-notice-btn]')
      };
    }""")
    check("reg_home_56_cards_and_two_readonly_buttons",
          home["cards"] == 56 and home["readText"] == "📖 읽기 전용" and home["listenText"] == "🎧 듣기 전용" and home["cardActs"] == 2, home)
    check("reg_home_no_pdf_no_save_no_external_links", home["pdfCount"] == 0 and home["saveCount"] == 0 and home["extLinks"] == 0 and home["pdfLinks"] == 0, home)
    check("reg_home_mobile_2col_no_overflow", home["sw"] <= home["iw"] + 1 and home["cols"] == 2, {"sw": home["sw"], "iw": home["iw"], "cols": home["cols"]})
    check("v30_home_entry_points_links_and_favorite_toggles",
          home["heroMyLib"] and home["heroLib"] and home["cardFav"] == 56 and home["acctBtn"] and home["legalBtn"], home)

    # 4) 웹 보호 (v2.2 회귀)
    prot = page.evaluate("""() => {
      const ev = new MouseEvent('contextmenu', {bubbles: true, cancelable: true});
      const ret = document.getElementById('view').dispatchEvent(ev);
      return { contextmenu_prevented: !ret };
    }""")
    page.keyboard.press("Control+s")
    page.wait_for_timeout(300)
    toast = page.evaluate("() => { const t = document.querySelector('[data-testid=guard-toast]'); return t ? t.textContent : ''; }")
    check("reg_web_protection_contextmenu_and_ctrl_s", prot["contextmenu_prevented"] and ("제한" in toast), {"prot": prot, "toast": toast})

    # 5) 리더 + v2.3 비로그인 책갈피 (hb23.bookmarks.v1)
    page.click("[data-testid='card-read-vol001-o-henry']")
    page.wait_for_selector("#haebom-reader.is-open", timeout=8000)
    page.wait_for_function("() => window.HaebomReader.debug().blocks > 100", timeout=15000)
    page.wait_for_timeout(600)
    rd = page.evaluate("""() => { const el = document.querySelector('#haebom-reader'); const cs = getComputedStyle(el);
        const flow = document.querySelector('[data-testid=reader-flow]');
        return { open: window.HaebomReader.debug().open, pos: cs.position, h: el.getBoundingClientRect().height, vh: innerHeight,
                 fs: parseFloat(getComputedStyle(flow).fontSize), label: document.querySelector('[data-testid=reader-page]').textContent,
                 wm: document.querySelectorAll('.reader__wm span').length, us: getComputedStyle(document.querySelector('.reader__paper') || flow).userSelect }; }""")
    check("reg_reader_fullscreen_19px_page1", rd["open"] and rd["pos"] == "fixed" and abs(rd["h"] - rd["vh"]) <= 4 and rd["fs"] == 19 and rd["label"].startswith("1 / "), rd)
    page.evaluate("() => window.HaebomReader.next()")
    page.wait_for_timeout(450)
    page.click("[data-testid=reader-bookmark]")
    page.wait_for_timeout(350)
    bm = page.evaluate("""() => { const o = JSON.parse(localStorage.getItem('hb23.bookmarks.v1') || 'null');
        const t = document.querySelector('[data-testid=guard-toast]');
        return { stored: o, toast: t ? t.textContent : '', dbg: window.HaebomReader.debug() }; }""")
    arr = ((bm["stored"] or {}).get("items") or {}).get("vol001-o-henry") or []
    check("reg_v23_local_bookmark_saved_v1_schema",
          bm["stored"] and bm["stored"].get("v") == 1 and len(arr) == 1 and arr[0].get("pageIndex") == 1 and bm["dbg"]["bookmarked"] is True,
          {"stored": bm["stored"], "toast": bm["toast"]})
    page.evaluate("() => window.HaebomReader.close()")
    page.wait_for_timeout(500)
    corner = page.evaluate("() => ({ corner: !!document.querySelector('[data-testid=home-bookmarks]'), cards: document.querySelectorAll('[data-testid=home-bm-card]').length, flag: document.querySelectorAll('[data-testid=card-bm-flag]').length })")
    check("reg_v23_home_bookmark_corner_and_badge", corner["corner"] and corner["cards"] == 1 and corner["flag"] == 1, corner)
    check("reg_mobile_console_errors_0", len(b["console_errors"]) == 0 and len(b["page_errors"]) == 0, {"c": b["console_errors"][:3], "p": b["page_errors"][:3]})
    ctx.close()


# ══════════════════════════════ B. 데스크톱 v3.0 전체 흐름 ══════════════════════════════
def phase_v3_desktop(browser):
    suffix = "".join(random.choice(string.ascii_lowercase + string.digits) for _ in range(6))
    USER = "e2ev30" + suffix
    PW1 = "Haebom2027x"
    PW2 = "Second2027y"
    EMAIL = USER + "@example.com"
    state = {"user": USER, "deleted": False, "token": None, "code1": None, "code2": None}

    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    page = ctx.new_page()
    b = {"console_errors": [], "page_errors": [], "failed_requests": []}
    attach_console(page, b)

    try:
        # ── 1) 직접 진입(#/account)은 오프닝 없이 직행 ──
        page.goto(BASE + "?v=300#/account", wait_until="commit")
        page.wait_for_timeout(120)
        early = page.evaluate(SNAP_JS)
        check("v30_direct_account_skips_intro_and_curtain",
              "is-direct-book" in early["htmlClass"] and "intro-booting" not in early["htmlClass"]
              and (early["curtain"] is None or early["curtain"]["display"] == "none"),
              {"htmlClass": early["htmlClass"], "curtain": early["curtain"]})
        page.wait_for_selector("[data-testid=account-page]", timeout=25000)
        page.wait_for_timeout(700)
        page.screenshot(path=os.path.join(OUT, "v30_account_login.png"))
        check("v30_account_login_page_rendered_without_intro",
              page.evaluate("() => window.HaebomIntro.isActive()") is False and page.locator("[data-testid=login-panel]").count() == 1,
              page.title())

        # ── 2) 비로그인 로컬 책갈피 + 즐겨찾기 만들기 ──
        page.goto(BASE + "?v=300#/book/vol001-o-henry", wait_until="domcontentloaded")
        page.wait_for_selector("[data-testid=book]", timeout=20000)
        page.click("[data-testid=book-read]")
        page.wait_for_selector("#haebom-reader.is-open", timeout=8000)
        page.wait_for_function("() => window.HaebomReader.debug().blocks > 100", timeout=15000)
        page.wait_for_timeout(500)
        page.evaluate("() => window.HaebomReader.next()")
        page.wait_for_timeout(400)
        page.click("[data-testid=reader-bookmark]")
        page.wait_for_timeout(350)
        page.evaluate("() => window.HaebomReader.close()")
        page.wait_for_timeout(250)
        page.evaluate("() => { location.hash = '#/'; }")
        page.wait_for_selector("[data-testid=card-fav-vol002-poe]", timeout=10000)
        page.wait_for_timeout(300)
        page.click("[data-testid=card-fav-vol002-poe]")
        page.wait_for_timeout(350)
        local = page.evaluate("() => ({ fav: JSON.parse(localStorage.getItem('hb3.favorites.v1')||'[]'), pressed: document.querySelector('[data-testid=card-fav-vol002-poe]').getAttribute('aria-pressed'), bm: JSON.parse(localStorage.getItem('hb23.bookmarks.v1')||'null') })")
        check("v30_local_favorite_and_bookmark_before_login",
              local["fav"] == ["vol002-poe"] and local["pressed"] == "true" and bool(local["bm"] and local["bm"]["items"].get("vol001-o-henry")),
              {"fav": local["fav"], "pressed": local["pressed"]})
        check("v30_home_no_intro_on_hash_nav", page.evaluate("() => window.HaebomIntro.isActive()") is False)

        # ── 3) ?qr= 자동 감지 → 회원가입 → 1회용 복구코드 화면 ──
        page.goto(BASE + "?qr=QR-DG001-LOBBY#/account", wait_until="domcontentloaded")
        page.wait_for_selector("[data-testid=account-page]", timeout=20000)
        page.click("[data-testid=auth-tab-register]")
        page.wait_for_selector("[data-testid=register-form]", timeout=6000)
        reg_btn_txt = page.inner_text("[data-testid=reg-submit]").strip()
        reg_panel_txt = page.inner_text("[data-testid=register-panel]")
        check("v301_register_button_simple_and_no_recovery_code_text",
              reg_btn_txt == "회원가입" and "1회용 복구코드 받기" not in reg_panel_txt and "10초 가입" in reg_panel_txt,
              {"btn": reg_btn_txt, "lead": page.inner_text("[data-testid=register-lead]")})
        qr_badge = page.inner_text("[data-testid=qr-badge-code]")
        check("v30_qr_query_autodetected_on_register", qr_badge == "QR-DG001-LOBBY" and page.locator("[data-testid=reg-qr-code]").count() == 1, qr_badge)
        page.fill("[data-testid=reg-username]", USER)
        page.fill("[data-testid=reg-password]", PW1)
        page.fill("[data-testid=reg-password2]", PW1)
        page.fill("[data-testid=reg-email]", EMAIL)
        page.click("[data-testid=reg-submit]")
        page.wait_for_selector("[data-testid=recovery-screen]", timeout=25000)
        code1 = page.inner_text("[data-testid=recovery-code]").strip()
        state["code1"] = code1
        notice = page.inner_text("[data-testid=recovery-notice]")
        rec_title = page.inner_text("[data-testid=recovery-title]")
        enter_enabled = not page.is_disabled("[data-testid=recovery-enter]")
        enter_label = page.inner_text("[data-testid=recovery-enter]").strip()
        checkbox_count = page.locator("[data-testid=recovery-check]").count()
        page.screenshot(path=os.path.join(OUT, "v30_recovery_code.png"))
        page.click("[data-testid=recovery-copy]")
        page.wait_for_timeout(1000)
        copy_state = page.inner_text("[data-testid=recovery-copy-state]")
        check("v30_register_recovery_code_one_time_screen",
              bool(re.match(r"^[A-Z0-9]{5}-[A-Z0-9]{5}$", code1)) and "한 번만" in notice
              and rec_title == "환영합니다! 회원가입이 완료됐어요." and enter_label == "내 서재로 바로 들어가기"
              and enter_enabled and checkbox_count == 0 and bool(copy_state),
              {"code_len": len(code1), "title": rec_title, "notice": notice[:60], "enter_enabled": enter_enabled, "checkbox": checkbox_count, "copy_state": copy_state})
        page.click("[data-testid=recovery-enter]")
        page.wait_for_selector("[data-testid=my-library-page]", timeout=15000)
        page.wait_for_function("() => { const e = document.querySelector('[data-testid=mylib-sub]'); return e && e.textContent.includes('즐겨찾기 1') && e.textContent.includes('책갈피 1'); }", timeout=20000)
        page.wait_for_timeout(700)
        sub = page.inner_text("[data-testid=mylib-sub]")
        fav_tab = page.inner_text("[data-testid=mylib-tab-favorites]")
        bm_tab = page.inner_text("[data-testid=mylib-tab-bookmarks]")
        page.wait_for_timeout(1800)  # 토스트가 사라진 뒤 스크린샷
        page.screenshot(path=os.path.join(OUT, "v30_my_library.png"))
        check("v30_after_signup_auto_merge_local_bookmark_and_favorite",
              "@" + USER in sub and "(1)" in fav_tab and "(1)" in bm_tab and page.locator("[data-testid=myfav-card-vol002-poe]").count() == 1,
              {"sub": sub[:140], "fav": fav_tab, "bm": bm_tab})
        tok = page.evaluate("() => JSON.parse(localStorage.getItem('hb3.session.v1')).token")
        state["token"] = tok
        st_me, me1 = api_call("GET", "/auth/me", token=tok)
        st_lib, lib1 = api_call("GET", "/me/library", token=tok)
        check("v30_server_merged_library_and_qr_origin",
              st_me == 200 and me1.get("stats") == {"books": 2, "favorites": 1, "bookmarks": 1}
              and me1.get("origin", {}).get("type") == "library_qr" and me1.get("origin", {}).get("library_id") == "LIB-DG-001"
              and len(me1.get("memberships") or []) == 1 and me1["memberships"][0].get("qrId") == "QR-DG001-LOBBY"
              and lib1.get("counts") == {"books": 2, "favorites": 1, "bookmarks": 1},
              {"me": me1.get("stats"), "origin": me1.get("origin"), "counts": lib1.get("counts")})

        # ── 4) 즐겨찾기 토글(카드 · 상세) + 로그인 중 책갈피 서버 동기화 ──
        page.evaluate("() => { location.hash = '#/'; }")
        page.wait_for_selector("#grid .card", timeout=10000)
        page.evaluate("() => { const b = document.querySelector('[data-testid=card-fav-vol009-tolstoy]'); b.scrollIntoView(); }")
        page.click("[data-testid=card-fav-vol009-tolstoy]")
        page.wait_for_timeout(700)
        on = page.evaluate("() => ({ p: document.querySelector('[data-testid=card-fav-vol009-tolstoy]').getAttribute('aria-pressed'), ls: JSON.parse(localStorage.getItem('hb3.favorites.v1')||'[]') })")
        page.click("[data-testid=card-fav-vol009-tolstoy]")
        page.wait_for_timeout(700)
        off = page.evaluate("() => ({ p: document.querySelector('[data-testid=card-fav-vol009-tolstoy]').getAttribute('aria-pressed'), ls: JSON.parse(localStorage.getItem('hb3.favorites.v1')||'[]') })")
        synced_off = wait_fav_sync(page, ["vol002-poe"])
        check("v30_card_favorite_toggle_on_off",
              on["p"] == "true" and "vol009-tolstoy" in on["ls"] and off["p"] == "false" and "vol009-tolstoy" not in off["ls"] and synced_off,
              {"on": on, "off": off, "synced": synced_off})

        page.goto(BASE + "?v=300#/book/vol003-sherlock", wait_until="domcontentloaded")
        page.wait_for_selector("[data-testid=book-fav]", timeout=15000)
        p0 = page.get_attribute("[data-testid=book-fav]", "aria-pressed")
        page.click("[data-testid=book-fav]")
        page.wait_for_timeout(700)
        p1 = page.get_attribute("[data-testid=book-fav]", "aria-pressed")
        page.click("[data-testid=book-fav]")
        page.wait_for_timeout(700)
        p2 = page.get_attribute("[data-testid=book-fav]", "aria-pressed")
        synced2 = wait_fav_sync(page, ["vol002-poe"])
        check("v30_detail_favorite_toggle", p0 == "false" and p1 == "true" and p2 == "false" and synced2, [p0, p1, p2, synced2])

        # 리더에서 책갈피 저장 → 2.5초 syncTick 이 서버로 밀어 올림
        page.click("[data-testid=book-read]")
        page.wait_for_selector("#haebom-reader.is-open", timeout=8000)
        page.wait_for_function("() => window.HaebomReader.debug().blocks > 100", timeout=15000)
        page.wait_for_timeout(500)
        page.evaluate("() => window.HaebomReader.next()")
        page.wait_for_timeout(400)
        page.click("[data-testid=reader-bookmark]")
        page.wait_for_timeout(4200)
        page.evaluate("() => window.HaebomReader.close()")
        st_l2, lib2 = api_call("GET", "/me/library", token=tok)
        vol003 = [i for i in (lib2.get("items") or []) if i.get("bookId") == "vol003-sherlock"]
        check("v30_logged_in_bookmark_syncs_to_server",
              st_l2 == 200 and bool(vol003) and vol003[0].get("bookmarkCount") == 1 and lib2.get("counts", {}).get("bookmarks") == 2,
              {"counts": lib2.get("counts"), "vol003": vol003[:1]})

        # ── 5) 내 서재 1탭 해제(책갈피 · 즐겨찾기) + 이어읽기 ──
        page.goto(BASE + "?v=300#/my-library", wait_until="domcontentloaded")
        page.wait_for_selector("[data-testid=my-library-page]", timeout=15000)
        page.wait_for_timeout(1200)
        page.click("[data-testid=mylib-tab-bookmarks]")
        page.wait_for_timeout(500)
        n_before = page.locator("[data-testid=mybm-item]").count()
        page.click("[data-testid=mybm-item] [data-testid=mybm-remove]")
        page.wait_for_timeout(1300)
        n_after = page.locator("[data-testid=mybm-item]").count()
        st_l3, lib3 = api_call("GET", "/me/library", token=tok)
        check("v30_my_library_bookmark_one_tap_remove", n_before == 2 and n_after == 1 and lib3.get("counts", {}).get("bookmarks") == 1,
              {"before": n_before, "after": n_after, "server": lib3.get("counts")})
        page.click("[data-testid=mylib-tab-favorites]")
        page.wait_for_timeout(500)
        page.click("[data-testid=myfav-remove-vol002-poe]")
        page.wait_for_timeout(1300)
        fav_after = page.locator("[data-testid^=myfav-card-]").count()
        st_l4, lib4 = api_call("GET", "/me/library", token=tok)
        check("v30_my_library_favorite_one_tap_remove", fav_after == 0 and lib4.get("favorites") == [],
              {"cards": fav_after, "server_fav": lib4.get("favorites")})
        page.click("[data-testid=mylib-tab-continue]")
        page.wait_for_timeout(500)
        cont_n = page.locator("[data-testid^=mycont-card-]").count()
        check("v30_my_library_continue_reading_tab", cont_n >= 1, {"cards": cont_n})

        # ── 6) 내 소속/QR 연결 (link-qr) ──
        page.click("[data-testid=mylib-tab-membership]")
        page.wait_for_selector("[data-testid=mylib-membership]", timeout=15000)
        page.wait_for_timeout(300)
        page.click("[data-testid=qr-quick-desk]")
        page.click("[data-testid=qr-link-btn]")
        page.wait_for_selector("[data-testid=qr-link-result]", timeout=15000)
        link_res = page.inner_text("[data-testid=qr-link-result]")
        page.wait_for_timeout(900)
        mem_n = page.locator("[data-testid=membership-item]").count()
        check("v30_my_library_link_qr_adds_membership",
              "QR-DG001-DESK" in link_res and "대출 데스크" in link_res and mem_n >= 2, {"res": link_res[:140], "memberships": mem_n})

        # ── 7) 새로고침 후 세션 유지 ──
        page.reload(wait_until="domcontentloaded")
        page.wait_for_selector("[data-testid=my-library-page]", timeout=15000)
        page.wait_for_timeout(1000)
        check("v30_reload_keeps_session_logged_in",
              page.evaluate("() => window.HaebomV3.isLoggedIn()") is True and page.evaluate("() => window.HaebomV3.user().username") == USER)

        # ── 8) 일반 회원 관리자 화면: 읽기 전용/권한 안내 ──
        page.goto(BASE + "?v=300#/lib/dg-dalbit/admin", wait_until="domcontentloaded")
        page.wait_for_selector("[data-testid=admin-forbidden]", timeout=15000)
        page.wait_for_timeout(1200)
        adm = page.evaluate("""() => ({ role: document.querySelector('[data-testid=admin-role]') ? document.querySelector('[data-testid=admin-role]').textContent : null,
            disabled: document.querySelectorAll('[data-testid=admin-page] button[disabled]').length,
            items: document.querySelectorAll('[data-testid=admin-cms-item]').length,
            editEnabled: [...document.querySelectorAll('[data-testid^=cms-edit-]')].filter(b => !b.disabled).length })""")
        check("v30_admin_page_member_readonly_notice",
              adm["role"] == "MEMBER" and adm["disabled"] > 0 and adm["items"] == 12 and adm["editEnabled"] == 0, adm)

        # ── 9) 로그아웃 → 로그인(자동 병합 멱등) ──
        page.goto(BASE + "?v=300#/account", wait_until="domcontentloaded")
        page.wait_for_selector("[data-testid=account-profile]", timeout=12000)
        page.wait_for_function("() => { const e = document.querySelector('[data-testid=profile-origin]'); return e && e.textContent.includes('LIB-DG-001'); }", timeout=12000)
        page.click("[data-testid=logout-btn]")
        page.wait_for_selector("[data-testid=login-panel]", timeout=8000)
        page.fill("[data-testid=login-username]", USER)
        page.fill("[data-testid=login-password]", PW1)
        page.click("[data-testid=login-submit]")
        page.wait_for_selector("[data-testid=my-library-page]", timeout=20000)
        page.wait_for_timeout(1500)
        st_l5, lib5 = api_call("GET", "/me/library", token=page.evaluate("() => JSON.parse(localStorage.getItem('hb3.session.v1')).token"))
        check("v30_logout_and_login_again_merge_idempotent",
              page.evaluate("() => window.HaebomV3.isLoggedIn()") is True and lib5.get("counts", {}).get("bookmarks") == 1 and lib5.get("counts", {}).get("favorites") == 0,
              {"counts": lib5.get("counts")})

        # ── 10) 이메일 재설정 정직 안내 (provider none) ──
        page.goto(BASE + "?v=300#/account", wait_until="domcontentloaded")
        page.wait_for_selector("[data-testid=account-profile]", timeout=12000)
        page.wait_for_timeout(900)
        page.click("[data-testid=logout-btn]")
        page.wait_for_selector("[data-testid=login-panel]", timeout=8000)
        page.click("[data-testid=auth-tab-recover]")
        page.click("[data-testid=recover-mode-email]")
        page.fill("[data-testid=re-email]", EMAIL)
        page.click("[data-testid=re-submit]")
        page.wait_for_selector("[data-testid=recover-notice]", timeout=15000)
        email_note = page.inner_text("[data-testid=recover-notice]")
        check("v30_email_reset_honest_provider_none_notice",
              "현재 이메일 발송은 준비 중입니다. 가입 시 받은 1회용 복구코드를 사용해 주세요." in email_note
              and "이메일 재설정 발송이 아직 설정되지 않아" in email_note,
              email_note[:160])

        # ── 11) 복구코드 재설정(관리자 무개입) · 새 코드 · 이전 코드 무효 ──
        page.click("[data-testid=recover-mode-code]")
        page.fill("[data-testid=rc-username]", USER)
        page.fill("[data-testid=rc-code]", state["code1"])
        page.fill("[data-testid=rc-newpw]", PW2)
        page.click("[data-testid=rc-submit]")
        page.wait_for_selector("[data-testid=recovery-screen]", timeout=22000)
        code2 = page.inner_text("[data-testid=recovery-code]").strip()
        state["code2"] = code2
        st_old, old_res = api_call("POST", "/auth/recover-with-code", {"username": USER, "recovery_code": state["code1"], "new_password": "Third2027z"}, token=None)
        enter2_enabled = not page.is_disabled("[data-testid=recovery-enter]")
        enter2_label = page.inner_text("[data-testid=recovery-enter]").strip()
        page.click("[data-testid=recovery-enter]")
        page.wait_for_selector("[data-testid=my-library-page]", timeout=15000)
        check("v30_recover_with_code_issues_new_code_and_old_code_invalid",
              code2 != state["code1"] and bool(re.match(r"^[A-Z0-9]{5}-[A-Z0-9]{5}$", code2))
              and st_old == 400 and old_res.get("error") == "invalid_recovery_code"
              and enter2_enabled and enter2_label == "내 서재로 바로 들어가기"
              and page.evaluate("() => window.HaebomV3.isLoggedIn()") is True,
              {"code2_len": len(code2), "old_code_status": st_old, "old_code_error": old_res.get("error"), "enter": [enter2_enabled, enter2_label]})

        # ── 12) 회원 탈퇴 (비번 재확인 → DELETE /auth/account) ──
        page.goto(BASE + "?v=300#/account", wait_until="domcontentloaded")
        page.wait_for_selector("[data-testid=account-profile]", timeout=12000)
        page.wait_for_function("() => { const e = document.querySelector('[data-testid=profile-origin]'); return e && e.textContent.includes('LIB-DG-001'); }", timeout=12000)
        tok_before_delete = page.evaluate("() => JSON.parse(localStorage.getItem('hb3.session.v1') || 'null')?.token || null")
        page.click("[data-testid=withdraw-box] summary")
        page.fill("[data-testid=withdraw-pw]", PW2)
        page.click("[data-testid=withdraw-btn]")
        page.wait_for_selector("[data-testid=withdraw-done]", timeout=15000)
        wd_msg = page.inner_text("[data-testid=withdraw-done]")
        page.wait_for_timeout(400)
        logged_after = page.evaluate("() => window.HaebomV3.isLoggedIn()")
        st_del_login, del_login = api_call("POST", "/auth/login", {"username": USER, "password": PW2})
        st_del_me, _ = api_call("GET", "/auth/me", token=tok_before_delete)
        state["deleted"] = True
        check("v30_delete_account_removes_account",
              "회원 탈퇴가 완료되었습니다" in wd_msg and logged_after is False
              and st_del_login == 401 and del_login.get("error") == "invalid_credentials" and st_del_me == 401,
              {"msg": wd_msg[:80], "logged_after": logged_after, "login_status": st_del_login, "old_token_me": st_del_me})

        # ── 13) 대구 달빛 작은도서관 (가상 예시) 페이지 ──
        page.goto(BASE + "?v=300#/lib/dg-dalbit", wait_until="domcontentloaded")
        page.wait_for_selector("[data-testid=lib-page]", timeout=40000)
        page.wait_for_timeout(900)
        page.screenshot(path=os.path.join(OUT, "v30_dalbit_library.png"))
        libinfo = page.evaluate("""() => {
          const banner = document.querySelector('[data-testid=demo-banner]');
          const name = document.querySelector('[data-testid=lib-name]');
          const secs = [...document.querySelectorAll('[data-testid^=lib-section-]')];
          const rows = secs.map(s => ({ kind: s.getAttribute('data-kind'), label: s.querySelector('h2').textContent.trim(), count: s.querySelectorAll('[data-testid=cms-item]').length }));
          const imgs = [...document.querySelectorAll('[data-testid=qr-card] img')].map(i => ({ src: i.getAttribute('src'), w: i.naturalWidth, h: i.naturalHeight }));
          const hero = document.querySelector('.hb3-libhero');
          const h1 = document.querySelector('[data-testid=lib-name]');
          const viewText = document.getElementById('view').innerText;
          const bodyText = document.body.innerText;
          return { bannerText: banner ? banner.innerText : null, bannerTop: banner ? banner.getBoundingClientRect().top : -1, nameTop: name ? name.getBoundingClientRect().top : -1,
                   sections: rows, qr: imgs, ledger: document.querySelector('[data-testid=ledger-summary]') ? document.querySelector('[data-testid=ledger-summary]').innerText : '',
                   heroBg: getComputedStyle(hero).backgroundColor, h1Color: getComputedStyle(h1).color,
                   gibInView: viewText.includes('기부'), gibInBody: bodyText.includes('기부'),
                   sw: document.documentElement.scrollWidth, iw: innerWidth, introActive: window.HaebomIntro.isActive(),
                   ledgerHref: document.querySelector('[data-testid=ledger-detail-link]') ? document.querySelector('[data-testid=ledger-detail-link]').getAttribute('href') : null };
        }""")
        want_kinds = ["notice", "loan_guide", "new_arrival", "paper_book", "curator_pick", "meeting", "event"]
        want_labels = ["공지", "대출 안내", "신간 안내", "종이책 소개", "사서 추천", "독서 모임", "행사 안내"]
        got_kinds = [s["kind"] for s in libinfo["sections"]]
        got_labels = [s["label"].split("(")[0].replace("(", "").strip() for s in libinfo["sections"]]
        total_items = sum(s["count"] for s in libinfo["sections"])
        check("v30_dalbit_demo_banner_topmost_and_honest",
              bool(libinfo["bannerText"]) and "[가상 예시 · 실제 제휴 도서관 아님]" in libinfo["bannerText"] and libinfo["bannerTop"] >= 0 and libinfo["bannerTop"] < libinfo["nameTop"],
              {"banner": (libinfo["bannerText"] or "")[:90], "top": libinfo["bannerTop"], "nameTop": libinfo["nameTop"]})
        check("v30_dalbit_seven_sections_labels_and_12_items",
              got_kinds == want_kinds and got_labels == want_labels and total_items == 12,
              {"kinds": got_kinds, "labels": got_labels, "total": total_items})
        check("v30_dalbit_qr_two_rendered_svgs",
              len(libinfo["qr"]) == 2 and all(q["w"] > 100 and q["h"] > 100 for q in libinfo["qr"])
              and any("QR-DG001-LOBBY" in q["src"] for q in libinfo["qr"]) and any("QR-DG001-DESK" in q["src"] for q in libinfo["qr"]),
              libinfo["qr"])
        check("v30_dalbit_ledger_summary_amounts",
              "지원 예정액" in libinfo["ledger"] and "170,300원" in libinfo["ledger"]
              and "지원 배정액" in libinfo["ledger"] and "도서 구입 지원 집행" in libinfo["ledger"]
              and libinfo["ledger"].count("100,000원") == 2 and libinfo["ledgerHref"] == "#/lib/dg-dalbit/ledger",
              libinfo["ledger"][:200])
        check("v30_dalbit_theme_colors_applied",
              libinfo["heroBg"] == "rgb(247, 241, 227)" and libinfo["h1Color"] == "rgb(31, 61, 43)",
              {"heroBg": libinfo["heroBg"], "h1Color": libinfo["h1Color"]})
        check("v30_dalbit_no_banned_word_and_no_overflow",
              libinfo["gibInView"] is False and libinfo["gibInBody"] is False and libinfo["sw"] <= libinfo["iw"] + 1 and libinfo["introActive"] is False,
              {"gibView": libinfo["gibInView"], "gibBody": libinfo["gibInBody"], "sw": libinfo["sw"], "iw": libinfo["iw"]})

        # QR 링크 복사 → 토스트
        page.click("[data-testid=qr-copy-QR-DG001-LOBBY]")
        page.wait_for_timeout(900)
        qr_toast = page.evaluate("() => { const t = document.querySelector('[data-testid=guard-toast]'); return t ? t.textContent : ''; }")
        check("v30_dalbit_qr_copy_link_toast", "가입 링크를 복사" in qr_toast, qr_toast)

        # ── 14) 공개 도서지원 원장 상세 ──
        page.goto(BASE + "?v=300#/lib/dg-dalbit/ledger", wait_until="domcontentloaded")
        page.wait_for_selector("[data-testid=ledger-page]", timeout=40000)
        page.wait_for_timeout(800)
        page.screenshot(path=os.path.join(OUT, "v30_dalbit_ledger.png"))
        led = page.evaluate("""() => {
          const b = document.querySelector('[data-testid=ledger-demo-banner]');
          const view = document.getElementById('view');
          const en = document.querySelectorAll('[data-testid=ledger-entry]').length;
          return { banner: b ? b.innerText : null, bannerTop: b ? b.getBoundingClientRect().top : -1,
                   est: (document.querySelector('[data-testid=ledger-estimated]')||{}).textContent,
                   alloc: (document.querySelector('[data-testid=ledger-allocated]')||{}).textContent,
                   disb: (document.querySelector('[data-testid=ledger-disbursed]')||{}).textContent,
                   periods: document.querySelectorAll('[data-testid=ledger-period]').length,
                   entries: en, platform: !!document.querySelector('[data-testid=ledger-platform]'),
                   gib: view.innerText.includes('기부'), note: (document.querySelector('[data-testid=ledger-note]')||{}).textContent || '',
                   h1: (view.querySelector('h1')||{}).textContent,
                   sw: document.documentElement.scrollWidth, iw: innerWidth };
        }""")
        check("v30_ledger_demo_banner_amounts_periods_entries",
              bool(led["banner"]) and "[가상 예시 · 실제 제휴 도서관 아님]" in led["banner"] and led["bannerTop"] < 200
              and led["h1"] == "도서지원 원장" and led["est"] == "170,300원" and led["alloc"] == "100,000원" and led["disb"] == "100,000원"
              and led["periods"] >= 2 and led["entries"] >= 4 and led["platform"] is True and led["gib"] is False and led["sw"] <= led["iw"] + 1,
              {"banner": (led["banner"] or "")[:70], "periods": led["periods"], "entries": led["entries"], "platform": led["platform"], "gib": led["gib"]})

        # ── 15) 법적 고지 모달 (funding_statement 원문 그대로 — 유일한 법령 인용) ──
        st_ln, ln = api_call("GET", "/meta/legal-notice")
        page.click("[data-testid=legal-notice-btn]")
        page.wait_for_selector("[data-testid=legal-content]", timeout=15000)
        legal_txt = page.inner_text("[data-testid=legal-funding-statement]")
        ad_n = page.locator("[data-testid=legal-ad-principles] li").count()
        priv = page.inner_text("[data-testid=legal-privacy]")
        check("v30_legal_notice_modal_matches_api_verbatim",
              st_ln == 200 and legal_txt == ln.get("funding_statement") and "「기부금품의 모집 및 사용에 관한 법률」" in legal_txt
              and ad_n == len(ln.get("ad_principles") or []) and bool(priv),
              {"statement_head": legal_txt[:60], "ad_n": ad_n})
        page.click("[data-testid=hb3-modal-close]")
        page.wait_for_timeout(300)

        check("v30_desktop_console_errors_0",
              len(b["console_errors"]) == 0 and len(b["page_errors"]) == 0 and len(b["failed_requests"]) == 0,
              {"c": b["console_errors"][:4], "p": b["page_errors"][:4], "f": b["failed_requests"][:4]})
    finally:
        # 임시 테스트 계정 정리(실패 시에도 반드시 삭제)
        if not state["deleted"] and state["token"]:
            st_c, res_c = api_call("DELETE", "/auth/account", {"password": PW2}, token=state["token"])
            if st_c != 200:
                st_l, lg = api_call("POST", "/auth/login", {"username": USER, "password": PW1})
                if st_l == 200:
                    api_call("DELETE", "/auth/account", {"password": PW1}, token=lg.get("session", {}).get("token"))
            state["cleanup_api"] = st_c
            print("cleanup temp account", USER, "first=", st_c, flush=True)
        ctx.close()
    return state


# ══════════════════════════════ C. 모바일 v3.0 오버플로우/헤더 ══════════════════════════════
def phase_v3_mobile(browser):
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    page = ctx.new_page()
    b = {"console_errors": [], "page_errors": [], "failed_requests": []}
    attach_console(page, b)

    page.goto(BASE + "?v=300#/lib/dg-dalbit", wait_until="domcontentloaded")
    page.wait_for_selector("[data-testid=lib-page]", timeout=40000)
    page.wait_for_timeout(800)
    page.screenshot(path=os.path.join(OUT, "v30_dalbit_library_mobile.png"))
    m1 = page.evaluate("""() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth,
        banner: !!document.querySelector('[data-testid=demo-banner]'), secs: document.querySelectorAll('[data-testid^=lib-section-]').length,
        qrOk: [...document.querySelectorAll('[data-testid=qr-card] img')].every(i => i.naturalWidth > 100) })""")
    check("v30_mobile_lib_no_overflow_and_banner", m1["sw"] <= m1["iw"] + 1 and m1["banner"] and m1["secs"] == 7 and m1["qrOk"], m1)

    page.goto(BASE + "?v=300#/account", wait_until="domcontentloaded")
    page.wait_for_selector("[data-testid=account-page]", timeout=20000)
    page.wait_for_timeout(600)
    acct = page.evaluate("""() => { const a = document.querySelector('[data-testid=account-btn]'); const r = a.getBoundingClientRect();
        const tb = document.querySelector('.topbar__inner');
        return { sw: document.documentElement.scrollWidth, iw: innerWidth, btnRight: Math.round(r.right), btnTop: Math.round(r.top), btnW: Math.round(r.width),
                 topbarScroll: tb.scrollWidth, topbarW: tb.clientWidth, rightH: Math.round(document.querySelector('.topbar__right').getBoundingClientRect().height) }; }""")
    check("v30_mobile_account_no_overflow_header_one_line",
          acct["sw"] <= acct["iw"] + 1 and acct["btnRight"] <= 390 and acct["btnW"] >= 28 and acct["topbarScroll"] <= acct["topbarW"] + 1 and acct["rightH"] <= 40,
          acct)

    page.goto(BASE + "?v=300#/my-library", wait_until="domcontentloaded")
    page.wait_for_selector("[data-testid=my-library-page]", timeout=15000)
    page.wait_for_timeout(600)
    my = page.evaluate("() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth })")
    check("v30_mobile_my_library_no_overflow", my["sw"] <= my["iw"] + 1, my)

    page.goto(BASE + "?v=300#/lib/dg-dalbit/ledger", wait_until="domcontentloaded")
    page.wait_for_selector("[data-testid=ledger-page]", timeout=40000)
    page.wait_for_timeout(600)
    lg = page.evaluate("() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth })")
    check("v30_mobile_ledger_no_overflow", lg["sw"] <= lg["iw"] + 1, lg)

    check("v30_mobile_console_errors_0",
          len(b["console_errors"]) == 0 and len(b["page_errors"]) == 0 and len(b["failed_requests"]) == 0,
          {"c": b["console_errors"][:4], "p": b["page_errors"][:4], "f": b["failed_requests"][:4]})
    ctx.close()


# ══════════════════════════════ C-2. ?hb3_reset=<token> 진입 화면 (이메일 재설정 링크) ══════════════════════════════
def phase_reset_screen(browser):
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    page = ctx.new_page()
    page.goto(BASE + "?v=300&hb3_reset=dummy-token-e2e#/account", wait_until="domcontentloaded")
    page.wait_for_selector("[data-testid=reset-page]", timeout=25000)
    h1 = page.inner_text("#view h1")
    intro_active = page.evaluate("() => window.HaebomIntro && window.HaebomIntro.isActive ? window.HaebomIntro.isActive() : false")
    page.fill("[data-testid=reset-pw]", "Newpass2027x")
    page.fill("[data-testid=reset-pw2]", "Newpass2027x")
    page.click("[data-testid=reset-submit]")
    page.wait_for_selector("[data-testid=reset-error]", timeout=15000)
    err = page.inner_text("[data-testid=reset-error]")
    check("v30_reset_link_token_screen_and_invalid_token_message",
          h1 == "비밀번호 재설정" and page.locator("[data-testid=reset-form]").count() == 1 and intro_active is False
          and ("만료" in err or "올바르지 않" in err),
          {"h1": h1, "err": err[:100], "intro": intro_active})
    ctx.close()


# ══════════════════════════════ D. 저장소 정적 검사 ══════════════════════════════
def phase_repo():
    pdfs = []
    for root, _, files in os.walk(REPO):
        if "/.git" in root:
            continue
        for f in files:
            if f.lower().endswith(".pdf"):
                pdfs.append(os.path.join(root, f))
    check("repo_no_public_pdf_files", len(pdfs) == 0, pdfs[:3])

    html = open(os.path.join(REPO, "index.html"), encoding="utf-8").read()
    check("repo_v300_cache_bust_markers",
          all(x in html for x in ["app.css?v=301", "intro.js?v=300", "app.js?v=300",
                                  "hb3-core.js?v=300", "hb3-auth.js?v=301", "hb3-my.js?v=300", "hb3-library.js?v=300"]) and "v3.0" in html,
          None)
    check("repo_index_no_external_sales_links_no_pdf",
          not re.search(r'<a[^>]+href="https?://', html) and ".pdf" not in html.lower() and "기부" not in html, None)

    banned_files = ["index.html", "config/v3.json", "config/monetization.json", "config/i18n/ko.json",
                    "modules/hb3-core.js", "modules/hb3-auth.js", "modules/hb3-my.js", "modules/hb3-library.js", "assets/js/app.js"]
    bad = []
    for rel in banned_files:
        p = os.path.join(REPO, rel)
        if os.path.exists(p) and "기부" in open(p, encoding="utf-8").read():
            bad.append(rel)
    check("repo_no_banned_funding_word_in_service_copy", len(bad) == 0, bad)


def main():
    t0 = time.time()
    with sync_playwright() as p:
        browser = p.chromium.launch()
        phase_regression_mobile(browser)
        state = phase_v3_desktop(browser)
        phase_v3_mobile(browser)
        phase_reset_screen(browser)
        browser.close()
    phase_repo()

    npass = sum(1 for r in results if r["ok"])
    nfail = len(results) - npass
    report = {"base": BASE, "out": OUT, "local": IS_LOCAL, "passed": npass, "failed": nfail,
              "elapsed_s": round(time.time() - t0, 1), "temp_account": state.get("user"),
              "temp_account_deleted": bool(state.get("deleted")), "results": results}
    rp = os.path.join(OUT, "e2e_v30_report.json")
    with open(rp, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=1)
    if _srv:
        _srv.shutdown()
    print("\n== E2E v3.0 %d/%d PASS, %d FAIL (%.1fs) -> %s" % (npass, len(results), nfail, time.time() - t0, rp))
    sys.exit(1 if nfail else 0)


if __name__ == "__main__":
    main()
