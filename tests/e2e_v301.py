#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""책을 나누다 v3.0.1 — 회원가입 버튼 심플화 · 즉시 입장 라이브 E2E

사용: python3 tests/e2e_v301.py [base_url|local] [screenshot_dir]
기본: https://wewinjps.github.io/haebom-library/  ·  /workspace/work/v3.0.1

검증
  1) ?v=301#/account 회원가입 탭: 버튼 문구 == "회원가입" · "1회용 복구코드 받기" 0건 · 상단 안내 문구
  2) 임시 계정 가입 → "환영합니다! 회원가입이 완료됐어요." · 체크박스 0 · "내 서재로 바로 들어가기" 즉시 enabled(상단) →
     복구코드 XXXXX-XXXXX + 복사 버튼 동작 → 1탭 #/my-library 이동
  3) v3.0 핵심 회귀: 로그인/로그아웃 · 내 서재 · 대구 달빛 작은도서관(가상 예시) 7섹션 12건 · 원장
  4) 복구코드 재설정 성공 화면: 같은 깔끔한 UX(복사 + 즉시 이동 버튼 enabled) · 새 코드 발급 · 이전 코드 무효
  5) 회원 탈퇴 → DELETE /api/haebom/v3/auth/account 200 · 로그인 401 · 구 토큰 401
  6) 모바일 390×844 오버플로우 0 · 콘솔 오류 0
  7) 정적: v=301 캐시버스트 · 버튼 문구 단순화 · 체크박스 제거
스크린샷: v301_register_btn.png · v301_register_done.png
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
OUT = sys.argv[2] if len(sys.argv) > 2 else "/workspace/work/v3.0.1"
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


