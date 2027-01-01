#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""책을 나누다 v2.3.1 — 황금빛 문 오프닝 '무조건 기본 재생' Playwright 라이브 E2E + 스크린샷.

사용: python3 tests/e2e_v231_intro.py [base_url|local] [screenshot_dir]
기본: https://wewinjps.github.io/haebom-library/ , /workspace/work/v2.3.1

검증(모바일 390×844):
  ① reduced_motion="reduce" 강제 ON + ?v=231 접속
     - t≈0.5s  #intro 표시 · data-state="playing"
     - t≈4.5s  문 열림(--open>0) · 버퍼링 진행(50~80%) · 타이틀 가독성 · 스크린샷 v231_reduced_motion_4s.png
     - t≈8.0s  황금빛 폭발(--burst>=0.5) · 100% · 하단 로딩 텍스트 대비(text-shadow) · 스크린샷 v231_reduced_motion_8s.png
     - t≈10.6s 자동 종료(done) · 홈 히어로 표시 · scrollY==0 · 실측 10초(9800~10600ms)
  ② 일반(no-preference) + 새로고침(page.reload()) → 매번 다시 재생 · Esc 건너뛰기 유지
  ③ 회귀(v2.3): 홈 '내 책갈피' 카드 클릭 → 오프닝 없이 해당 쪽 바로 열기 · #/book/<id> 직접 진입은 오프닝 없음
     · 콘솔 에러 0건 · 가로 오버플로우 0px
