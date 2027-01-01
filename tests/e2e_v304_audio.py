#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""책을 나누다 v3.0.4 — 오디오북 '▶ 오디오북 듣기' 먹통 수리 + 모바일 즉시 재생 보장 라이브 E2E

사용: python3 tests/e2e_v304_audio.py [base_url|local] [out_dir]
기본: https://wewinjps.github.io/haebom-library/ · /workspace/work/v3.0.4

검증
  A. 정적: ?v=304 캐시버스트(전 스크립트·CSS·audiobook-player) · 푸터 v3.0.4 · config/v3.json 3.0.4 ·
     i18n 10개 언어(v3.0.4·player.loading/retry/error_code) · app.js renderHome에 bindAudioOpeners(VIEW) +
     document 이벤트 위임 · audiobook-player loadTrack이 클릭 스택 안에서 즉시 doPlay() 호출
  B. 데스크톱 1280×800 홈:
     - audio-open-audio-allen 클릭 → .abp.is-open 즉시 · play()가 클릭 이벤트 처리 도중(동기) 호출됐는지 실측
     - 실제 allen-00.mp3 스트리밍: readyState>=2 · duration>0 · currentTime 증가 실측 · HTTP 상태 기록
     - 홈 7권 [data-audio-open] 전부 open + src 매칭 + HTTP 200(302 리다이렉트 추적) + 최소 2권 currentTime 증가
     - 일시정지/재생 · 다음/이전 트랙 · 배속 · 트랙 시트 ☰ · 시트에서 트랙 선택 · 닫기 ✕
     - 홈 audio-read-audio-allen '📖 읽기 전용' 회귀 확인(리더 열림)
  C. 상세 페이지 #/book/audio-allen: 🎧 듣기 전용 · 트랙 목록 track-item-0 · 미니 플레이어 조작
  D. 모바일 390×844: 홈 오디오북 듣기 클릭 → 미니 플레이어 하단 잘림 0 · 가로 스크롤 0px · 재생 실측 →
     스크린샷 v304_audio_mobile.png · 트랙 시트 스크린샷 v304_audio_sheet.png
  E. 오류/재시도 UI: MP3 요청 차단 → 오류 코드 + ↻ 다시 시도 표시 → 차단 해제 후 다시 시도로 재생 성공
  F. NotAllowedError(재생 거부) → '재생 버튼을 눌러 주세요.' + ▶ 버튼 강조(.needs-tap) → ▶ 클릭으로 재생
  G. 콘솔 에러 / pageerror 0건