def phase_desktop(browser):
    suffix = "".join(random.choice(string.ascii_lowercase + string.digits) for _ in range(6))
    USER = "e2ev301" + suffix
    PW1 = "Haebom2027x"
    PW2 = "Second2027y"
    EMAIL = USER + "@example.com"
    state = {"user": USER, "deleted": False, "token": None, "code1": None, "code2": None, "delete_status": None}
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    page = ctx.new_page()
    b = {"console_errors": [], "page_errors": [], "failed_requests": []}
    attach_console(page, b)

    def on_response(r):
        try:
            if r.request.method == "DELETE" and r.url.rstrip("/").endswith("/auth/account"):
                state["delete_status"] = r.status
        except Exception:
            pass
    page.on("response", on_response)

    try:
        # ── 1) 회원가입 탭: 버튼 문구 · 상단 안내 ──
        page.goto(BASE + "?v=301#/account", wait_until="commit")
        page.wait_for_selector("[data-testid=account-page]", timeout=30000)
        page.wait_for_timeout(700)
        page.click("[data-testid=auth-tab-register]")
        page.wait_for_selector("[data-testid=register-form]", timeout=8000)
        page.wait_for_timeout(500)
        page.screenshot(path=os.path.join(OUT, "v301_register_btn.png"))
        reg = page.evaluate("""() => {
          const btn = document.querySelector('[data-testid=reg-submit]');
          const panel = document.querySelector('[data-testid=register-panel]');
          const lead = document.querySelector('[data-testid=register-lead]');
          const body = document.body.innerText;
          return { btn: btn ? btn.innerText.trim() : null,
                   panelHasOld: panel ? panel.innerText.includes('1회용 복구코드 받기') : null,
                   bodyOldCount: (body.match(/1회용 복구코드 받기/g) || []).length,
                   lead: lead ? lead.innerText.trim() : null,
                   panelText: panel ? panel.innerText : '',
                   rules: panel ? panel.innerText.includes('아이디는 영문 소문자·숫자·_ 3~24자, 비밀번호는 8자 이상(영문·숫자 포함)입니다.') : false,
                   introActive: window.HaebomIntro && window.HaebomIntro.isActive ? window.HaebomIntro.isActive() : false };
        }""")
        check("v301_register_button_text_is_simply_회원가입",
              reg["btn"] == "회원가입" and reg["panelHasOld"] is False and reg["bodyOldCount"] == 0,
              {"btn": reg["btn"], "panelHasOld": reg["panelHasOld"], "bodyOldCount": reg["bodyOldCount"]})
        check("v301_register_lead_light_and_rules_kept",
              reg["lead"] == "아이디·비밀번호만으로 10초 가입 · 이메일 선택 · 실명/전화 수집 0" and reg["rules"] is True,
              {"lead": reg["lead"], "rules": reg["rules"]})

        # ── 2) 임시 계정 가입 → 즉시 입장 화면 ──
        page.fill("[data-testid=reg-username]", USER)
        page.fill("[data-testid=reg-password]", PW1)
        page.fill("[data-testid=reg-password2]", PW1)
        page.fill("[data-testid=reg-email]", EMAIL)
        page.click("[data-testid=reg-submit]")
        page.wait_for_selector("[data-testid=recovery-screen]", timeout=30000)
        page.wait_for_timeout(500)
        page.screenshot(path=os.path.join(OUT, "v301_register_done.png"))
        done = page.evaluate("""() => {
          const q = s => document.querySelector(s);
          const enter = q('[data-testid=recovery-enter]'), code = q('[data-testid=recovery-code]'),
                title = q('[data-testid=recovery-title]'), notice = q('[data-testid=recovery-notice]'),
                card = q('[data-testid=recovery-code-card]'), copyBtn = q('[data-testid=recovery-copy]');
          const er = enter ? enter.getBoundingClientRect() : null, cr = card ? card.getBoundingClientRect() : null;
          return { title: title ? title.innerText.trim() : null,
                   enterText: enter ? enter.innerText.trim() : null,
                   enterEnabled: enter ? !enter.disabled : false,
                   enterDisabledAttr: enter ? enter.hasAttribute('disabled') : null,
                   checkboxCount: document.querySelectorAll('[data-testid=recovery-check]').length,
                   checkboxesInScreen: document.querySelectorAll('[data-testid=recovery-screen] input[type=checkbox]').length,
                   code: code ? code.innerText.trim() : null,
                   notice: notice ? notice.innerText.trim() : null,
                   copyBtn: copyBtn ? copyBtn.innerText.trim() : null,
                   enterAboveCard: !!(er && cr && er.bottom <= cr.top + 1),
                   sw: document.documentElement.scrollWidth, iw: innerWidth };
        }""")
        code1 = done["code"] or ""
        state["code1"] = code1
        check("v301_signup_done_title_and_instant_enter_enabled",
              done["title"] == "환영합니다! 회원가입이 완료됐어요." and done["enterText"] == "내 서재로 바로 들어가기"
              and done["enterEnabled"] is True and done["enterDisabledAttr"] is False,
              {"title": done["title"], "enter": done["enterText"], "enabled": done["enterEnabled"]})
        check("v301_signup_done_no_checkbox_lock_and_code_card_below",
              done["checkboxCount"] == 0 and done["checkboxesInScreen"] == 0 and bool(re.match(r"^[A-Z0-9]{5}-[A-Z0-9]{5}$", code1))
              and done["enterAboveCard"] is True and done["notice"] == "비밀번호를 잊으셨을 때 쓸 수 있는 비상 복구코드예요 (나중에 필요하면 메모해 두세요 · 지금 한 번만 표시)"
              and done["sw"] <= done["iw"] + 1,
              {"check": done["checkboxCount"], "code_len": len(code1), "above": done["enterAboveCard"], "notice": done["notice"]})

        page.click("[data-testid=recovery-copy]")
        page.wait_for_timeout(900)
        copy_state = page.inner_text("[data-testid=recovery-copy-state]").strip()
        copy_btn_txt = page.inner_text("[data-testid=recovery-copy]").strip()
        check("v301_signup_done_recovery_code_copy_works",
              copy_state == "복사되었습니다." and "복사됨" in copy_btn_txt, {"state": copy_state, "btn": copy_btn_txt})

        page.click("[data-testid=recovery-enter]")
        page.wait_for_selector("[data-testid=my-library-page]", timeout=20000)
        page.wait_for_timeout(1200)
        after = page.evaluate("""() => ({ hash: location.hash,
            loggedIn: window.HaebomV3.isLoggedIn(), user: window.HaebomV3.user() ? window.HaebomV3.user().username : null,
            sub: (document.querySelector('[data-testid=mylib-sub]') || {}).innerText || '',
            tabs: document.querySelectorAll('[data-auth-tab], [data-mylib-tab]').length,
            mylibTabs: ['mylib-tab-favorites','mylib-tab-bookmarks','mylib-tab-continue','mylib-tab-membership'].filter(t => document.querySelector('[data-testid='+t+']')).length })""")
        check("v301_instant_enter_one_tap_goes_my_library",
              after["hash"] == "#/my-library" and after["loggedIn"] is True and after["user"] == USER and ("@" + USER) in after["sub"] and after["mylibTabs"] == 4,
              after)
        tok = page.evaluate("() => JSON.parse(localStorage.getItem('hb3.session.v1') || 'null')?.token || null")
        state["token"] = tok
        st_me, me = api_call("GET", "/auth/me", token=tok)
        check("v301_temp_account_created_on_server", st_me == 200 and me.get("user", {}).get("username", USER) == USER, {"status": st_me, "stats": me.get("stats")})

        # ── 3-a) 핵심 회귀: 로그아웃 → 로그인 → 내 서재 ──
        page.goto(BASE + "?v=301#/account", wait_until="domcontentloaded")
        page.wait_for_selector("[data-testid=account-profile]", timeout=15000)
        page.wait_for_timeout(700)
        page.click("[data-testid=logout-btn]")
        page.wait_for_selector("[data-testid=login-panel]", timeout=10000)
        page.fill("[data-testid=login-username]", USER)
        page.fill("[data-testid=login-password]", PW1)
        page.click("[data-testid=login-submit]")
        page.wait_for_selector("[data-testid=my-library-page]", timeout=25000)
        page.wait_for_timeout(900)
        state["token"] = page.evaluate("() => JSON.parse(localStorage.getItem('hb3.session.v1') || 'null')?.token || null")
        check("v301_regression_logout_login_my_library",
              page.evaluate("() => window.HaebomV3.isLoggedIn()") is True and page.evaluate("() => window.HaebomV3.user().username") == USER
              and page.locator("[data-testid=my-library-page]").count() == 1,
              {"hash": page.evaluate("() => location.hash")})

        # ── 3-b) 핵심 회귀: 대구 달빛 작은도서관(가상 예시) · 원장 ──
        page.goto(BASE + "?v=301#/lib/dg-dalbit", wait_until="domcontentloaded")
        page.wait_for_selector("[data-testid=lib-page]", timeout=40000)
        page.wait_for_timeout(900)
        lib = page.evaluate("""() => {
          const banner = document.querySelector('[data-testid=demo-banner]');
          const secs = [...document.querySelectorAll('[data-testid^=lib-section-]')];
          const qr = [...document.querySelectorAll('[data-testid=qr-card] img')].map(i => ({ src: i.getAttribute('src'), w: i.naturalWidth, h: i.naturalHeight }));
          const ledger = document.querySelector('[data-testid=ledger-summary]');
          return { banner: banner ? banner.innerText : '', secs: secs.length, items: secs.reduce((n, s) => n + s.querySelectorAll('[data-testid=cms-item]').length, 0),
                   qr: qr, ledger: ledger ? ledger.innerText : '', gib: document.body.innerText.includes('기부'),
                   sw: document.documentElement.scrollWidth, iw: innerWidth, intro: window.HaebomIntro.isActive() };
        }""")
        check("v301_regression_dalbit_demo_library_intact",
              "[가상 예시 · 실제 제휴 도서관 아님]" in lib["banner"] and lib["secs"] == 7 and lib["items"] == 12
              and len(lib["qr"]) == 2 and all(q["w"] > 100 and q["h"] > 100 for q in lib["qr"])
              and "170,300원" in lib["ledger"] and "100,000원" in lib["ledger"]
              and lib["gib"] is False and lib["sw"] <= lib["iw"] + 1 and lib["intro"] is False,
              {"secs": lib["secs"], "items": lib["items"], "qr": len(lib["qr"]), "sw": lib["sw"]})

        page.goto(BASE + "?v=301#/lib/dg-dalbit/ledger", wait_until="domcontentloaded")
        page.wait_for_selector("[data-testid=ledger-page]", timeout=40000)
        page.wait_for_timeout(600)
        led = page.evaluate("""() => ({ entries: document.querySelectorAll('[data-testid=ledger-entry]').length,
            est: (document.querySelector('[data-testid=ledger-estimated]')||{}).textContent || '',
            gib: document.getElementById('view').innerText.includes('기부'), sw: document.documentElement.scrollWidth, iw: innerWidth })""")
        check("v301_regression_dalbit_ledger_intact",
              led["entries"] >= 4 and led["est"] == "170,300원" and led["gib"] is False and led["sw"] <= led["iw"] + 1, led)

        # ── 4) 복구코드 재설정 성공 화면: 동일한 깔끔한 UX ──
        page.goto(BASE + "?v=301#/account", wait_until="domcontentloaded")
        page.wait_for_selector("[data-testid=account-profile]", timeout=15000)
        page.wait_for_timeout(600)
        page.click("[data-testid=logout-btn]")
        page.wait_for_selector("[data-testid=login-panel]", timeout=10000)
        page.click("[data-testid=auth-tab-recover]")
        page.wait_for_selector("[data-testid=recover-code-form]", timeout=8000)
        page.fill("[data-testid=rc-username]", USER)
        page.fill("[data-testid=rc-code]", code1)
        page.fill("[data-testid=rc-newpw]", PW2)
        page.click("[data-testid=rc-submit]")
        page.wait_for_selector("[data-testid=recovery-screen]", timeout=25000)
        page.wait_for_timeout(500)
        reset = page.evaluate("""() => {
          const enter = document.querySelector('[data-testid=recovery-enter]');
          const code = document.querySelector('[data-testid=recovery-code]');
          return { variant: document.querySelector('[data-testid=recovery-screen]').getAttribute('data-recovery-variant'),
                   title: (document.querySelector('[data-testid=recovery-title]')||{}).innerText || '',
                   enterText: enter ? enter.innerText.trim() : '', enterEnabled: enter ? !enter.disabled : false,
                   checkboxCount: document.querySelectorAll('[data-testid=recovery-screen] input[type=checkbox]').length,
                   code: code ? code.innerText.trim() : '', notice: (document.querySelector('[data-testid=recovery-notice]')||{}).innerText || '',
                   copyBtn: (document.querySelector('[data-testid=recovery-copy]')||{}).innerText || '' };
        }""")
        code2 = reset["code"]
        state["code2"] = code2
        check("v301_reset_success_same_clean_ux",
              reset["variant"] == "reset" and reset["title"] == "비밀번호를 재설정했어요"
              and reset["enterText"] == "내 서재로 바로 들어가기" and reset["enterEnabled"] is True and reset["checkboxCount"] == 0
              and code2 != code1 and bool(re.match(r"^[A-Z0-9]{5}-[A-Z0-9]{5}$", code2)),
              {"variant": reset["variant"], "title": reset["title"], "enabled": reset["enterEnabled"], "code_changed": code2 != code1})
        page.click("[data-testid=recovery-copy]")
        page.wait_for_timeout(800)
        reset_copy = page.inner_text("[data-testid=recovery-copy-state]").strip()
        st_old, old_res = api_call("POST", "/auth/recover-with-code", {"username": USER, "recovery_code": code1, "new_password": "Third2027z"})
        page.click("[data-testid=recovery-enter]")
        page.wait_for_selector("[data-testid=my-library-page]", timeout=20000)
        page.wait_for_timeout(700)
        state["token"] = page.evaluate("() => JSON.parse(localStorage.getItem('hb3.session.v1') || 'null')?.token || null")
        check("v301_reset_enter_button_copy_old_code_invalid",
              reset_copy == "복사되었습니다." and st_old == 400 and old_res.get("error") == "invalid_recovery_code"
              and page.evaluate("() => window.HaebomV3.isLoggedIn()") is True and page.evaluate("() => location.hash") == "#/my-library",
              {"copy": reset_copy, "old": [st_old, old_res.get("error")], "hash": page.evaluate("() => location.hash")})

        # ── 5) 회원 탈퇴 → DELETE /auth/account ──
        page.goto(BASE + "?v=301#/account", wait_until="domcontentloaded")
        page.wait_for_selector("[data-testid=account-profile]", timeout=15000)
        page.wait_for_timeout(600)
        tok_before = state["token"]
        page.click("[data-testid=withdraw-box] summary")
        page.fill("[data-testid=withdraw-pw]", PW2)
        page.click("[data-testid=withdraw-btn]")
        page.wait_for_selector("[data-testid=withdraw-done]", timeout=20000)
        wd = page.inner_text("[data-testid=withdraw-done]")
        page.wait_for_timeout(500)
        st_login, login_res = api_call("POST", "/auth/login", {"username": USER, "password": PW2})
        st_me_old, _ = api_call("GET", "/auth/me", token=tok_before)
        state["deleted"] = True
        check("v301_withdraw_delete_account_api_and_cleanup",
              "회원 탈퇴가 완료되었습니다" in wd and state["delete_status"] == 200 and page.evaluate("() => window.HaebomV3.isLoggedIn()") is False
              and st_login == 401 and login_res.get("error") == "invalid_credentials" and st_me_old == 401,
              {"msg": wd[:60], "delete_status": state["delete_status"], "login": st_login, "old_token": st_me_old})

        check("v301_desktop_console_errors_0",
              len(b["console_errors"]) == 0 and len(b["page_errors"]) == 0 and len(b["failed_requests"]) == 0,
              {"c": b["console_errors"][:4], "p": b["page_errors"][:4], "f": b["failed_requests"][:4]})
    finally:
        if not state["deleted"] and state["token"]:
            pw = PW2 if state.get("code2") else PW1
            st_c, _ = api_call("DELETE", "/auth/account", {"password": pw}, token=state["token"])
            if st_c != 200:
                st_l, lg = api_call("POST", "/auth/login", {"username": USER, "password": PW1})
                if st_l == 200:
                    api_call("DELETE", "/auth/account", {"password": PW1}, token=(lg.get("session") or {}).get("token"))
            state["cleanup_api"] = st_c
            print("cleanup temp account", USER, "first=", st_c, flush=True)
        ctx.close()
    return state