"""
import sys, os, json, time, subprocess

# 이 작업 환경에는 Chromium 시스템 라이브러리(libnspr4 등)가 /workspace/.libs 에 풀려 있어 LD_LIBRARY_PATH 를 자동 지정한다.
_LIB = "/workspace/.libs/usr/lib/x86_64-linux-gnu"
if os.path.isfile(os.path.join(_LIB, "libnspr4.so")) and _LIB not in os.environ.get("LD_LIBRARY_PATH", "").split(":"):
    cur_ld = os.environ.get("LD_LIBRARY_PATH", "")
    os.environ["LD_LIBRARY_PATH"] = _LIB + ((":" + cur_ld) if cur_ld else "")
    os.execv(sys.executable, [sys.executable] + sys.argv)

from playwright.sync_api import sync_playwright

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = sys.argv[1] if len(sys.argv) > 1 else "https://wewinjps.github.io/haebom-library/"
OUT = sys.argv[2] if len(sys.argv) > 2 else "/workspace/work/v2.3.1"
os.makedirs(OUT, exist_ok=True)

_srv = None
if BASE == "local":
    _srv = subprocess.Popen([sys.executable, "-m", "http.server", "8794", "--bind", "127.0.0.1"],
                            cwd=REPO, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(0.8)
    BASE = "http://127.0.0.1:8794/"

LS_BM = "hb23.bookmarks.v1"
results = []


def check(name, ok, detail=""):
    results.append({"name": name, "ok": bool(ok), "detail": str(detail)[:500]})
    print(("PASS " if ok else "FAIL ") + name + (" :: " + str(detail)[:300] if detail != "" else ""), flush=True)


def attach_console(page, bucket):
    page.on("console", lambda m: bucket["console_errors"].append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: bucket["page_errors"].append(str(e)))

    def _rf(r):
        f = str(r.failure)
        if "ERR_ABORTED" in f:
            return
        bucket["failed_requests"].append(r.url + " :: " + f)
    page.on("requestfailed", _rf)


def wait_intro_playing(page, timeout=15000):
    page.wait_for_function(
        "() => { const e = document.getElementById('intro'); return !!(e && !e.hidden && e.getAttribute('data-state') === 'playing'); }",
        timeout=timeout)
    return time.time()


def snap(page):
    return page.evaluate("""() => {
        const e = document.getElementById('intro');
        const d = window.HaebomIntro && window.HaebomIntro.debug ? window.HaebomIntro.debug() : null;
        if (!e) return { exists: false, dbg: d };
        const brand = e.querySelector('[data-testid=intro-brand]'), tag = e.querySelector('[data-testid=intro-tagline]');
        const meta = e.querySelector('.intro__meta'), pct = e.querySelector('[data-testid=intro-pct]');
        const bar = e.querySelector('[data-testid=intro-bar]');
        const cs = meta ? getComputedStyle(meta) : null, pcs = pct ? getComputedStyle(pct) : null;
        return {
            exists: true, hidden: e.hidden, state: e.getAttribute('data-state'), cls: e.className,
            active: !!(window.HaebomIntro && window.HaebomIntro.isActive && window.HaebomIntro.isActive()),
            dbg: d,
            open: parseFloat(e.style.getPropertyValue('--open') || '0'),
            p: parseFloat(e.style.getPropertyValue('--p') || '0'),
            title: parseFloat(e.style.getPropertyValue('--title') || '0'),
            burst: parseFloat(e.style.getPropertyValue('--burst') || '0'),
            fade: parseFloat(e.style.getPropertyValue('--fade') || '1'),
            barNow: bar ? bar.getAttribute('aria-valuenow') : null,
            fillW: e.querySelector('.intro__fill') ? e.querySelector('.intro__fill').style.width : null,
            pctText: pct ? pct.textContent : null,
            loadingText: (e.querySelector('[data-testid=intro-loading]') || {}).textContent || null,
            brandText: brand ? brand.textContent : null, tagText: tag ? tag.textContent : null,
            brandOpacity: brand ? getComputedStyle(brand).opacity : null,
            titleBlockOpacity: e.querySelector('.intro__title') ? getComputedStyle(e.querySelector('.intro__title')).opacity : null,
            metaShadow: cs ? cs.textShadow : null, metaColor: cs ? cs.color : null,
            pctShadow: pcs ? pcs.textShadow : null,
            scrollLock: document.documentElement.classList.contains('intro-lock'),
            hero: !!document.querySelector('[data-testid=hero]'),
            scrollY: window.scrollY,
            reduced: !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
        };
    }""")


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()

        # ══════════════════ ① reduced_motion="reduce" 강제 ON · 390×844 ══════════════════
        ctxr = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                                   is_mobile=True, has_touch=True, reduced_motion="reduce")
        pr = ctxr.new_page()
        br = {"console_errors": [], "page_errors": [], "failed_requests": []}
        attach_console(pr, br)
        pr.goto(BASE + "?v=231", wait_until="domcontentloaded")
        t0 = wait_intro_playing(pr)

        # t≈0.5s
        time.sleep(max(0.0, t0 + 0.5 - time.time()))
        s05 = snap(pr)
        check("reduced_intro_playing_at_0_5s",
              s05["exists"] and s05["hidden"] is False and s05["state"] == "playing" and s05["active"]
              and s05["reduced"] is True and s05["scrollLock"] is True,
              {"state": s05["state"], "active": s05["active"], "reduced": s05["reduced"], "open": s05["open"], "p": s05["p"]})

        # t≈4.5s
        time.sleep(max(0.0, t0 + 4.5 - time.time()))
        s45 = snap(pr)
        pr.screenshot(path=os.path.join(OUT, "v231_reduced_motion_4s.png"))
        check("reduced_door_opening_and_buffering_at_4_5s",
              s45["state"] == "playing" and 0.35 * 82 < s45["open"] < 82 and 50 <= s45["p"] <= 82
              and s45["barNow"] is not None and abs(int(s45["barNow"]) - round(s45["p"])) <= 2
              and s45["pctText"] == str(round(s45["p"])) + "%" and s45["title"] > 0.9,
              {"ms": s45["dbg"] and s45["dbg"].get("ms"), "open": round(s45["open"], 1), "p": round(s45["p"], 1),
               "bar": s45["barNow"], "pct": s45["pctText"], "title": s45["title"], "fill": s45["fillW"]})
        check("reduced_title_brand_tagline_visible_at_4_5s",
              s45["brandText"] == "책을 나누다" and s45["tagText"] == "모두의 도서관"
              and float(s45["titleBlockOpacity"] or 0) > 0.9 and float(s45["brandOpacity"] or 0) > 0.9,
              {"brand": s45["brandText"], "tag": s45["tagText"], "op": s45["titleBlockOpacity"]})

        # t≈8.0s — 황금빛 폭발 클라이맥스
        time.sleep(max(0.0, t0 + 8.0 - time.time()))
        s80 = snap(pr)
        pr.screenshot(path=os.path.join(OUT, "v231_reduced_motion_8s.png"))
        check("reduced_goldburst_and_100pct_at_8s",
              s80["state"] == "playing" and s80["burst"] >= 0.5 and s80["p"] >= 99 and s80["open"] >= 80
              and s80["pctText"] == "100%" and s80["barNow"] == "100"
              and s80["loadingText"] == "서재의 문을 여는 중",
              {"ms": s80["dbg"] and s80["dbg"].get("ms"), "burst": s80["burst"], "open": s80["open"],
               "p": s80["p"], "pct": s80["pctText"], "bar": s80["barNow"], "loading": s80["loadingText"]})
        shadows_ok = bool(s80["metaShadow"]) and s80["metaShadow"].count("rgb") >= 2 and bool(s80["pctShadow"]) and s80["pctShadow"].count("rgb") >= 2
        check("reduced_loading_text_contrast_shadow_at_8s",
              shadows_ok and s80["metaColor"] is not None,
              {"metaShadow": s80["metaShadow"], "pctShadow": s80["pctShadow"], "metaColor": s80["metaColor"]})

        # t≈10.6s — 자동 종료
        time.sleep(max(0.0, t0 + 10.6 - time.time()))
        s106 = snap(pr)
        meas = pr.evaluate("""() => {
            const e = document.getElementById('intro');
            const hero = document.querySelector('[data-testid=hero]');
            const r = hero ? hero.getBoundingClientRect() : null;
            return { start: e ? parseFloat(e.dataset.start) : null, end: e ? parseFloat(e.dataset.end) : null,
                     state: e ? e.getAttribute('data-state') : null, hidden: e ? e.hidden : null,
                     heroVisible: !!(r && r.top < window.innerHeight && r.bottom > 0),
                     scrollY: window.scrollY, scrollLock: document.documentElement.classList.contains('intro-lock'),
                     active: window.HaebomIntro.isActive(),
                     sw: document.documentElement.scrollWidth, iw: window.innerWidth };
        }""")
        dur = (meas["end"] - meas["start"]) if (meas["start"] is not None and meas["end"] is not None) else -1
        check("reduced_auto_finish_at_10_6s_home_hero_scroll_top",
              s106["hidden"] is True and s106["state"] == "done" and meas["state"] == "done" and meas["heroVisible"]
              and meas["scrollY"] == 0 and meas["scrollLock"] is False and meas["active"] is False and s106["hero"] is True,
              {"state": meas["state"], "hidden": meas["hidden"], "heroVisible": meas["heroVisible"],
               "scrollY": meas["scrollY"], "lock": meas["scrollLock"], "active": meas["active"]})
        check("reduced_measured_duration_around_10s", 9800 <= dur <= 10600, {"duration_ms": round(dur, 1), "start": meas["start"], "end": meas["end"]})
        check("reduced_mobile_no_horizontal_overflow", meas["sw"] <= meas["iw"] + 1, {"sw": meas["sw"], "iw": meas["iw"]})
        check("reduced_no_console_or_page_errors",
              len(br["console_errors"]) == 0 and len(br["page_errors"]) == 0,
              {"console": br["console_errors"][:3], "page": br["page_errors"][:3], "failed": br["failed_requests"][:3]})
        ctxr.close()

        # ══════════════════ ② 일반(no-preference) + 새로고침 매번 재생 · Esc 유지 ══════════════════
        ctxn = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                                   is_mobile=True, has_touch=True, reduced_motion="no-preference")
        pn = ctxn.new_page()
        bn = {"console_errors": [], "page_errors": [], "failed_requests": []}
        attach_console(pn, bn)
        pn.goto(BASE + "?v=231", wait_until="domcontentloaded")
        t1 = wait_intro_playing(pn)
        n0 = snap(pn)
        start_a = pn.evaluate("() => parseFloat(document.getElementById('intro').dataset.start)")
        check("normal_intro_plays_on_first_load", n0["state"] == "playing" and n0["reduced"] is False and n0["active"], {"state": n0["state"], "reduced": n0["reduced"]})

        # 새로고침 → 다시 재생 (세션 스킵 0)
        time.sleep(max(0.0, t1 + 1.2 - time.time()))
        pn.reload(wait_until="domcontentloaded")
        t2 = wait_intro_playing(pn)
        time.sleep(max(0.0, t2 + 0.6 - time.time()))
        n1 = snap(pn)
        start_b = pn.evaluate("() => parseFloat(document.getElementById('intro').dataset.start)")
        check("normal_intro_replays_after_reload",
              n1["state"] == "playing" and n1["active"] and n1["hidden"] is False and n1["p"] < 30,
              {"state": n1["state"], "p": n1["p"], "ms": n1["dbg"] and n1["dbg"].get("ms")})
        check("normal_reload_new_play_instance", start_b is not None and start_b != start_a, {"first": start_a, "reloaded": start_b})

        # Esc 건너뛰기 유지
        pn.keyboard.press("Escape")
        pn.wait_for_timeout(650)
        esc = snap(pn)
        check("normal_escape_skip_still_works", esc["hidden"] is True and esc["state"] == "done" and esc["active"] is False
              and esc["scrollLock"] is False and esc["hero"] is True, {"state": esc["state"], "hidden": esc["hidden"], "active": esc["active"]})

        # ══════════════════ ③ 회귀(v2.3): 내 책갈피 카드 → 오프닝 없이 해당 쪽 직행 ══════════════════
        pn.goto(BASE + "?v=231", wait_until="domcontentloaded")
        t3 = wait_intro_playing(pn)
        time.sleep(max(0.0, t3 + 0.7 - time.time()))
        # × 건너뛰기 버튼 접근성 확인
        pn.click("[data-testid='intro-skip']")
        pn.wait_for_selector("[data-testid='hero-title']", timeout=8000)
        pn.wait_for_timeout(500)
        sk = snap(pn)
        check("skip_button_closes_intro", sk["hidden"] is True and sk["state"] == "done" and sk["hero"] is True, {"state": sk["state"], "hidden": sk["hidden"]})

        # 책갈피 만들기: vol001 2쪽에서 🔖 → 리더 닫기
        pn.click("[data-testid='card-read-vol001-o-henry']")
        pn.wait_for_selector("#haebom-reader.is-open", timeout=8000)
        pn.wait_for_function("() => window.HaebomReader.debug().blocks > 100", timeout=15000)
        pn.wait_for_timeout(650)
        pn.click("[data-testid='reader-next']")
        pn.wait_for_timeout(520)
        p1 = pn.evaluate("() => window.HaebomReader.debug()")
        pn.click("[data-testid='reader-bookmark']")
        pn.wait_for_timeout(260)
        pn.click("[data-testid='reader-close']")
        pn.wait_for_timeout(420)
        home = pn.evaluate("""() => {
            const c = document.getElementById('hb-bm-home');
            return { corner: !!c, n: c ? c.querySelectorAll('[data-testid=home-bm-card]').length : 0,
                     readerOpen: window.HaebomReader.debug().open,
                     introState: window.HaebomIntro.debug().state, introActive: window.HaebomIntro.isActive(),
                     sw: document.documentElement.scrollWidth, iw: window.innerWidth };
        }""")
        check("home_bookmark_corner_ready", home["corner"] and home["n"] == 1 and home["readerOpen"] is False
              and home["introActive"] is False and p1["page"] == 1, home)
        check("home_no_horizontal_overflow", home["sw"] <= home["iw"] + 1, {"sw": home["sw"], "iw": home["iw"]})

        # 홈 카드 1탭 → 오프닝 없이 2쪽 바로 열기
        pn.click("#hb-bm-home .bm-card[data-book-id='vol001-o-henry'] [data-testid='home-bm-open']")
        pn.wait_for_selector("#haebom-reader.is-open", timeout=8000)
        pn.wait_for_function("() => window.HaebomReader.debug().blocks > 100", timeout=15000)
        pn.wait_for_timeout(600)
        op = pn.evaluate("""() => ({ dbg: window.HaebomReader.debug(),
            label: document.querySelector('[data-testid=reader-page]').textContent,
            introState: window.HaebomIntro.debug().state, introActive: window.HaebomIntro.isActive(),
            introHidden: document.getElementById('intro').hidden,
            introAtOpen: window.HaebomIntro.__autoPlayCalls || null })""")
        check("bookmark_card_opens_direct_without_intro",
              op["dbg"]["open"] is True and op["dbg"]["id"] == "vol001-o-henry" and op["dbg"]["page"] == 1
              and op["label"].startswith("2 / ") and op["introState"] == "done" and op["introActive"] is False and op["introHidden"] is True,
              {"page": op["dbg"]["page"], "label": op["label"], "introState": op["introState"], "introActive": op["introActive"]})

        check("regression_no_console_or_page_errors",
              len(bn["console_errors"]) == 0 and len(bn["page_errors"]) == 0,
              {"console": bn["console_errors"][:3], "page": bn["page_errors"][:3], "failed": bn["failed_requests"][:3]})
        ctxn.close()

        # ══════════════════ ④ #/book/<id> 직접 진입 → 오프닝 없이 도서 상세(리더 버튼) 직행 ══════════════════
        ctxb = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                                   is_mobile=True, has_touch=True, reduced_motion="reduce")
        pb = ctxb.new_page()
        bb = {"console_errors": [], "page_errors": [], "failed_requests": []}
        attach_console(pb, bb)
        pb.goto(BASE + "?v=231#/book/vol001-o-henry", wait_until="domcontentloaded")
        pb.wait_for_selector("[data-testid='book']", timeout=15000)
        pb.wait_for_timeout(1500)
        db = pb.evaluate("""() => ({ book: !!document.querySelector('[data-testid=book]'),
            introEl: !!document.getElementById('intro'),
            introHidden: document.getElementById('intro') ? document.getElementById('intro').hidden : null,
            introActive: window.HaebomIntro.isActive(),
            introState: window.HaebomIntro.debug() ? window.HaebomIntro.debug().state : null })""")
        check("direct_book_hash_skips_intro", db["book"] is True and db["introActive"] is False
              and (db["introEl"] is False or db["introHidden"] is True), db)
        pb.click("[data-testid='book-read']")
        pb.wait_for_selector("#haebom-reader.is-open", timeout=8000)
        pb.wait_for_function("() => window.HaebomReader.debug().blocks > 100", timeout=15000)
        rd = pb.evaluate("() => ({ open: window.HaebomReader.debug().open, introActive: window.HaebomIntro.isActive() })")
        check("direct_book_hash_read_button_opens_reader_without_intro", rd["open"] is True and rd["introActive"] is False, rd)
        ctxb.close()

        browser.close()

    if _srv:
        _srv.terminate()

    npass = sum(1 for r in results if r["ok"])
    nfail = len(results) - npass
    report = {"base": BASE, "out": OUT, "passed": npass, "failed": nfail, "results": results}
    with open(os.path.join(OUT, "e2e_v231_report.json"), "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=1)
    print(f"\n== E2E v2.3.1 오프닝 기본 재생 {npass}/{len(results)} PASS, {nfail} FAIL -> {os.path.join(OUT, 'e2e_v231_report.json')}")
    sys.exit(1 if nfail else 0)


if __name__ == "__main__":
    main()
