/*!
 * 책을 나누다 — intro.js  (v3.0.2 · 2027-01-01)
 * ─────────────────────────────────────────────────────────────
 * 황금빛 도서관 문 오프닝 — 매 접속(최상위 진입/새로고침)마다 항상 3.8초 재생(v3.0.2 빠른 가동)
 *   0.00 ~ 2.40s  닫힌 문 중앙 틈새에서 황금빛이 번지며 양문이 열림 + 중앙 진행바 0% → 100%
 *                 "서재의 문을 여는 중 · 0% → 100%" · 타이틀: 책을 나누다 / 모두의 도서관
 *   2.40 ~ 3.35s  문이 활짝 열리며 화면 전체로 황금빛 광선·금가루가 뿜어져 나오는 클라이맥스
 *   3.35 ~ 3.80s  황금빛이 부드럽게 걷히며 홈페이지 최상단(히어로)으로 전환 · scrollTo(0,0)
 *   (위 단계 시각은 DUR 기준 비율 — DUR=3800 이 표준, opts.duration_ms 로 바꿀 수 있다)
 *
 *   HaebomIntro.autoPlay({brand, tagline, duration_ms})  ← 페이지 로드 시 항상 재생(세션 스킵 없음)
 *   HaebomIntro.play(opts)                               ← 다시 보기
 *   HaebomIntro.dismiss(immediate)                       ← 즉시 닫기(immediate=true 면 0ms)
 *   HaebomIntro.debug()                                  ← 테스트용 상태
 *   v2.3.1: OS/브라우저의 '애니메이션 줄이기'(prefers-reduced-motion: reduce) 설정과
 *           무관하게 최상위 홈 진입 시 항상 황금빛 문 연출을 재생한다(사용자 지시).
 *           우측 × 건너뛰기 · Esc 접근성 수단은 그대로 유지.
 *   v2.3.2: 부트 커튼(#intro-boot-curtain) + html.intro-booting을 인트로 첫 프레임이
 *           그려진 직후 해제해, 첫 페인트부터 0ms까지 딥그린·헤더/푸터 노출이 단 1프레임도 없게 한다.
 *           setTexts(opts)로 늦게 도착한 i18n 브랜드/태그라인을 오프닝 타이틀에 반영한다.
 *   v3.0.2: 총 길이 10.0초 → 3.8초로 압축(문 열림·진행바 0~2.4s / 황금빛 폭발 2.4~3.35s /
 *           페이드아웃 3.35~3.8s). 우측 하단 반투명 골드 "바로 입장 ›" 버튼(data-testid="intro-enter")을
 *           누르거나 Enter/Escape 를 누르면 0ms 즉시 메인(홈)으로 들어간다.
 */
