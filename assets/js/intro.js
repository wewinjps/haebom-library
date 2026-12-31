/*!
 * 책을 나누다 — intro.js  (v2.0 · 2026-12-31)
 * ─────────────────────────────────────────────────────────────
 * 황금빛 도서관 문 오프닝 (6.5초)
 *   0% ~ 20%   닫힌 문 중앙 틈새에서 황금빛이 강렬해짐
 *   20% ~ 85%  양문이 CSS 3D rotateY 로 아주 천천히 안쪽으로 활짝 열림 (뒤: 황금빛 대도서관)
 *   85% ~ 100% 빛이 퍼지며 서재(본문)로 부드럽게 페이드 인
 *   + 하단 0%→100% 로딩 바 · 우측 상단 건너뛰기 · 같은 세션(sessionStorage) 자동 스킵
 *   + 헤더 🚪 버튼으로 언제든 다시 보기 · prefers-reduced-motion 존중
 *
 *   HaebomIntro.autoPlay({brand, tagline, duration, openDeg})   ← 첫 방문(세션) 1회 자동 재생
 *   HaebomIntro.play({brand, tagline})                          ← 강제 재생(다시 보기)
 *   HaebomIntro.dismiss()                                       ← 즉시 닫기(건너뛰기)
 *   HaebomIntro.isActive() / .seen() / .markSeen() / .prefersReduced() / .DURATION / .KEY
 *
 * DOM 본문은 오프닝 뒤에 그대로 깔려 있다(오버레이가 위를 덮는 방식) → SEO·AdSense 감점 0.
 */
