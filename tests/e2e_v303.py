#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""책을 나누다 v3.0.3 — 회원가입 버그 수리 · 환영 안내 · 로그인 직행 · 자동 로그인 · 보안 라이브 E2E

사용: python3 tests/e2e_v303.py [base_url|local] [out_dir]
기본: https://wewinjps.github.io/haebom-library/ · /workspace/work/v3.0.3

검증
  A. 정적: ?v=303 캐시버스트 · 푸터 v3.0.3 · '기부' 금지어 0건 · 환영 문구 상수 · 프런트 비밀값 평문 0건
  B. 데스크톱 1280×800 — 한글 아이디 가입(오류 인라인 표시·입력값 보존 → 성공) → 환영 안내(축하·이용법 4카드·
     공익 적립금·도서지원·중간 광고 양해·1회 복구코드 복사) → 스크린샷 → [로그인하러 가기] → 로그인 탭 아이디 프리필·
     비밀번호 포커스 → 오답 오류 인라인·값 보존 → 자동 로그인 유지 ON 로그인 → 내 서재 → 새로고침·저장소 재방문 유지 →
     로그아웃(저장소 0·토큰 401) → 자동 로그인 OFF(sessionStorage 만·localStorage 0) 로그인/새로고침 유지/로그아웃
  C. 영문 아이디+이메일 가입 → 환영 → 닫기(X)로도 로그인 직행 → 로그인 → 저장소에 비번·이메일 0건 확인 → UI 회원 탈퇴(DELETE 200)
  D. XSS 입력(아이디·이메일) → 스크립트 실행 0건 · 오류 선명 표시
  E. 모바일 390×844 — 한글 아이디 가입 → 환영 안내 스크린샷 · 가로 스크롤 0px · 콘솔 에러 0 → 로그인 → 내 서재 → 계정 삭제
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
OUT = sys.argv[2] if len(sys.argv) > 2 else "/workspace/work/v3.0.3"
API_HOST = "https://donjul-api.onrender.com"
API = API_HOST + "/api/haebom/v3"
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
RND = str(int(time.time() * 1000))[-6:]
KO_USER = "독서왕" + RND
EN_USER = "reader" + RND
MO_USER = "모바일독서왕" + RND
REPORT = {"errors": []}


def check(name, ok, detail=""):
    results.append({"name": name, "ok": bool(ok), "detail": detail if isinstance(detail, str) else str(detail)[:700]})
    print(("PASS " if ok else "FAIL ") + name + (" :: " + str(detail)[:320] if detail != "" else ""), flush=True)


def attach(page, bucket):
    page.on("console", lambda m: bucket["console_errors"].append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: bucket["pageerrors"].append(str(e)))
    page.on("dialog", lambda d: (bucket["dialogs"].append(d.message), d.dismiss()))
    return bucket


def new_bucket():
    return {"console_errors": [], "pageerrors": [], "dialogs": []}


def dump_storage(page):
    return page.evaluate("""() => {
      const out = {local: {}, session: {}};
      try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); out.local[k] = localStorage.getItem(k); } } catch (e) {}
      try { for (let i = 0; i < sessionStorage.length; i++) { const k = sessionStorage.key(i); out.session[k] = sessionStorage.getItem(k); } } catch (e) {}
      return out;
    }""")