def phase_mobile(browser):
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    page = ctx.new_page()
    b = {"console_errors": [], "page_errors": [], "failed_requests": []}
    attach_console(page, b)
    page.goto(BASE + "?v=301#/account", wait_until="domcontentloaded")
    page.wait_for_selector("[data-testid=account-page]", timeout=25000)
    page.click("[data-testid=auth-tab-register]")
    page.wait_for_selector("[data-testid=register-form]", timeout=8000)
    page.wait_for_timeout(600)
    page.screenshot(path=os.path.join(OUT, "v301_register_btn_mobile.png"))
    m = page.evaluate("""() => { const tb = document.querySelector('.topbar__inner'), a = document.querySelector('[data-testid=account-btn]').getBoundingClientRect();
        const btn = document.querySelector('[data-testid=reg-submit]').getBoundingClientRect();
        return { sw: document.documentElement.scrollWidth, iw: innerWidth, topbarScroll: tb.scrollWidth, topbarW: tb.clientWidth,
                 btnW: Math.round(btn.width), btnH: Math.round(btn.height), btnText: document.querySelector('[data-testid=reg-submit]').innerText.trim(),
                 rightH: Math.round(document.querySelector('.topbar__right').getBoundingClientRect().height) }; }""")
    check("v301_mobile_register_no_overflow_header_one_line",
          m["sw"] <= m["iw"] + 1 and m["topbarScroll"] <= m["topbarW"] + 1 and m["rightH"] <= 40 and m["btnText"] == "회원가입" and m["btnW"] <= 390,
          m)
    check("v301_mobile_console_errors_0",
          len(b["console_errors"]) == 0 and len(b["page_errors"]) == 0 and len(b["failed_requests"]) == 0,
          {"c": b["console_errors"][:4], "p": b["page_errors"][:4], "f": b["failed_requests"][:4]})
    ctx.close()


