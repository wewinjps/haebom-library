#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""책을 나누다 v2.1 — Playwright E2E + 스크린샷.

사용: python3 tests/e2e.py [base_url] [screenshot_dir]
기본: https://wewinjps.github.io/haebom-library/ , /workspace/work/v2.1/screenshots
"""
import sys, os, json, time, re
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "https://wewinjps.github.io/haebom-library/"
OUT = sys.argv[2] if len(sys.argv) > 2 else "/workspace/work/v2.1/screenshots"
os.makedirs(OUT, exist_ok=True)

# 외부 판매처·수익 버전 도메인 13종(문자열을 조각내어 이 파일 자체가 grep에 걸리지 않게 함)
_FORB = ["pa" + "yhip", "boo" + "th.pm", "ko" + "-fi", "gum" + "road", "lulu" + ".com", "xin" + "xii",
         "stu" + "via", "systeme" + ".io", "trinity" + "waves", "spa" + "aij", "ct" + "ee", "por" + "taly", "haebom" + "-books"]
FORBIDDEN = re.compile("|".join(re.escape(x) for x in _FORB), re.I)

results = []
def check(name, ok, detail=""):
    results.append({"name": name, "ok": bool(ok), "detail": str(detail)[:300]})
    print(("PASS " if ok else "FAIL ") + name + (" :: " + str(detail)[:200] if detail else ""), flush=True)

def attach_console(page, bucket):
    page.on("console", lambda m: bucket["console_errors"].append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: bucket["page_errors"].append(str(e)))
    def _rf(r):
        f = str(r.failure)
        if "ERR_ABORTED" in f:
            return  # 페이지 이동 등으로 취소된 요청은 실패가 아님
        bucket["failed_requests"].append(r.url + " :: " + f)
    page.on("requestfailed", _rf)

def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()

        # ── 1) 데스크톱 1280×800: 오프닝 → 홈 ──
        ctx = browser.new_context(viewport={"width": 1280, "height": 800})
        page = ctx.new_page()
        b1 = {"console_errors": [], "page_errors": [], "failed_requests": []}
        attach_console(page, b1)
        pdf_status = {}
        page.on("response", lambda r: pdf_status.setdefault(r.url.split("/")[-1], r.status) if ".pdf" in r.url else None)

        page.goto(BASE, wait_until="domcontentloaded")
        page.wait_for_selector("[data-testid='intro']", timeout=15000)
        # 오프닝 55~60% 열림 시점 캡처 (--p 는 0..100)
        t0 = time.time()
        shot = False
        while time.time() - t0 < 12:
            dbg = page.evaluate("() => (window.HaebomIntro && window.HaebomIntro.debug && window.HaebomIntro.debug()) || null")
            if dbg and dbg.get("active") and 55 <= float(dbg.get("p", 0)) <= 62:
                page.screenshot(path=os.path.join(OUT, "v21_intro_half_open.png"))
                shot = True
                check("intro_half_open_captured", True, f"p={dbg.get('p')} open={dbg.get('open')}")
                break
            page.wait_for_timeout(120)
        if not shot:
            check("intro_half_open_captured", False, "55~62% 구간을 잡지 못함")
        # 오프닝 문구/스킵 버튼 존재
        intro_ok = page.evaluate("""() => {
            const b = document.querySelector('[data-testid=intro-brand]');
            const t = document.querySelector('[data-testid=intro-tagline]');
            const s = document.querySelector('[data-testid=intro-skip]');
            const bar = document.querySelector('[data-testid=intro-bar]');
            const cs = t ? getComputedStyle(t) : null;
            return { brand: b && b.textContent, tagline: t && t.textContent, skip: !!s, bar: !!bar,
                     tagWeight: cs && cs.fontWeight, tagColor: cs && cs.color, tagShadow: cs && cs.textShadow };
        }""")
        check("intro_title_texts", intro_ok["brand"] == "책을 나누다" and intro_ok["tagline"] == "모두의 도서관", intro_ok)
        check("intro_controls", intro_ok["skip"] and intro_ok["bar"], intro_ok)
        check("intro_tagline_readability", int(intro_ok["tagWeight"] or 400) >= 700 and "rgb(255, 246, 220)" in (intro_ok["tagColor"] or ""), intro_ok)
        # 오프닝 종료 대기
        page.wait_for_function("() => window.HaebomIntro && window.HaebomIntro.debug && window.HaebomIntro.debug().state === 'done'", timeout=15000)
        page.wait_for_timeout(500)
        page.screenshot(path=os.path.join(OUT, "v21_home_desktop_1280x800.png"))
        check("intro_finished_and_home", True)

        # 히어로 검사
        hero = page.evaluate("""() => {
            const q = s => document.querySelector(s);
            const title = q('[data-testid=hero-title]'), tag = q('[data-testid=hero-tagline]'), slog = q('[data-testid=hero-slogan]');
            const chips = [...document.querySelectorAll('[data-testid=hero-chips] li')].map(x => x.textContent.trim());
            const bg = getComputedStyle(q('[data-testid=hero-bg]')).backgroundImage;
            const ts = title ? getComputedStyle(title) : null;
            const body = document.body.innerText;
            return { title: title && title.textContent, tagline: tag && tag.textContent, slogan: slog && slog.textContent,
                     chips, bg, titleSize: ts && parseFloat(ts.fontSize), titleWhiteSpace: ts && ts.whiteSpace,
                     has5th: body.includes('매일 자정'), p5: document.querySelector('[data-i18n="hero.chip_daily"]') };
        }""")
        check("hero_title", hero["title"] == "책을 나누다", hero["title"])
        check("hero_tagline", hero["tagline"] == "모두의 도서관", hero["tagline"])
        check("hero_slogan", hero["slogan"] == "책으로 세상을 잇는 사회적 가치 플랫폼", hero["slogan"])
        check("hero_chips_le_3", 1 <= len(hero["chips"]) <= 3, hero["chips"])
        check("hero_5th_chip_removed", ("매일 자정" not in " ".join(hero["chips"])) and not hero["has5th"], hero["chips"])
        check("hero_photo_bg", "library-hero.webp" in (hero["bg"] or ""), hero["bg"][:120])
        check("hero_title_size", hero["titleSize"] >= 60, hero["titleSize"])

        # 카드/그리드/오디오 7선
        stats = page.evaluate("""() => ({
            cards: document.querySelectorAll('#grid .card').length,
            audioCards: document.querySelectorAll('.audio-card').length,
            audioFlags: document.querySelectorAll('[data-testid=card-audio-flag]').length,
            audios: document.querySelectorAll('[data-audio-open]').length,
            tabs: document.querySelectorAll('.genre-tab').length,
            gridCols: getComputedStyle(document.querySelector('#grid')).gridTemplateColumns.split(' ').length
        })""")
        check("catalog_56_cards", stats["cards"] == 56, stats)
        check("audio_strip_7", stats["audioCards"] == 7 and stats["audioFlags"] == 7, stats)

        # 외부 판매 링크 0건 (페이지 내 링크 + HTML)
        links = page.evaluate("""() => [...document.querySelectorAll('a[href]')].map(a => a.getAttribute('href'))""")
        ext = [h for h in links if h and (h.startswith("http://") or h.startswith("https://") or h.startswith("//"))]
        check("no_external_links", len(ext) == 0, ext[:5])
        html = page.content()
        check("no_forbidden_tokens_in_dom", not FORBIDDEN.search(html), FORBIDDEN.findall(html)[:5])

        # 가로 오버플로우 0
        ov = page.evaluate("() => ({sw: document.documentElement.scrollWidth, iw: window.innerWidth})")
        check("no_horizontal_overflow_desktop", ov["sw"] <= ov["iw"] + 1, ov)

        # 이미지 전부 로드(스크롤 후)
        page.evaluate("() => window.scrollTo(0, document.body.scrollHeight)")
        page.wait_for_timeout(800)
        page.evaluate("() => window.scrollTo(0, 0)")
        page.wait_for_timeout(300)
        broken = page.evaluate("""() => [...document.images].filter(i => !i.complete || i.naturalWidth === 0).map(i => i.src)""")
        check("no_broken_images", len(broken) == 0, broken[:5])

        # ── 2) 오디오북 플레이어 ──
        page.click("[data-testid='audio-open-audio-allen']")
        page.wait_for_selector("[data-testid='abp'].is-open", timeout=10000)
        ok_play = False
        try:
            page.wait_for_function("() => { const a = document.querySelector('[data-testid=abp-audio]'); return a && a.readyState >= 2 && a.currentTime > 1.0; }", timeout=25000)
            ok_play = True
        except Exception as e:
            pass
        dbg = page.evaluate("() => window.HaebomAudio.debug()")
        check("audiobook_mp3_plays", ok_play and dbg["duration"] > 5, dbg)
        page.click("[data-testid='abp-list']")
        page.wait_for_selector("[data-testid='abp-sheet'].is-open", timeout=5000)
        page.wait_for_timeout(400)
        page.screenshot(path=os.path.join(OUT, "v21_audiobook_player.png"))
        pr = page.evaluate("""() => ({
            tracks: document.querySelectorAll('#abp-sheet [data-sheet-track]').length,
            speedBefore: window.HaebomAudio.debug().speed,
            hasSeek: !!document.querySelector('[data-testid=abp-seek]'),
            hasTimer: !!document.querySelector('[data-testid=abp-timer]'),
            hasSpeed: !!document.querySelector('[data-testid=abp-speed]')
        })""")
        check("audiobook_sheet_tracks_13", pr["tracks"] == 13, pr)
        page.click(".abp-sheet__close")
        page.wait_for_timeout(250)
        page.click("[data-testid='abp-speed']")
        page.wait_for_timeout(150)
        page.click("[data-testid='abp-timer']")
        page.wait_for_timeout(150)
        after = page.evaluate("() => window.HaebomAudio.debug()")
        rate = page.evaluate("() => window.HaebomAudio._audio().playbackRate")
        check("audiobook_speed_timer", after["speed"] == 1.25 and abs(rate - 1.25) < 0.01 and after["timerMin"] == 15, {"dbg": after, "rate": rate})
        # 다음 트랙 자동재생 확인 (현재 트랙 끝으로 이동)
        page.evaluate("() => { const a = window.HaebomAudio._audio(); a.currentTime = Math.max(0, a.duration - 0.6); }")
        page.wait_for_function("() => window.HaebomAudio.debug().index === 1", timeout=15000)
        dbg2 = page.evaluate("() => window.HaebomAudio.debug()")
        check("audiobook_auto_next", dbg2["index"] == 1, dbg2)
        # 이어듣기 저장값
        saved = page.evaluate("() => JSON.parse(localStorage.getItem('hb21.audio.v1') || 'null')")
        check("audiobook_resume_saved", bool(saved and saved.get("bookId") == "audio-allen"), saved)
        # 타이머/시트 닫고 정지
        page.evaluate("() => { window.HaebomAudio.toggleSheet(false); window.HaebomAudio.pause(); window.HaebomAudio.close(); }")
        page.wait_for_timeout(300)

        # ── 3) 책 상세 + PDF 미리보기 ──
        page.goto(BASE + "#/book/vol001-o-henry", wait_until="domcontentloaded")
        page.wait_for_selector("[data-testid='book']", timeout=10000)
        page.wait_for_timeout(2500)
        binfo = page.evaluate("""() => {
            const imgs = [...document.querySelectorAll('[data-testid=pdf-previews] img')];
            const t = document.querySelector('[data-testid=book-title]');
            const tts = document.querySelector('[data-testid=ttsbar]');
            const acts = [...document.querySelectorAll('.book__actions a, .book__actions button')].map(x => x.textContent.trim());
            const openNew = document.querySelector('[data-testid=book-open-new]');
            return { title: t && t.textContent, tts: !!tts, acts,
                     previews: imgs.length, previewLoaded: imgs.every(i => i.complete && i.naturalWidth > 50),
                     previewFirst: imgs[0] && imgs[0].getAttribute('src'), openTarget: openNew && openNew.getAttribute('href'),
                     toc: document.querySelectorAll('.toc-list li').length };
        }""")
        check("book_detail_vol001", binfo["title"] == "오 헨리 베스트 단편선" and binfo["previews"] == 2 and binfo["previewLoaded"] and binfo["openTarget"] == "books/vol001-o-henry.pdf", binfo)
        fetch_pdf = page.evaluate("""async () => {
            const r = await fetch('books/vol001-o-henry.pdf');
            const b = await r.arrayBuffer();
            return { status: r.status, ct: r.headers.get('content-type'), bytes: b.byteLength };
        }""")
        check("pdf_fetch_200", fetch_pdf["status"] == 200 and fetch_pdf["bytes"] > 1000000 and "pdf" in (fetch_pdf["ct"] or ""), fetch_pdf)
        page.evaluate("() => document.getElementById('pdfview').scrollIntoView({block: 'start'})")
        page.wait_for_timeout(700)
        page.screenshot(path=os.path.join(OUT, "v21_reader_pdf.png"))
        page.evaluate("() => window.scrollTo(0, 0)")

        # TTS 버튼 존재/동작 (헤드리스는 음성 미지원 안내 가능)
        tts = page.evaluate("""async () => {
            const b = document.querySelector('[data-testid=tts-toggle]');
            const msg = document.querySelector('[data-testid=tts-msg]');
            let state = null;
            if (b) { b.click(); await new Promise(r => setTimeout(r, 700)); state = window.__haebom.state.tts.state; }
            const supported = !!(window.speechSynthesis && window.SpeechSynthesisUtterance);
            return { supported, state, msg: msg ? msg.textContent : '', hidden: msg ? msg.hidden : null };
        }""")
        check("tts_toggle_works_or_guides", (tts["supported"] and tts["state"] in ("playing", "paused", "idle")) or (not tts["supported"] and len(tts["msg"]) > 0), tts)
        page.evaluate("() => window.__haebom.ttsStop()")

        # 오디오북 책 상세(트랙 목록 23 etc.)
        page.goto(BASE + "#/book/audio-wattles", wait_until="domcontentloaded")
        page.wait_for_selector("[data-testid='track-list']", timeout=10000)
        tw = page.evaluate("""() => ({ tracks: document.querySelectorAll('[data-testid=track-list] .track-item').length,
                                       open: document.querySelector('[data-testid=book-open-new]').getAttribute('href'),
                                       previews: document.querySelectorAll('[data-testid=pdf-previews] img').length })""")
        check("book_audio_wattles_23_tracks", tw["tracks"] == 23 and tw["open"] == "books/audio-wattles.pdf" and tw["previews"] == 2, tw)

        # ── 4) 영어 전환 ──
        page.evaluate("() => window.HaebomAudio && window.HaebomAudio.close()")
        page.goto(BASE + "#/", wait_until="domcontentloaded")
        page.wait_for_selector("[data-testid='hero-title']", timeout=10000)
        page.select_option("[data-testid='lang-select']", "en")
        page.wait_for_function("() => document.querySelector('[data-testid=hero-title]').textContent === 'Books Shared'", timeout=8000)
        page.wait_for_timeout(600)
        en = page.evaluate("""() => ({
            brand: document.querySelector('[data-testid=hero-title]').textContent,
            tagline: document.querySelector('[data-testid=hero-tagline]').textContent,
            slogan: document.querySelector('[data-testid=hero-slogan]').textContent,
            title: document.title, htmlLang: document.documentElement.lang,
            cards: document.querySelectorAll('#grid .card').length,
            firstCardTitle: document.querySelector('#grid .card .card__title').textContent.trim(),
            chip: document.querySelector('[data-testid=hero-chips] li').textContent.trim(),
            audioSec: document.querySelector('.audio-sec h2').textContent
        })""")
        check("lang_en_switch", en["brand"] == "Books Shared" and en["htmlLang"] == "en" and en["cards"] == 56 and "free" in en["chip"].lower(), en)
        page.screenshot(path=os.path.join(OUT, "v21_home_en.png"))
        # 원복
        page.select_option("[data-testid='lang-select']", "ko")
        page.wait_for_timeout(500)

        # 데스크톱 콘솔/페이지 에러
        check("desktop_console_errors_0", len(b1["console_errors"]) == 0, b1["console_errors"][:5])
        check("desktop_page_errors_0", len(b1["page_errors"]) == 0, b1["page_errors"][:5])
        check("desktop_failed_requests_0", len(b1["failed_requests"]) == 0, b1["failed_requests"][:5])
        ctx.close()

        # ── 5) 모바일 390×844 ──
        ctxm = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pm = ctxm.new_page()
        bm = {"console_errors": [], "page_errors": [], "failed_requests": []}
        attach_console(pm, bm)
        pm.add_init_script("try { sessionStorage.setItem('hb2.intro.seen', '1'); } catch(e) {}")
        pm.goto(BASE, wait_until="domcontentloaded")
        pm.wait_for_selector("[data-testid='hero-title']", timeout=10000)
        pm.wait_for_timeout(1200)
        mob = pm.evaluate("""() => {
            const bn = document.querySelector('.brand__name');
            const r = bn.getBoundingClientRect();
            const cs = getComputedStyle(bn);
            const ht = document.querySelector('[data-testid=hero-title]');
            const hr = ht.getBoundingClientRect();
            const hcs = getComputedStyle(ht);
            const chips = document.querySelectorAll('[data-testid=hero-chips] li').length;
            return { brandText: bn.textContent, brandW: r.width, brandH: r.height, brandWS: cs.whiteSpace, brandFS: cs.fontSize,
                     heroW: hr.width, heroH: hr.height, heroWS: hcs.whiteSpace, heroFS: hcs.fontSize,
                     sw: document.documentElement.scrollWidth, iw: window.innerWidth, chips,
                     cards: document.querySelectorAll('#grid .card').length,
                     gridCols: getComputedStyle(document.querySelector('#grid')).gridTemplateColumns.split(' ').length };
        }""")
        # 한 줄 유지: 높이가 글자 1줄 높이(<=40)이고 너비가 글자 폭 전체(>=90)
        check("mobile_header_brand_one_line", mob["brandWS"] == "nowrap" and mob["brandH"] <= 34 and mob["brandW"] >= 90, mob)
        check("mobile_hero_title_nowrap", mob["heroWS"] == "nowrap" and mob["heroH"] <= 64, mob)
        check("mobile_no_horizontal_overflow", mob["sw"] <= mob["iw"] + 1, {"sw": mob["sw"], "iw": mob["iw"]})
        check("mobile_cards_2col", mob["cards"] == 56 and mob["gridCols"] == 2, mob)
        check("mobile_chips_le3", mob["chips"] <= 3, mob["chips"])
        pm.screenshot(path=os.path.join(OUT, "v21_home_mobile_390x844.png"))
        # 모바일 오프닝 다시 보기 버튼 동작 + 태그라인 가독성
        pm.click("[data-testid='intro-replay']")
        pm.wait_for_selector("[data-testid='intro']", timeout=5000)
        pm.wait_for_timeout(2600)
        pm.screenshot(path=os.path.join(OUT, "v21_intro_mobile_390x844.png"))
        m_intro = pm.evaluate("() => { const t = document.querySelector('[data-testid=intro-tagline]'); const cs = getComputedStyle(t); return { fs: cs.fontSize, fw: cs.fontWeight, color: cs.color }; }")
        check("mobile_intro_tagline", int(m_intro["fw"]) >= 700, m_intro)
        pm.evaluate("() => window.HaebomIntro && window.HaebomIntro.dismiss(true)")
        pm.wait_for_timeout(300)
        check("mobile_console_errors_0", len(bm["console_errors"]) == 0, bm["console_errors"][:5])
        check("mobile_page_errors_0", len(bm["page_errors"]) == 0, bm["page_errors"][:5])
        ctxm.close()
        browser.close()

    # ── 6) 자산 HTTP 확인 (MP3 샘플 · PDF 샘플) ──
    import urllib.request
    cat = json.load(open("/workspace/work/v2.1/haebom-library/data/catalog.json"))
    audio_books = [b for b in cat["books"] if b.get("audio")]
    samples = [audio_books[0]["audio"]["base"] + audio_books[0]["audio"]["list"][0]["file"],
               audio_books[-1]["audio"]["base"] + audio_books[-1]["audio"]["list"][-1]["file"]]
    for u in samples:
        try:
            req = urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=30) as r:
                data = r.read(4096)
                check("mp3_http_200 " + u.split("/")[-1], r.status == 200 and len(data) > 1000, f"{r.status} {len(data)}B")
        except Exception as e:
            check("mp3_http_200 " + u.split("/")[-1], False, e)
    try:
        req = urllib.request.Request(BASE + "books/vol045-alice.pdf", headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=30) as r:
            head = r.read(1024)
            check("pdf_http_200 vol045-alice.pdf", r.status == 200 and head[:4] == b"%PDF", f"{r.status} {r.headers.get('content-type')}")
    except Exception as e:
        check("pdf_http_200 vol045-alice.pdf", False, e)

    npass = sum(1 for r in results if r["ok"]); nfail = len(results) - npass
    report = {"base": BASE, "passed": npass, "failed": nfail, "results": results}
    with open(os.path.join(OUT, "e2e_report.json"), "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=1)
    print(f"\n== E2E {npass}/{len(results)} PASS, {nfail} FAIL -> {os.path.join(OUT, 'e2e_report.json')}")
    sys.exit(1 if nfail else 0)

if __name__ == "__main__":
    main()
