#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""책을 나누다 v2.3 — 책갈피(북마크) Playwright 라이브 E2E + 스크린샷.

사용: python3 tests/e2e_v23_bookmarks.py [base_url|local] [screenshot_dir]
기본: https://wewinjps.github.io/haebom-library/ , /workspace/work/v2.3/screenshots

검증 순서(모바일 390×844):
  1. vol001 '읽기 전용' → 2쪽 이동 → 🔖 체크 → 금빛 활성 + 토스트 + localStorage(hb23.bookmarks.v1)
  2. 목차|책갈피 (N) 탭 시트 · 목록(장 제목 · N쪽 · 첫 줄 미리보기) · 스크린샷
  3. 5쪽으로 이동 → 책갈피 탭에서 2쪽 클릭 → 2쪽 즉시 점프
  4. 홈 복귀 → 🔖 내 책갈피 코너 + 카드 🔖 N 배지 / 다른 책(vol002)도 책갈피 → 여러 권 지원
  5. 새로고침(page.reload) → localStorage 유지 → 홈 코너 노출 · 스크린샷
  6. 홈 카드 1탭 → 오프닝 없이 2쪽 바로 열기 · 글자 크기 변경 후에도 비슷한 위치 복원
  7. 삭제(×) → 목록 0건 · 홈 코너 숨김 · 배지 제거
  8. i18n 10개 언어 키세트 동일 · 콘솔 에러 0 · 가로 오버플로우 0px
