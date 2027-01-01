/*!
 * 책을 나누다 — audiobook-player.js  (v2.1 · 2027-01-01 · v2.2 호환 · v3.0.4 모바일 즉시 재생 보장)
 * ─────────────────────────────────────────────────────────────
 * 실제 MP3 오디오북 플레이어 (완역해설 7종 · 140트랙)
 *   · 하단 고정 미니 플레이어 + 전체 트랙 목록 시트
 *   · 재생/일시정지 · 이전/다음 트랙 · 진행 슬라이더 · 배속 0.8×~2.0×
 *   · 취침 타이머 15/30/60분 · localStorage 이어듣기 · 트랙 종료 시 다음 트랙 자동 재생
 *
 *   v3.0.4 — 모바일(Android WebView · iOS Safari) 즉시 재생 보장
 *     · loadTrack()에서 audio.src 설정 + load() 직후, 사용자 클릭 제스처 스택 안에서 곧바로 audio.play() 호출
 *       (이전에는 loadedmetadata 비동기 콜백에서 play()를 불러 모바일 정책에 막혔음)
 *     · loadedmetadata에서는 pendingSeek(이어듣기 위치)만 이동
 *     · play() 거부(NotAllowedError) 시에만 '재생 버튼을 눌러 주세요' + ▶ 버튼 금빛 펄스 강조
 *     · 로딩 중 '불러오는 중…' 상태 표시 · error 이벤트 시 오류 코드 + '↻ 다시 시도' 버튼
 *
 *   HaebomAudio.configure({ catalog })          ← data/catalog.json
 *   HaebomAudio.open(bookId, {autoplay, startIndex, sheet})
 *   HaebomAudio.playIndex(i) / .toggle() / .pause() / .close()
 *   HaebomAudio.debug()                         ← 테스트용 상태
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) { module.exports = factory(); }
  else { root.HaebomAudio = factory(); }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  var root = (typeof window !== "undefined" ? window : globalThis);
  var LS_KEY = "hb21.audio.v1";
  var SPEEDS = [0.8, 1.0, 1.25, 1.5, 1.75, 2.0];
  var TIMERS = [0, 15, 30, 60];
  var cat = null;
  var audio = null;
  var el = null, sheetEl = null;
  var cur = { bookId: null, index: 0, book: null, ready: false, loading: false, error: false, needsTap: false, statusText: "" };
  var speedIdx = 1, timerMin = 0, timerEnd = 0, timerTick = null, tickInt = null;
  var lastSave = 0, pendingSeek = 0, built = false;

  function L(key, fallback, vars) {
    try {
      if (root.HaebomI18n && typeof root.HaebomI18n.t === "function") {
        var v = root.HaebomI18n.t(key, vars || null, undefined);
        if (v && v !== key) return v;
      }
    } catch (e) {}
    return fallback;
  }
  function loadingText() { return L("player.loading", "불러오는 중…"); }
  function tapText() { return L("player.tap_play", "재생 버튼을 눌러 주세요."); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function fmt(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    var m = Math.floor(sec / 60), s = sec % 60;
    if (m >= 60) return Math.floor(m / 60) + ":" + (m % 60 < 10 ? "0" : "") + (m % 60) + ":" + (s < 10 ? "0" : "") + s;
    return m + ":" + (s < 10 ? "0" : "") + s;
  }
  function books() { return (cat && cat.books) || []; }
  function findBook(id) {
    var b = books();
    for (var i = 0; i < b.length; i++) if (b[i].id === id) return b[i];
    return null;
  }
  function saved() {
    try { return JSON.parse(localStorage.getItem(LS_KEY) || "null") || {}; } catch (e) { return {}; }
  }
  function save() {
    if (!cur.bookId || !audio) return;
    try {
      localStorage.setItem(LS_KEY, JSON.stringify({
        bookId: cur.bookId, index: cur.index, time: audio.currentTime || 0,
        speed: SPEEDS[speedIdx], at: Date.now()
      }));
    } catch (e) {}
  }

  // ───────────────────────── DOM ─────────────────────────
  function build() {
    if (built) return;
    built = true;
    audio = document.createElement("audio");
    audio.id = "abp-audio";
    audio.setAttribute("data-testid", "abp-audio");
    audio.preload = "metadata";
    audio.style.display = "none";
    document.body.appendChild(audio);

    el = document.createElement("div");
    el.className = "abp";
    el.id = "abp";
    el.setAttribute("data-testid", "abp");
    el.setAttribute("role", "region");
    el.setAttribute("aria-label", L("player.aria", "오디오북 플레이어"));
    el.innerHTML =
      '<div class="wrap abp__inner">' +
        '<div class="abp__cover"><img alt="" data-abp="cover"></div>' +
        '<div class="abp__info">' +
          '<p class="abp__title" data-abp="title"></p>' +
          '<p class="abp__track" data-abp="track"></p>' +
          '<div class="abp__seek-row">' +
            '<span class="abp__time" data-abp="cur">0:00</span>' +
            '<input type="range" class="abp__seek" data-abp="seek" data-testid="abp-seek" min="0" max="1000" step="1" value="0" aria-label="' + esc(L("player.seek", "재생 위치")) + '">' +
            '<span class="abp__time" data-abp="dur">0:00</span>' +
          '</div>' +
          '<span class="abp__status" data-abp="status" data-testid="abp-status" role="status" aria-live="polite"></span>' +
        '</div>' +
        '<div class="abp__ctrl">' +
          '<button type="button" class="abp__btn" data-abp="prev" data-testid="abp-prev" aria-label="' + esc(L("player.prev", "이전 트랙")) + '">⏮</button>' +
          '<button type="button" class="abp__btn abp__btn--play" data-abp="play" data-testid="abp-play" aria-label="' + esc(L("player.play", "재생")) + '">▶</button>' +
          '<button type="button" class="abp__btn" data-abp="next" data-testid="abp-next" aria-label="' + esc(L("player.next", "다음 트랙")) + '">⏭</button>' +
          '<button type="button" class="abp__btn" data-abp="speed" data-testid="abp-speed" title="' + esc(L("player.speed", "배속")) + '">1.0×</button>' +
          '<button type="button" class="abp__btn" data-abp="timer" data-testid="abp-timer" title="' + esc(L("player.timer", "취침 타이머")) + '">⏱</button>' +
          '<button type="button" class="abp__btn abp__btn--retry" data-abp="retry" data-testid="abp-retry" title="' + esc(L("player.retry", "다시 시도")) + '" hidden>↻ ' + esc(L("player.retry", "다시 시도")) + '</button>' +
          '<button type="button" class="abp__btn" data-abp="list" data-testid="abp-list" title="' + esc(L("player.list", "트랙 목록")) + '">☰</button>' +
          '<button type="button" class="abp__btn" data-abp="close" data-testid="abp-close" title="' + esc(L("player.close", "닫기")) + '">✕</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(el);

    sheetEl = document.createElement("div");
    sheetEl.className = "abp-sheet";
    sheetEl.id = "abp-sheet";
    sheetEl.setAttribute("data-testid", "abp-sheet");
    sheetEl.innerHTML =
      '<div class="abp-sheet__backdrop" data-abp="sheet-close"></div>' +
      '<div class="abp-sheet__panel" role="dialog" aria-modal="true" aria-label="' + esc(L("player.list_title", "트랙 목록")) + '">' +
        '<div class="abp-sheet__head">' +
          '<div><h2 data-abp="sheet-title">' + esc(L("player.list_title", "트랙 목록")) + '</h2><p class="abp-sheet__sub" data-abp="sheet-sub"></p></div>' +
          '<button type="button" class="abp-sheet__close" data-abp="sheet-close" aria-label="' + esc(L("player.close", "닫기")) + '">✕</button>' +
        '</div>' +
        '<ol class="abp-sheet__list" data-abp="sheet-list" data-testid="abp-tracklist"></ol>' +
      '</div>';
    document.body.appendChild(sheetEl);

    // events
    q("play").addEventListener("click", toggle);
    q("prev").addEventListener("click", prev);
    q("next").addEventListener("click", next);
    q("speed").addEventListener("click", cycleSpeed);
    q("timer").addEventListener("click", cycleTimer);
    q("list").addEventListener("click", function () { toggleSheet(); });
    q("close").addEventListener("click", close);
    q("retry").addEventListener("click", retryTrack);
    q("seek").addEventListener("input", function () {
      if (!audio || !isFinite(audio.duration) || audio.duration <= 0) return;
      audio.currentTime = (parseInt(q("seek").value, 10) / 1000) * audio.duration;
      updateTime();
    });
    Array.prototype.forEach.call(sheetEl.querySelectorAll("[data-abp='sheet-close']"), function (n) {
      n.addEventListener("click", function () { toggleSheet(false); });
    });

    audio.addEventListener("loadedmetadata", function () {
      cur.ready = true;
      // v3.0.4 — 여기(비동기 콜백)서는 play()를 부르지 않는다. pendingSeek(이어듣기 위치)만 이동한다.
      if (pendingSeek > 0 && isFinite(audio.duration)) {
        try { audio.currentTime = Math.min(pendingSeek, Math.max(0, audio.duration - 1)); } catch (e) {}
      }
      pendingSeek = 0;
      updateTime();
    });
    audio.addEventListener("durationchange", updateTime);
    audio.addEventListener("loadstart", function () {
      if (!cur.loading && !cur.error) setLoading(true);
    });
    audio.addEventListener("waiting", function () { if (!cur.error) setLoading(true); });
    audio.addEventListener("canplay", function () { setLoading(false); });
    audio.addEventListener("playing", function () {
      setLoading(false);
      clearTap();
      if (cur.statusText === tapText()) setStatus("");
      updatePlayBtn();
    });
    audio.addEventListener("timeupdate", function () {
      updateTime();
      var now = Date.now();
      if (now - lastSave > 4000) { lastSave = now; save(); }
    });
    audio.addEventListener("play", function () { clearTap(); updatePlayBtn(); });
    audio.addEventListener("pause", function () { updatePlayBtn(); save(); });
    audio.addEventListener("ended", function () {
      var list = (cur.book && cur.book.audio && cur.book.audio.list) || [];
      if (cur.index + 1 < list.length) playIndex(cur.index + 1, true);
      else { updatePlayBtn(); save(); }
    });
    audio.addEventListener("error", function () {
      var code = (audio.error && audio.error.code) || 0;
      if (code === 1) return; // MEDIA_ERR_ABORTED — 새 트랙 로드로 이전 요청이 취소된 경우
      cur.loading = false; cur.error = true;
      clearTap();
      if (el) { el.classList.remove("is-loading"); el.classList.add("is-error"); el.setAttribute("aria-busy", "false"); }
      var msg = L("player.error", "오디오를 불러오지 못했습니다.");
      if (code) msg += " (" + L("player.error_code", "오류 코드 {code}", { code: code }) + ")";
      setStatus(msg);
      if (q("retry")) q("retry").hidden = false;
    });
    root.addEventListener("pagehide", save);
    try {
      var s = saved();
      if (s && typeof s.speed === "number") {
        var si = SPEEDS.indexOf(s.speed);
        if (si >= 0) speedIdx = si;
      }
    } catch (e) {}
    refreshLabels();
  }

  function q(name) { return el.querySelector("[data-abp='" + name + "']"); }
  function sq(name) { return sheetEl.querySelector("[data-abp='" + name + "']"); }
  function setStatus(txt) {
    cur.statusText = txt || "";
    var n = q("status");
    if (n) n.textContent = cur.statusText;
  }
  // v3.0.4 — 로딩 상태: '불러오는 중…'을 바로 보여 사용자가 멈춘 줄 알지 않게 한다.
  function setLoading(on) {
    on = !!on;
    cur.loading = on;
    if (el) {
      el.classList.toggle("is-loading", on);
      el.setAttribute("aria-busy", on ? "true" : "false");
    }
    if (on) {
      if (!cur.error) setStatus(loadingText());
    } else if (cur.statusText.indexOf(loadingText()) === 0) {
      setStatus("");
    }
  }
  // v3.0.4 — play() 거부(NotAllowedError) 시 ▶ 재생 버튼을 눈에 띄게 강조
  function clearTap() {
    cur.needsTap = false;
    if (el) el.classList.remove("needs-tap");
    var pb = q("play");
    if (pb) pb.removeAttribute("data-needs-tap");
  }
  function markTap() {
    cur.needsTap = true;
    if (el) { el.classList.remove("is-loading"); el.classList.add("needs-tap"); el.setAttribute("aria-busy", "false"); }
    var pb = q("play");
    if (pb) pb.setAttribute("data-needs-tap", "true");
    setStatus(tapText());
  }

  function keyFor(b, i) { return b.audio.base + b.audio.list[i].file; }

  function show() { if (el) el.classList.add("is-open"); }

  function refreshLabels() {
    if (!built) return;
    var sp = SPEEDS[speedIdx];
    q("speed").textContent = (sp % 1 === 0 ? sp.toFixed(1) : String(sp)) + "×";
    q("timer").textContent = timerMin ? ("⏱ " + timerMin + "m") : "⏱";
    q("timer").classList.toggle("is-on", timerMin > 0);
    q("play").setAttribute("aria-label", L("player.play", "재생"));
    q("prev").setAttribute("aria-label", L("player.prev", "이전 트랙"));
    q("next").setAttribute("aria-label", L("player.next", "다음 트랙"));
    if (cur.book && cur.book.audio) renderSheetList();
  }

  function updatePlayBtn() {
    var playing = audio && !audio.paused && !audio.ended;
    q("play").textContent = playing ? "❚❚" : "▶";
    q("play").setAttribute("aria-label", playing ? L("player.pause", "일시정지") : L("player.play", "재생"));
    q("play").setAttribute("data-playing", playing ? "true" : "false");
  }

  function updateTime() {
    if (!audio) return;
    var dur = isFinite(audio.duration) ? audio.duration : 0;
    var curT = audio.currentTime || 0;
    q("cur").textContent = fmt(curT);
    q("dur").textContent = dur ? fmt(dur) : "0:00";
    if (dur > 0) q("seek").value = String(Math.round((curT / dur) * 1000));
  }

  function renderSheetList() {
    var b = cur.book;
    if (!b || !b.audio) return;
    var list = b.audio.list || [];
    sq("sheet-title").textContent = (root.HaebomI18n && root.HaebomI18n.lang && root.HaebomI18n.lang() !== "ko") ? b.title_en : b.title;
    sq("sheet-sub").textContent = (b.audio.tracks + " " + L("player.tracks_unit", "트랙") + " · " + b.audio.duration_text + " · " + L("player.now", "지금 재생"));
    var html = "";
    for (var i = 0; i < list.length; i++) {
      var t = list[i];
      html += '<li><button type="button" class="track-item' + (i === cur.index ? " is-current" : "") + '" data-sheet-track="' + i + '" data-testid="sheet-track-' + i + '">' +
        '<span class="n">' + (i + 1 < 10 ? "0" : "") + (i + 1) + '</span><span class="t">' + esc(t.title) + '</span><span class="d">' + fmt(t.sec) + '</span></button></li>';
    }
    sq("sheet-list").innerHTML = html;
    Array.prototype.forEach.call(sheetEl.querySelectorAll("[data-sheet-track]"), function (btn) {
      btn.addEventListener("click", function () {
        playIndex(parseInt(btn.getAttribute("data-sheet-track"), 10) || 0, true);
      });
    });
  }

  function toggleSheet(force) {
    if (!sheetEl) return;
    var open = (force === undefined) ? !sheetEl.classList.contains("is-open") : !!force;
    sheetEl.classList.toggle("is-open", open);
    // 시트는 미니 플레이어 위에 띄운다(플레이어 조작 가능)
    if (open && el) sheetEl.style.bottom = Math.max(0, el.offsetHeight) + "px";
    else sheetEl.style.bottom = "";
    if (open) renderSheetList();
  }

  function setBookUI(b) {
    q("cover").src = b.cover;
    q("cover").alt = b.title + " " + L("player.cover_alt", "표지");
    q("title").textContent = (root.HaebomI18n && root.HaebomI18n.lang && root.HaebomI18n.lang() !== "ko") ? b.title_en : b.title;
  }

  function updateTrackUI() {
    var b = cur.book;
    if (!b || !b.audio) return;
    var tr = b.audio.list[cur.index] || { title: "" };
    q("track").textContent = (cur.index + 1) + " / " + b.audio.list.length + " · " + tr.title;
    if (root.HaebomAudio && root.HaebomAudio._onTrack) { try { root.HaebomAudio._onTrack(b, cur.index); } catch (e) {} }
  }

  // ───────────────────────── playback ─────────────────────────
  function loadTrack(i, autoplay, time) {
    var b = cur.book;
    if (!b || !b.audio) return;
    var list = b.audio.list;
    if (i < 0 || i >= list.length) return;
    cur.index = i;
    cur.ready = false;
    cur.error = false;
    pendingSeek = time || 0;
    clearTap();
    if (el) el.classList.remove("is-error");
    if (q("retry")) q("retry").hidden = true;
    audio.src = keyFor(b, i);
    audio.playbackRate = SPEEDS[speedIdx];
    try { audio.load(); } catch (e) {}
    updateTrackUI();
    renderSheetList();
    setLoading(true);
    if (pendingSeek > 0) setStatus(loadingText() + " · " + L("player.resume", "이어듣기"));
    // v3.0.4 — 모바일 브라우저(Android WebView · iOS Safari)는 클릭 제스처 스택 밖의 play()를 NotAllowedError로 막는다.
    //            autoplay면 여기서, 즉 사용자 클릭 처리 도중에 곧바로 audio.play()를 호출한다.
    if (autoplay) doPlay();
  }

  function doPlay() {
    if (!audio) return;
    clearTap();
    var p;
    try { p = audio.play(); } catch (err) { onPlayError(err); return; }
    if (p && typeof p.then === "function") p.then(updatePlayBtn, onPlayError);
  }

  function onPlayError(err) {
    var name = (err && err.name) || "";
    if (name === "AbortError") return; // 새 트랙 로드가 앞선 재생 요청을 대체한 정상 흐름
    if (name === "NotAllowedError") { markTap(); return; }
    if (cur.error) return; // error 이벤트가 이미 오류 코드·다시 시도 버튼을 표시했다
    // 그 밖의 재생 실패(NotSupportedError 등)
    cur.loading = false; cur.error = true;
    if (el) { el.classList.remove("is-loading"); el.classList.add("is-error"); el.setAttribute("aria-busy", "false"); }
    setStatus(L("player.error", "오디오를 불러오지 못했습니다.") + (err && err.message ? " (" + err.message + ")" : ""));
    if (q("retry")) q("retry").hidden = false;
  }

  function retryTrack() {
    if (!cur.book) return;
    cur.error = false;
    loadTrack(cur.index, true, 0);
  }

  function playIndex(i, autoplay) {
    build();
    loadTrack(i, autoplay !== false, 0);
    save();
  }

  function open(bookId, opts) {
    build();
    opts = opts || {};
    var b = findBook(bookId);
    if (!b || !b.audio) return false;
    show();
    if (cur.bookId === bookId && audio.src && !cur.error && !audio.error) {
      if (opts.startIndex != null) playIndex(opts.startIndex, opts.autoplay !== false);
      else if (opts.autoplay !== false) { doPlay(); }
      if (opts.sheet) toggleSheet(true);
      return true;
    }
    cur.bookId = bookId; cur.book = b;
    setBookUI(b);
    var s = saved();
    var idx = (opts.startIndex != null) ? opts.startIndex : ((s.bookId === bookId && typeof s.index === "number") ? s.index : 0);
    var time = (opts.startIndex == null && s.bookId === bookId && typeof s.time === "number") ? s.time : 0;
    var list = b.audio.list || [];
    if (idx < 0 || idx >= list.length) idx = 0;
    loadTrack(idx, opts.autoplay !== false, time);
    if (opts.sheet) toggleSheet(true);
    return true;
  }

  function toggle() {
    if (!audio || !cur.book) return;
    if (cur.error) { retryTrack(); return; }
    if (audio.paused) { doPlay(); } else { audio.pause(); }
  }
  function pause() { if (audio && !audio.paused) audio.pause(); }
  function prev() {
    if (!audio || !cur.book) return;
    if (audio.currentTime > 3) { audio.currentTime = 0; return; }
    if (cur.index > 0) playIndex(cur.index - 1, true);
  }
  function next() {
    if (!audio || !cur.book) return;
    var list = cur.book.audio.list;
    if (cur.index + 1 < list.length) playIndex(cur.index + 1, true);
  }
  function cycleSpeed() {
    speedIdx = (speedIdx + 1) % SPEEDS.length;
    if (audio) audio.playbackRate = SPEEDS[speedIdx];
    refreshLabels();
    save();
    setStatus(L("player.speed", "배속") + " " + SPEEDS[speedIdx] + "×");
  }
  function cycleTimer() {
    var i = TIMERS.indexOf(timerMin);
    timerMin = TIMERS[(i + 1) % TIMERS.length];
    stopTimerTicks();
    if (timerMin > 0) {
      timerEnd = Date.now() + timerMin * 60000;
      tickInt = setInterval(function () {
        var left = timerEnd - Date.now();
        if (left <= 0) {
          pause(); stopTimerTicks(); timerMin = 0; refreshLabels(); setStatus(L("player.timer_done", "취침 타이머 종료 · 재생을 멈췄습니다."));
          return;
        }
        var m = Math.floor(left / 60000), s = Math.floor((left % 60000) / 1000);
        q("timer").textContent = "⏱ " + m + ":" + (s < 10 ? "0" : "") + s;
      }, 1000);
      setStatus(L("player.timer_on", "취침 타이머 " + timerMin + "분"));
    } else {
      setStatus("");
    }
    refreshLabels();
    if (timerMin > 0) q("timer").textContent = "⏱ " + timerMin + "m";
  }
  function stopTimerTicks() { if (tickInt) { clearInterval(tickInt); tickInt = null; } timerEnd = 0; }

  function close() {
    pause();
    clearTap();
    if (el) el.classList.remove("is-open");
    toggleSheet(false);
    save();
  }

  function configure(opts) { cat = (opts && opts.catalog) || cat; return cat; }

  function debug() {
    return {
      bookId: cur.bookId, index: cur.index,
      src: audio ? audio.src : "",
      paused: audio ? audio.paused : true,
      currentTime: audio ? audio.currentTime : 0,
      duration: audio && isFinite(audio.duration) ? audio.duration : 0,
      readyState: audio ? audio.readyState : 0,
      speed: SPEEDS[speedIdx], timerMin: timerMin,
      open: el ? el.classList.contains("is-open") : false,
      sheetOpen: sheetEl ? sheetEl.classList.contains("is-open") : false,
      loading: !!cur.loading,
      needsTap: !!cur.needsTap,
      error: !!cur.error,
      errorCode: (audio && audio.error) ? audio.error.code : 0,
      statusText: cur.statusText || "",
      retryVisible: !!(el && q("retry") && !q("retry").hidden)
    };
  }

  return {
    version: "2.1.0",
    LS_KEY: LS_KEY,
    configure: configure,
    open: open,
    playIndex: playIndex,
    toggle: toggle,
    pause: pause,
    prev: prev,
    next: next,
    cycleSpeed: cycleSpeed,
    cycleTimer: cycleTimer,
    toggleSheet: toggleSheet,
    close: close,
    refreshLabels: refreshLabels,
    debug: debug,
    _audio: function () { return audio; }
  };
});