"""
import sys, os, json, time, threading, functools, re, urllib.request, traceback

_LIB = "/workspace/.libs/usr/lib/x86_64-linux-gnu"
if os.path.isfile(os.path.join(_LIB, "libnspr4.so")) and _LIB not in os.environ.get("LD_LIBRARY_PATH", "").split(":"):
    cur_ld = os.environ.get("LD_LIBRARY_PATH", "")
    os.environ["LD_LIBRARY_PATH"] = _LIB + ((":" + cur_ld) if cur_ld else "")
    os.execv(sys.executable, [sys.executable] + sys.argv)

from playwright.sync_api import sync_playwright

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = sys.argv[1] if len(sys.argv) > 1 else "https://wewinjps.github.io/haebom-library/"
OUT = sys.argv[2] if len(sys.argv) > 2 else "/workspace/work/v3.0.4"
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

AUDIO_IDS = ["audio-allen", "audio-bennett", "audio-conwell", "audio-meditations", "audio-seneca", "audio-walden", "audio-wattles"]
SLUGS = {"audio-allen": "allen", "audio-bennett": "bennett", "audio-conwell": "conwell", "audio-meditations": "meditations",
         "audio-seneca": "seneca", "audio-walden": "walden", "audio-wattles": "wattles"}

results = []
REPORT = {"errors": []}


def check(name, ok, detail=""):
    results.append({"name": name, "ok": bool(ok), "detail": detail if isinstance(detail, str) else str(detail)[:900]})
    print(("PASS " if ok else "FAIL ") + name + (" :: " + str(detail)[:360] if detail != "" else ""), flush=True)


def attach(page, bucket):
    page.on("console", lambda m: bucket["console_errors"].append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: bucket["pageerrors"].append(str(e)))
    page.on("dialog", lambda d: (bucket["dialogs"].append(d.message), d.dismiss()))
    return bucket


def new_bucket():
    return {"console_errors": [], "pageerrors": [], "dialogs": []}


def real_console(bucket):
    return [e for e in bucket["console_errors"] if not (IS_LOCAL and "donjul-api" in e)]


# 페이지 스크립트보다 먼저: play() 호출이 클릭 이벤트 처리 도중(동기)인지 기록하는 계측기
INIT_PROBE = r"""
(() => {
  window.__probe = { playCalls: [], rejectOnce: false, rejectMode: null };
  document.addEventListener("click", () => { window.__probe.inClick = true; setTimeout(() => { window.__probe.inClick = false; }, 0); }, true);
  const orig = HTMLMediaElement.prototype.play;
  window.__probe.origPlay = orig;
  HTMLMediaElement.prototype.play = function () {
    const rec = { t: performance.now(), inClick: !!window.__probe.inClick, src: this.src || "", tag: this.tagName };
    window.__probe.playCalls.push(rec);
    if (window.__probe.rejectOnce) {
      window.__probe.rejectOnce = false;
      const err = new DOMException("play() blocked for probe", "NotAllowedError");
      return Promise.reject(err);
    }
    return orig.apply(this, arguments);
  };
})();
"""


def open_home(ctx, page):
    """홈 진입 → 오프닝 '바로 입장 ›' 즉시 클릭 → 홈 카드 렌더 대기."""
    page.goto(BASE + "?v=304", wait_until="domcontentloaded")
    page.wait_for_selector("[data-testid=intro-enter], [data-testid=audio-open-audio-allen]", timeout=30000)
    if page.query_selector("[data-testid=intro-enter]"):
        try:
            page.click("[data-testid=intro-enter]", timeout=4000)
        except Exception:
            pass
    page.wait_for_selector("[data-testid=audio-open-audio-allen]", timeout=30000)
    page.wait_for_function("() => !!window.HaebomAudio && !!window.__haebom && window.__haebom.state.catalog", timeout=20000)
    page.wait_for_timeout(250)


def dbg(page):
    return page.evaluate("() => window.HaebomAudio ? window.HaebomAudio.debug() : null")


def wait_playing(page, t0, min_adv=0.35, timeout=25):
    """readyState>=2 · duration>0 · currentTime이 실제로 증가할 때까지."""
    deadline = time.time() + timeout
    last = None
    while time.time() < deadline:
        d = dbg(page)
        last = d
        if d and not d["paused"] and d["readyState"] >= 2 and d["duration"] > 0 and d["currentTime"] >= t0 + min_adv:
            return d
        page.wait_for_timeout(200)
    return last


# ══════════════════════════════ A. 정적 ══════════════════════════════
def phase_repo():
    html = open(os.path.join(REPO, "index.html"), encoding="utf-8").read()
    mids = ["app.css?v=304", "intro.js?v=304", "app.js?v=304", "hb3-core.js?v=304", "hb3-auth.js?v=304",
            "hb3-my.js?v=304", "hb3-library.js?v=304", "audiobook-player.js?v=304"]
    check("v304_cache_bust_304_all_assets", all(m in html for m in mids) and "?v=303" not in html, [m for m in mids if m not in html])
    check("v304_footer_version_304", "v3.0.4" in html and "v3.0.3" not in html, [l for l in html.splitlines() if "footer.line1" in l][:1])
    v3 = json.load(open(os.path.join(REPO, "config/v3.json"), encoding="utf-8"))
    check("v304_config_v3_version", v3.get("version") == "3.0.4", v3.get("version"))
    core = open(os.path.join(REPO, "modules/hb3-core.js"), encoding="utf-8").read()
    check("v304_core_version_304", 'version: "3.0.4"' in core, None)
    bad, miss = [], []
    for lang in ("ko", "en", "ja", "zh-CN", "zh-TW", "es", "fr", "de", "pt", "hi"):
        d = json.load(open(os.path.join(REPO, "config/i18n/%s.json" % lang), encoding="utf-8"))
        if "v3.0.4" not in (d.get("footer.line1") or ""):
            bad.append(lang)
        for k in ("player.loading", "player.retry", "player.error_code"):
            if not d.get(k):
                miss.append((lang, k))
    check("v304_i18n_footer_304_player_keys_10_langs", not bad and not miss, {"bad_footer": bad, "missing": miss})

    app = open(os.path.join(REPO, "assets/js/app.js"), encoding="utf-8").read()
    rh = app[app.index("function renderHome()"):app.index("function bindCardActions(")]
    check("v304_app_renderHome_binds_audio_openers", "bindAudioOpeners(VIEW);" in rh and rh.index("bindAudioOpeners(VIEW);") < rh.index("fillGrid(books);"), None)
    check("v304_app_document_audio_delegation",
          'document.addEventListener("click", function (e) {' in app and 'closest("[data-audio-open]")' in app, None)
    pl = open(os.path.join(REPO, "modules/audiobook-player.js"), encoding="utf-8").read()
    lt = pl[pl.index("function loadTrack("):pl.index("function doPlay(")]
    check("v304_player_sync_play_in_gesture",
          "if (autoplay) doPlay();" in lt and "pendingAutoplay" not in pl, None)
    lm = pl[pl.index('audio.addEventListener("loadedmetadata"'):pl.index('audio.addEventListener("durationchange"')]
    check("v304_player_loadedmetadata_only_seeks", "doPlay" not in lm and "pendingSeek" in lm, None)
    check("v304_player_loading_error_retry_tap_present",
          "불러오는 중…" in pl and "player.retry" in pl and "player.error_code" in pl and "NotAllowedError" in pl and "retryTrack" in pl, None)


# ══════════════════════════════ B. 데스크톱 홈 ══════════════════════════════
def phase_desktop(browser):
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    ctx.add_init_script(INIT_PROBE)
    page = ctx.new_page()
    b = new_bucket(); attach(page, b)
    audio_events = []
    page.on("response", lambda r: audio_events.append({"url": r.url[:120], "status": r.status, "ct": (r.headers.get("content-type") or "")})
            if ".mp3" in r.url or "audiobooks-v2.1" in r.url else None)

    open_home(ctx, page)
    # 홈 오디오북 7선 카드와 버튼 존재
    home = page.evaluate("""() => {
      const sec = document.querySelector('#audiobooks');
      const cards = [...document.querySelectorAll('#audiobooks .audio-card')].map(c => c.getAttribute('data-id'));
      const btns = [...document.querySelectorAll('#audiobooks [data-audio-open]')].map(x => ({id: x.getAttribute('data-audio-open'), bound: !!x.__bound, text: x.textContent.trim()}));
      return {sec: !!sec, cards, btns, title: sec ? sec.querySelector('h2').textContent.trim() : ''};
    }""")
    check("v304_home_audio_strip_7_cards", len(home["cards"]) == 7 and [x["id"] for x in home["btns"]] == AUDIO_IDS, home)
    check("v304_home_audio_buttons_label_and_bound",
          all(x["bound"] for x in home["btns"]) and all(x["text"] == "▶ 오디오북 듣기" for x in home["btns"]), home["btns"][:2])

    # ★ 사용자 신고 버튼: 홈 '생각이 사람을 만든다'(audio-allen) ▶ 오디오북 듣기
    page.evaluate("() => { window.__probe.playCalls.length = 0; }")
    page.locator("[data-testid=audio-open-audio-allen]").scroll_into_view_if_needed()
    page.click("[data-testid=audio-open-audio-allen]")
    page.wait_for_selector("[data-testid=abp].is-open", timeout=8000)
    d_open = dbg(page)
    check("v304_home_click_opens_mini_player_immediately",
          d_open["open"] and d_open["bookId"] == "audio-allen" and "allen-00.mp3" in d_open["src"],
          {k: d_open[k] for k in ("open", "bookId", "index", "src", "paused", "statusText")})
    calls = page.evaluate("() => window.__probe.playCalls.slice()")
    first_play = next((c for c in calls if "allen-00.mp3" in c["src"] or c["tag"] == "AUDIO"), None)
    check("v304_play_called_synchronously_inside_click_gesture", first_play is not None and first_play["inClick"] is True, calls[:3])
    d = wait_playing(page, 0.0, 0.5)
    stream_stats = {k: d[k] for k in ("bookId", "index", "src", "paused", "readyState", "duration", "currentTime", "statusText", "loading", "error")}
    check("v304_audio_allen_real_streaming_readyState_duration_currentTime",
          (not d["paused"]) and d["readyState"] >= 2 and d["duration"] > 5 and d["currentTime"] >= 0.5 and not d["error"],
          stream_stats)
    btn_state = page.evaluate("() => ({play: document.querySelector('[data-testid=abp-play]').textContent, playing: document.querySelector('[data-testid=abp-play]').getAttribute('data-playing'), status: document.querySelector('[data-testid=abp-status]').textContent, retryHidden: document.querySelector('[data-testid=abp-retry]').hidden, cls: document.querySelector('#abp').className})")
    check("v304_mini_player_playing_ui_state", btn_state["play"] == "❚❚" and btn_state["playing"] == "true" and btn_state["status"] == "" and btn_state["retryHidden"] and "is-loading" not in btn_state["cls"], btn_state)

    # mp3 응답 상태(302→200 리다이렉트 · content-type 실측)
    mp3_res = [e for e in audio_events if "allen-00.mp3" in e["url"] or "release-assets" in e["url"]]
    check("v304_audio_http_status_recorded", len(mp3_res) > 0 and any(e["status"] in (200, 206) for e in mp3_res), mp3_res[:4])
    REPORT["allen_00_stream"] = {"debug": stream_stats, "responses": mp3_res[:6]}

    # 일시정지 → 재생 토글
    page.click("[data-testid=abp-play]"); page.wait_for_timeout(350)
    p1 = dbg(page)
    page.click("[data-testid=abp-play]"); page.wait_for_timeout(700)
    p2 = dbg(page)
    check("v304_pause_and_resume_toggle", p1["paused"] is True and p2["paused"] is False, {"paused1": p1["paused"], "paused2": p2["paused"]})

    # 다음 트랙 ⏭ → index 1 (allen-01.mp3), 이전 트랙 ⏮(3초 이내면 이전) 확인
    page.click("[data-testid=abp-next]")
    page.wait_for_function("() => window.HaebomAudio.debug().index === 1 && window.HaebomAudio.debug().src.indexOf('allen-01.mp3') >= 0", timeout=10000)
    d_next = wait_playing(page, 0.0, 0.3)
    check("v304_next_track_plays", d_next["index"] == 1 and "allen-01.mp3" in d_next["src"] and d_next["currentTime"] > 0.2 and not d_next["paused"], {k: d_next[k] for k in ("index", "src", "currentTime", "paused")})
    page.click("[data-testid=abp-prev]")
    page.wait_for_function("() => window.HaebomAudio.debug().index === 0 && window.HaebomAudio.debug().src.indexOf('allen-00.mp3') >= 0", timeout=10000)
    d_prev = wait_playing(page, 0.0, 0.2)
    check("v304_prev_track_plays", d_prev["index"] == 0 and "allen-00.mp3" in d_prev["src"], {k: d_prev[k] for k in ("index", "src", "currentTime", "paused")})

    # 배속 1.0× → 1.25×
    sp0 = page.evaluate("() => document.querySelector('[data-testid=abp-speed]').textContent")
    page.click("[data-testid=abp-speed]"); page.wait_for_timeout(250)
    sp = page.evaluate("() => ({label: document.querySelector('[data-testid=abp-speed]').textContent, dbg: window.HaebomAudio.debug().speed, status: window.HaebomAudio.debug().statusText})")
    check("v304_speed_cycle", sp0 == "1.0×" and sp["label"] == "1.25×" and sp["dbg"] == 1.25, {"before": sp0, "after": sp})
    page.click("[data-testid=abp-speed]"); page.wait_for_timeout(150)  # 1.5 → ... → 0.8 → 1.0 복귀
    for _ in range(4):
        page.click("[data-testid=abp-speed]"); page.wait_for_timeout(80)
    sp_back = page.evaluate("() => window.HaebomAudio.debug().speed")
    check("v304_speed_back_to_1_0", sp_back == 1.0, sp_back)

    # 트랙 시트 ☰ → allen 13트랙 → 2번 트랙 선택 → 시트 닫기
    page.click("[data-testid=abp-list]")
    page.wait_for_selector("#abp-sheet.is-open", timeout=5000)
    sheet = page.evaluate("""() => {
      const s = document.querySelector('#abp-sheet');
      const items = [...s.querySelectorAll('[data-sheet-track]')].map(x => x.textContent.trim());
      const r = s.querySelector('.abp-sheet__panel').getBoundingClientRect();
      const abp = document.querySelector('#abp').getBoundingClientRect();
      return {open: s.classList.contains('is-open'), n: items.length, first: items[0], sub: s.querySelector('[data-abp=sheet-sub]').textContent,
              panelTop: Math.round(r.top), panelBottom: Math.round(r.bottom), abpTop: Math.round(abp.top), vh: window.innerHeight};
    }""")
    check("v304_sheet_opens_with_13_tracks", sheet["open"] and sheet["n"] == 13 and sheet["first"].startswith("01"), sheet)
    check("v304_sheet_sits_above_mini_player", sheet["panelBottom"] <= sheet["abpTop"] + 2, sheet)
    page.click("[data-testid=sheet-track-2]")
    page.wait_for_function("() => window.HaebomAudio.debug().index === 2 && window.HaebomAudio.debug().src.indexOf('allen-02.mp3') >= 0", timeout=12000)
    d_sheet_track = wait_playing(page, 0.0, 0.25)
    check("v304_sheet_select_track_plays", d_sheet_track["index"] == 2 and d_sheet_track["currentTime"] > 0.15 and not d_sheet_track["paused"], {k: d_sheet_track[k] for k in ("index", "src", "currentTime", "paused")})
    page.click("#abp-sheet .abp-sheet__close"); page.wait_for_timeout(350)
    check("v304_sheet_close_button", page.evaluate("() => !document.querySelector('#abp-sheet').classList.contains('is-open')"), None)

    # 닫기 ✕ → 미니 플레이어 닫힘 + 일시정지
    page.click("[data-testid=abp-close]"); page.wait_for_timeout(400)
    d_close = dbg(page)
    check("v304_close_button_stops_and_hides", d_close["open"] is False and d_close["paused"] is True, {k: d_close[k] for k in ("open", "paused", "sheetOpen")})

    # 홈 7권 전부 버튼 동작: 전부 open + src + HTTP 200/206, 최소 2권은 실제 currentTime 증가
    # 새로고침해 플레이어 상태를 초기화하고(이때 pagehide 저장이 다시 쓰므로) 로드 후 이어듣기 저장값을 지운 뒤,
    # 홈 7권을 각각 첫 트랙(00)부터 열어 검증한다.
    page.reload(wait_until="domcontentloaded")
    page.wait_for_selector("[data-testid=intro-enter], [data-testid=audio-open-audio-allen]", timeout=30000)
    if page.query_selector("[data-testid=intro-enter]"):
        try:
            page.click("[data-testid=intro-enter]", timeout=4000)
        except Exception:
            pass
    page.wait_for_selector("[data-testid=audio-open-audio-allen]", timeout=30000)
    page.wait_for_function("() => !!window.HaebomAudio && !!window.__haebom && window.__haebom.state.catalog", timeout=20000)
    page.evaluate("() => { try { localStorage.removeItem('hb21.audio.v1'); } catch (e) {} }")
    page.wait_for_timeout(250)
    seven = []
    played_ok = 0
    for idx, bid in enumerate(AUDIO_IDS):
        slug = SLUGS[bid]
        before = len(audio_events)
        page.locator("[data-testid=audio-open-%s]" % bid).scroll_into_view_if_needed()
        page.click("[data-testid=audio-open-%s]" % bid)
        ok_open = False
        try:
            page.wait_for_function("(id) => { const d = window.HaebomAudio.debug(); return d.open && d.bookId === id; }", arg=bid, timeout=8000)
            ok_open = True
        except Exception:
            pass
        # src 및 로드 대기
        d0 = None
        deadline = time.time() + 15
        while time.time() < deadline:
            d0 = dbg(page)
            if d0["bookId"] == bid and ("/%s-00.mp3" % slug) in d0["src"] and d0["readyState"] >= 1:
                break
            page.wait_for_timeout(200)
        d0 = dbg(page)
        adv = 0.0
        if idx < 2 or d0["readyState"] < 2:
            if not d0["paused"] and d0["readyState"] >= 2:
                wait_playing(page, 0.0, 0.35, timeout=15 if idx >= 2 else 25)
                d0 = dbg(page)
                adv = d0["currentTime"]
                if adv >= 0.3 and not d0["paused"]:
                    played_ok += 1
        else:
            # 스트리밍 실제 재생 확인(홈 7권 전부): 재생 중 currentTime > 0
            t_a = d0["currentTime"]
            page.wait_for_timeout(500)
            d1 = dbg(page)
            if (not d1["paused"]) and d1["currentTime"] > t_a + 0.1:
                played_ok += 1
            adv = d1["currentTime"]
            d0 = d1
        mp3 = [e for e in audio_events[before:] if ("/%s-00.mp3" % slug) in e["url"] or "release-assets" in e["url"]]
        final_ok = any(e["status"] in (200, 206) for e in mp3)
        seven.append({"id": bid, "open": ok_open, "src": d0["src"].split("/")[-1][:40], "readyState": d0["readyState"], "dur": round(d0["duration"], 2),
                      "paused": d0["paused"], "ct": round(d0["currentTime"], 2), "http": [e["status"] for e in mp3], "err": d0["error"]})
        seven[-1]["ok"] = bool(ok_open and ("/%s-00.mp3" % slug) in d0["src"] and final_ok and not d0["error"])
        if idx == 6:
            pass
    REPORT["seven_books"] = seven
    check("v304_home_all_7_books_open_src_http_ok", all(x["ok"] for x in seven), seven)
    check("v304_at_least_2_books_real_currentTime_advanced", played_ok >= 2, {"played_ok": played_ok, "details": [(x["id"], x["ct"], x["readyState"]) for x in seven]})
    check("v304_all_7_books_metadata_and_readyState", all(x["dur"] > 5 and x["readyState"] >= 1 for x in seven), [(x["id"], x["dur"], x["readyState"]) for x in seven])
    page.click("[data-testid=abp-close]"); page.wait_for_timeout(300)

    # 홈 '📖 읽기 전용' 회귀 확인 (audio-allen 옆 버튼)
    page.locator("[data-testid=audio-read-audio-allen]").scroll_into_view_if_needed()
    page.click("[data-testid=audio-read-audio-allen]")
    page.wait_for_selector("#haebom-reader.is-open", timeout=10000)
    rd = page.evaluate("() => window.HaebomReader ? window.HaebomReader.debug() : null")
    check("v304_home_read_only_button_regression", rd is not None and rd.get("open") is True and rd.get("id") == "audio-allen", {k: (rd or {}).get(k) for k in ("open", "id", "blocks", "page")})
    page.evaluate("() => window.HaebomReader && window.HaebomReader.close()")
    page.wait_for_timeout(300)

    check("v304_desktop_console_pageerror_zero", len(real_console(b)) == 0 and len(b["pageerrors"]) == 0, {"console": real_console(b)[:4], "pageerrors": b["pageerrors"][:4]})
    ctx.close()


# ══════════════════════════════ C. 상세 페이지 ══════════════════════════════
def phase_detail(browser):
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    ctx.add_init_script(INIT_PROBE)
    page = ctx.new_page()
    b = new_bucket(); attach(page, b)
    page.goto(BASE + "?v=304#/book/audio-allen", wait_until="domcontentloaded")
    page.wait_for_selector("[data-testid=book][data-book-id='audio-allen']", timeout=20000)
    page.wait_for_function("() => !!window.HaebomAudio && !!window.__haebom.state.catalog", timeout=15000)
    page.wait_for_timeout(300)
    labels = page.evaluate("() => ({listen: document.querySelector('[data-testid=book-listen]').textContent.trim(), read: document.querySelector('[data-testid=book-read]').textContent.trim(), tracks: document.querySelectorAll('[data-testid^=track-item-]').length})")
    check("v304_detail_audio_page_buttons_and_13_tracks", labels["listen"] == "🎧 듣기 전용" and labels["read"] == "📖 읽기 전용" and labels["tracks"] == 13, labels)

    page.click("[data-testid=book-listen]")
    page.wait_for_selector("[data-testid=abp].is-open", timeout=8000)
    d = wait_playing(page, 0.0, 0.4)
    check("v304_detail_listen_opens_and_plays", d["open"] and d["bookId"] == "audio-allen" and "allen-00.mp3" in d["src"] and d["currentTime"] > 0.3 and d["readyState"] >= 2 and d["duration"] > 5,
          {k: d[k] for k in ("bookId", "src", "readyState", "duration", "currentTime", "paused")})

    # 트랙 패널의 트랙 클릭(track-item-3)
    page.locator("[data-testid=track-item-3]").scroll_into_view_if_needed()
    page.click("[data-testid=track-item-3]")
    page.wait_for_function("() => window.HaebomAudio.debug().index === 3 && window.HaebomAudio.debug().src.indexOf('allen-03.mp3') >= 0", timeout=12000)
    d3 = wait_playing(page, 0.0, 0.3)
    check("v304_detail_track_item_plays_selected", d3["index"] == 3 and d3["currentTime"] > 0.2 and not d3["paused"], {k: d3[k] for k in ("index", "src", "currentTime", "paused")})

    # 시트 ☰ → 트랙 목록 확인 → 닫기
    page.click("[data-testid=abp-list]"); page.wait_for_selector("#abp-sheet.is-open", timeout=5000)
    cur_item = page.evaluate("() => ({n: document.querySelectorAll('[data-sheet-track]').length, cur: document.querySelector('.abp-sheet__list .is-current') ? document.querySelector('.abp-sheet__list .is-current').getAttribute('data-sheet-track') : null})")
    check("v304_detail_sheet_list_current_track_highlight", cur_item["n"] == 13 and cur_item["cur"] == "3", cur_item)
    page.click("#abp-sheet .abp-sheet__backdrop", position={"x": 20, "y": 20}); page.wait_for_timeout(300)
    page.click("[data-testid=abp-next]")
    page.wait_for_function("() => window.HaebomAudio.debug().index === 4", timeout=10000)
    check("v304_detail_next_track", dbg(page)["index"] == 4, dbg(page)["index"])
    page.click("[data-testid=abp-close]"); page.wait_for_timeout(350)
    check("v304_detail_close", dbg(page)["open"] is False, dbg(page)["open"])
    check("v304_detail_console_pageerror_zero", len(real_console(b)) == 0 and len(b["pageerrors"]) == 0, {"console": real_console(b)[:4], "pageerrors": b["pageerrors"][:4]})
    ctx.close()


# ══════════════════════════════ D. 모바일 390×844 ══════════════════════════════
def phase_mobile(browser):
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
                              user_agent="Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36")
    ctx.add_init_script(INIT_PROBE)
    page = ctx.new_page()
    b = new_bucket(); attach(page, b)
    open_home(ctx, page)

    page.locator("[data-testid=audio-open-audio-allen]").scroll_into_view_if_needed()
    page.tap("[data-testid=audio-open-audio-allen]")
    page.wait_for_selector("[data-testid=abp].is-open", timeout=8000)
    d = wait_playing(page, 0.0, 0.5)
    check("v304_mobile_tap_plays_real_audio", d["open"] and not d["paused"] and d["readyState"] >= 2 and d["duration"] > 5 and d["currentTime"] >= 0.5,
          {k: d[k] for k in ("bookId", "readyState", "duration", "currentTime", "paused", "statusText")})
    calls = page.evaluate("() => window.__probe.playCalls.slice()")
    fp = next((c for c in calls if c["tag"] == "AUDIO"), None)
    check("v304_mobile_play_called_synchronously_in_tap", fp is not None and fp["inClick"] is True, calls[:3])

    layout = page.evaluate("""() => {
      const abp = document.querySelector('#abp'); const r = abp.getBoundingClientRect();
      const btns = [...abp.querySelectorAll('.abp__ctrl .abp__btn')].filter(x => !x.hidden).map(x => { const q = x.getBoundingClientRect(); return {t: x.getAttribute('data-testid'), l: Math.round(q.left), r: Math.round(q.right), t2: Math.round(q.top), b: Math.round(q.bottom)}; });
      const status = document.querySelector('[data-testid=abp-status]'); const sr = status.getBoundingClientRect();
      return {iw: window.innerWidth, ih: window.innerHeight, sw: document.documentElement.scrollWidth, bsw: document.body.scrollWidth,
              rect: {l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height)},
              btns, status: {t: Math.round(sr.top), b: Math.round(sr.bottom), r: Math.round(sr.right), w: Math.round(sr.width), text: status.textContent, overflow: status.scrollWidth > status.clientWidth + 1}};
    }""")
    check("v304_mobile_player_not_clipped_and_no_overflow",
          layout["rect"]["b"] <= layout["ih"] and layout["rect"]["r"] <= layout["iw"] and layout["rect"]["l"] >= 0 and layout["rect"]["t"] < layout["ih"]
          and layout["sw"] <= layout["iw"] and layout["bsw"] <= layout["iw"]
          and all(x["l"] >= 0 and x["r"] <= layout["iw"] and x["b"] <= layout["ih"] and x["t2"] >= 0 for x in layout["btns"]),
          layout)
    check("v304_mobile_player_controls_all_visible", len(layout["btns"]) >= 7 and layout["rect"]["h"] <= layout["ih"] * 0.35, {"h": layout["rect"]["h"], "n": len(layout["btns"]), "btns": [x["t"] for x in layout["btns"]]})

    page.wait_for_timeout(900)
    shot1 = os.path.join(OUT, "v304_audio_mobile.png")
    page.screenshot(path=shot1)
    REPORT["shots"] = [shot1]
    check("v304_screenshot_mobile_saved", os.path.isfile(shot1) and os.path.getsize(shot1) > 20000, {"path": shot1, "bytes": os.path.getsize(shot1) if os.path.isfile(shot1) else 0})

    # 트랙 시트 ☰
    page.tap("[data-testid=abp-list]")
    page.wait_for_selector("#abp-sheet.is-open", timeout=5000)
    page.wait_for_timeout(450)
    sl = page.evaluate("""() => {
      const s = document.querySelector('#abp-sheet'); const p = s.querySelector('.abp-sheet__panel').getBoundingClientRect();
      const abp = document.querySelector('#abp').getBoundingClientRect();
      const list = s.querySelector('.abp-sheet__list');
      return {iw: window.innerWidth, ih: window.innerHeight, sw: document.documentElement.scrollWidth,
              panel: {l: Math.round(p.left), r: Math.round(p.right), t: Math.round(p.top), b: Math.round(p.bottom), h: Math.round(p.height)},
              abpTop: Math.round(abp.top), n: s.querySelectorAll('[data-sheet-track]').length, listScroll: list.scrollHeight > list.clientHeight,
              close: (() => { const c = s.querySelector('.abp-sheet__close').getBoundingClientRect(); return {l: Math.round(c.left), r: Math.round(c.right), t: Math.round(c.top), b: Math.round(c.bottom)}; })()};
    }""")
    check("v304_mobile_sheet_fits_above_player_no_overflow",
          sl["panel"]["l"] >= 0 and sl["panel"]["r"] <= sl["iw"] and sl["panel"]["b"] <= sl["abpTop"] + 2 and sl["panel"]["t"] >= 0
          and sl["sw"] <= sl["iw"] and sl["n"] == 13 and sl["close"]["r"] <= sl["iw"] and sl["close"]["t"] >= 0,
          sl)
    shot2 = os.path.join(OUT, "v304_audio_sheet.png")
    page.screenshot(path=shot2)
    REPORT["shots"].append(shot2)
    check("v304_screenshot_sheet_saved", os.path.isfile(shot2) and os.path.getsize(shot2) > 20000, {"path": shot2, "bytes": os.path.getsize(shot2) if os.path.isfile(shot2) else 0})

    # 시트에서 트랙 선택 후 재생 유지 · 닫기
    page.locator("[data-testid=sheet-track-4]").scroll_into_view_if_needed()
    page.tap("[data-testid=sheet-track-4]")
    page.wait_for_function("() => window.HaebomAudio.debug().index === 4 && window.HaebomAudio.debug().src.indexOf('allen-04.mp3') >= 0", timeout=12000)
    dm = wait_playing(page, 0.0, 0.25)
    check("v304_mobile_sheet_track_plays", dm["index"] == 4 and dm["currentTime"] > 0.15 and not dm["paused"], {k: dm[k] for k in ("index", "src", "currentTime", "paused")})
    page.tap("#abp-sheet .abp-sheet__close"); page.wait_for_timeout(250)
    page.tap("[data-testid=abp-close]"); page.wait_for_timeout(350)
    check("v304_mobile_close", dbg(page)["open"] is False, dbg(page)["open"])
    check("v304_mobile_console_pageerror_zero", len(real_console(b)) == 0 and len(b["pageerrors"]) == 0, {"console": real_console(b)[:4], "pageerrors": b["pageerrors"][:4]})
    ctx.close()


# ══════════════════════════════ E. 오류 → 재시도 ══════════════════════════════
def phase_error_retry(browser):
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    ctx.add_init_script(INIT_PROBE)
    page = ctx.new_page()
    b = new_bucket(); attach(page, b)
    blocked = {"on": True}

    def _route(route):
        if blocked["on"] and ".mp3" in route.request.url:
            route.abort("failed")
        else:
            route.continue_()
    page.route("**/*.mp3*", _route)
    page.route("https://github.com/wewinjps/haebom-library/releases/download/**", _route)
    open_home(ctx, page)
    page.locator("[data-testid=audio-open-audio-allen]").scroll_into_view_if_needed()
    page.tap("[data-testid=audio-open-audio-allen]")
    page.wait_for_selector("[data-testid=abp].is-open", timeout=8000)
    try:
        page.wait_for_function("() => window.HaebomAudio.debug().error === true", timeout=12000)
    except Exception:
        pass
    de = dbg(page)
    ui = page.evaluate("""() => ({status: document.querySelector('[data-testid=abp-status]').textContent, retry: !document.querySelector('[data-testid=abp-retry]').hidden, retryText: document.querySelector('[data-testid=abp-retry]').textContent.trim(), errorCls: document.querySelector('#abp').classList.contains('is-error'), sw: document.documentElement.scrollWidth, iw: window.innerWidth})""")
    check("v304_error_event_shows_code_and_retry_button", de["error"] is True and de["errorCode"] >= 2 and de["retryVisible"] is True and ("오류 코드" in ui["status"]) and ui["retry"] and "다시 시도" in ui["retryText"] and ui["errorCls"] and ui["sw"] <= ui["iw"],
          {"dbg": {k: de[k] for k in ("error", "errorCode", "statusText", "retryVisible", "loading")}, "ui": ui})

    # 차단 해제 → ↻ 다시 시도 → 실제 재생 성공
    blocked["on"] = False
    page.tap("[data-testid=abp-retry]")
    d = wait_playing(page, 0.0, 0.4, timeout=25)
    ui2 = page.evaluate("() => ({retryHidden: document.querySelector('[data-testid=abp-retry]').hidden, status: document.querySelector('[data-testid=abp-status]').textContent, cls: document.querySelector('#abp').className})")
    check("v304_retry_button_recovers_and_plays", d["error"] is False and not d["paused"] and d["readyState"] >= 2 and d["currentTime"] > 0.3 and d["duration"] > 5 and ui2["retryHidden"] and "is-error" not in ui2["cls"],
          {"dbg": {k: d[k] for k in ("error", "readyState", "duration", "currentTime", "paused", "statusText")}, "ui": ui2})
    check("v304_error_phase_console_zero", len([e for e in real_console(b) if "ERR_FAILED" not in e and "Failed to load resource" not in e]) == 0 and len(b["pageerrors"]) == 0, {"console": real_console(b)[:5], "pageerrors": b["pageerrors"][:4]})
    ctx.close()


# ══════════════════════════════ F. NotAllowedError → ▶ 강조 ══════════════════════════════
def phase_needs_tap(browser):
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    ctx.add_init_script(INIT_PROBE)
    page = ctx.new_page()
    b = new_bucket(); attach(page, b)
    open_home(ctx, page)
    # 첫 play()만 NotAllowedError로 거부(모바일 자동재생 차단 상황 재현)
    page.evaluate("() => { window.__probe.rejectOnce = true; }")
    page.locator("[data-testid=audio-open-audio-allen]").scroll_into_view_if_needed()
    page.tap("[data-testid=audio-open-audio-allen]")
    page.wait_for_selector("[data-testid=abp].is-open", timeout=8000)
    page.wait_for_function("() => window.HaebomAudio.debug().needsTap === true", timeout=6000)
    tap_ui = page.evaluate("""() => {
      const abp = document.querySelector('#abp'); const pb = document.querySelector('[data-testid=abp-play]');
      const cs = getComputedStyle(pb); const st = document.querySelector('[data-testid=abp-status]');
      return {status: st.textContent, cls: abp.className, pbCls: pb.className, keyAttr: pb.getAttribute('data-needs-tap'),
              anim: cs.animationName, animDur: cs.animationDuration, bg: cs.backgroundColor, w: Math.round(pb.getBoundingClientRect().width)};
    }""")
    check("v304_not_allowed_shows_tap_prompt_and_highlights_play",
          "재생 버튼을 눌러 주세요" in tap_ui["status"] and "needs-tap" in tap_ui["cls"] and tap_ui["keyAttr"] == "true"
          and tap_ui["anim"] not in ("none", "") and tap_ui["animDur"] not in ("0s", ""),
          tap_ui)
    # ▶ 버튼을 누르면 실제 재생 시작 + 강조 해제 (펄스 애니메이션 중이라 force 클릭으로 안정성 대기 생략)
    page.click("[data-testid=abp-play]", force=True)
    d = wait_playing(page, 0.0, 0.35, timeout=25)
    after = page.evaluate("() => ({cls: document.querySelector('#abp').className, status: document.querySelector('[data-testid=abp-status]').textContent})")
    check("v304_tap_play_after_not_allowed_plays_and_clears_highlight",
          d["needsTap"] is False and not d["paused"] and d["currentTime"] > 0.3 and d["readyState"] >= 2 and "needs-tap" not in after["cls"],
          {"dbg": {k: d[k] for k in ("needsTap", "paused", "readyState", "currentTime", "duration", "statusText")}, "ui": after})
    check("v304_needs_tap_phase_console_zero", len(real_console(b)) == 0 and len(b["pageerrors"]) == 0, {"console": real_console(b)[:5], "pageerrors": b["pageerrors"][:4]})
    ctx.close()


def main():
    t0 = time.time()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(args=["--autoplay-policy=document-user-activation-required"])
            phase_desktop(browser)
            phase_detail(browser)
            phase_mobile(browser)
            phase_error_retry(browser)
            phase_needs_tap(browser)
            browser.close()
    except Exception:
        tb = traceback.format_exc()
        print(tb)
        check("v304_unexpected_exception", False, tb[-500:])
    phase_repo()
    npass = sum(1 for r in results if r["ok"])
    nfail = len(results) - npass
    report = {"base": BASE, "out": OUT, "local": IS_LOCAL, "passed": npass, "failed": nfail,
              "elapsed_s": round(time.time() - t0, 1), "results": results,
              "allen_00_stream": REPORT.get("allen_00_stream"), "seven_books": REPORT.get("seven_books"), "shots": REPORT.get("shots")}
    rp = os.path.join(OUT, "e2e_v304_report.json")
    with open(rp, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=1)
    if _srv:
        _srv.shutdown()
    print("\n== E2E v3.0.4 %d/%d PASS, %d FAIL (%.1fs) -> %s" % (npass, len(results), nfail, time.time() - t0, rp))
    sys.exit(1 if nfail else 0)


if __name__ == "__main__":
    main()