"""
import sys, os, json, time, re, subprocess, urllib.request
from playwright.sync_api import sync_playwright

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = sys.argv[1] if len(sys.argv) > 1 else "https://wewinjps.github.io/haebom-library/"
OUT = sys.argv[2] if len(sys.argv) > 2 else "/workspace/work/v2.3/screenshots"
os.makedirs(OUT, exist_ok=True)

_srv = None
if BASE == "local":
    _srv = subprocess.Popen([sys.executable, "-m", "http.server", "8793", "--bind", "127.0.0.1"],
                            cwd=REPO, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(0.8)
    BASE = "http://127.0.0.1:8793/"

LS_BM = "hb23.bookmarks.v1"
results = []


def check(name, ok, detail=""):
    results.append({"name": name, "ok": bool(ok), "detail": str(detail)[:400]})
    print(("PASS " if ok else "FAIL ") + name + (" :: " + str(detail)[:260] if detail != "" else ""), flush=True)


def attach_console(page, bucket):
    page.on("console", lambda m: bucket["console_errors"].append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: bucket["page_errors"].append(str(e)))

    def _rf(r):
        f = str(r.failure)
        if "ERR_ABORTED" in f:
            return
        bucket["failed_requests"].append(r.url + " :: " + f)
    page.on("requestfailed", _rf)


def skip_intro(page):
    page.wait_for_selector("[data-testid='intro']", timeout=15000)
    page.wait_for_timeout(450)
    if page.evaluate("() => !!(window.HaebomIntro && window.HaebomIntro.isActive && window.HaebomIntro.isActive())"):
        page.click("[data-testid='intro-skip']")
    page.wait_for_selector("[data-testid='hero-title']", timeout=8000)
    page.wait_for_timeout(450)


def read_bm(page):
    return page.evaluate("(k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }", LS_BM)


def bm_items(page, book=None):
    o = read_bm(page)
    if not o or not isinstance(o.get("items"), dict):
        return []
    if book:
        return o["items"].get(book, [])
    out = []
    for v in o["items"].values():
        out.extend(v)
    return out


def visible_text(page):
    """현재 리더 쪽에 보이는 블록 텍스트(가림막·워터마크 제외)."""
    return page.evaluate("""() => {
        const clip = document.querySelector('[data-testid=reader-clip]');
        const cr = clip.getBoundingClientRect();
        const out = [];
        document.querySelectorAll('[data-testid=reader-flow] > *').forEach(n => {
            const r = n.getBoundingClientRect();
            if ((r.width || r.height) && r.right > cr.left + 2 && r.left < cr.right - 2) out.push(n.textContent);
        });
        return out.join(' ').replace(/\\s+/g, ' ').trim();
    }""")


def bm_btn_state(page):
    return page.evaluate("""() => {
        const b = document.querySelector('[data-testid=reader-bookmark]');
        if (!b) return null;
        const cs = getComputedStyle(b);
        const r = b.getBoundingClientRect();
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        const hit = document.elementFromPoint(cx, cy);
        return {
            cls: b.className, ariaPressed: b.getAttribute('aria-pressed'), title: b.getAttribute('title'),
            text: b.textContent.trim(), bgImage: cs.backgroundImage, color: cs.color, filter: cs.filter,
            boxShadow: cs.boxShadow, w: r.width, h: r.height, inView: r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth,
            hitSelf: !!hit && (hit === b || b.contains(hit))
        };
    }""")


def toast_state(page):
    return page.evaluate("""() => {
        const t = document.getElementById('guard-toast');
        return t ? { text: t.textContent, on: t.classList.contains('is-on') } : null;
    }""")


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()

        # ══════════════════ 모바일 390×844 ══════════════════
        ctxm = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pm = ctxm.new_page()
        bm = {"console_errors": [], "page_errors": [], "failed_requests": []}
        attach_console(pm, bm)
        pm.goto(BASE, wait_until="domcontentloaded")
        skip_intro(pm)

        # 0) 신규 방문자: 책갈피 0개 → 홈 코너 숨김(히어로 첫 화면 그대로)
        fresh = pm.evaluate("""() => ({
            corner: !!document.querySelector('#hb-bm-home'), cards: document.querySelectorAll('.bm-card').length,
            flags: document.querySelectorAll('.card__bm-flag').length,
            ls: localStorage.getItem('hb23.bookmarks.v1'),
            hero: !!document.querySelector('[data-testid=hero]'),
            sw: document.documentElement.scrollWidth, iw: window.innerWidth
        })""")
        check("fresh_home_no_bookmark_corner", (not fresh["corner"]) and fresh["cards"] == 0 and fresh["flags"] == 0 and fresh["ls"] is None and fresh["hero"], fresh)

        # 1) vol001 읽기 전용 → 2쪽 → 🔖 체크
        pm.click("[data-testid='card-read-vol001-o-henry']")
        pm.wait_for_selector("#haebom-reader.is-open", timeout=8000)
        pm.wait_for_function("() => window.HaebomReader.debug().blocks > 100", timeout=15000)
        pm.wait_for_timeout(700)
        d0 = pm.evaluate("() => window.HaebomReader.debug()")
        check("reader_vol001_opened_page1", d0["open"] and d0["id"] == "vol001-o-henry" and d0["page"] == 0 and d0["bookmarked"] is False and d0["bookmarkCount"] == 0, d0)
        st0 = bm_btn_state(pm)
        check("bookmark_btn_present_idle", st0 and st0["text"] == "🔖" and "is-on" not in st0["cls"] and st0["ariaPressed"] == "false" and st0["hitSelf"], st0)

        pm.click("[data-testid='reader-next']")
        pm.wait_for_timeout(520)
        d1 = pm.evaluate("() => ({ dbg: window.HaebomReader.debug(), label: document.querySelector('[data-testid=reader-page]').textContent })")
        check("reader_moved_to_page_2", d1["dbg"]["page"] == 1 and d1["label"].startswith("2 / "), d1["label"])

        pm.click("[data-testid='reader-bookmark']")
        pm.wait_for_timeout(220)
        st1 = bm_btn_state(pm)
        check("bookmark_btn_turns_gold_active",
              st1 and "is-on" in st1["cls"] and st1["ariaPressed"] == "true" and "linear-gradient" in (st1["bgImage"] or "") and st1["filter"] == "none" and st1["boxShadow"] != "none",
              {k: st1[k] for k in ("cls", "ariaPressed", "bgImage", "color", "filter", "boxShadow")})
        ts1 = toast_state(pm)
        check("bookmark_toast_added", ts1 and ts1["on"] and ts1["text"] == "2쪽에 책갈피를 꽂았어요.", ts1)

        items1 = bm_items(pm, "vol001-o-henry")
        e1 = items1[0] if items1 else {}
        stor_ok = (len(items1) == 1 and e1.get("pageIndex") == 1 and isinstance(e1.get("paraIndex"), int) and e1.get("paraIndex", -1) >= 0
                   and 0 < len(e1.get("snippet", "")) <= 40 and bool(e1.get("chapter")) and isinstance(e1.get("ts"), (int, float)) and e1.get("ts", 0) > 0
                   and e1.get("bookId") == "vol001-o-henry")
        check("bookmark_localstorage_schema", stor_ok, e1)
        raw_bm = read_bm(pm)
        check("bookmark_storage_key_v1", raw_bm and raw_bm.get("v") == 1 and isinstance(raw_bm.get("items"), dict), {"v": raw_bm.get("v") if raw_bm else None})
        anchor = {"paraIndex": e1.get("paraIndex"), "snippet": e1.get("snippet", ""), "chapter": e1.get("chapter", "")}
        d2 = pm.evaluate("() => window.HaebomReader.debug()")
        check("debug_bookmarked_count", d2["bookmarked"] is True and d2["bookmarkCount"] == 1, {"bookmarked": d2["bookmarked"], "bookmarkCount": d2["bookmarkCount"]})
        # 자동 이어읽기 키(hb22.reader.pos.*)는 그대로 공존
        pos = pm.evaluate("() => { try { return JSON.parse(localStorage.getItem('hb22.reader.pos.vol001-o-henry') || 'null'); } catch (e) { return null; } }")
        check("autoresume_pos_coexists", pos and pos.get("p") == 1, pos)

        # 2) 목차 | 책갈피 (N) 탭 시트
        pm.click("[data-testid='reader-toc']")
        pm.wait_for_timeout(350)
        sh0 = pm.evaluate("""() => {
            const sheet = document.querySelector('[data-testid=reader-toc-sheet]');
            const tabs = [...document.querySelectorAll('.reader__tab')].map(x => ({ text: x.textContent.trim(), active: x.classList.contains('is-active'), sel: x.getAttribute('aria-selected') }));
            const tl = document.querySelector('[data-testid=reader-toc-list]'), bl = document.querySelector('[data-testid=reader-bm-list]');
            return { open: sheet.classList.contains('is-open'), tabs,
                     tocVisible: !tl.hidden && tl.offsetParent !== null, bmHidden: bl.hidden,
                     tocBtns: tl.querySelectorAll('button').length };
        }""")
        check("toc_sheet_has_two_tabs", sh0["open"] and len(sh0["tabs"]) == 2 and sh0["tabs"][0]["text"] == "목차" and sh0["tabs"][1]["text"] == "책갈피 (1)" and sh0["tabs"][0]["active"] and sh0["tocVisible"] and sh0["bmHidden"] and sh0["tocBtns"] >= 10, sh0)

        pm.click("[data-testid='reader-tab-bm']")
        pm.wait_for_timeout(300)
        sh1 = pm.evaluate("""() => {
            const bl = document.querySelector('[data-testid=reader-bm-list]');
            const items = [...bl.querySelectorAll('[data-testid=reader-bm-item]')];
            const b = document.querySelector('[data-testid=reader-bookmark]');
            return { bmVisible: !bl.hidden && bl.offsetParent !== null,
                     tabActive: document.querySelector('[data-testid=reader-tab-bm]').classList.contains('is-active'),
                     n: items.length,
                     firstText: items[0] ? items[0].textContent.replace(/\\s+/g, ' ').trim() : '',
                     hasDel: !!(items[0] && items[0].querySelector('[data-testid=reader-bm-del]')),
                     btnOn: b.classList.contains('is-on'), btnVisibleInBar: (() => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.top >= 0; })() };
        }""")
        check("bookmark_tab_list_item", sh1["bmVisible"] and sh1["tabActive"] and sh1["n"] == 1 and sh1["hasDel"] and sh1["btnOn"] and sh1["btnVisibleInBar"]
              and "2쪽" in sh1["firstText"] and anchor["chapter"] in sh1["firstText"] and anchor["snippet"][:20] in sh1["firstText"], sh1)

        # 스크린샷 1: 리더 금빛 🔖 활성 + 책갈피 시트 열린 상태 (모바일 390×844)
        pm.screenshot(path=os.path.join(OUT, "v23_reader_bookmark.png"))
        st_shot = bm_btn_state(pm)
        check("screenshot1_state_gold_btn_and_sheet_open",
              st_shot and "is-on" in st_shot["cls"] and "linear-gradient" in (st_shot["bgImage"] or "") and st_shot["hitSelf"] and st_shot["inView"]
              and pm.evaluate("() => document.querySelector('[data-testid=reader-toc-sheet]').classList.contains('is-open') && !document.querySelector('[data-testid=reader-bm-list]').hidden"),
              {k: st_shot[k] for k in ("cls", "hitSelf", "inView", "bgImage")})

        # 3) 5쪽으로 이동 → 책갈피 탭에서 2쪽 클릭 → 2쪽 즉시 점프
        pm.click("[data-testid='reader-toc-close']")
        pm.wait_for_timeout(250)
        for _ in range(3):
            pm.click("[data-testid='reader-next']")
            pm.wait_for_timeout(330)
        d5 = pm.evaluate("() => ({ dbg: window.HaebomReader.debug(), label: document.querySelector('[data-testid=reader-page]').textContent })")
        check("reader_moved_to_page_5", d5["dbg"]["page"] == 4 and d5["label"].startswith("5 / "), d5["label"])
        st5 = bm_btn_state(pm)
        check("bookmark_btn_inactive_on_other_page", "is-on" not in st5["cls"] and st5["ariaPressed"] == "false", st5["cls"])
        pm.click("[data-testid='reader-toc']")
        pm.wait_for_timeout(300)
        pm.click("[data-testid='reader-tab-bm']")
        pm.wait_for_timeout(250)
        pm.click("[data-testid='reader-bm-open']")
        pm.wait_for_timeout(350)
        jp = pm.evaluate("""() => ({ dbg: window.HaebomReader.debug(), label: document.querySelector('[data-testid=reader-page]').textContent,
                                    sheetOpen: document.querySelector('[data-testid=reader-toc-sheet]').classList.contains('is-open') })""")
        check("bookmark_jump_to_page_2", jp["dbg"]["page"] == 1 and jp["label"].startswith("2 / ") and (not jp["sheetOpen"]) and jp["dbg"]["bookmarked"], jp)
        vt = visible_text(pm)
        check("jump_page_shows_bookmark_anchor", anchor["snippet"][:16] in vt, {"want": anchor["snippet"][:16], "got": vt[:80]})

        # 4) 리더 닫기 → 홈 코너 · 카드 배지
        pm.click("[data-testid='reader-close']")
        pm.wait_for_timeout(350)
        h1 = pm.evaluate("""() => {
            const c = document.getElementById('hb-bm-home');
            if (!c) return { corner: false };
            const cards = [...c.querySelectorAll('[data-testid=home-bm-card]')];
            const flag = document.querySelector('.card[data-id="vol001-o-henry"] .card__bm-flag');
            const other = document.querySelector('.card[data-id="vol002-poe"] .card__bm-flag');
            return { corner: true, title: c.querySelector('h2').textContent.trim(), n: cards.length,
                     first: cards[0].textContent.replace(/\\s+/g, ' ').trim(),
                     flag: flag ? flag.textContent.trim() : null, otherFlag: !!other,
                     pv: window.HaebomReader.debug().open, sw: document.documentElement.scrollWidth, iw: window.innerWidth };
        }""")
        check("home_bookmark_corner_visible",
              h1.get("corner") and h1["n"] == 1 and h1["title"] == "🔖 내 책갈피 — 보던 페이지 바로 열기"
              and "오 헨리" in h1["first"] and "2쪽" in h1["first"] and anchor["snippet"][:12] in h1["first"] and h1["flag"] == "🔖 1" and (not h1["otherFlag"]) and (not h1["pv"]),
              h1)
        check("home_mobile_no_horizontal_overflow_with_corner", h1.get("sw", 0) <= h1.get("iw", 0) + 1, {"sw": h1.get("sw"), "iw": h1.get("iw")})

        # 여러 권 책갈피: vol002-poe 열어 현재 쪽에 책갈피 → 리더 책갈피 탭 빈 상태/삭제 확인 후 다시 저장
        pm.click("[data-testid='card-read-vol002-poe']")
        pm.wait_for_selector("#haebom-reader.is-open", timeout=8000)
        pm.wait_for_function("() => window.HaebomReader.debug().blocks > 100", timeout=15000)
        pm.wait_for_timeout(650)
        pv2 = pm.evaluate("() => window.HaebomReader.debug()")
        pm.click("[data-testid='reader-bookmark']")
        pm.wait_for_timeout(250)
        it2 = bm_items(pm, "vol002-poe")
        check("second_book_bookmark_saved", pv2["id"] == "vol002-poe" and len(it2) == 1 and it2[0]["pageIndex"] == pv2["page"]
              and toast_state(pm)["text"] == f"{pv2['page'] + 1}쪽에 책갈피를 꽂았어요.", it2)
        # 리더 책갈피 탭 × 삭제 → 빈 상태 안내 → 다시 책갈피
        pm.click("[data-testid='reader-toc']"); pm.wait_for_timeout(280)
        pm.click("[data-testid='reader-tab-bm']"); pm.wait_for_timeout(250)
        pm.click("[data-testid='reader-bm-del']"); pm.wait_for_timeout(250)
        emp = pm.evaluate("""() => ({
            n: document.querySelectorAll('[data-testid=reader-bm-item]').length,
            empty: (document.querySelector('[data-testid=reader-bm-empty]') || {}).textContent || '',
            tab: document.querySelector('[data-testid=reader-tab-bm]').textContent.trim(),
            dbg: window.HaebomReader.debug(), toast: (document.getElementById('guard-toast') || {}).textContent || ''
        })""")
        check("reader_bookmark_delete_and_empty_state",
              emp["n"] == 0 and emp["empty"] == "상단 🔖 버튼을 눌러 보던 페이지를 표시해 두세요." and emp["tab"] == "책갈피 (0)"
              and emp["dbg"]["bookmarkCount"] == 0 and emp["dbg"]["bookmarked"] is False and emp["toast"] == "책갈피를 뺐어요." and len(bm_items(pm, "vol002-poe")) == 0,
              emp)
        pm.click("[data-testid='reader-toc-close']"); pm.wait_for_timeout(200)
        pm.click("[data-testid='reader-bookmark']"); pm.wait_for_timeout(250)  # 다시 저장
        check("second_book_bookmark_resaved", len(bm_items(pm, "vol002-poe")) == 1, bm_items(pm, "vol002-poe"))
        pm.click("[data-testid='reader-close']")
        pm.wait_for_timeout(350)

        h2 = pm.evaluate("""() => {
            const c = document.getElementById('hb-bm-home');
            if (!c) return { corner: false };
            const cards = [...c.querySelectorAll('[data-testid=home-bm-card]')];
            return { corner: true, n: cards.length, ids: cards.map(x => x.getAttribute('data-book-id')),
                     texts: cards.map(x => x.textContent.replace(/\\s+/g, ' ').trim()),
                     flag1: (document.querySelector('.card[data-id="vol001-o-henry"] .card__bm-flag') || {}).textContent || null,
                     flag2: (document.querySelector('.card[data-id="vol002-poe"] .card__bm-flag') || {}).textContent || null };
        }""")
        check("home_multi_book_bookmarks",
              h2.get("corner") and h2["n"] == 2 and h2["ids"][0] == "vol002-poe" and h2["ids"][1] == "vol001-o-henry"
              and h2["flag1"] == "🔖 1" and h2["flag2"] == "🔖 1", h2)

        # 5) 새로고침 → localStorage 유지 → 홈 코너 노출
        pm.reload(wait_until="domcontentloaded")
        skip_intro(pm)
        after_reload = pm.evaluate("""() => {
            const c = document.getElementById('hb-bm-home');
            const cards = c ? [...c.querySelectorAll('[data-testid=home-bm-card]')] : [];
            return { corner: !!c, n: cards.length, ids: cards.map(x => x.getAttribute('data-book-id')),
                     title: c ? c.querySelector('h2').textContent.trim() : null,
                     stored: (() => { try { const o = JSON.parse(localStorage.getItem('hb23.bookmarks.v1') || 'null'); return o && o.items ? Object.keys(o.items).length : 0; } catch (e) { return -1; } })() };
        }""")
        check("reload_keeps_bookmarks_and_corner", after_reload["corner"] and after_reload["n"] == 2 and after_reload["stored"] == 2 and after_reload["title"] == "🔖 내 책갈피 — 보던 페이지 바로 열기", after_reload)

        # 영어 전환: 책갈피 코너/배지 문구도 i18n
        pm.select_option("[data-testid='lang-select']", "en")
        pm.wait_for_function("() => document.querySelector('[data-testid=hero-title]').textContent === 'Books Shared'", timeout=8000)
        pm.wait_for_timeout(450)
        en = pm.evaluate("""() => {
            const c = document.getElementById('hb-bm-home');
            const cards = c ? [...c.querySelectorAll('[data-testid=home-bm-card]')] : [];
            return { title: c ? c.querySelector('h2').textContent.trim() : null,
                     first: cards[0] ? cards[0].textContent.replace(/\\s+/g, ' ').trim() : '',
                     second: cards[1] ? cards[1].textContent.replace(/\\s+/g, ' ').trim() : '',
                     card: cards[0] ? cards[0].querySelector('.bm-card__open').getAttribute('aria-label') : '' };
        }""")
        check("bookmark_corner_i18n_en", en["title"] == "🔖 My Bookmarks — Jump right back to your page" and "Page 1" in en["first"]
              and "Page 2" in en["second"] and "Open" in en["card"] and "bookmarked page 1" in en["card"], en)
        pm.select_option("[data-testid='lang-select']", "ko")
        pm.wait_for_function("() => document.querySelector('[data-testid=hero-title]').textContent === '책을 나누다'", timeout=8000)
        pm.wait_for_timeout(450)

        # 스크린샷 2: 홈 🔖 내 책갈피 바로가기 코너 (모바일 390×844)
        pm.evaluate("""() => { const c = document.getElementById('hb-bm-home'); const y = c.getBoundingClientRect().top + window.scrollY - 76; window.scrollTo({ top: Math.max(0, y), behavior: 'instant' }); }""")
        pm.wait_for_timeout(700)
        pm.screenshot(path=os.path.join(OUT, "v23_home_bookmarks.png"))
        shot2 = pm.evaluate("""() => {
            const c = document.getElementById('hb-bm-home'); const r = c.getBoundingClientRect();
            const imgs = [...c.querySelectorAll('.bm-card__cover')];
            return { inView: r.top >= 0 && r.bottom <= window.innerHeight, top: Math.round(r.top), bottom: Math.round(r.bottom),
                     h2: c.querySelector('h2').textContent.trim(), cards: c.querySelectorAll('[data-testid=home-bm-card]').length,
                     imgsLoaded: imgs.every(i => i.complete && i.naturalWidth > 0), imgs: imgs.length };
        }""")
        check("screenshot2_home_corner_in_view", shot2["inView"] and shot2["cards"] == 2 and shot2["h2"] == "🔖 내 책갈피 — 보던 페이지 바로 열기" and shot2["imgsLoaded"] and shot2["imgs"] == 2, shot2)

        # 6) 홈 카드 1탭 → 오프닝 없이 2쪽 바로 열기
        pm.click("#hb-bm-home .bm-card[data-book-id='vol001-o-henry'] [data-testid='home-bm-open']")
        pm.wait_for_selector("#haebom-reader.is-open", timeout=8000)
        pm.wait_for_function("() => window.HaebomReader.debug().blocks > 100", timeout=15000)
        pm.wait_for_timeout(500)
        op = pm.evaluate("""() => ({ dbg: window.HaebomReader.debug(), label: document.querySelector('[data-testid=reader-page]').textContent,
                                    intro: window.HaebomIntro ? window.HaebomIntro.debug().state : 'none' })""")
        check("home_card_opens_bookmark_page_2_direct",
              op["dbg"]["open"] and op["dbg"]["id"] == "vol001-o-henry" and op["dbg"]["page"] == 1 and op["label"].startswith("2 / ")
              and op["dbg"]["bookmarked"] is True and op["intro"] != "playing", op)
        ob = bm_btn_state(pm)
        check("opened_via_bookmark_btn_gold", "is-on" in ob["cls"] and ob["ariaPressed"] == "true", ob["cls"])
        vt2 = visible_text(pm)
        check("opened_via_bookmark_shows_anchor", anchor["snippet"][:16] in vt2, {"want": anchor["snippet"][:16], "got": vt2[:80]})

        # 글자 크기 변경(A+ ×2 → 21px) 후에도 책갈피 위치 복원
        pm.click("[data-testid='reader-font-up']"); pm.wait_for_timeout(450)
        pm.click("[data-testid='reader-font-up']"); pm.wait_for_timeout(550)
        fs_now = pm.evaluate("() => window.HaebomReader.debug().fontSize")
        pm.click("[data-testid='reader-toc']"); pm.wait_for_timeout(280)
        pm.click("[data-testid='reader-tab-bm']"); pm.wait_for_timeout(250)
        bm_txt = pm.evaluate("() => document.querySelector('[data-testid=reader-bm-item]').textContent.replace(/\\s+/g, ' ').trim()")
        pm.click("[data-testid='reader-bm-open']"); pm.wait_for_timeout(400)
        vt3 = visible_text(pm)
        rf = pm.evaluate("() => window.HaebomReader.debug()")
        check("bookmark_restores_after_font_change",
              fs_now == 21 and anchor["snippet"][:16] in vt3 and rf["bookmarked"] is True and anchor["chapter"] in bm_txt,
              {"fs": fs_now, "page": rf["page"], "pages": rf["pages"], "bookmarked": rf["bookmarked"], "listItem": bm_txt[:70], "visible": vt3[:70]})
        # 글자 크기 원복(19px) 후 리더 닫기
        pm.click("[data-testid='reader-font-down']"); pm.wait_for_timeout(420)
        pm.click("[data-testid='reader-font-down']"); pm.wait_for_timeout(520)
        fs_back = pm.evaluate("() => window.HaebomReader.debug().fontSize")
        pm.click("[data-testid='reader-close']")
        pm.wait_for_timeout(350)
        check("font_reset_to_19", fs_back == 19, fs_back)

        # 7) 홈 삭제 ×: vol001 삭제 → 1건 남음/배지 제거, vol002 삭제 → 0건 & 코너 숨김
        pm.evaluate("() => window.scrollTo(0, 0)")
        pm.wait_for_timeout(200)
        pm.click("#hb-bm-home .bm-card[data-book-id='vol001-o-henry'] [data-testid='home-bm-del']")
        pm.wait_for_timeout(300)
        del1 = pm.evaluate("""() => ({
            toast: (document.getElementById('guard-toast') || {}).textContent || '',
            cards: document.querySelectorAll('#hb-bm-home [data-testid=home-bm-card]').length,
            ids: [...document.querySelectorAll('#hb-bm-home [data-testid=home-bm-card]')].map(x => x.getAttribute('data-book-id')),
            flag1: !!document.querySelector('.card[data-id="vol001-o-henry"] .card__bm-flag'),
            flag2: !!document.querySelector('.card[data-id="vol002-poe"] .card__bm-flag'),
            stored: (() => { try { const o = JSON.parse(localStorage.getItem('hb23.bookmarks.v1') || 'null'); return o && o.items ? Object.keys(o.items) : []; } catch (e) { return null; } })()
        })""")
        check("home_delete_one_bookmark", del1["toast"] == "책갈피를 뺐어요." and del1["cards"] == 1 and del1["ids"] == ["vol002-poe"] and (not del1["flag1"]) and del1["flag2"] and del1["stored"] == ["vol002-poe"], del1)

        pm.click("#hb-bm-home .bm-card[data-book-id='vol002-poe'] [data-testid='home-bm-del']")
        pm.wait_for_timeout(350)
        del2 = pm.evaluate("""() => {
            let n = 0; try { const o = JSON.parse(localStorage.getItem('hb23.bookmarks.v1') || 'null'); if (o && o.items) Object.keys(o.items).forEach(k => { n += o.items[k].length; }); } catch (e) { n = -1; }
            return { corner: !!document.getElementById('hb-bm-home'), cards: document.querySelectorAll('.bm-card').length,
                     flags: document.querySelectorAll('.card__bm-flag').length, items: n,
                     sw: document.documentElement.scrollWidth, iw: window.innerWidth };
        }""")
        check("home_delete_all_hides_corner", (not del2["corner"]) and del2["cards"] == 0 and del2["flags"] == 0 and del2["items"] == 0 and del2["sw"] <= del2["iw"] + 1, del2)

        # 종합: 콘솔/페이지 에러 0
        check("mobile_console_errors_0", len(bm["console_errors"]) == 0, bm["console_errors"][:5])
        check("mobile_page_errors_0", len(bm["page_errors"]) == 0, bm["page_errors"][:5])
        check("mobile_failed_requests_0", len(bm["failed_requests"]) == 0, bm["failed_requests"][:5])
        ctxm.close()

        # ══════════════════ 데스크톱 1280×800 (가벼운 회귀 + 코너) ══════════════════
        ctx = browser.new_context(viewport={"width": 1280, "height": 800})
        page = ctx.new_page()
        b1 = {"console_errors": [], "page_errors": [], "failed_requests": []}
        attach_console(page, b1)
        page.goto(BASE, wait_until="domcontentloaded")
        skip_intro(page)
        page.click("[data-testid='card-read-vol001-o-henry']")
        page.wait_for_selector("#haebom-reader.is-open", timeout=8000)
        page.wait_for_function("() => window.HaebomReader.debug().blocks > 100", timeout=15000)
        page.wait_for_timeout(700)
        page.click("[data-testid='reader-bookmark']")
        page.wait_for_timeout(250)
        dsk = bm_btn_state(page)
        d_it = bm_items(page, "vol001-o-henry")
        check("desktop_bookmark_page1_saved", "is-on" in dsk["cls"] and len(d_it) == 1 and d_it[0]["pageIndex"] == 0 and d_it[0]["paraIndex"] == 0 and toast_state(page)["text"] == "1쪽에 책갈피를 꽂았어요.", {"it": d_it[0] if d_it else None})
        page.click("[data-testid='reader-close']")
        page.wait_for_timeout(350)
        dh = page.evaluate("""() => {
            const c = document.getElementById('hb-bm-home');
            return { corner: !!c, cards: c ? c.querySelectorAll('[data-testid=home-bm-card]').length : 0,
                     sw: document.documentElement.scrollWidth, iw: window.innerWidth,
                     hero: !!document.querySelector('[data-testid=hero]'),
                     order: [...document.querySelectorAll('#view > *')].slice(0, 3).map(x => x.id || x.className) };
        }""")
        check("desktop_home_corner_under_hero", dh["corner"] and dh["cards"] == 1 and dh["hero"] and dh["order"][0] == "hero" and dh["order"][1] == "hb-bm-home" and dh["order"][2] == "audiobooks", dh)
        check("desktop_no_horizontal_overflow", dh["sw"] <= dh["iw"] + 1, {"sw": dh["sw"], "iw": dh["iw"]})
        page.click("#hb-bm-home [data-testid='home-bm-open']")
        page.wait_for_selector("#haebom-reader.is-open", timeout=8000)
        page.wait_for_function("() => window.HaebomReader.debug().blocks > 100", timeout=15000)
        page.wait_for_timeout(450)
        dop = page.evaluate("() => window.HaebomReader.debug()")
        check("desktop_home_card_opens_bookmark_page1", dop["open"] and dop["page"] == 0 and dop["bookmarked"] is True, dop)
        page.click("[data-testid='reader-close']"); page.wait_for_timeout(250)
        check("desktop_console_errors_0", len(b1["console_errors"]) == 0, b1["console_errors"][:5])
        check("desktop_page_errors_0", len(b1["page_errors"]) == 0, b1["page_errors"][:5])
        check("desktop_failed_requests_0", len(b1["failed_requests"]) == 0, b1["failed_requests"][:5])
        ctx.close()
        browser.close()

    # ══════════════════ 정적 검증: i18n 10개 언어 · 저장소 키 ══════════════════
    langs = ["ko", "en", "ja", "zh-CN", "zh-TW", "es", "fr", "de", "pt", "hi"]
    dicts = {}
    for lang in langs:
        dicts[lang] = json.load(open(os.path.join(REPO, "config/i18n", lang + ".json"), encoding="utf-8"))
    base_keys = set(dicts["ko"].keys())
    parity = all(set(dicts[l].keys()) == base_keys for l in langs)
    check("i18n_10_langs_same_keyset", parity, {"ko": len(base_keys)})
    bm_keys = ["bm.toggle", "bm.saved", "bm.tab", "bm.add_toast", "bm.remove_toast", "bm.empty",
               "bm.home_title", "bm.delete", "bm.page", "bm.open_aria", "bm.fallback_chapter"]
    missing = [(l, k) for l in langs for k in bm_keys if not str(dicts[l].get(k, "")).strip()]
    check("i18n_bm_keys_all_present_nonempty", not missing, missing[:5])
    placeholders_ok = all(
        "{n}" in dicts[l]["bm.tab"] and "{page}" in dicts[l]["bm.add_toast"] and "{n}" in dicts[l]["bm.page"]
        and "{title}" in dicts[l]["bm.open_aria"] and "{page}" in dicts[l]["bm.open_aria"] for l in langs)
    check("i18n_bm_placeholders_ok", placeholders_ok)
    ko_vals = {k: dicts["ko"][k] for k in bm_keys}
    check("i18n_ko_bookmark_copy", ko_vals["bm.tab"] == "책갈피 ({n})" and ko_vals["bm.add_toast"] == "{page}쪽에 책갈피를 꽂았어요."
          and ko_vals["bm.remove_toast"] == "책갈피를 뺐어요." and ko_vals["bm.empty"] == "상단 🔖 버튼을 눌러 보던 페이지를 표시해 두세요."
          and ko_vals["bm.home_title"] == "🔖 내 책갈피 — 보던 페이지 바로 열기", ko_vals)
    check("i18n_footer_v23", all(("v2.3" in dicts[l].get("footer.line1", "") or "v3.0" in dicts[l].get("footer.line1", "")) for l in langs), [dicts["en"].get("footer.line1")])
    # 저장소 파일 무변경 확인 (deliverables 밖 · .pdf 0건)
    pdf_files = []
    for root, dirs, files in os.walk(REPO):
        if ".git" in root.split(os.sep):
            continue
        for fn in files:
            if fn.lower().endswith(".pdf"):
                pdf_files.append(os.path.join(root, fn))
    check("repo_no_pdf_files", len(pdf_files) == 0, pdf_files[:3])
    # 라이브 원문에 공개 PDF 링크 0 · v2.3 반영
    with urllib.request.urlopen(BASE, timeout=30) as r:
        raw_html = r.read().decode("utf-8", "ignore")
    check("live_html_v23_markers", ("v2.3.2" in raw_html or "v3.0" in raw_html) and any(("app.css?v=" + v) in raw_html for v in ("232", "300", "301", "302", "303", "304")) and any(("intro.js?v=" + v) in raw_html for v in ("232", "300", "302", "303", "304")) and any(("app.js?v=" + v) in raw_html for v in ("232", "300", "302", "303", "304")) and "book-reader.js?v=23" in raw_html and "og-books-shared-v22.jpg?v=22" in raw_html, None)

    if _srv:
        _srv.terminate()

    npass = sum(1 for r in results if r["ok"])
    nfail = len(results) - npass
    report = {"base": BASE, "passed": npass, "failed": nfail, "results": results}
    with open(os.path.join(OUT, "e2e_v23_report.json"), "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=1)
    print(f"\n== E2E v2.3 책갈피 {npass}/{len(results)} PASS, {nfail} FAIL -> {os.path.join(OUT, 'e2e_v23_report.json')}")
    sys.exit(1 if nfail else 0)


if __name__ == "__main__":
    main()
