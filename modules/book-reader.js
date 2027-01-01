/*!
 * 책을 나누다 — book-reader.js  (v2.2 · 2027-01-01)
 * ─────────────────────────────────────────────────────────────
 * 화면 가득 1장씩 넘기는 읽기 전용 e-book 리더
 *   · data/reader-ko/<id>.json (한국어 본문 텍스트) 로드
 *   · CSS 다단(column) 자동 페이지네이션 — 뷰포트·글자 크기에 맞춰 1화면 = 1장
 *   · 좌/우 탭 · 이전/다음 버튼 · 터치 스와이프 · 키보드 ←/→ · 하단 슬라이더(1 / N쪽)
 *   · 글자 크기 A-/A+ (16~26px) · 테마(따뜻한 종이/다크/화이트) · 목차 시트
 *   · localStorage 이어읽기 · 현재 장 TTS 낭독 · 대각선 워터마크 · 포커스 이탈 가림막
 *
 *   HaebomReader.open(bookId, { title, tts, page })
 *   HaebomReader.close() · .next() · .prev() · .go(page) · .debug()
 */
(function (root) {
  "use strict";

  var LS_PREF = "hb22.reader.prefs";
  var LS_POS = "hb22.reader.pos.";
  var el = null, flow = null, clip = null, stage = null, vp = null;
  var blockEls = [];
  var cur = {
    open: false, id: null, title: "", data: null,
    page: 0, pages: 1, pageW: 0, pageH: 0, gap: 0,
    fontSize: 19, theme: "paper", ttsOn: false, ttsChunks: [], ttsIdx: 0, ttsTries: 0, loadSeq: 0
  };

  function t(key, vars, fallback) {
    try {
      if (root.HaebomI18n && root.HaebomI18n.t) {
        var v = root.HaebomI18n.t(key, vars, undefined);
        if (v !== undefined && v !== null && v !== key) return v;
      }
    } catch (e) {}
    if (fallback === undefined) return key;
    if (vars) fallback = String(fallback).replace(/\{(\w+)\}/g, function (m, k) { return Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k]) : m; });
    return fallback;
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function loadPrefs() {
    try {
      var p = JSON.parse(localStorage.getItem(LS_PREF) || "null") || {};
      if (p.fs && p.fs >= 16 && p.fs <= 26) cur.fontSize = p.fs;
      else cur.fontSize = (root.innerWidth && root.innerWidth < 640) ? 19 : 20;
      if (p.theme && /^(paper|dark|white)$/.test(p.theme)) cur.theme = p.theme;
    } catch (e) {}
  }
  function savePrefs() {
    try { localStorage.setItem(LS_PREF, JSON.stringify({ fs: cur.fontSize, theme: cur.theme })); } catch (e) {}
  }
  function savePos() {
    if (!cur.id) return;
    try { localStorage.setItem(LS_POS + cur.id, JSON.stringify({ p: cur.page, ts: Date.now() })); } catch (e) {}
  }
  function loadPos(id) {
    try { var o = JSON.parse(localStorage.getItem(LS_POS + id) || "null"); return o && typeof o.p === "number" ? o.p : 0; } catch (e) { return 0; }
  }

  // ───────────────────────── DOM ─────────────────────────
  function build() {
    var wrap = document.createElement("section");
    wrap.className = "reader";
    wrap.id = "haebom-reader";
    wrap.setAttribute("data-testid", "reader");
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.setAttribute("aria-hidden", "true");
    wrap.setAttribute("data-theme", cur.theme);
    wrap.innerHTML =
      '<header class="reader__bar">' +
        '<button type="button" class="reader__btn reader__close" data-testid="reader-close" aria-label="' + esc(t("reader.close", null, "닫기")) + '">← <span>' + esc(t("reader.close", null, "닫기")) + '</span></button>' +
        '<div class="reader__title" data-testid="reader-title"></div>' +
        '<div class="reader__tools">' +
          '<button type="button" class="reader__btn" data-testid="reader-font-down" aria-label="' + esc(t("reader.font_down", null, "글자 작게")) + '" title="' + esc(t("reader.font_down", null, "글자 작게")) + '">A-</button>' +
          '<button type="button" class="reader__btn" data-testid="reader-font-up" aria-label="' + esc(t("reader.font_up", null, "글자 크게")) + '" title="' + esc(t("reader.font_up", null, "글자 크게")) + '">A+</button>' +
          '<button type="button" class="reader__btn reader__btn--theme" data-testid="reader-theme" aria-label="' + esc(t("reader.theme", null, "테마 전환")) + '" title="' + esc(t("reader.theme", null, "테마 전환")) + '">◐</button>' +
          '<button type="button" class="reader__btn" data-testid="reader-toc" aria-label="' + esc(t("reader.toc", null, "목차")) + '" title="' + esc(t("reader.toc", null, "목차")) + '">☰</button>' +
        '</div>' +
      '</header>' +
      '<div class="reader__viewport" data-testid="reader-viewport">' +
        '<div class="reader__stage">' +
          '<div class="reader__clip" data-testid="reader-clip">' +
            '<div class="reader__flow" data-testid="reader-flow"></div>' +
          '</div>' +
          '<div class="reader__wm" data-testid="reader-watermark" aria-hidden="true"></div>' +
        '</div>' +
        '<button type="button" class="reader__nav reader__nav--prev" data-testid="reader-prev" aria-label="' + esc(t("reader.prev", null, "이전 장")) + '">‹</button>' +
        '<button type="button" class="reader__nav reader__nav--next" data-testid="reader-next" aria-label="' + esc(t("reader.next", null, "다음 장")) + '">›</button>' +
      '</div>' +
      '<footer class="reader__foot">' +
        '<button type="button" class="reader__btn" data-testid="reader-tts">' + esc(t("reader.tts", null, "🔊 이 장 듣기")) + '</button>' +
        '<span class="reader__page" data-testid="reader-page">1 / 1</span>' +
        '<input type="range" class="reader__slider" data-testid="reader-slider" min="0" max="0" value="0" step="1" aria-label="page">' +
      '</footer>' +
      '<div class="reader__veil" data-testid="reader-veil">' + esc(t("reader.veil", null, "열람 화면으로 돌아오면 이어서 볼 수 있습니다.")) + '</div>' +
      '<div class="reader__toc" data-testid="reader-toc-sheet">' +
        '<div class="reader__toc-bg"></div>' +
        '<aside class="reader__toc-panel" role="dialog" aria-label="' + esc(t("reader.toc", null, "목차")) + '">' +
          '<div class="reader__toc-head"><h2>' + esc(t("reader.toc", null, "목차")) + '</h2>' +
            '<button type="button" class="reader__btn reader__toc-close" data-testid="reader-toc-close">✕</button></div>' +
          '<div class="reader__toc-list" data-testid="reader-toc-list"></div>' +
        '</aside>' +
      '</div>' +
      '<div class="reader__loading" data-testid="reader-loading">' + esc(t("reader.loading", null, "본문을 불러오는 중…")) + '</div>' +
      '<div class="reader__error" data-testid="reader-error" hidden></div>';

    document.body.appendChild(wrap);
    el = wrap;
    vp = wrap.querySelector(".reader__viewport");
    stage = wrap.querySelector(".reader__stage");
    clip = wrap.querySelector(".reader__clip");
    flow = wrap.querySelector(".reader__flow");

    wrap.querySelector("[data-testid=reader-close]").addEventListener("click", close);
    wrap.querySelector("[data-testid=reader-prev]").addEventListener("click", prev);
    wrap.querySelector("[data-testid=reader-next]").addEventListener("click", next);
    wrap.querySelector("[data-testid=reader-font-down]").addEventListener("click", function () { setFont(cur.fontSize - 1); });
    wrap.querySelector("[data-testid=reader-font-up]").addEventListener("click", function () { setFont(cur.fontSize + 1); });
    wrap.querySelector("[data-testid=reader-theme]").addEventListener("click", cycleTheme);
    wrap.querySelector("[data-testid=reader-toc]").addEventListener("click", function () { toggleToc(true); });
    wrap.querySelector("[data-testid=reader-toc-close]").addEventListener("click", function () { toggleToc(false); });
    wrap.querySelector(".reader__toc-bg").addEventListener("click", function () { toggleToc(false); });
    wrap.querySelector("[data-testid=reader-tts]").addEventListener("click", function () { if (cur.ttsOn) stopTts(); else startTts(); });
    wrap.querySelector("[data-testid=reader-slider]").addEventListener("input", function (e) { go(parseInt(e.target.value, 10) || 0); });

    // 좌/우 탭 (본문 좌 28% / 우 28%)
    clip.addEventListener("click", function (e) {
      var r = clip.getBoundingClientRect();
      if (!r.width) return;
      var x = (e.clientX - r.left) / r.width;
      if (x < 0.28) prev();
      else if (x > 0.72) next();
    });
    // 터치 스와이프
    var tx = 0, ty = 0, tt = 0;
    clip.addEventListener("touchstart", function (e) {
      var p = e.changedTouches && e.changedTouches[0]; if (!p) return;
      tx = p.clientX; ty = p.clientY; tt = Date.now();
    }, { passive: true });
    clip.addEventListener("touchend", function (e) {
      var p = e.changedTouches && e.changedTouches[0]; if (!p) return;
      var dx = p.clientX - tx, dy = p.clientY - ty;
      if (Date.now() - tt > 900) return;
      if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy) * 1.35) { if (dx < 0) next(); else prev(); }
    }, { passive: true });

    document.addEventListener("keydown", onKey);
    root.addEventListener("resize", function () { if (cur.open && cur.data) { layout(true); } });
    root.addEventListener("blur", function () { if (cur.open && el) el.classList.add("is-veiled"); });
    document.addEventListener("visibilitychange", function () {
      if (!cur.open || !el) return;
      el.classList.toggle("is-veiled", document.visibilityState === "hidden");
    });
    root.addEventListener("focus", function () { if (el) el.classList.remove("is-veiled"); });
  }

  function onKey(e) {
    if (!cur.open) return;
    var tag = (e.target && e.target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea") return;
    if (e.key === "Escape") {
      if (el.querySelector(".reader__toc").classList.contains("is-open")) toggleToc(false);
      else close();
      e.preventDefault();
    } else if (e.key === "ArrowRight" || e.key === "PageDown") { next(); e.preventDefault(); }
    else if (e.key === "ArrowLeft" || e.key === "PageUp") { prev(); e.preventDefault(); }
    else if (e.key === "Home") { go(0); e.preventDefault(); }
    else if (e.key === "End") { go(cur.pages - 1); e.preventDefault(); }
  }

  // ───────────────────────── 워터마크 ─────────────────────────
  function paintWatermark() {
    var wm = el.querySelector(".reader__wm");
    if (!wm) return;
    var txt = t("reader.watermark", null, "책을 나누다 · 열람 전용 · 무단 복제 금지");
    var W = Math.max(stage.clientWidth, 320), H = Math.max(stage.clientHeight, 320);
    var html = "";
    var cols = Math.ceil(W / 300) + 2, rows = Math.ceil(H / 150) + 2;
    for (var r = -1; r < rows; r++) {
      for (var c = -1; c < cols; c++) {
        var x = c * 300 + (r % 2 ? 140 : 0);
        var y = r * 150 + 30;
        html += '<span style="left:' + x + 'px;top:' + y + 'px">' + esc(txt) + '</span>';
      }
    }
    wm.innerHTML = html;
  }

  // ───────────────────────── 렌더링 / 페이지네이션 ─────────────────────────
  function renderBlocks(data) {
    var html = "";
    var blocks = (data && data.blocks) || [];
    for (var i = 0; i < blocks.length; i++) {
      var ty = blocks[i][0], tx = blocks[i][1];
      if (ty === "h") html += '<h2 class="r-h" data-bi="' + i + '">' + esc(tx) + '</h2>';
      else if (ty === "s") html += '<p class="r-s" data-bi="' + i + '">' + esc(tx) + '</p>';
      else html += '<p class="r-p" data-bi="' + i + '">' + esc(tx) + '</p>';
    }
    flow.innerHTML = html;
    blockEls = Array.prototype.slice.call(flow.children);
  }

  function layout(keepRatio) {
    if (!cur.open || !cur.data) return;
    var oldFrac = 0;
    if (keepRatio && cur.pages > 1) oldFrac = cur.page / cur.pages;

    var sw = stage.clientWidth, sh = stage.clientHeight;
    var pageW = Math.min(680, Math.max(220, Math.floor(sw)));
    var pageH = Math.max(160, Math.floor(sh));
    var gap = Math.max(26, Math.round(pageW * 0.075));

    el.style.setProperty("--r-fs", cur.fontSize + "px");
    el.setAttribute("data-theme", cur.theme);
    clip.style.width = pageW + "px";
    clip.style.height = pageH + "px";
    flow.style.width = pageW + "px";
    flow.style.height = pageH + "px";
    flow.style.columnWidth = pageW + "px";
    flow.style.columnGap = gap + "px";
    flow.style.fontSize = cur.fontSize + "px";
    flow.style.transform = "translateX(0px)";
    // 강제 리플로우 후 전체 단(column) 폭 측정
    void flow.offsetWidth;
    var totalW = flow.scrollWidth;
    var pages = Math.max(1, Math.round((totalW + gap) / (pageW + gap)));

    cur.pageW = pageW; cur.pageH = pageH; cur.gap = gap; cur.pages = pages;
    var target;
    if (keepRatio && pages > 1) target = Math.round(oldFrac * pages);
    else target = cur.page;
    if (target > pages - 1) target = pages - 1;
    if (target < 0) target = 0;
    cur.page = target;
    paintWatermark();
    applyPage(cur.page, false);
    buildToc();
  }

  function applyPage(p, animate, skipSave) {
    if (!cur.data) return;
    p = Math.max(0, Math.min(cur.pages - 1, p | 0));
    cur.page = p;
    flow.style.transition = animate === false ? "none" : "";
    flow.style.transform = "translateX(" + (-(p * (cur.pageW + cur.gap))) + "px)";
    if (animate === false) { void flow.offsetWidth; flow.style.transition = ""; }
    var lbl = el.querySelector("[data-testid=reader-page]");
    if (lbl) lbl.textContent = t("reader.page", { cur: p + 1, total: cur.pages }, "{cur} / {total}쪽");
    var sl = el.querySelector("[data-testid=reader-slider]");
    if (sl) { sl.max = String(Math.max(0, cur.pages - 1)); sl.value = String(p); }
    var pv = el.querySelector("[data-testid=reader-prev]"); if (pv) pv.disabled = p <= 0;
    var nx = el.querySelector("[data-testid=reader-next]"); if (nx) nx.disabled = p >= cur.pages - 1;
    if (!skipSave) { savePos(); if (cur.ttsOn) stopTts(); }
  }

  function go(p) { if (!cur.open) return; applyPage(p, true); }
  function next() { if (!cur.open) return; if (cur.page < cur.pages - 1) applyPage(cur.page + 1, true); }
  function prev() { if (!cur.open) return; if (cur.page > 0) applyPage(cur.page - 1, true); }

  function setFont(fs) {
    fs = Math.max(16, Math.min(26, fs | 0));
    if (fs === cur.fontSize) return;
    cur.fontSize = fs;
    savePrefs();
    layout(true);
  }
  function cycleTheme() {
    var order = ["paper", "dark", "white"];
    cur.theme = order[(order.indexOf(cur.theme) + 1) % order.length];
    el.setAttribute("data-theme", cur.theme);
    savePrefs();
  }

  // ───────────────────────── 목차 ─────────────────────────
  function buildToc() {
    var list = el.querySelector("[data-testid=reader-toc-list]");
    if (!list) return;
    var toc = (cur.data && cur.data.toc) || [];
    if (!toc.length) { list.innerHTML = '<p class="reader__toc-empty">' + esc(t("reader.toc_empty", null, "목차 정보가 없습니다.")) + '</p>'; return; }
    var html = "";
    for (var i = 0; i < toc.length; i++) {
      var title = toc[i].t || "";
      var sub = title.length > 60 ? " is-sub" : "";
      html += '<button type="button" class="reader__toc-item' + sub + '" data-toc-bi="' + toc[i].i + '">' + esc(title) + '</button>';
    }
    list.innerHTML = html;
    var btns = list.querySelectorAll("[data-toc-bi]");
    for (var j = 0; j < btns.length; j++) {
      btns[j].addEventListener("click", function () {
        var bi = parseInt(this.getAttribute("data-toc-bi"), 10) || 0;
        toggleToc(false);
        go(pageOfBlock(bi));
      });
    }
  }
  function pageOfBlock(bi) {
    var node = flow.querySelector('[data-bi="' + bi + '"]');
    if (!node) return 0;
    var fr = flow.getBoundingClientRect(), nr = node.getBoundingClientRect();
    if (!fr.width) return 0;
    var p = Math.round((nr.left - fr.left) / (cur.pageW + cur.gap));
    return Math.max(0, Math.min(cur.pages - 1, p));
  }
  function toggleToc(on) {
    var toc = el.querySelector(".reader__toc");
    if (!toc) return;
    toc.classList.toggle("is-open", !!on);
    if (on) { stopTts(); }
  }

  // ───────────────────────── TTS (현재 장 낭독) ─────────────────────────
  function ttsSupported() { return !!(root.speechSynthesis && root.SpeechSynthesisUtterance); }
  function visibleText() {
    var cr = clip.getBoundingClientRect();
    var out = [];
    for (var i = 0; i < blockEls.length; i++) {
      var n = blockEls[i];
      var r = n.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      // 현재 클립 영역과 가로로 겹치는 블록만 = 지금 장에 보이는 내용
      if (r.right > cr.left + 2 && r.left < cr.right - 2) out.push(n.textContent);
    }
    return out.join(" ");
  }
  function chunkText(text) {
    var parts = text.match(/[^.!?。？！\n]+[.!?。？！]*/g) || [text];
    var chunks = [], buf = "";
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i].trim();
      if (!p) continue;
      if ((buf + " " + p).trim().length > 150 && buf) { chunks.push(buf.trim()); buf = p; }
      else buf = (buf ? buf + " " : "") + p;
    }
    if (buf.trim()) chunks.push(buf.trim());
    return chunks;
  }
  function pickVoice() {
    try {
      var vs = root.speechSynthesis.getVoices() || [];
      var ko = vs.filter(function (v) { return /^ko([-_]|$)/i.test(v.lang || ""); });
      return ko[0] || vs[0] || null;
    } catch (e) { return null; }
  }
  function speakNext() {
    if (!cur.ttsOn) return;
    if (cur.ttsIdx >= cur.ttsChunks.length) { stopTts(); return; }
    var u = new root.SpeechSynthesisUtterance(cur.ttsChunks[cur.ttsIdx]);
    var v = pickVoice();
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = "ko-KR";
    u.rate = 1.0; u.pitch = 1.0;
    u.onend = function () { if (!cur.ttsOn) return; cur.ttsIdx += 1; speakNext(); };
    u.onerror = function () { stopTts(); };
    try { root.speechSynthesis.speak(u); } catch (e) { stopTts(); }
  }
  function startTts() {
    if (!ttsSupported()) {
      if (root.HaebomGuard && root.HaebomGuard.toast) root.HaebomGuard.toast(t("book.tts_unsupported", null, "이 브라우저는 음성 낭독(TTS)을 지원하지 않습니다."));
      return;
    }
    var text = visibleText();
    if (!text) return;
    try { root.speechSynthesis.cancel(); } catch (e) {}
    cur.ttsChunks = chunkText(text);
    cur.ttsIdx = 0;
    cur.ttsOn = true;
    cur.ttsTries += 1;
    updateTtsBtn();
    speakNext();
  }
  function stopTts() {
    cur.ttsOn = false; cur.ttsChunks = []; cur.ttsIdx = 0;
    if (ttsSupported()) { try { root.speechSynthesis.cancel(); } catch (e) {} }
    updateTtsBtn();
  }
  function updateTtsBtn() {
    var b = el && el.querySelector("[data-testid=reader-tts]");
    if (!b) return;
    b.textContent = cur.ttsOn ? t("reader.tts_stop", null, "⏹ 정지") : t("reader.tts", null, "🔊 이 장 듣기");
    b.classList.toggle("is-on", cur.ttsOn);
  }

  // ───────────────────────── open / close ─────────────────────────
  function open(id, opts) {
    opts = opts || {};
    if (!el) build();
    loadPrefs();
    cur.id = id;
    cur.title = opts.title || "";
    cur.data = null;
    cur.page = (typeof opts.page === "number") ? opts.page : loadPos(id);
    cur.ttsOn = false; cur.ttsChunks = []; cur.ttsIdx = 0;
    cur.loadSeq += 1;
    var seq = cur.loadSeq;

    el.setAttribute("data-theme", cur.theme);
    el.style.setProperty("--r-fs", cur.fontSize + "px");
    el.querySelector("[data-testid=reader-title]").textContent = cur.title;
    flow.innerHTML = "";
    var loading = el.querySelector("[data-testid=reader-loading]");
    var errEl = el.querySelector("[data-testid=reader-error]");
    loading.hidden = false; errEl.hidden = true;
    el.querySelector(".reader__toc").classList.remove("is-open");
    el.classList.add("is-open");
    el.classList.remove("is-veiled");
    el.setAttribute("aria-hidden", "false");
    document.body.classList.add("reader-open");
    document.documentElement.classList.add("reader-lock");
    cur.open = true;
    updateTtsBtn();

    fetch("data/reader-ko/" + encodeURIComponent(id) + ".json", { cache: "no-cache" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (data) {
        if (seq !== cur.loadSeq || !cur.open) return;
        cur.data = data;
        renderBlocks(data);
        loading.hidden = true;
        layout(false);
        if (opts.tts) setTimeout(function () { if (cur.open && seq === cur.loadSeq) startTts(); }, 260);
      })
      .catch(function (err) {
        if (seq !== cur.loadSeq) return;
        loading.hidden = true;
        errEl.hidden = false;
        errEl.textContent = t("reader.error", null, "본문을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.") + " (" + (err && err.message || err) + ")";
      });
    return true;
  }

  function close() {
    if (!cur.open) return;
    stopTts();
    cur.open = false;
    cur.loadSeq += 1;
    if (el) {
      el.classList.remove("is-open");
      el.setAttribute("aria-hidden", "true");
    }
    document.body.classList.remove("reader-open");
    document.documentElement.classList.remove("reader-lock");
  }

  function isOpen() { return cur.open; }

  function debug() {
    return {
      open: cur.open, id: cur.id, page: cur.page, pages: cur.pages,
      pageW: cur.pageW, pageH: cur.pageH, gap: cur.gap, fontSize: cur.fontSize, theme: cur.theme,
      ttsOn: cur.ttsOn, ttsTries: cur.ttsTries, blocks: blockEls.length, toc: (cur.data && cur.data.toc && cur.data.toc.length) || 0,
      chars: (cur.data && cur.data.chars) || 0
    };
  }

  // 리더 전용 잠금 CSS(스크롤 고정)
  try {
    var st = document.createElement("style");
    st.textContent = "html.reader-lock, html.reader-lock body { overflow: hidden !important; } .reader { display: none; } .reader.is-open { display: flex; }";
    document.head.appendChild(st);
  } catch (e) {}

  root.HaebomReader = {
    version: "2.2.0",
    open: open, close: close, next: next, prev: prev, go: go,
    isOpen: isOpen, debug: debug,
    _setFont: setFont, _theme: cycleTheme,
    _resetPrefs: function () { cur.fontSize = (root.innerWidth && root.innerWidth < 640) ? 19 : 20; cur.theme = "paper"; savePrefs(); }
  };
})(typeof window !== "undefined" ? window : globalThis);