def api(page, method, path, body=None, token=None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    kw = {"headers": headers, "timeout": 30000}
    if body is not None:
        kw["data"] = json.dumps(body)
    r = page.request.fetch(API + path, method=method, **kw)
    try:
        j = r.json()
    except Exception:
        j = {}
    return r.status, j


def delete_account(page, username, password):
    st, j = api(page, "POST", "/auth/login", {"username": username, "password": password})
    if st != 200:
        return st, j
    tok = (j.get("session") or {}).get("token")
    st2, j2 = api(page, "DELETE", "/auth/account", {"password": password}, token=tok)
    return st2, j2


def open_account(context, hash_="#/account"):
    page = context.new_page()
    b = new_bucket()
    attach(page, b)
    page.goto(BASE + "?v=303" + hash_, wait_until="domcontentloaded")
    page.wait_for_selector("[data-testid=account-page], [data-testid=welcome-page], [data-testid=my-library-page]", timeout=30000)
    return page, b


def fill_register(page, username, pw, pw2=None, email=""):
    page.click("[data-testid=auth-tab-register]")
    page.wait_for_selector("[data-testid=register-form]", timeout=10000)
    page.fill("[data-testid=reg-username]", username)
    page.fill("[data-testid=reg-password]", pw)
    page.fill("[data-testid=reg-password2]", pw if pw2 is None else pw2)
    if email:
        page.fill("[data-testid=reg-email]", email)


def err_box_info(page, err_testid, submit_testid):
    return page.evaluate("""([errId, submitId]) => {
      const e = document.querySelector('[data-testid="' + errId + '"]');
      const s = document.querySelector('[data-testid="' + submitId + '"]');
      if (!e) return {exists: false};
      const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
      const sr = s ? s.getBoundingClientRect() : null;
      return {exists: true, text: e.textContent, top: Math.round(r.top), bottom: Math.round(r.bottom),
              submitTop: sr ? Math.round(sr.top) : null, aboveSubmit: sr ? (r.bottom <= sr.top + 2) : false,
              inViewport: r.top >= 0 && r.bottom <= window.innerHeight + 1,
              color: cs.color, bg: cs.backgroundColor, borderWidth: cs.borderTopWidth, fontSize: cs.fontSize,
              fontWeight: cs.fontWeight, display: cs.display, visibility: cs.visibility};
    }""", [err_testid, submit_testid])


# ══════════════════════════════ A. 정적 검사 ══════════════════════════════
def phase_repo():
    html = open(os.path.join(REPO, "index.html"), encoding="utf-8").read()
    # v3.0.4 이후: 현재 캐시버스트(?v=304) 기준으로 검사
    mids = ["app.css?v=304", "intro.js?v=304", "app.js?v=304", "hb3-core.js?v=304", "hb3-auth.js?v=304",
            "hb3-my.js?v=304", "hb3-library.js?v=304"]
    check("v303_cache_bust_303_and_footer_version", all(m in html for m in mids) and "v3.0.4" in html, [m for m in mids if m not in html])
    banned_files = ["index.html", "config/v3.json", "config/monetization.json", "config/i18n/ko.json",
                    "modules/hb3-core.js", "modules/hb3-auth.js", "modules/hb3-my.js", "modules/hb3-library.js", "assets/js/app.js"]
    bad = []
    for rel in banned_files:
        p = os.path.join(REPO, rel)
        if os.path.exists(p) and "기부" in open(p, encoding="utf-8").read():
            bad.append(rel)
    check("v303_no_banned_funding_word_in_service_copy", len(bad) == 0, bad)

    auth = open(os.path.join(REPO, "modules/hb3-auth.js"), encoding="utf-8").read()
    core = open(os.path.join(REPO, "modules/hb3-core.js"), encoding="utf-8").read()
    need = ["회원가입을 진심으로 축하드립니다", "이렇게 이용하시면 됩니다", "읽기 전용 큰 글자", "오디오북 듣기",
            "책갈피·즐겨찾기 내 서재 저장", "도서관 QR 연결", "함께 만들어 가는 공익의 가치", "공익 적립금", "도서지원",
            "중간 광고 양해 인사", "무료로 더 많은 고전과 오디오북을 계속 열어 두기 위해 가끔 노출되는 중간 광고를 너그럽게 봐 주시면 큰 힘이 됩니다!",
            "1회용 복구코드 보관 안내", "로그인하러 가기", "자동 로그인 유지", "다시 서재로 오신 것을 환영합니다"]
    miss = [s for s in need if s not in auth]
    check("v303_welcome_and_login_copy_present", len(miss) == 0, miss)
    check("v303_core_session_local_and_session_storage",
          "SS_SESSION" in core and "sessionStorage" in core and "localStorage" in core and "slimUser" in core
          and "remember: keep" in core and "auth_token: rtok" in core, None)
    # 프런트 비밀값 평문 0건
    pat = re.compile(r"(postgresql://[^\s'\"]+:[^\s'\"]+@|postgres://[^\s'\"]+:[^\s'\"]+@|sk-[A-Za-z0-9]{16,}|"
                     r"AIza[0-9A-Za-z_\-]{20,}|ghp_[A-Za-z0-9]{20,}|xox[bp]-[A-Za-z0-9-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)")
    hits = []
    for root, _, files in os.walk(REPO):
        if "/.git" in root or "/tests" in root:
            continue
        for f in files:
            if f.endswith((".js", ".json", ".html")):
                p = os.path.join(root, f)
                txt = open(p, encoding="utf-8", errors="ignore").read()
                m = pat.search(txt)
                if m:
                    hits.append((os.path.relpath(p, REPO), m.group(0)[:20]))
    check("v303_no_plaintext_secrets_in_frontend_bundle", len(hits) == 0, hits[:4])


# ══════════════════════════════ B. 데스크톱 한글 가입 전체 동선 ══════════════════════════════
def phase_desktop(browser):
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    page, b = open_account(ctx)
    check("v303_direct_account_skips_intro", page.evaluate("() => !document.getElementById('intro') || document.getElementById('intro').hidden || getComputedStyle(document.getElementById('intro')).display === 'none'"), page.evaluate("() => document.documentElement.className"))
    check("v303_footer_v303_visible", ("v3.0.4" in page.inner_text("footer.site-footer") or "v3.0.3" in page.inner_text("footer.site-footer")), page.inner_text("footer.site-footer")[:120])

    # 오류 ① 짧은 비번 — 입력값 보존 + 버튼 바로 위 선명한 오류 + 해당 칸 포커스
    fill_register(page, KO_USER, "12345", "12345")
    page.locator("[data-testid=reg-submit]").scroll_into_view_if_needed()
    page.click("[data-testid=reg-submit]")
    page.wait_for_selector("[data-testid=register-error]", timeout=8000)
    info = err_box_info(page, "register-error", "reg-submit")
    kept = page.evaluate("""() => ({u: (document.getElementById('reg-username')||{}).value, p: (document.getElementById('reg-password')||{}).value, focus: document.activeElement && document.activeElement.id})""")
    check("v303_short_pw_error_inline_above_button_values_kept",
          info.get("exists") and "6~128자" in info.get("text", "") and info.get("aboveSubmit") and info.get("inViewport")
          and float(info.get("borderWidth", "0px").replace("px", "")) >= 2
          and kept["u"] == KO_USER and kept["p"] == "12345" and kept["focus"] == "reg-password",
          {"info": {k: info.get(k) for k in ("text", "aboveSubmit", "inViewport", "borderWidth", "fontWeight", "fontSize")}, "kept": kept})

    # 오류 ② 흔한 연속 비번 — 역시 값 보존
    page.fill("[data-testid=reg-password]", "123456")
    page.fill("[data-testid=reg-password2]", "123456")
    page.click("[data-testid=reg-submit]")
    page.wait_for_function("() => (document.querySelector('[data-testid=register-error]')||{}).textContent.includes('짐작하기 쉬운')", timeout=8000)
    kept2 = page.evaluate("() => ({u: (document.getElementById('reg-username')||{}).value, p: (document.getElementById('reg-password')||{}).value, p2: (document.getElementById('reg-password2')||{}).value})")
    check("v303_weak_pw_error_inline_values_kept", kept2["u"] == KO_USER and kept2["p"] == "123456" and kept2["p2"] == "123456", kept2)

    # 오류 ③ 비번 확인 불일치 — 값 보존 + 확인 칸 포커스
    page.fill("[data-testid=reg-password]", "482915")
    page.fill("[data-testid=reg-password2]", "100459")
    page.click("[data-testid=reg-submit]")
    page.wait_for_function("() => (document.querySelector('[data-testid=register-error]')||{}).textContent.includes('일치하지')", timeout=8000)
    kept3 = page.evaluate("() => ({u: (document.getElementById('reg-username')||{}).value, focus: document.activeElement && document.activeElement.id})")
    check("v303_pw_mismatch_error_inline_values_kept", kept3["u"] == KO_USER and kept3["focus"] == "reg-password2", kept3)

    # 정상 가입 (한글 아이디 + 숫자 6자리 비번)
    page.fill("[data-testid=reg-password2]", "482915")
    page.click("[data-testid=reg-submit]")
    page.wait_for_selector("[data-testid=welcome-screen]", timeout=30000)
    check("v303_korean_signup_shows_welcome", page.locator("[data-testid=welcome-screen]").count() == 1, KO_USER)

    titles = page.inner_text("[data-testid=welcome-title]")
    lead = page.inner_text("[data-testid=welcome-lead]")
    guide = page.inner_text("[data-testid=welcome-guide]")
    public = page.inner_text("[data-testid=welcome-public]")
    ads = page.inner_text("[data-testid=welcome-ads]")
    code = page.inner_text("[data-testid=welcome-code]").strip()
    welcome_txt = page.inner_text("[data-testid=welcome-screen]")
    check("v303_welcome_sections_all_present",
          "회원가입을 진심으로 축하드립니다" in titles and KO_USER in lead and "환영" in lead
          and all(s in guide for s in ("읽기 전용 큰 글자", "오디오북 듣기", "책갈피·즐겨찾기 내 서재 저장", "도서관 QR 연결"))
          and page.locator("[data-guide-item]").count() == 4
          and "공익 적립금" in public and "도서지원" in public and "작은도서관" in public
          and ads.strip() == "무료로 더 많은 고전과 오디오북을 계속 열어 두기 위해 가끔 노출되는 중간 광고를 너그럽게 봐 주시면 큰 힘이 됩니다!"
          and re.match(r"^[A-Z2-9]{5}-[A-Z2-9]{5}$", code)
          and "기부" not in welcome_txt and page.locator("[data-testid=welcome-screen] input[type=checkbox]").count() == 0
          and page.locator("[data-testid=welcome-login]").count() == 1 and page.locator("[data-testid=welcome-browse]").count() == 1,
          {"title": titles[:50], "lead": lead[:60], "code": code, "guide_items": page.locator("[data-guide-item]").count()})

    page.evaluate("() => window.scrollTo(0, 0)")
    page.screenshot(path=os.path.join(OUT, "v303_welcome_desktop.png"))
    page.screenshot(path=os.path.join(OUT, "v303_welcome_desktop_full.png"), full_page=True)
    geo = page.evaluate("""() => { const b = document.querySelector('[data-testid=welcome-login]').getBoundingClientRect();
        return {btnTop: Math.round(b.top), btnBottom: Math.round(b.bottom), vh: window.innerHeight, visible: b.top >= 0 && b.bottom <= window.innerHeight}; }""")
    check("v303_desktop_primary_button_visible_in_first_screen", geo["visible"], geo)

    page.click("[data-testid=welcome-copy]")
    page.wait_for_timeout(900)
    copy_state = page.inner_text("[data-testid=welcome-copy-state]")
    check("v303_welcome_recovery_code_copy_works", ("복사" in copy_state), copy_state)

    st_after_reg = dump_storage(page)
    check("v303_after_register_not_auto_logged_in_no_session_stored",
          page.evaluate("() => !window.HaebomV3.isLoggedIn()") and "hb3.session.v1" not in st_after_reg["local"] and "hb3.session.v1" not in st_after_reg["session"],
          {"local": list(st_after_reg["local"].keys()), "session": list(st_after_reg["session"].keys())})

    # [로그인하러 가기] → 로그인 탭 + 아이디 프리필 + 비밀번호 포커스
    page.click("[data-testid=welcome-login]")
    page.wait_for_selector("[data-testid=login-form]", timeout=10000)
    pre = page.evaluate("""() => ({
        hash: location.hash,
        onLoginTab: (document.querySelector('[data-testid=auth-tab-login]')||{}).getAttribute ? document.querySelector('[data-testid=auth-tab-login]').getAttribute('aria-selected') : null,
        u: (document.getElementById('login-username')||{}).value,
        focus: document.activeElement && document.activeElement.id,
        remember: !!((document.getElementById('login-remember')||{}).checked),
        rememberExists: !!document.getElementById('login-remember')
    })""")
    check("v303_welcome_to_login_prefilled_and_password_focused",
          pre["onLoginTab"] == "true" and pre["u"] == KO_USER and pre["focus"] == "login-password" and pre["rememberExists"] and pre["remember"], pre)

    # 로그인 오답 — 오류 인라인·아이디 보존·비번 포커스
    page.fill("[data-testid=login-password]", "999999")
    page.click("[data-testid=login-submit]")
    page.wait_for_selector("[data-testid=login-error]", timeout=15000)
    linfo = err_box_info(page, "login-error", "login-submit")
    lkept = page.evaluate("() => ({u: (document.getElementById('login-username')||{}).value, focus: document.activeElement && document.activeElement.id})")
    check("v303_login_wrong_pw_error_inline_values_kept",
          linfo.get("exists") and "올바르지 않" in linfo.get("text", "") and linfo.get("aboveSubmit") and lkept["u"] == KO_USER and lkept["focus"] == "login-password",
          {"info": {k: linfo.get(k) for k in ("text", "aboveSubmit", "inViewport")}, "kept": lkept})

    # 자동 로그인 유지 ON(기본 체크) 으로 로그인
    page.fill("[data-testid=login-password]", "482915")
    page.click("[data-testid=login-submit]")
    page.wait_for_selector("[data-testid=my-library-page]", timeout=30000)
    page.wait_for_function("() => /로그인됨/.test((document.querySelector('[data-testid=mylib-sub]')||{}).textContent || '')", timeout=15000)
    sub = page.inner_text("[data-testid=mylib-sub]")
    st = dump_storage(page)
    ls = json.loads(st["local"].get("hb3.session.v1", "{}") or "{}")
    allvals = json.dumps(st, ensure_ascii=False)
    tok = ls.get("token") or ""
    check("v303_login_on_lands_my_library_logged_in",
          ("@" + KO_USER) in sub and page.evaluate("() => window.HaebomV3.isLoggedIn()") and page.evaluate("() => window.HaebomV3.sessionStore()") == "local",
          sub[:120])
    check("v303_autologin_on_saves_token_in_localstorage_only_no_password_no_email",
          len(tok) >= 40 and ls.get("remember") is True and "hb3.session.v1" not in st["session"]
          and "482915" not in allvals and "password" not in allvals.lower().replace("password_hash", "")
          and "@" not in (json.dumps(ls.get("user"), ensure_ascii=False)) and set((ls.get("user") or {}).keys()) <= {"id", "username", "role", "origin_type", "origin_library_id"},
          {"has_token": len(tok), "user_keys": sorted((ls.get("user") or {}).keys())})
    st_me, j_me = api(page, "GET", "/auth/me", token=tok)
    check("v303_session_token_valid_on_server", st_me == 200 and j_me.get("user", {}).get("username") == KO_USER, st_me)

    # 새로고침 → 로그인 유지
    page.reload(wait_until="domcontentloaded")
    page.wait_for_selector("[data-testid=my-library-page], [data-testid=account-page]", timeout=30000)
    page.goto(BASE + "?v=303#/account", wait_until="domcontentloaded")
    page.wait_for_selector("[data-testid=account-profile]", timeout=30000)
    prof = page.inner_text("[data-testid=profile-username]")
    check("v303_reload_keeps_auto_login", prof.strip() == "@" + KO_USER and page.evaluate("() => window.HaebomV3.isLoggedIn()"), prof)

    # 브라우저를 닫았다 다시 연 것과 같은 상황(storage_state → 새 컨텍스트)에서도 자동 로그인 유지
    state = ctx.storage_state()
    ctx2 = browser.new_context(viewport={"width": 1280, "height": 800}, storage_state=state)
    p2 = ctx2.new_page()
    b2 = attach(p2, new_bucket())
    p2.goto(BASE + "?v=303#/account", wait_until="domcontentloaded")
    p2.wait_for_selector("[data-testid=account-profile]", timeout=30000)
    prof2 = p2.inner_text("[data-testid=profile-username]")
    check("v303_reopen_browser_context_keeps_auto_login", prof2.strip() == "@" + KO_USER and len(b2["console_errors"]) == 0 and len(b2["pageerrors"]) == 0, {"prof": prof2, "errs": b2["console_errors"][:3] + b2["pageerrors"][:3]})
    ctx2.close()

    # 로그아웃 → 저장소 0 + 서버 세션 401
    page.click("[data-testid=logout-btn]")
    page.wait_for_selector("[data-testid=login-form]", timeout=20000)
    st_out = dump_storage(page)
    st_me2, _ = api(page, "GET", "/auth/me", token=tok)
    check("v303_logout_clears_storage_and_server_session",
          "hb3.session.v1" not in st_out["local"] and "hb3.session.v1" not in st_out["session"] and st_me2 == 401
          and not page.evaluate("() => window.HaebomV3.isLoggedIn()"), {"me": st_me2, "local": list(st_out["local"].keys())})

    # 자동 로그인 OFF — sessionStorage 에만 저장 → localStorage 0 · 새로고침 유지 · 로그아웃 정리
    page.fill("[data-testid=login-username]", KO_USER)
    page.fill("[data-testid=login-password]", "482915")
    page.uncheck("[data-testid=login-remember]")
    page.click("[data-testid=login-submit]")
    page.wait_for_selector("[data-testid=my-library-page]", timeout=30000)
    page.wait_for_function("() => window.HaebomV3.isLoggedIn() && window.HaebomV3.sessionStore() === 'session'", timeout=15000)
    st_s = dump_storage(page)
    tok_s = (json.loads(st_s["session"].get("hb3.session.v1", "{}") or "{}")).get("token", "")
    check("v303_autologin_off_uses_sessionstorage_only",
          "hb3.session.v1" not in st_s["local"] and len(tok_s) >= 40 and "482915" not in json.dumps(st_s), {"keys": list(st_s["session"].keys())})
    page.reload(wait_until="domcontentloaded")
    page.wait_for_selector("[data-testid=my-library-page]", timeout=30000)
    check("v303_autologin_off_reload_same_tab_still_logged_in", page.evaluate("() => window.HaebomV3.isLoggedIn() && window.HaebomV3.sessionStore() === 'session'"), None)
    # 로그아웃 정리
    page.goto(BASE + "?v=303#/account", wait_until="domcontentloaded")
    page.wait_for_selector("[data-testid=account-profile]", timeout=30000)
    page.click("[data-testid=logout-btn]")
    page.wait_for_selector("[data-testid=login-form]", timeout=20000)
    st_s2 = dump_storage(page)
    st_me3, _ = api(page, "GET", "/auth/me", token=tok_s)
    check("v303_logout_off_clears_sessionstorage_and_server", "hb3.session.v1" not in st_s2["session"] and "hb3.session.v1" not in st_s2["local"] and st_me3 == 401, st_me3)

    # 계정 삭제 정리(한글 데스크톱 계정)
    st_del, j_del = delete_account(page, KO_USER, "482915")
    st_chk, _ = api(page, "POST", "/auth/login", {"username": KO_USER, "password": "482915"})
    check("v303_desktop_account_delete_cleanup", st_del == 200 and j_del.get("deleted") is True and st_chk == 401, {"delete": st_del, "login_after": st_chk})
    # 콘솔 에러 0 — 단, 일부러 틀린 비번으로 로그인한 401 리소스 로그 1건은 테스트 의도된 것
    console_real = [e for e in b["console_errors"] if not ("Failed to load resource" in e and "401" in e)]
    check("v303_desktop_console_errors_zero", len(console_real) == 0 and len(b["pageerrors"]) == 0 and len(b["dialogs"]) == 0,
          {"console": console_real[:3], "pageerrors": b["pageerrors"][:3], "dialogs": b["dialogs"][:3]})
    ctx.close()


# ══════════════════════════════ C. 영문 아이디 + 이메일 + UI 탈퇴 ══════════════════════════════
def phase_english(browser):
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    page, b = open_account(ctx)
    email = "v303.reader.%s@example.com" % RND
    fill_register(page, EN_USER, "Book2027a", "Book2027a", email=email)
    page.click("[data-testid=reg-submit]")
    page.wait_for_selector("[data-testid=welcome-screen]", timeout=30000)
    lead = page.inner_text("[data-testid=welcome-lead]")
    check("v303_english_signup_welcome", EN_USER in lead and "환영" in lead and "기부" not in page.inner_text("[data-testid=welcome-screen]"), lead[:80])
    # 닫기(X)로도 로그인 직행
    page.click("[data-testid=welcome-close]")
    page.wait_for_selector("[data-testid=login-form]", timeout=10000)
    pre = page.evaluate("() => ({u: (document.getElementById('login-username')||{}).value, focus: document.activeElement && document.activeElement.id})")
    check("v303_welcome_close_goes_login_prefilled", pre["u"] == EN_USER and pre["focus"] == "login-password", pre)
    page.fill("[data-testid=login-password]", "Book2027a")
    page.click("[data-testid=login-submit]")
    page.wait_for_selector("[data-testid=my-library-page]", timeout=30000)
    page.wait_for_function("() => /로그인됨/.test((document.querySelector('[data-testid=mylib-sub]')||{}).textContent || '')", timeout=15000)
    st = dump_storage(page)
    allvals = json.dumps(st, ensure_ascii=False)
    ls = json.loads(st["local"].get("hb3.session.v1", "{}") or "{}")
    check("v303_english_login_storage_has_no_email_no_password",
          EN_USER in allvals and len(ls.get("token", "")) >= 40
          and email not in allvals and ("v303.reader" not in json.dumps(ls.get("user"), ensure_ascii=False))
          and "Book2027a" not in allvals, {"user": ls.get("user")})
    # 이메일은 서버 /auth/me 로만 표시
    page.goto(BASE + "?v=303#/account", wait_until="domcontentloaded")
    page.wait_for_selector("[data-testid=account-profile]", timeout=30000)
    page.wait_for_function("(em) => document.querySelector('[data-testid=account-profile]').innerText.includes(em)", arg=email, timeout=15000)
    check("v303_profile_shows_email_from_server_not_storage", email in page.inner_text("[data-testid=account-profile]"), None)
    # UI 회원 탈퇴
    page.click("[data-testid=withdraw-box] summary")
    page.fill("[data-testid=withdraw-pw]", "Book2027a")
    page.click("[data-testid=withdraw-btn]")
    page.wait_for_selector("[data-testid=withdraw-done]", timeout=30000)
    done = page.inner_text("[data-testid=withdraw-done]")
    st_after = dump_storage(page)
    st_login, _ = api(page, "POST", "/auth/login", {"username": EN_USER, "password": "Book2027a"})
    check("v303_ui_withdraw_account_deletes_and_clears_session",
          "탈퇴" in done and "hb3.session.v1" not in st_after["local"] and "hb3.session.v1" not in st_after["session"] and st_login == 401,
          {"done": done[:60], "login_after": st_login})
    check("v303_english_console_errors_zero", len(b["console_errors"]) == 0 and len(b["pageerrors"]) == 0, {"console": b["console_errors"][:3], "pageerrors": b["pageerrors"][:3]})
    ctx.close()


# ══════════════════════════════ D. XSS 입력 방어 ══════════════════════════════
def phase_xss(browser):
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    page, b = open_account(ctx)
    page.click("[data-testid=auth-tab-register]")
    page.wait_for_selector("[data-testid=register-form]", timeout=10000)
    page.fill("[data-testid=reg-username]", "<script>window.__xss=1</script>")
    page.fill("[data-testid=reg-password]", "482915")
    page.fill("[data-testid=reg-password2]", "482915")
    page.click("[data-testid=reg-submit]")
    page.wait_for_selector("[data-testid=register-error]", timeout=8000)
    r1 = page.evaluate("""() => ({err: (document.querySelector('[data-testid=register-error]')||{}).textContent,
        xss: !!window.__xss, scriptInView: !!document.querySelector('#view script'),
        val: (document.getElementById('reg-username')||{}).value})""")
    check("v303_xss_username_rejected_and_escaped_no_execution",
          "2~30자" in r1["err"] and r1["xss"] is False and r1["scriptInView"] is False and r1["val"].startswith("<script>"), r1)
    # SQLi 아이디
    page.fill("[data-testid=reg-username]", "' OR 1=1 --")
    page.click("[data-testid=reg-submit]")
    page.wait_for_timeout(700)
    err2 = page.inner_text("[data-testid=register-error]")
    check("v303_sqli_username_rejected", "2~30자" in err2, err2[:80])
    # 이메일 XSS 페이로드 (valid 아이디로 두면 서버 요청까지 감 — invalid email 로 로컬 차단)
    page.fill("[data-testid=reg-username]", "xssok" + RND)
    page.fill("[data-testid=reg-email]", '"><img src=x onerror="window.__xss=1">@e.com')
    page.click("[data-testid=reg-submit]")
    page.wait_for_timeout(700)
    r3 = page.evaluate("""() => ({err: (document.querySelector('[data-testid=register-error]')||{}).textContent, imgs: document.querySelectorAll('#view img[src="x"]').length, xss: !!window.__xss})""")
    check("v303_xss_email_rejected_no_execution", "이메일 형식" in r3["err"] and r3["imgs"] == 0 and r3["xss"] is False, r3)
    check("v303_xss_console_errors_zero", len(b["console_errors"]) == 0 and len(b["pageerrors"]) == 0 and len(b["dialogs"]) == 0, {"console": b["console_errors"][:2], "pageerrors": b["pageerrors"][:2], "dialogs": b["dialogs"]})
    ctx.close()


# ══════════════════════════════ E. 모바일 390×844 ══════════════════════════════
def phase_mobile(browser):
    ctx = browser.new_context(viewport={"width": 390, "height": 844})
    page, b = open_account(ctx)
    fill_register(page, MO_USER, "482915", "482915")
    page.locator("[data-testid=reg-submit]").scroll_into_view_if_needed()
    page.click("[data-testid=reg-submit]")
    page.wait_for_selector("[data-testid=welcome-screen]", timeout=30000)
    page.evaluate("() => window.scrollTo(0, 0)")
    sw = page.evaluate("() => ({sw: document.documentElement.scrollWidth, iw: window.innerWidth, bsw: document.body.scrollWidth})")
    page.screenshot(path=os.path.join(OUT, "v303_welcome_mobile.png"))
    page.screenshot(path=os.path.join(OUT, "v303_welcome_mobile_full.png"), full_page=True)
    wtxt = page.inner_text("[data-testid=welcome-screen]")
    ok_text = all(s in wtxt for s in ("회원가입을 진심으로 축하드립니다", "이렇게 이용하시면 됩니다", "공익 적립금", "중간 광고", "1회용 복구코드")) and "기부" not in wtxt
    check("v303_mobile_welcome_rendered_no_overflow", ok_text and sw["sw"] <= sw["iw"] and sw["bsw"] <= sw["iw"], {"sw": sw, "text_ok": ok_text})
    page.locator("[data-testid=welcome-login]").scroll_into_view_if_needed()
    page.click("[data-testid=welcome-login]")
    page.wait_for_selector("[data-testid=login-form]", timeout=10000)
    pre = page.evaluate("() => ({u: (document.getElementById('login-username')||{}).value, focus: document.activeElement && document.activeElement.id, vh: window.innerHeight, top: Math.round(document.getElementById('login-password').getBoundingClientRect().top)})")
    check("v303_mobile_login_prefilled_and_focused", pre["u"] == MO_USER and pre["focus"] == "login-password" and 0 <= pre["top"] <= pre["vh"], pre)
    page.fill("[data-testid=login-password]", "482915")
    page.click("[data-testid=login-submit]")
    page.wait_for_selector("[data-testid=my-library-page]", timeout=30000)
    page.wait_for_function("() => /로그인됨/.test((document.querySelector('[data-testid=mylib-sub]')||{}).textContent || '')", timeout=15000)
    sw2 = page.evaluate("() => ({sw: document.documentElement.scrollWidth, iw: window.innerWidth})")
    sub = page.inner_text("[data-testid=mylib-sub]")
    check("v303_mobile_login_to_my_library", ("@" + MO_USER) in sub and sw2["sw"] <= sw2["iw"], {"sub": sub[:90], "sw": sw2})
    check("v303_mobile_console_errors_zero", len(b["console_errors"]) == 0 and len(b["pageerrors"]) == 0, {"console": b["console_errors"][:3], "pageerrors": b["pageerrors"][:3]})
    st_del, j_del = delete_account(page, MO_USER, "482915")
    st_chk, _ = api(page, "POST", "/auth/login", {"username": MO_USER, "password": "482915"})
    check("v303_mobile_account_delete_cleanup", st_del == 200 and j_del.get("deleted") is True and st_chk == 401, {"delete": st_del, "login_after": st_chk})
    ctx.close()


def main():
    t0 = time.time()
    print("BASE", BASE, "OUT", OUT, "KO", KO_USER, "EN", EN_USER, "MO", MO_USER, flush=True)
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            phase_desktop(browser)
            phase_english(browser)
            phase_xss(browser)
            phase_mobile(browser)
            browser.close()
        phase_repo()
    except Exception as e:  # noqa: BLE001
        import traceback
        traceback.print_exc()
        REPORT["errors"].append(str(e))
        check("v303_unhandled_exception", False, str(e)[:300])
    npass = sum(1 for r in results if r["ok"])
    nfail = len(results) - npass
    report = {"base": BASE, "out": OUT, "passed": npass, "failed": nfail, "elapsed_s": round(time.time() - t0, 1),
              "accounts": {"ko": KO_USER, "en": EN_USER, "mobile": MO_USER}, "errors": REPORT["errors"], "results": results}
    rp = os.path.join(OUT, "e2e_v303_report.json")
    with open(rp, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=1)
    if _srv:
        _srv.shutdown()
    print("\n== E2E v3.0.3 %d/%d PASS, %d FAIL (%.1fs) -> %s" % (npass, len(results), nfail, time.time() - t0, rp))
    sys.exit(1 if nfail else 0)


if __name__ == "__main__":
    main()