def phase_repo():
    html = open(os.path.join(REPO, "index.html"), encoding="utf-8").read()
    check("repo_v301_cache_bust",
          "hb3-auth.js?v=301" in html and "app.css?v=301" in html and "hb3-core.js?v=300" in html and "app.js?v=300" in html, None)
    auth = open(os.path.join(REPO, "modules/hb3-auth.js"), encoding="utf-8").read()
    check("repo_v301_auth_source_simplified",
          "1회용 복구코드 받기" not in auth and '>회원가입</button>' in auth
          and "환영합니다! 회원가입이 완료됐어요." in auth and "내 서재로 바로 들어가기" in auth
          and "data-recovery-check" not in auth and "closeBtn.disabled" not in auth, None)
    css = open(os.path.join(REPO, "assets/css/app.css"), encoding="utf-8").read()
    check("repo_v301_css_code_card_styles", ".hb3-recovery__codecard" in css and ".hb3-recovery__actions--primary" in css, None)


def main():
    t0 = time.time()
    with sync_playwright() as p:
        browser = p.chromium.launch()
        state = phase_desktop(browser)
        phase_mobile(browser)
        browser.close()
    phase_repo()
    npass = sum(1 for r in results if r["ok"])
    nfail = len(results) - npass
    report = {"base": BASE, "out": OUT, "local": IS_LOCAL, "passed": npass, "failed": nfail,
              "elapsed_s": round(time.time() - t0, 1), "temp_account": state.get("user"),
              "temp_account_deleted": bool(state.get("deleted")), "delete_api_status": state.get("delete_status"),
              "results": results}
    rp = os.path.join(OUT, "e2e_v301_report.json")
    with open(rp, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=1)
    if _srv:
        _srv.shutdown()
    print("\n== E2E v3.0.1 %d/%d PASS, %d FAIL (%.1fs) -> %s" % (npass, len(results), nfail, time.time() - t0, rp))
    sys.exit(1 if nfail else 0)


if __name__ == "__main__":
    main()