(function (root) {
  "use strict";

  var DUR = 3800;
  var OPEN_MAX = 84;          // 도어가 열리는 최대 각도(deg)
  var SS_KEY = "hb2.intro.seen";
  var el = null, raf = 0, startTs = 0, active = false, mode = "play";
  var lastOpts = {};
  var dust = null;
  // v3.0.2 타임라인(기본 3800ms 기준): 0~2400 문 열림·진행바 / 2400~3350 황금빛 폭발 / 3350~3800 페이드아웃
  var T_OPEN = 2400, T_BURST = 2400, T_OUT = 3350, T_END = 3800;

  function prefersReduced() {
    try { return !!(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; }
  }
  function seen() { try { return root.sessionStorage.getItem(SS_KEY) === "1"; } catch (e) { return false; } }
  function markSeen() { try { root.sessionStorage.setItem(SS_KEY, "1"); } catch (e) {} }

  function T(key, fallback) {
    try {
      if (root.HaebomI18n && root.HaebomI18n.has && root.HaebomI18n.has(key)) return root.HaebomI18n.t(key);
    } catch (e) {}
    return fallback;
  }
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function easeInOutCubic(u) { u = clamp01(u); return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; }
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
      grd.addColorStop(0, "rgba(255,250,226,1)");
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
      var n = w < 700 ? 34 : (w < 1300 ? 56 : 78);
      parts = [];
      for (var i = 0; i < n; i++) parts.push(newPart(true));
      last = 0;
    }
    function start() { sprite = makeSprite(); resize(); seed(); }
    function draw(ts, intensity, burst) {
      if (!sprite || !w) return;
      var dt = last ? Math.min(0.05, (ts - last) / 1000) : 0.016;
      last = ts;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = "lighter";
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i];
        var sp = 1 + 2.6 * (burst || 0);
        p.y += p.vy * dt * sp;
        p.x += (p.vx + Math.sin(ts / 1300 + p.ph) * 6) * dt * sp;
        if (p.y < -24 || p.x < -24 || p.x > w + 24) { parts[i] = newPart(false); if (burst) parts[i].y = h * (0.25 + Math.random() * 0.7); continue; }
        var tw = 0.55 + 0.45 * Math.sin(ts / 620 * p.sp + p.ph);
        var alpha = p.a * tw * intensity;
        if (alpha <= 0.004) continue;
        ctx.globalAlpha = Math.min(1, alpha);
        var s = p.r * 4.4 * (1 + 0.55 * (burst || 0));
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
        '<div class="intro__burst" aria-hidden="true"></div>' +
        '<div class="intro__flash" aria-hidden="true"></div>' +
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
      '<button type="button" class="intro__enter" data-testid="intro-enter">' +
        '<span class="intro__enter-label" data-testid="intro-enter-label"></span>' +
      '</button>' +
      '<div class="intro__progress">' +
        '<div class="intro__bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-label="loading" data-testid="intro-bar">' +
          '<span class="intro__fill"></span>' +
        '</div>' +
        '<div class="intro__meta">' +
          '<span class="intro__loading" data-testid="intro-loading"></span>' +
          '<span class="intro__dot" aria-hidden="true">·</span>' +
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
    var en = el.querySelector(".intro__enter-label"); if (en) en.textContent = T("intro.enter", "바로 입장 ›");
    var ld = el.querySelector(".intro__loading"); if (ld) ld.textContent = T("intro.loading", "서재의 문을 여는 중");
    el.setAttribute("aria-label", T("intro.aria", "도서관의 황금빛 문이 열립니다"));
  }

  function ensure(opts) {
    if (!el) {
      el = build(opts);
      document.body.appendChild(el);
      el.querySelector(".intro__skip").addEventListener("click", function (e) { e.stopPropagation(); dismiss(); });
      // v3.0.2 — "바로 입장 ›" : 클릭/터치 즉시 0ms 메인 진입
      el.querySelector(".intro__enter").addEventListener("click", function (e) { e.stopPropagation(); dismiss(true); });
      el.addEventListener("click", function (e) { if (e.target === el) dismiss(); });
      document.addEventListener("keydown", function (e) {
        if (active && (e.key === "Escape" || e.key === "Esc" || e.key === "Enter")) { e.preventDefault(); dismiss(true); }
      });
      root.addEventListener("resize", function () {
        if (active && dust) dust.resize();
      });
    }
    fillTexts(opts);
    return el;
  }

  function setVar(k, v) { el.style.setProperty(k, v); }
  /** v2.3.2 — 부트 커튼과 html.intro-booting(헤더/메인/푸터 숨김) 해제 */
  function releaseBoot() {
    try { document.documentElement.classList.remove("intro-booting"); } catch (e) {}
    var c = document.getElementById("intro-boot-curtain");
    if (c && c.parentNode) c.parentNode.removeChild(c);
  }
  function lockScroll(on) {
    try { document.documentElement.classList.toggle("intro-lock", !!on); } catch (e) {}
  }

  function resetVisual() {
    setVar("--p", "0"); setVar("--glow", "0"); setVar("--open", "0");
    setVar("--k", "0"); setVar("--fade", "1"); setVar("--bloom", "0"); setVar("--title", "0"); setVar("--burst", "0");
    var fill = el.querySelector(".intro__fill"); if (fill) fill.style.width = "0%";
    var bar = el.querySelector(".intro__bar"); if (bar) bar.setAttribute("aria-valuenow", "0");
    var pct = el.querySelector(".intro__pct"); if (pct) pct.textContent = "0%";
  }

  function start(opts) {
    opts = opts || {};
    lastOpts = opts;
    ensure(opts);
    DUR = Math.max(2000, parseInt(opts.duration_ms, 10) || DUR);
    OPEN_MAX = Math.min(88, Math.max(30, parseFloat(opts.door_open_deg) || OPEN_MAX));
    // 단계 시각(ms) — v3.0.2 표준(DUR=3800) 기준 비율 유지
    //   0~63.16% 문 열림·진행바(2400) · 63.16~88.16% 황금빛 폭발(2400~3350) · 88.16~100% 페이드아웃(3350~3800)
    T_OPEN = Math.round(DUR * 0.6316); T_BURST = T_OPEN;
    T_OUT = Math.round(DUR * 0.8816); T_END = DUR;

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

    // v2.3.1: prefers-reduced-motion: reduce 여도 정지 화면으로 건너뛰지 않고
    //          항상 실제 애니메이션(play)으로 재생한다. (건너뛰기 × · Esc · 바로 입장 › 는 유지)
    mode = "play";
    startTs = 0; raf = 0;
    try { el.dataset.start = String(performance.now()); el.dataset.end = ""; } catch (e) {}
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(frame);
    // v2.3.2: 인트로 첫 프레임이 그려진 뒤 부트 커튼·intro-booting 해제(그전엔 커튼이 전체를 덮고 있음)
    requestAnimationFrame(function () { requestAnimationFrame(releaseBoot); });
  }

  function frame(ts) {
    if (!active || mode !== "play") return;
    // v2.3.1: 실측 시작 시각(data-start)을 같은 rAF 프레임 시각 기준으로 기록해
    //          data-end - data-start 가 실제 연출 길이(DUR, v3.0.2 기본 3.8초)와 일치하게 한다.
    if (!startTs) { startTs = ts; try { el.dataset.start = String(Math.round(ts * 100) / 100); } catch (e) {} }
    var ms = ts - startTs;
    if (ms < 0) ms = 0;
    var prog = clamp01(ms / T_OPEN);              // 0..2.4s 문 열림·버퍼링 0→100%
    var P = prog * 100;
    var open = OPEN_MAX * easeInOutCubic(prog);   // 0..2.4s 문이 천천히 열림
    var k = open / OPEN_MAX;

    // 황금빛 클라이맥스(2.4~3.35s) → 부드럽게 걷힘(3.35~3.8s)
    var burstIn = smooth((ms - T_BURST) / Math.max(1, Math.min(450, T_OUT - T_BURST)));
    var burstOut = 1 - smooth((ms - T_OUT) / Math.max(1, (T_END - T_OUT) * 0.78));
    var burst = ms < T_BURST ? 0 : (ms < T_OUT ? burstIn : Math.max(0, burstOut));
    var fade = ms < T_OUT ? 1 : 1 - smooth((ms - T_OUT) / Math.max(1, T_END - T_OUT));
    // 타이틀: DUR 의 17%→26% 등장 · 94%→99.2% 퇴장 (10초 표준 1700→2600 · 9400→9920 과 동일 비율)
    var tIn = DUR * 0.17, tInDur = Math.max(120, DUR * 0.09);
    var tOut = DUR * 0.94, tOutDur = Math.max(80, DUR * 0.052);
    var title = smooth((ms - tIn) / tInDur) * (ms < tOut ? 1 : 1 - smooth((ms - tOut) / tOutDur));
    var glow = ms < T_OPEN ? (0.25 + 0.75 * smooth(prog * 1.05)) : (1 + 0.9 * burst);
    var bloom = ms < T_BURST ? smooth(prog * 1.3) * 0.55 : (0.55 + 0.45 * burst);
    var titleScale = 1;

    setVar("--p", (P + (burst > 0 ? 0 : 0)).toFixed(2));
    setVar("--glow", glow.toFixed(3));
    setVar("--open", open.toFixed(2));
    setVar("--k", k.toFixed(3));
    setVar("--fade", fade.toFixed(3));
    setVar("--bloom", bloom.toFixed(3));
    setVar("--title", title.toFixed(3));
    setVar("--burst", burst.toFixed(3));
    setVar("--titleScale", titleScale.toFixed(3));

    var fill = el.querySelector(".intro__fill"); if (fill) fill.style.width = (P * (ms < T_OPEN ? 1 : 1)).toFixed(1) + "%";
    var bar = el.querySelector(".intro__bar"); if (bar) bar.setAttribute("aria-valuenow", String(Math.round(P)));
    var pct = el.querySelector(".intro__pct"); if (pct) pct.textContent = Math.round(P) + "%";
    if (el.__dbg) { el.__dbg.ms = ms; el.__dbg.p = P; el.__dbg.open = open; el.__dbg.burst = burst; el.__dbg.t = ms / DUR; }

    if (dust) dust.draw(ts, Math.min(1.6, 0.16 + 0.55 * glow + 1.05 * burst), burst);

    if (ms >= T_END) { finish(); return; }
    raf = requestAnimationFrame(frame);
  }

  function hideNow() {
    active = false;
    cancelAnimationFrame(raf);
    if (dust) dust.stop();
    lockScroll(false);
    releaseBoot();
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
    releaseBoot();
    if (el) {
      el.style.setProperty("--fade", "0");
      el.setAttribute("data-state", "done");
      el.setAttribute("aria-hidden", "true");
      el.classList.add("intro--hidden");
      el.hidden = true;
    }
    markSeen();
    try { window.scrollTo(0, 0); } catch (e) {}
    try { if (document.getElementById("view")) document.getElementById("view").focus({ preventScroll: true }); } catch (e) {}
    try { root.dispatchEvent(new CustomEvent("haebom:intro-done")); } catch (e) {}
  }

  /** 건너뛰기 · Esc · 바깥 클릭 → 즉시 홈으로 */
  function dismiss(immediate) {
    if (!active) return;
    markSeen();
    if (prefersReduced() || immediate || mode === "static") { hideNow(); try { window.scrollTo(0, 0); } catch (e) {} return; }
    active = false;
    cancelAnimationFrame(raf);
    if (dust) dust.stop();
    el.classList.add("intro--out");
    setTimeout(function () { if (!active) { hideNow(); try { window.scrollTo(0, 0); } catch (e) {} } }, 320);
  }

  /** 페이지 로드마다 항상 재생 — 세션 스킵 없음 · prefers-reduced-motion 이어도 항상 재생(v2.3.1) */
  function autoPlay(opts) {
    start(opts || {});
    return true;
  }

  function play(opts) {
    start(opts || lastOpts || {});
    return true;
  }

  /** v2.3.2 — 오프닝이 먼저 뜨고 i18n 사전이 늦게 도착하면 타이틀 텍스트만 갱신 */
  function setTexts(opts) {
    if (!el) return;
    fillTexts(opts);
  }

  function isActive() { return active; }

  // 테스트·검증용 읽기 전용 훅
  function debug() {
    if (!el) return null;
    var ms = 0; try { ms = startTs ? (performance.now() - startTs) : 0; } catch (e) {}
    return {
      state: el.getAttribute("data-state"),
      ms: Math.round(ms),
      p: parseFloat(el.style.getPropertyValue("--p") || "0"),
      open: parseFloat(el.style.getPropertyValue("--open") || "0"),
      glow: parseFloat(el.style.getPropertyValue("--glow") || "0"),
      burst: parseFloat(el.style.getPropertyValue("--burst") || "0"),
      k: parseFloat(el.style.getPropertyValue("--k") || "0"),
      fade: parseFloat(el.style.getPropertyValue("--fade") || "1"),
      active: active,
      duration: DUR,
      phases: { open: T_OPEN, burst: T_BURST, out: T_OUT, end: T_END }
    };
  }

  root.HaebomIntro = {
    version: "3.0.2",
    DURATION: DUR,
    KEY: SS_KEY,
    autoPlay: autoPlay,
    play: play,
    dismiss: dismiss,
    setTexts: setTexts,
    isActive: isActive,
    seen: seen,
    markSeen: markSeen,
    prefersReduced: prefersReduced,
    debug: debug,
    _setDuration: function (ms) { DUR = ms; }
  };
})(typeof window !== "undefined" ? window : globalThis);
