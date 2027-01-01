#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""책을 나누다 v2.2 — Playwright E2E + 스크린샷.

사용: python3 tests/e2e.py [base_url|local] [screenshot_dir]
기본: https://wewinjps.github.io/haebom-library/ , /workspace/work/v2.2/screenshots
"""
import sys, os, json, time, re, subprocess, shutil, urllib.request
from playwright.sync_api import sync_playwright

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = sys.argv[1] if len(sys.argv) > 1 else "https://wewinjps.github.io/haebom-library/"
OUT = sys.argv[2] if len(sys.argv) > 2 else "/workspace/work/v2.2/screenshots"
os.makedirs(OUT, exist_ok=True)

_srv = None
if BASE == "local":
    _srv = subprocess.Popen([sys.executable, "-m", "http.server", "8792", "--bind", "127.0.0.1"],
                            cwd=REPO, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(0.8)
    BASE = "http://127.0.0.1:8792/"

_FORB = ["pa" + "yhip", "boo" + "th.pm", "ko" + "-fi", "gum" + "road", "lulu" + ".com", "xin" + "xii",
         "stu" + "via", "systeme" + ".io", "trinity" + "waves", "spa" + "aij", "ct" + "ee", "por" + "taly", "haebom" + "-books"]
FORBIDDEN = re.compile("|".join(re.escape(x) for x in _FORB), re.I)
OLDNAME = re.compile(r"해봄 명작|만화·소설방|만화소설방|꿀팁노트|웹툴마켓|머니아카이브랩|MoneyArchiveLab|55편|첫 1달")

results = []
def check(name, ok, detail=""):
    results.append({"name": name, "ok": bool(ok), "detail": str(detail)[:300]})
    print(("PASS " if ok else "FAIL ") + name + (" :: " + str(detail)[:220] if detail else ""), flush=True)

def attach_console(page, bucket):
    page.on("console", lambda m: bucket["console_errors"].append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: bucket["page_errors"].append(str(e)))
    def _rf(r):
        f = str(r.failure)
        if "ERR_ABORTED" in f:
            return
        bucket["failed_requests"].append(r.url + " :: " + f)
    page.on("requestfailed", _rf)

def main():
    live = BASE.startswith("http") and "127.0.0.1" not in BASE
    with sync_playwright() as p:
        browser = p.chromium.launch()

        # ══════════ 1) 모바일 390×844: 인트로 10초(8초 황금빛 캡처) → 홈 카드 → 리더 ══════════
        ctxm = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pm = ctxm.new_page()
        bm = {"console_errors": [], "page_errors": [], "failed_requests": []}
        attach_console(pm, bm)
        t_nav = time.time()
        pm.goto(BASE, wait_until="domcontentloaded")
        pm.wait_for_selector("[data-testid='intro']", timeout=15000)
        check("mobile_intro_visible_on_load", True)

        # 오프닝 텍스트/구성
        intro_meta = pm.evaluate("""() => {
            const b = document.querySelector('[data-testid=intro-brand]'), t = document.querySelector('[data-testid=intro-tagline]');
            const cs = t ? getComputedStyle(t) : null;
            return { brand: b && b.textContent, tagline: t && t.textContent,
                     skip: !!document.querySelector('[data-testid=intro-skip]'), bar: !!document.querySelector('[data-testid=intro-bar]'),
                     loading: document.querySelector('[data-testid=intro-loading]').textContent,
                     fw: cs && cs.fontWeight, color: cs && cs.color };
        }""")
        check("intro_brand_tagline", intro_meta["brand"] == "책을 나누다" and intro_meta["tagline"] == "모두의 도서관", intro_meta)
        check("intro_loading_label", "서재의 문을 여는 중" in intro_meta["loading"], intro_meta["loading"])
        check("intro_tagline_readable", int(intro_meta["fw"] or 400) >= 700 and "rgb(255, 246, 220)" in (intro_meta["color"] or ""), intro_meta)

        # 약 8.0초 황금빛 클라이맥스 시점 캡처
        t0 = time.time(); shot8 = False; p8 = 0
        while time.time() - t0 < 14:
            dbg = pm.evaluate("() => window.HaebomIntro && window.HaebomIntro.debug()")
            if dbg and dbg.get("state") == "playing" and 7800 <= dbg.get("ms", 0) <= 8400:
                pm.screenshot(path=os.path.join(OUT, "v22_intro_8s_goldburst.png"))
                shot8 = True; p8 = dbg
                break
            pm.wait_for_timeout(60)
        check("intro_goldburst_at_8s_captured", shot8, p8)
        if shot8:
            vis = pm.evaluate("""() => { const t = document.querySelector('[data-testid=intro-tagline]'); const cs = getComputedStyle(t);
                const r = t.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width/2, r.top + r.height/2);
                return { opacity: cs.opacity, text: t.textContent, visible: r.width > 0 && r.height > 0 }; }""")
            check("intro_8s_tagline_visible", vis["visible"] and vis["text"] == "모두의 도서관" and float(vis["opacity"]) > 0.9, vis)

        # 오프닝 종료 대기 + 실측 시간(data-start/end)
        pm.wait_for_function("() => window.HaebomIntro && window.HaebomIntro.debug().state === 'done'", timeout=15000)
        pm.wait_for_timeout(400)
        meas = pm.evaluate("() => { const e = document.getElementById('intro'); return { start: parseFloat(e.dataset.start), end: parseFloat(e.dataset.end), sy: window.scrollY }; }")
        dur = meas["end"] - meas["start"]
        check("intro_duration_measured_9800_10500", 9800 <= dur <= 10500, {"duration_ms": round(dur, 1), "raw": meas})
        check("intro_ends_at_scroll_top", meas["sy"] == 0, meas)

        # 홈(모바일) — 카드 버튼/문구
        pm.wait_for_selector("[data-testid='hero-title']", timeout=8000)
        pm.wait_for_timeout(700)
        home = pm.evaluate("""() => {
            const cards = [...document.querySelectorAll('#grid .card')];
            const first = cards[0];
            const read = first.querySelector('.card__act--read'), listen = first.querySelector('.card__act--listen');
            const rr = read.getBoundingClientRect(), lr = listen.getBoundingClientRect();
            const body = document.body.innerText;
            return { cards: cards.length, readText: read.textContent.trim(), listenText: listen.textContent.trim(),
                     readH: rr.height, listenH: lr.height, readW: rr.width,
                     cardActs: first.querySelectorAll('.card__acts > *').length,
                     pdfTextCount: (body.match(/PDF/g) || []).length,
                     saveCount: (body.match(/저장/g) || []).length,
                     hasSaveBtn: !!first.querySelector('[download]'),
                     sw: document.documentElement.scrollWidth, iw: window.innerWidth,
                     cols: getComputedStyle(document.querySelector('#grid')).gridTemplateColumns.split(' ').length,
                     audioRead: document.querySelectorAll('.audio-card [data-read-open]').length,
                     listenBtns: document.querySelectorAll('[data-listen-open]').length };
        }""")
        check("home_56_cards", home["cards"] == 56, home)
        check("card_read_only_big_button", home["readText"] == "📖 읽기 전용" and home["listenText"] == "🎧 듣기 전용" and home["cardActs"] == 2 and home["readH"] > home["listenH"], home)
        check("card_no_pdf_save", home["pdfTextCount"] == 0 and home["saveCount"] == 0 and not home["hasSaveBtn"], home)
        check("home_mobile_no_overflow_2col", home["sw"] <= home["iw"] + 1 and home["cols"] == 2, home)
        check("home_listen_buttons_56", home["listenBtns"] == 56, home["listenBtns"])

        # 홈 카드가 보이도록 스크롤 후 모바일 카드 스크린샷 (오디오 카드 7선 포함)
        pm.evaluate("() => { const g = document.querySelector('#grid'); const y = g.getBoundingClientRect().top + window.scrollY - 64; window.scrollTo({top: y, behavior: 'instant'}); }")
        pm.wait_for_timeout(900)
        pm.screenshot(path=os.path.join(OUT, "v22_home_mobile_cards.png"))
        pm.evaluate("() => window.scrollTo(0, 0)")
        pm.wait_for_timeout(200)

        # ── 리더: 카드 '읽기 전용' 클릭 → 풀스크린 1장씩 ──
        pm.click("[data-testid='card-read-vol001-o-henry']")
        pm.wait_for_selector("#haebom-reader.is-open", timeout=8000)
        pm.wait_for_function("() => window.HaebomReader.debug().blocks > 100", timeout=12000)
        pm.wait_for_timeout(700)
        rd1 = pm.evaluate("""() => {
            const dbg = window.HaebomReader.debug();
            const rr = document.querySelector('#haebom-reader').getBoundingClientRect();
            const fl = document.querySelector('[data-testid=reader-flow]');
            const fs = parseFloat(getComputedStyle(fl).fontSize);
            const wm = document.querySelector('[data-testid=reader-watermark]');
            const clip = document.querySelector('[data-testid=reader-clip]');
            return { dbg, fixed: getComputedStyle(document.querySelector('#haebom-reader')).position,
                     fullH: Math.round(rr.height), winH: window.innerHeight, fs,
                     label: document.querySelector('[data-testid=reader-page]').textContent,
                     wmSpans: wm.querySelectorAll('span').length, wmOpacity: getComputedStyle(wm.querySelector('span')).opacity,
                     sliderMax: document.querySelector('[data-testid=reader-slider]').max,
                     flowTransform: fl.style.transform, clipW: clip.getBoundingClientRect().width,
                     userSelect: getComputedStyle(fl).webkitUserSelect || getComputedStyle(fl).userSelect };
        }""")
        check("reader_fullscreen_fixed", rd1["fixed"] == "fixed" and abs(rd1["fullH"] - rd1["winH"]) <= 2, rd1)
        check("reader_mobile_font_19px", rd1["fs"] == 19, rd1["fs"])
        check("reader_page_label_1_of_N", rd1["label"].startswith("1 / ") and rd1["label"].endswith("쪽") and rd1["dbg"]["pages"] > 50, rd1["label"])
        check("reader_watermark_present", rd1["wmSpans"] > 4 and float(rd1["wmOpacity"]) < 0.1, rd1)
        check("reader_user_select_none", rd1["userSelect"] == "none", rd1["userSelect"])
        pm.screenshot(path=os.path.join(OUT, "v22_reader_page1_mobile.png"))

        # 다음 장 넘기기 → "2 / N쪽" + transform 이동
        pm.click("[data-testid='reader-next']")
        pm.wait_for_timeout(550)
        rd2 = pm.evaluate("""() => ({ dbg: window.HaebomReader.debug(), label: document.querySelector('[data-testid=reader-page]').textContent,
                                         tr: document.querySelector('[data-testid=reader-flow]').style.transform,
                                         slider: document.querySelector('[data-testid=reader-slider]').value })""")
        check("reader_next_page_2_of_N", rd2["label"].startswith("2 / ") and rd2["dbg"]["page"] == 1 and rd2["slider"] == "1", rd2)
        check("reader_page_translated", "translateX(-" in (rd2["tr"] or "") and rd2["tr"] != rd1["flowTransform"], rd2["tr"])
        pm.screenshot(path=os.path.join(OUT, "v22_reader_page2_mobile.png"))

        # 키보드 → 다음 장 / 이전 장
        pm.keyboard.press("ArrowRight"); pm.wait_for_timeout(400)
        rd3 = pm.evaluate("() => window.HaebomReader.debug().page")
        pm.keyboard.press("ArrowLeft"); pm.wait_for_timeout(400)
        rd4 = pm.evaluate("() => window.HaebomReader.debug().page")
        check("reader_keyboard_arrows", rd3 == 2 and rd4 == 1, {"right": rd3, "left": rd4})

        # 글자 크기 A+ / A- , 테마 전환, 목차 시트
        pm.click("[data-testid='reader-font-up']"); pm.wait_for_timeout(500)
        fs_up = pm.evaluate("() => window.HaebomReader.debug().fontSize")
        pm.click("[data-testid='reader-font-down']"); pm.wait_for_timeout(500)
        fs_dn = pm.evaluate("() => window.HaebomReader.debug().fontSize")
        check("reader_font_size_step", fs_up == 20 and fs_dn == 19, {"up": fs_up, "down": fs_dn})
        th0 = pm.evaluate("() => document.querySelector('#haebom-reader').dataset.theme")
        pm.click("[data-testid='reader-theme']"); pm.wait_for_timeout(200)
        th1 = pm.evaluate("() => document.querySelector('#haebom-reader').dataset.theme")
        pm.click("[data-testid='reader-theme']"); pm.wait_for_timeout(200)
        th2 = pm.evaluate("() => document.querySelector('#haebom-reader').dataset.theme")
        pm.click("[data-testid='reader-theme']"); pm.wait_for_timeout(200)
        th3 = pm.evaluate("() => document.querySelector('#haebom-reader').dataset.theme")
        check("reader_theme_cycle", [th0, th1, th2, th3] == ["paper", "dark", "white", "paper"], [th0, th1, th2, th3])
        pm.click("[data-testid='reader-toc']"); pm.wait_for_timeout(300)
        toc_open = pm.evaluate("() => ({ open: document.querySelector('[data-testid=reader-toc-sheet]').classList.contains('is-open'), n: document.querySelectorAll('[data-testid=reader-toc-list] button').length })")
        check("reader_toc_sheet", toc_open["open"] and toc_open["n"] >= 10, toc_open)
        pm.click("[data-testid='reader-toc-close']"); pm.wait_for_timeout(200)

        # 리더 TTS 버튼(지원 시 ttsOn, 미지원 시 안내 토스트)
        pm.click("[data-testid='reader-tts']"); pm.wait_for_timeout(500)
        tts = pm.evaluate("""() => { const d = window.HaebomReader.debug();
            return { ttsOn: d.ttsOn, tries: d.ttsTries, supported: !!(window.speechSynthesis && window.SpeechSynthesisUtterance),
                     toast: (document.getElementById('guard-toast') || {}).textContent || '' }; }""")
        check("reader_tts_works_or_guides", (tts["supported"] and (tts["ttsOn"] or tts["tries"] > 0)) or ((not tts["supported"]) and len(tts["toast"]) > 0), tts)
        pm.evaluate("() => { if (window.speechSynthesis) window.speechSynthesis.cancel(); }")

        # 보호 기능: 우클릭·복사·Ctrl+S·인쇄·가림막
        prot = pm.evaluate("""() => {
            const cm = new MouseEvent('contextmenu', {bubbles:true, cancelable:true});
            document.body.dispatchEvent(cm);
            const cp = new ClipboardEvent('copy', {bubbles:true, cancelable:true});
            document.body.dispatchEvent(cp);
            const ss = new Event('selectstart', {bubbles:true, cancelable:true});
            document.body.dispatchEvent(ss);
            return { contextmenu: cm.defaultPrevented, copy: cp.defaultPrevented, selectstart: ss.defaultPrevented };
        }""")
        check("guard_contextmenu_copy_select_blocked", prot["contextmenu"] and prot["copy"] and prot["selectstart"], prot)
        pm.keyboard.press("Control+s"); pm.wait_for_timeout(250)
        toast = pm.evaluate("() => ({ text: document.getElementById('guard-toast').textContent, on: document.getElementById('guard-toast').classList.contains('is-on') })")
        check("guard_ctrl_s_blocked_with_toast", toast["on"] and "제한" in toast["text"], toast)
        pm.evaluate("() => window.dispatchEvent(new Event('blur'))"); pm.wait_for_timeout(120)
        veil1 = pm.evaluate("() => ({ cls: document.body.classList.contains('guard-veiled'), vis: getComputedStyle(document.getElementById('guard-veil')).display })")
        pm.evaluate("() => window.dispatchEvent(new Event('focus'))"); pm.wait_for_timeout(120)
        veil0 = pm.evaluate("() => ({ cls: document.body.classList.contains('guard-veiled'), vis: getComputedStyle(document.getElementById('guard-veil')).display })")
        check("guard_privacy_veil_on_blur_and_focus", veil1["cls"] and veil1["vis"] != "none" and (not veil0["cls"]) and veil0["vis"] == "none", {"blur": veil1, "focus": veil0})
        pm.emulate_media(media="print"); pm.wait_for_timeout(150)
        pr = pm.evaluate("""() => ({ topbar: getComputedStyle(document.querySelector('.topbar')).display,
                                       after: getComputedStyle(document.body, '::after').content })""")
        pm.emulate_media(media="screen")
        check("guard_print_blocked", pr["topbar"] == "none" and "무단 인쇄" in (pr["after"] or ""), pr)

        # 리더 닫기(← 닫기)
        pm.click("[data-testid='reader-close']"); pm.wait_for_timeout(300)
        closed = pm.evaluate("() => ({ open: window.HaebomReader.debug().open, cls: document.querySelector('#haebom-reader').classList.contains('is-open') })")
        check("reader_close_button", not closed["open"] and not closed["cls"], closed)

        # ── 재접속(새로고침) 시 10초 오프닝이 다시 뜨는지 + 시간 실측 ──
        pm.reload(wait_until="domcontentloaded")
        pm.wait_for_selector("[data-testid='intro']", timeout=15000)
        again = pm.evaluate("() => { const d = window.HaebomIntro.debug(); return { state: d.state, active: d.active, ms: d.ms }; }")
        check("intro_replays_on_reload", again["active"] and again["state"] == "playing", again)
        pm.wait_for_function("() => window.HaebomIntro.debug().state === 'done'", timeout=15000)
        pm.wait_for_timeout(300)
        meas2 = pm.evaluate("() => { const e = document.getElementById('intro'); return { start: parseFloat(e.dataset.start), end: parseFloat(e.dataset.end) }; }")
        dur2 = meas2["end"] - meas2["start"]
        check("intro_reload_duration_9800_10500", 9800 <= dur2 <= 10500, {"duration_ms": round(dur2, 1)})
        check("mobile_console_errors_0", len(bm["console_errors"]) == 0, bm["console_errors"][:5])
        check("mobile_page_errors_0", len(bm["page_errors"]) == 0, bm["page_errors"][:5])
        check("mobile_failed_requests_0", len(bm["failed_requests"]) == 0, bm["failed_requests"][:5])
        ctxm.close()

        # ══════════ 2) 데스크톱 1280×800: 책 상세 · 리더 · 오디오북 · 영어 전환 ══════════
        ctx = browser.new_context(viewport={"width": 1280, "height": 800})
        page = ctx.new_page()
        b1 = {"console_errors": [], "page_errors": [], "failed_requests": []}
        attach_console(page, b1)
        page.goto(BASE, wait_until="domcontentloaded")
        page.wait_for_selector("[data-testid='intro']", timeout=15000)
        # 건너뛰기 × 클릭 → 즉시 홈
        page.wait_for_timeout(700)
        page.click("[data-testid='intro-skip']")
        page.wait_for_selector("[data-testid='hero-title']", timeout=8000)
        page.wait_for_timeout(500)
        skipped = page.evaluate("() => ({ state: window.HaebomIntro.debug().state, hidden: document.getElementById('intro').hidden })")
        check("intro_skip_goes_home", skipped["hidden"], skipped)

        # OG·메타 (DOM + index.html 원문)
        meta = page.evaluate("""() => {
            const g = s => { const m = document.querySelector(s); return m ? m.getAttribute('content') : null; };
            return { ogTitle: g('meta[property="og:title"]'), ogDesc: g('meta[property="og:description"]'), ogSite: g('meta[property="og:site_name"]'),
                     ogImg: g('meta[property="og:image"]'), ogW: g('meta[property="og:image:width"]'), ogH: g('meta[property="og:image:height"]'),
                     twCard: g('meta[name="twitter:card"]'), twTitle: g('meta[name="twitter:title"]'), twDesc: g('meta[name="twitter:description"]'), twImg: g('meta[name="twitter:image"]'),
                     title: document.title, desc: g('meta[name="description"]') };
        }""")
        check("og_new_image_twitter_meta", "og-books-shared-v22.jpg?v=22" in (meta["ogImg"] or "") and meta["ogImg"] == meta["twImg"] and meta["twCard"] == "summary_large_image" and meta["ogW"] == "1200" and meta["ogH"] == "630", meta)
        check("og_title_new_brand", "책을 나누다" in meta["ogTitle"] and "모두의 도서관" in meta["ogTitle"] and meta["ogSite"] == "책을 나누다", meta["ogTitle"])
        check("og_meta_no_oldname_no_pdf", not OLDNAME.search(json.dumps(meta, ensure_ascii=False)) and "PDF" not in json.dumps(meta, ensure_ascii=False), meta)

        # 정적 index.html 원문 그대로 확인
        with urllib.request.urlopen(BASE, timeout=30) as r:
            raw_html = r.read().decode("utf-8", "ignore")
        check("live_html_og_new_image", "og-books-shared-v22.jpg?v=22" in raw_html and "twitter:image" in raw_html and "twitter:title" in raw_html)
        check("live_html_no_oldname_no_pdf", (not OLDNAME.search(raw_html)) and ("PDF" not in raw_html) and ("해봄 명작" not in raw_html))

        # 새 OG 배너 이미지 자체 확인 + 크기
        og_url = meta["ogImg"] if live else (BASE + "assets/og-books-shared-v22.jpg?v=22")
        try:
            req = urllib.request.Request(og_url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=30) as r:
                og_bytes = r.read()
                og_status = r.status
            with open(os.path.join(OUT, "v22_og_banner.jpg"), "wb") as f:
                f.write(og_bytes)
            check("og_image_http200_under_300kb", og_status == 200 and 20000 < len(og_bytes) < 300 * 1024, {"status": og_status, "kb": len(og_bytes) // 1024})
        except Exception as e:
            check("og_image_http200_under_300kb", False, e)

        # 데스크톱 홈: 외부 링크 0, 가로 오버플로우 0, 이미지 로드
        links = page.evaluate("() => [...document.querySelectorAll('a[href]')].map(a => a.getAttribute('href'))")
        ext = [h for h in links if h and (h.startswith("http://") or h.startswith("https://") or h.startswith("//"))]
        pdf_links = [h for h in links if h and ".pdf" in h.lower()]
        check("no_external_links", len(ext) == 0, ext[:5])
        check("no_pdf_links_in_dom", len(pdf_links) == 0, pdf_links[:5])
        ov = page.evaluate("() => ({sw: document.documentElement.scrollWidth, iw: window.innerWidth})")
        check("no_horizontal_overflow_desktop", ov["sw"] <= ov["iw"] + 1, ov)

        # 데스크톱 리더 스크린샷
        page.click("[data-testid='card-read-vol001-o-henry']")
        page.wait_for_selector("#haebom-reader.is-open", timeout=8000)
        page.wait_for_function("() => window.HaebomReader.debug().blocks > 100", timeout=12000)
        page.wait_for_timeout(800)
        dr = page.evaluate("() => ({ dbg: window.HaebomReader.debug(), fs: parseFloat(getComputedStyle(document.querySelector('[data-testid=reader-flow]')).fontSize), label: document.querySelector('[data-testid=reader-page]').textContent })")
        check("reader_desktop_font_and_width", dr["dbg"]["pageW"] == 680 and dr["fs"] == 20, dr)
        page.screenshot(path=os.path.join(OUT, "v22_reader_desktop.png"))
        page.click("[data-testid='reader-close']"); page.wait_for_timeout(300)

        # 책 상세 화면: 버튼 2개만 + 안내 1줄 + PDF 0건
        page.goto(BASE + "#/book/vol001-o-henry", wait_until="domcontentloaded")
        page.wait_for_selector("[data-testid='book']", timeout=10000)
        page.wait_for_timeout(900)
        det = page.evaluate("""() => {
            const acts = [...document.querySelectorAll('.book__actions button, .book__actions a')].map(x => x.textContent.trim());
            const body = document.body.innerText;
            return { acts, note: (document.querySelector('[data-testid=book-keep-note]') || {}).textContent || '',
                     hasPdfview: !!document.querySelector('#pdfview, [data-testid=pdf-previews]'),
                     pdfCount: (body.match(/PDF/g) || []).length, pdfLinks: document.querySelectorAll('a[href$=".pdf"]').length,
                     readSize: getComputedStyle(document.querySelector('[data-testid=book-read]')).fontSize,
                     title: document.querySelector('[data-testid=book-title]').textContent };
        }""")
        check("detail_only_two_buttons", det["acts"] == ["📖 읽기 전용", "🎧 듣기 전용"], det["acts"])
        check("detail_keep_note_once", det["note"] == "평생소장 파일 구매 기능은 추후 오픈 예정입니다.", det["note"])
        check("detail_pdf_removed", (not det["hasPdfview"]) and det["pdfCount"] == 0 and det["pdfLinks"] == 0, det)
        check("detail_title_ok", det["title"] == "오 헨리 베스트 단편선", det["title"])

        # 상세의 듣기 전용(비오디오) → 리더 TTS 모드로 열림
        page.click("[data-testid='book-listen']")
        page.wait_for_selector("#haebom-reader.is-open", timeout=8000)
        page.wait_for_function("() => window.HaebomReader.debug().blocks > 100", timeout=10000)
        page.wait_for_timeout(700)
        lt = page.evaluate("() => ({ ttsOn: window.HaebomReader.debug().ttsOn, btn: document.querySelector('[data-testid=reader-tts]').textContent })")
        check("detail_listen_opens_reader_tts", lt["ttsOn"] or "듣기" in lt["btn"] or "정지" in lt["btn"], lt)
        page.evaluate("() => { if (window.speechSynthesis) window.speechSynthesis.cancel(); window.HaebomReader.close(); }")
        page.wait_for_timeout(250)

        # 오디오북 책 상세 → 듣기 전용 = MP3 플레이어
        page.goto(BASE + "#/book/audio-allen", wait_until="domcontentloaded")
        page.wait_for_selector("[data-testid='book']", timeout=10000)
        page.wait_for_timeout(500)
        page.click("[data-testid='book-listen']")
        page.wait_for_selector("[data-testid='abp'].is-open", timeout=10000)
        check("audio_listen_opens_mp3_player", True)
        page.evaluate("() => { window.HaebomAudio.pause(); window.HaebomAudio.close(); }")

        # 영어 전환 시 카드 버튼도 영문(Read only / Listen only)
        page.goto(BASE + "#/", wait_until="domcontentloaded")
        page.wait_for_selector("[data-testid='hero-title']", timeout=10000)
        page.wait_for_timeout(400)
        if page.evaluate("() => !!(window.HaebomIntro && window.HaebomIntro.isActive())"):
            page.click("[data-testid='intro-skip']")
            page.wait_for_timeout(500)
        page.select_option("[data-testid='lang-select']", "en")
        page.wait_for_function("() => document.querySelector('[data-testid=hero-title]').textContent === 'Books Shared'", timeout=8000)
        page.wait_for_timeout(500)
        en = page.evaluate("""() => ({ brand: document.querySelector('[data-testid=hero-title]').textContent,
            read: document.querySelector('.card__act--read').textContent.trim(), listen: document.querySelector('.card__act--listen').textContent.trim(),
            cards: document.querySelectorAll('#grid .card').length, htmlLang: document.documentElement.lang })""")
        check("lang_en_switch", en["brand"] == "Books Shared" and en["cards"] == 56 and en["htmlLang"] == "en" and en["read"] == "📖 Read only" and en["listen"] == "🎧 Listen only", en)
        page.select_option("[data-testid='lang-select']", "ko"); page.wait_for_timeout(400)

        check("desktop_console_errors_0", len(b1["console_errors"]) == 0, b1["console_errors"][:5])
        check("desktop_page_errors_0", len(b1["page_errors"]) == 0, b1["page_errors"][:5])
        check("desktop_failed_requests_0", len(b1["failed_requests"]) == 0, b1["failed_requests"][:5])
        ctx.close()
        browser.close()

    # ══════════ 3) 저장소·라이브 자산 확인 ══════════
    cat = json.load(open(os.path.join(REPO, "data/catalog.json"), encoding="utf-8"))
    check("catalog_no_pdf_preview_fields", all(("pdf" not in b and "preview" not in b) for b in cat["books"]), sum(1 for b in cat["books"] if "pdf" in b))
    check("catalog_56_reader_files", sum(1 for b in cat["books"] if b.get("reader")) == 56)
    # 공개 저장소(로컬 체크아웃 기준)에 .pdf 0건
    pdf_files = []
    for root, dirs, files in os.walk(REPO):
        if ".git" in root.split(os.sep):
            continue
        for fn in files:
            if fn.lower().endswith(".pdf"):
                pdf_files.append(os.path.join(root, fn))
    check("repo_no_pdf_files", len(pdf_files) == 0, pdf_files[:5])
    # 원격 PDF URL은 404
    for u in [BASE + "books/vol001-o-henry.pdf", BASE + "assets/previews/vol001-o-henry-1.webp"]:
        try:
            req = urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=20) as r:
                code = r.status
        except Exception as e:
            code = getattr(e, "code", 404)
        check("pdf_preview_url_gone " + u.split("/")[-1], code == 404, code)
    # 본문 텍스트 56권 검수(빈 책 0 · 구 브랜드 0)
    rb = sorted(os.listdir(os.path.join(REPO, "data/reader-ko")))
    minc = None; bad = []
    for fn in rb:
        d = json.load(open(os.path.join(REPO, "data/reader-ko", fn), encoding="utf-8"))
        txt = " ".join(t for _, t in d["blocks"])
        if OLDNAME.search(txt) or "$0.00" in txt or d["chars"] < 20000:
            bad.append((fn, d["chars"], OLDNAME.findall(txt)[:2]))
        minc = d["chars"] if minc is None else min(minc, d["chars"])
    check("reader_text_56_books_valid", len(rb) == 56 and not bad, {"files": len(rb), "min_chars": minc, "bad": bad[:3]})
    # OG 이미지 실파일 확인(로컬)
    og_local = os.path.join(REPO, "assets/og-books-shared-v22.jpg")
    check("og_banner_file_local_ok", os.path.exists(og_local) and 20000 < os.path.getsize(og_local) < 300 * 1024, os.path.getsize(og_local) if os.path.exists(og_local) else None)

    if _srv:
        _srv.terminate()

    npass = sum(1 for r in results if r["ok"]); nfail = len(results) - npass
    report = {"base": BASE, "passed": npass, "failed": nfail, "results": results}
    with open(os.path.join(OUT, "e2e_report.json"), "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=1)
    print(f"\n== E2E {npass}/{len(results)} PASS, {nfail} FAIL -> {os.path.join(OUT, 'e2e_report.json')}")
    sys.exit(1 if nfail else 0)

if __name__ == "__main__":
    main()