(function (root) {
  "use strict";

  var DUR = 6500;
  var OPEN_MAX = 82;          // 도어가 열리는 최대 각도(deg)
  var SS_KEY = "hb2.intro.seen";
  var el = null, raf = 0, startTs = 0, active = false, mode = "play";
  var lastOpts = {};
  var dust = null;

  function prefersReduced() {
    try { return !!(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; }
  }
  function seen() { try { return root.sessionStorage.getItem(SS_KEY) === "1"; } catch (e) { return false; } }
  function markSeen() { try { root.sessionStorage.setItem(SS_KEY, "1"); } catch (e) {} }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function T(key, fallback) {
    try {
      if (root.HaebomI18n && root.HaebomI18n.has && root.HaebomI18n.has(key)) return root.HaebomI18n.t(key);
    } catch (e) {}
    return fallback;
  }
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function easeInOutCubic(u) { return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; }
  function smooth(u) { u = clamp01(u); return u * u * (3 - 2 * u); }

  // ───────────────────────── golden dust (Canvas, 경량 60fps) ─────────────────────────
  function makeDust(canvas, stage) {
    var ctx = canvas.getContext("2d");
    var dpr = Math.min(2, root.devicePixelRatio || 1);
    var w = 0, h = 0, parts = [], sprite = null, last = 0;

    function makeSprite() {
      var c = document.createElement("canvas");
      c.width = c.height = 32;
      var g = c.getContext("2d");
      var grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
      grd.addColorStop(0, "rgba(255,248,222,1)");
      grd.addColorStop(0.32, "rgba(255,226,150,0.72)");
      grd.addColorStop(1, "rgba(255,200,90,0)");
      g.fillStyle = grd; g.fillRect(0, 0, 32, 32);
      return c;
    }
    function newPart(anywhere) {
      return {
        x: Math.random() * w,
        y: anywhere ? Math.random() * h : h + 6 + Math.random() * 40,
        r: 1.1 + Math.random() * 3.2,
        vy: -(5 + Math.random() * 19),
        vx: (Math.random() - 0.5) * 9,
        a: 0.22 + Math.random() * 0.6,
        ph: Math.random() * Math.PI * 2,
        sp: 0.5 + Math.random() * 1.7
      };
    }
    function resize() {
      w = Math.max(1, stage.clientWidth); h = Math.max(1, stage.clientHeight);
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      canvas.style.width = w + "px"; canvas.style.height = h + "px";
    }
    function seed() {
      var n = w < 700 ? 26 : (w < 1300 ? 46 : 64);
      parts = [];
      for (var i = 0; i < n; i++) parts.push(newPart(true));
      last = 0;
    }
    function start() {
      sprite = makeSprite();
      resize(); seed();
    }
    function draw(ts, intensity) {
      if (!sprite || !w) return;
      var dt = last ? Math.min(0.05, (ts - last) / 1000) : 0.016;
      last = ts;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = "lighter";
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i];
        p.y += p.vy * dt;
        p.x += (p.vx + Math.sin(ts / 1300 + p.ph) * 6) * dt;
        if (p.y < -24 || p.x < -24 || p.x > w + 24) { parts[i] = newPart(false); continue; }
        var tw = 0.55 + 0.45 * Math.sin(ts / 620 * p.sp + p.ph);
        var alpha = p.a * tw * intensity;
        if (alpha <= 0.004) continue;
        ctx.globalAlpha = Math.min(1, alpha);
        var s = p.r * 4.4;
        ctx.drawImage(sprite, p.x - s / 2, p.y - s / 2, s, s);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    }
    function stop() { try { ctx.clearRect(0, 0, canvas.width, canvas.height); } catch (e) {} }
    return { start: start, resize: resize, draw: draw, stop: stop };
  }

  // ───────────────────────── DOM ─────────────────────────
  function build(opts) {
    opts = opts || {};
    var wrap = document.createElement("div");
    wrap.className = "intro";
    wrap.id = "intro";
    wrap.setAttribute("data-testid", "intro");
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.setAttribute("aria-label", T("intro.aria", "도서관의 황금빛 문이 열립니다"));
    wrap.setAttribute("data-state", "playing");
    wrap.innerHTML =
      '<div class="intro__stage">' +
        '<div class="intro__hall" aria-hidden="true"></div>' +
        '<div class="intro__backlight" aria-hidden="true"></div>' +
        '<div class="intro__wall" aria-hidden="true"></div>' +
        '<div class="intro-door intro-door--left" aria-hidden="true"></div>' +
        '<div class="intro-door intro-door--right" aria-hidden="true"></div>' +
        '<div class="intro__rays" aria-hidden="true"></div>' +
        '<div class="intro__seam" aria-hidden="true"></div>' +
        '<div class="intro__glow" aria-hidden="true"></div>' +
        '<div class="intro__vignette" aria-hidden="true"></div>' +
        '<canvas class="intro__dust" aria-hidden="true"></canvas>' +
        '<div class="intro__title">' +
          '<h1 class="intro__brand" data-testid="intro-brand"></h1>' +
          '<p class="intro__tagline" data-testid="intro-tagline"></p>' +
        '</div>' +
      '</div>' +
      '<button type="button" class="intro__skip" data-testid="intro-skip">' +
        '<span class="intro__skip-label"></span><span class="intro__skip-x" aria-hidden="true">✕</span>' +
      '</button>' +
      '<div class="intro__progress">' +
        '<div class="intro__bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-label="loading" data-testid="intro-bar">' +
          '<span class="intro__fill"></span>' +
        '</div>' +
        '<div class="intro__meta">' +
          '<span class="intro__loading" data-testid="intro-loading"></span>' +
          '<span class="intro__pct" data-testid="intro-pct">0%</span>' +
        '</div>' +
      '</div>';
    return wrap;
  }

  function fillTexts(opts) {
    if (!el) return;
    var o = opts || {};
    var brand = o.brand || (root.HaebomI18n ? root.HaebomI18n.t("brand.name", null, "") : "");
    var tagline = o.tagline || (root.HaebomI18n ? root.HaebomI18n.t("brand.tagline", null, "") : "");
    var b = el.querySelector(".intro__brand"), tg = el.querySelector(".intro__tagline");
    if (b) b.textContent = brand;
    if (tg) tg.textContent = tagline;
    var sl = el.querySelector(".intro__skip-label"); if (sl) sl.textContent = T("intro.skip", "건너뛰기");
    var ld = el.querySelector(".intro__loading"); if (ld) ld.textContent = T("intro.loading", "서재의 문을 여는 중");
    el.setAttribute("aria-label", T("intro.aria", "도서관의 황금빛 문이 열립니다"));
  }

  function ensure(opts) {
    if (!el) {
      el = build(opts);
      document.body.appendChild(el);
      el.querySelector(".intro__skip").addEventListener("click", function () { dismiss(); });
      el.addEventListener("click", function (e) { if (e.target === el) dismiss(); });
      document.addEventListener("keydown", function (e) {
        if (active && (e.key === "Escape" || e.key === "Esc")) dismiss();
      });
      root.addEventListener("resize", function () {
        if (active && dust) dust.resize();
      });
    }
    fillTexts(opts);
    return el;
  }

  function setVar(k, v) { el.style.setProperty(k, v); }
  function lockScroll(on) {
    try { document.documentElement.classList.toggle("intro-lock", !!on); } catch (e) {}
  }

  function resetVisual() {
    setVar("--p", "0"); setVar("--glow", "0"); setVar("--open", "0");
    setVar("--k", "0"); setVar("--fade", "1"); setVar("--bloom", "0"); setVar("--title", "0");
    var fill = el.querySelector(".intro__fill"); if (fill) fill.style.width = "0%";
    var bar = el.querySelector(".intro__bar"); if (bar) bar.setAttribute("aria-valuenow", "0");
    var pct = el.querySelector(".intro__pct"); if (pct) pct.textContent = "0%";
  }

  function start(opts) {
    opts = opts || {};
    lastOpts = opts;
    ensure(opts);
    DUR = Math.max(1200, parseInt(opts.duration_ms, 10) || DUR);
    OPEN_MAX = Math.min(88, Math.max(30, parseFloat(opts.door_open_deg) || OPEN_MAX));

    active = true;
    el.hidden = false;
    el.classList.remove("intro--hidden", "intro--out");
    el.setAttribute("data-state", "playing");
    el.removeAttribute("aria-hidden");
    resetVisual();
    lockScroll(true);

    var stage = el.querySelector(".intro__stage");
    if (!dust) dust = makeDust(el.querySelector(".intro__dust"), stage);
    dust.start();

    try { el.querySelector(".intro__skip").focus({ preventScroll: true }); } catch (e) {}

    if (prefersReduced()) {
      // 모션 최소화: 회전·파티클 없이 '열린 서재' 정지 화면만 보여 주고 버튼으로 닫는다.
      mode = "static";
      setVar("--open", String(OPEN_MAX)); setVar("--k", "1"); setVar("--glow", "0.6");
      setVar("--bloom", "0.6"); setVar("--title", "1"); setVar("--fade", "1");
      el.setAttribute("data-state", "static");
      var f = el.querySelector(".intro__fill"); if (f) f.style.width = "100%";
      var pc = el.querySelector(".intro__pct"); if (pc) pc.textContent = "100%";
      var br = el.querySelector(".intro__bar"); if (br) br.setAttribute("aria-valuenow", "100");
      dust.stop();
      return;
    }

    mode = "play";
    startTs = 0; raf = 0;
    try { el.dataset.start = String(performance.now()); el.dataset.end = ""; } catch (e) {}
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(frame);
  }

  function frame(ts) {
    if (!active || mode !== "play") return;
    if (!startTs) startTs = ts;
    var t = clamp01((ts - startTs) / DUR);
    var p = 0.5 - 0.5 * Math.cos(Math.PI * t);   // 전체 부드러운 가감속 0..1
    var P = p * 100;

    var glow, open, fade, bloom, title;
    if (P <= 20) { glow = P / 20; open = 0; }
    else if (P <= 85) { glow = 1; open = OPEN_MAX * easeInOutCubic((P - 20) / 65); }
    else { glow = 1; open = OPEN_MAX; }
    var k = open / OPEN_MAX;
    fade = P <= 85 ? 1 : 1 - smooth((P - 85) / 15);
    bloom = P <= 20 ? 0 : smooth((P - 20) / 26);
    title = smooth((P - 36) / 26);

    setVar("--p", P.toFixed(2));
    setVar("--glow", glow.toFixed(3));
    setVar("--open", open.toFixed(2));
    setVar("--k", k.toFixed(3));
    setVar("--fade", fade.toFixed(3));
    setVar("--bloom", bloom.toFixed(3));
    setVar("--title", title.toFixed(3));

    var fill = el.querySelector(".intro__fill"); if (fill) fill.style.width = P.toFixed(1) + "%";
    var bar = el.querySelector(".intro__bar"); if (bar) bar.setAttribute("aria-valuenow", String(Math.round(P)));
    var pct = el.querySelector(".intro__pct"); if (pct) pct.textContent = Math.round(P) + "%";
    if (el.__dbg) { el.__dbg.p = P; el.__dbg.open = open; el.__dbg.t = t; }

    if (dust) dust.draw(ts, Math.min(1, 0.18 + 0.9 * glow) * (0.35 + 0.65 * smooth((P - 8) / 40)));

    if (t >= 1) { finish(); return; }
    raf = requestAnimationFrame(frame);
  }

  function hideNow() {
    active = false;
    cancelAnimationFrame(raf);
    if (dust) dust.stop();
    lockScroll(false);
    if (el) {
      el.classList.add("intro--hidden");
      el.setAttribute("data-state", "done");
      el.setAttribute("aria-hidden", "true");
      el.hidden = true;
    }
  }

  function finish() {
    try { if (el) el.dataset.end = String(performance.now()); } catch (e) {}
    active = false;
    cancelAnimationFrame(raf);
    if (dust) dust.stop();
    lockScroll(false);
    if (el) {
      el.style.setProperty("--fade", "0");
      el.setAttribute("data-state", "done");
      el.setAttribute("aria-hidden", "true");
      el.classList.add("intro--hidden");
      el.hidden = true;
    }
    markSeen();
    try { if (document.getElementById("view")) document.getElementById("view").focus({ preventScroll: true }); } catch (e) {}
  }

  /** 건너뛰기 · Esc · 바깥 클릭 */
  function dismiss(immediate) {
    if (!active) return;
    markSeen();
    if (prefersReduced() || immediate || mode === "static") { hideNow(); return; }
    active = false;
    cancelAnimationFrame(raf);
    el.classList.add("intro--out");
    setTimeout(function () { if (!active) hideNow(); }, 340);
  }

  function autoPlay(opts) {
    if (seen()) { hideNow(); return false; }
    if (prefersReduced()) { return false; }
    start(opts);
    return true;
  }

  function play(opts) {
    start(opts || lastOpts || {});
    return true;
  }

  function isActive() { return active; }

  // 테스트·검증용 읽기 전용 훅
  function debug() {
    if (!el) return null;
    return {
      state: el.getAttribute("data-state"),
      p: parseFloat(el.style.getPropertyValue("--p") || "0"),
      open: parseFloat(el.style.getPropertyValue("--open") || "0"),
      glow: parseFloat(el.style.getPropertyValue("--glow") || "0"),
      k: parseFloat(el.style.getPropertyValue("--k") || "0"),
      fade: parseFloat(el.style.getPropertyValue("--fade") || "1"),
      active: active
    };
  }

  root.HaebomIntro = {
    version: "2.0.0",
    DURATION: DUR,
    KEY: SS_KEY,
    autoPlay: autoPlay,
    play: play,
    dismiss: dismiss,
    isActive: isActive,
    seen: seen,
    markSeen: markSeen,
    prefersReduced: prefersReduced,
    debug: debug,
    _setDuration: function (ms) { DUR = ms; }
  };
})(typeof window !== "undefined" ? window : globalThis);
