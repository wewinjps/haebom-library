/*!
 * 해봄 공용 모듈 · haebom-community.js  (v1.0 · 2026-12-31)
 * ─────────────────────────────────────────────────────────────
 * site_id + work_id 단위로 동작하는  [하트(공감 수치) + 공유 댓글 + 욕설·비방 자동 감시]
 * 위젯. 어느 정적 사이트에나 <script> 한 줄로 붙여 쓴다.
 *
 *   HaebomCommunity.init(config)          ← config/community.json 객체
 *   HaebomCommunity.mount(el, {workId, workTitle})  ← 위젯 그리기 (Promise)
 *   HaebomCommunity.moderate('글')        ← { verdict:'allow'|'hide'|'block', reason, masked }
 *   HaebomCommunity.status()              ← { mode:'shared'|'local', label }
 *
 * 감시 3단계
 *   1) BLOCK  — 욕설·혐오·스팸: 글이 올라가지 않음(게시 차단) + 경고 +1
 *   2) HIDE   — 비방·모욕: 글이 '가림 처리'되어 사유와 함께 흐리게 표시 + 경고 +1
 *   3) 경고 3회 누적 → 이 기기에서 24시간 작성 일시 제한 + 관리자 검토 대기열 기록
 *
 * 저장소
 *   · 공유 모드: config.api_base + /api/community/*  (donjul-api 장착용 스펙은 api/ 폴더)
 *                → GET summary · POST heart · GET/POST comments
 *   · 로컬 모드: 서버가 없거나 응답이 없으면 자동 폴백 — localStorage 에만 저장하며
 *                화면에 "공유 서버 연동 준비됨 · 현재는 이 기기에서만 저장" 이라고 정직하게 표기.
 *   개인정보 수집 0: 닉네임(선택)·본문·익명 기기ID(무작위)만 다룬다. 이메일·전화·계정 없음.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) { module.exports = factory(); }
  else { root.HaebomCommunity = factory(); }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  var CFG = {};
  var RUNTIME = { checked: false, mode: "local", detail: "" };

  // ───────────────────────── 감시 사전 (한국어·영어) ─────────────────────────
  var BLOCK_RULES = [
    { label: "욕설(한국어)",
      re: /씨\s*발|시\s*발|씨\s*팔|씨빨|ㅅㅂ|ㅆㅂ|씹\s*(년|놈|새끼|창|탕|할)?|좆|좃|개\s*새끼|개\s*색끼|개\s*쌕|병신|ㅂㅅ|븅신|미친\s*(놈|년|새끼)|뒈져|뒤져|죽어라|죽어\s*버려|꺼져라?|지랄|닥쳐|엿\s*먹|창녀|걸레\s*년|쌍\s*년|쌍\s*놈|호로\s*새끼|빡대가리|왕따\s*시켜|자살\s*해/ },
    { label: "욕설(영어)",
      re: /\b(f+u+c+k+|s+h+i+t+|b+i+t+c+h+|a+s+s+h+o+l+e+|b+a+s+t+a+r+d+|c+u+n+t+|d+i+c+k|w+h+o+r+e+|s+l+u+t+|n+i+g+g+(?:er|a)|f+a+g+g?(?:ot)?|r+e+t+a+r+d(?:ed)?|k+y+s|kill\s+yourself)\b/i },
    { label: "스팸(링크·연락처)",
      re: /https?:\/\/|www\.[a-z0-9-]+\.[a-z]{2,}|(카톡|텔레그램|ㅋㅌ|ㅌㄹ)\s*(주세요|문의|주소|채널|방)|0\d{1,2}[-.\s]?\d{3,4}[-.\s]?\d{4}/i },
    { label: "도배(반복 문자)", re: /(.)\1{19,}/ }
  ];
  var HIDE_RULES = [
    { label: "비방·모욕 표현",
      re: /한심|멍청|무식|쓰레기|ㅉㅉ|수준\s*떨어|사기꾼|표절|훔쳐|베꼈|머저리|바보|호구|돌대가리|저능|극혐|혐오스럽/ }
  ];

  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  // v2.0 다국어: 한국어(기본)는 아래 fallback 원문 그대로, 다른 언어는 config/i18n 번역 팩 사용
  var RULE_KEYS = {
    "욕설(한국어)": "comm.r_block_ko", "욕설(영어)": "comm.r_block_en",
    "스팸(링크·연락처)": "comm.r_spam", "도배(반복 문자)": "comm.r_flood", "비방·모욕 표현": "comm.r_hide"
  };
  function L(key, fallback, vars) {
    try {
      var I = (typeof window !== "undefined" ? window : globalThis).HaebomI18n;
      if (I && typeof I.tcfg === "function") return I.tcfg(key, fallback == null ? "" : fallback, vars);
    } catch (e) { /* no-op */ }
    if (!vars) return fallback;
    return String(fallback).replace(/\{(\w+)\}/g, function (m, k) { return Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k]) : m; });
  }
  /** 감시 사유 라벨(한국어 원문) → 현재 언어 표기 */
  function reasonText(reason) {
    if (!reason) return L("comm.r_hide", "비방·모욕 표현");
    return String(reason).split(/,\s*/).map(function (r) { var k = RULE_KEYS[r]; return k ? L(k, r) : r; }).join(", ");
  }

  /** 글 자동 감시. verdict: allow | hide | block */
  function moderate(text) {
    var t = String(text == null ? "" : text);
    for (var i = 0; i < BLOCK_RULES.length; i++) {
      var m = t.match(BLOCK_RULES[i].re);
      if (m) return { verdict: "block", reason: BLOCK_RULES[i].label, matched: m[0], masked: t };
    }
    var masked = t, reasons = [], hit = false;
    for (var j = 0; j < HIDE_RULES.length; j++) {
      if (HIDE_RULES[j].re.test(t)) {
        hit = true;
        if (reasons.indexOf(HIDE_RULES[j].label) < 0) reasons.push(HIDE_RULES[j].label);
        masked = masked.replace(HIDE_RULES[j].re, function (s) {
          var out = ""; for (var k = 0; k < s.length; k++) out += "●"; return out;
        });
      }
    }
    if (hit) return { verdict: "hide", reason: reasons.join(", "), matched: "", masked: masked };
    return { verdict: "allow", reason: "", matched: "", masked: t };
  }

  // ───────────────────────── 설정·유틸 ─────────────────────────
  function init(config) { CFG = config || {}; RUNTIME.checked = false; return api; }
  function siteId() { return CFG.site_id || "haebom-library"; }
  function modCfg() {
    var m = CFG.moderation || {};
    return {
      warn_limit: Math.max(1, parseInt(m.warn_limit, 10) || 3),
      restrict_hours: Math.max(0.01, parseFloat(m.restrict_hours) || 24),
      min_length: Math.max(1, parseInt(m.min_length, 10) || 2),
      max_length: Math.max(10, parseInt(m.max_length, 10) || 600),
      author_max: Math.max(2, parseInt(m.author_max, 10) || 16)
    };
  }
  function apiBase() {
    if (!CFG.api_base) return "";
    return String(CFG.api_base).replace(/\/+$/, "") + (CFG.api_prefix || "/api/community");
  }

  function timeoutMs() { return Math.max(300, parseInt(CFG.timeout_ms, 10) || 2500); }

  function apiFetch(path, opts) {
    opts = opts || {};
    var url = apiBase() + path;
    var ctl = null, timer = null;
    try { ctl = new AbortController(); } catch (e) { ctl = null; }
    var init = { method: opts.method || "GET", headers: { "Accept": "application/json" } };
    if (opts.body) { init.headers["Content-Type"] = "application/json"; init.body = JSON.stringify(opts.body); }
    if (ctl) { init.signal = ctl.signal; timer = setTimeout(function () { try { ctl.abort(); } catch (e) {} }, timeoutMs()); }
    return fetch(url, init).then(function (res) {
      if (timer) clearTimeout(timer);
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    }, function (err) { if (timer) clearTimeout(timer); throw err; });
  }

  // ───────────────────────── localStorage ─────────────────────────
  function ls(key, val) {
    try {
      if (val === undefined) return window.localStorage.getItem(key);
      window.localStorage.setItem(key, val); return val;
    } catch (e) { return null; }
  }
  function lk(workId, part) { return "hb1." + siteId() + "." + workId + "." + part; }
  function modKey() { return "hb1." + siteId() + ".mod"; }

  function visitorId() {
    var k = "hb1." + siteId() + ".visitor";
    var v = ls(k);
    if (!v) {
      v = "v" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
      ls(k, v);
    }
    return v;
  }

  function getModState() {
    var raw = ls(modKey()), m = null;
    try { m = raw ? JSON.parse(raw) : null; } catch (e) { m = null; }
    if (!m || typeof m !== "object") m = { warnCount: 0, until: 0, queue: [] };
    if (m.until && Date.now() >= m.until) { m.warnCount = 0; m.until = 0; }
    return m;
  }
  function saveModState(m) { ls(modKey(), JSON.stringify(m)); }

  function bumpWarning(workId, kind, reason, excerpt) {
    var m = getModState(), c = modCfg();
    m.warnCount = (m.warnCount || 0) + 1;
    m.queue = m.queue || [];
    m.queue.unshift({
      id: "q" + Date.now().toString(36),
      work_id: workId, kind: kind, reason: reason,
      excerpt: String(excerpt || "").slice(0, 80),
      at: new Date().toISOString(), warn: m.warnCount
    });
    m.queue = m.queue.slice(0, 30);
    if (m.warnCount >= c.warn_limit) m.until = Date.now() + c.restrict_hours * 3600 * 1000;
    saveModState(m);
    if (RUNTIME.mode === "shared") {
      // 관리자 검토 대기열(haebom_mod_warnings)에도 기록 — 실패해도 화면 동작엔 영향 없음
      apiFetch("/warnings", { method: "POST", body: { site_id: siteId(), work_id: workId, visitor_id: visitorId(),
        kind: kind, reason: reason, excerpt: String(excerpt || "").slice(0, 80), warn_count: m.warnCount } }).catch(function () {});
    }
    return m;
  }
  function isRestricted(m) { return !!(m && m.until && Date.now() < m.until); }

  // ───────────────────────── 로컬 저장소 동작 ─────────────────────────
  function localSummary(workId) {
    var hearts = parseInt(ls(lk(workId, "hearts")) || "0", 10) || 0;
    var comments = [];
    try { comments = JSON.parse(ls(lk(workId, "comments")) || "[]"); } catch (e) { comments = []; }
    return { hearts: { count: hearts }, comments: { count: comments.length }, liked: ls(lk(workId, "liked")) === "1" };
  }
  function localToggleHeart(workId) {
    var liked = ls(lk(workId, "liked")) === "1";
    var count = parseInt(ls(lk(workId, "hearts")) || "0", 10) || 0;
    if (liked) { liked = false; count = Math.max(0, count - 1); }
    else { liked = true; count += 1; }
    ls(lk(workId, "hearts"), String(count));
    ls(lk(workId, "liked"), liked ? "1" : "0");
    return { hearts: { count: count }, liked: liked };
  }
  function localListComments(workId) {
    try { return JSON.parse(ls(lk(workId, "comments")) || "[]"); } catch (e) { return []; }
  }
  function localAddComment(workId, c) {
    var list = localListComments(workId);
    list.unshift(c);
    ls(lk(workId, "comments"), JSON.stringify(list.slice(0, 100)));
    return c;
  }

  // ───────────────────────── 서버 감지 ─────────────────────────
  function detect() {
    if (RUNTIME.checked) return Promise.resolve(RUNTIME.mode);
    if (!apiBase()) {
      RUNTIME.checked = true; RUNTIME.mode = "local"; RUNTIME.detail = "api_base 미설정";
      return Promise.resolve("local");
    }
    var url = "/summary?site_id=" + encodeURIComponent(siteId()) + "&work_id=" + encodeURIComponent("__health__");
    return apiFetch(url).then(function (j) {
      RUNTIME.checked = true;
      if (j && j.ok) { RUNTIME.mode = "shared"; RUNTIME.detail = ""; }
      else { RUNTIME.mode = "local"; RUNTIME.detail = "공유 서버 미응답"; }
      return RUNTIME.mode;
    }).catch(function (e) {
      RUNTIME.checked = true; RUNTIME.mode = "local";
      RUNTIME.detail = "공유 서버 미응답 (" + String(e && e.message || e).slice(0, 40) + ")";
      return "local";
    });
  }

  function status() {
    var st = CFG.status_text || {};
    if (RUNTIME.mode === "shared") {
      return { mode: "shared", label: L("comm.status_shared", st.shared || "공유 서버 연결됨 · 모든 방문자에게 함께 보입니다"), detail: "" };
    }
    return { mode: "local", label: L("comm.status_local", st.prepared || "공유 서버 연동 준비됨 · 현재는 이 기기에서만 저장되는 체험 모드입니다"), detail: RUNTIME.detail || "" };
  }

  // ───────────────────────── 위젯 ─────────────────────────
  function fmtTime(iso) {
    try {
      var d = new Date(iso), p = function (n) { return (n < 10 ? "0" : "") + n; };
      return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
    } catch (e) { return ""; }
  }

  function mount(container, opts) {
    opts = opts || {};
    var workId = String(opts.workId || "unknown");
    var workTitle = opts.workTitle || "";
    var c = modCfg();

    container.innerHTML = "";

    var S = {
      hearts: 0, liked: false, comments: [], loading: true, error: "",
      feedback: null, busy: false
    };

    var root = document.createElement("section");
    root.className = "community";
    root.setAttribute("data-testid", "community");
    root.setAttribute("data-work-id", workId);
    root.setAttribute("aria-label", L("comm.aria", "독자 하트와 한 줄 서평"));
    container.appendChild(root);

    function load() {
      return detect().then(function (mode) {
        if (mode === "shared") {
          return Promise.all([
            apiFetch("/summary?site_id=" + encodeURIComponent(siteId()) + "&work_id=" + encodeURIComponent(workId)),
            apiFetch("/comments?site_id=" + encodeURIComponent(siteId()) + "&work_id=" + encodeURIComponent(workId) + "&limit=50")
          ]).then(function (rs) {
            var sum = rs[0] || {}, list = rs[1] || {};
            S.hearts = (sum.hearts && sum.hearts.count) || 0;
            S.liked = !!sum.liked;
            S.comments = list.comments || [];
            S.loading = false;
          }).catch(function () {
            RUNTIME.mode = "local"; RUNTIME.detail = "공유 서버 응답 오류 → 로컬 폴백";
            S.loading = false; render();
          });
        }
        var l = localSummary(workId);
        S.hearts = l.hearts.count; S.liked = !!l.liked; S.comments = localListComments(workId);
        S.loading = false;
        return null;
      });
    }

    function renderComments() {
      var ul = root.querySelector(".comment-list");
      if (!ul) return;
      if (!S.comments.length) {
        ul.innerHTML = '<li class="comment-empty">' + escapeHtml(L("comm.empty", "아직 서평이 없습니다. 첫 한 줄을 남겨 주세요.")) + '</li>';
        return;
      }
      var html = "";
      for (var i = 0; i < S.comments.length; i++) {
        var cm = S.comments[i];
        var hidden = cm.status === "hidden";
        var author = escapeHtml(cm.author || L("comm.anon", "익명 독자"));
        var body = escapeHtml(cm.body || "");
        html += '<li class="comment-item' + (hidden ? " comment-item--hidden" : "") + '" data-status="' + (hidden ? "hidden" : "visible") + '">' +
          '<div class="comment-meta"><b class="comment-author">' + author + '</b>' +
          '<span class="comment-time">' + escapeHtml(fmtTime(cm.created_at)) + '</span>' +
          (hidden ? '<span class="comment-badge">' + escapeHtml(L("comm.hidden_badge", "가림 처리")) + '</span>' : "") +
          '</div>' +
          '<p class="comment-text">' + body + '</p>' +
          (hidden ? '<p class="comment-reason">' + escapeHtml(L("comm.hidden_reason", "사유: {reason} · 관리자 검토 대기", { reason: reasonText(cm.reason) })) + '</p>' : "") +
          '</li>';
      }
      ul.innerHTML = html;
    }

    function warnMeterHtml(m) {
      if (!m || !m.warnCount) return "";
      return L("comm.warn", "경고 {n}/{w}", { n: m.warnCount, w: c.warn_limit });
    }

    function render() {
      var st = status();
      var m = getModState();
      var restricted = isRestricted(m);
      var likeLabel = S.liked ? "♥" : "♡";

      root.innerHTML =
        '<div class="community__head">' +
          '<div class="community__heading">' +
            '<h3 class="community__title">' + escapeHtml(L("comm.title", "독자 하트 · 한 줄 서평")) + '</h3>' +
            '<p class="community__status" data-testid="community-status" data-mode="' + st.mode + '">' +
              '<span class="status-dot status-dot--' + st.mode + '"></span>' + escapeHtml(st.label) + '</p>' +
          '</div>' +
          '<button type="button" class="heart-btn' + (S.liked ? " is-liked" : "") + '" data-testid="heart-btn" aria-pressed="' + (S.liked ? "true" : "false") + '" aria-label="' + escapeHtml(L("comm.heart_aria", "하트 공감")) + '">' +
            '<span class="heart-ico" aria-hidden="true">' + likeLabel + '</span>' +
            '<span class="heart-count" data-testid="heart-count">' + S.hearts + '</span>' +
            '<span class="heart-word">' + escapeHtml(L("comm.heart", "하트")) + '</span>' +
          '</button>' +
        '</div>' +
        '<form class="comment-form" data-testid="comment-form" novalidate>' +
          '<div class="comment-form__row">' +
            '<input type="text" class="comment-name" data-testid="comment-name" name="author" maxlength="' + c.author_max + '" placeholder="' + escapeHtml(L("comm.nick", "닉네임(선택)")) + '" autocomplete="off" aria-label="' + escapeHtml(L("comm.nick", "닉네임(선택)")) + '">' +
            '<span class="warn-meter" data-testid="warn-meter"' + (m.warnCount ? "" : " hidden") + '>' + escapeHtml(warnMeterHtml(m)) + '</span>' +
          '</div>' +
          '<textarea class="comment-body" data-testid="comment-body" name="body" rows="2" maxlength="' + c.max_length + '" placeholder="' + escapeHtml(L("comm.placeholder", "이 작품에 대한 한 줄 서평을 남겨 주세요…")) + '" aria-label="' + escapeHtml(L("comm.body_aria", "한 줄 서평")) + '"' + (restricted ? " disabled" : "") + '></textarea>' +
          '<div class="comment-form__row comment-form__row--submit">' +
            '<button type="submit" class="comment-submit" data-testid="comment-submit"' + (restricted ? " disabled" : "") + '>' + escapeHtml(L("comm.submit", "서평 등록")) + '</button>' +
            '<span class="comment-hint">' + escapeHtml(L("comm.hint", "욕설·비방은 자동 감지 — 경고 {w}회 누적 시 {h}시간 작성 제한", { w: c.warn_limit, h: c.restrict_hours })) + '</span>' +
          '</div>' +
        '</form>' +
        '<div class="mod-feedback" data-testid="mod-feedback" role="alert"></div>' +
        '<ul class="comment-list" data-testid="comment-list"></ul>';

      var fb = root.querySelector(".mod-feedback");
      if (restricted) {
        fb.className = "mod-feedback mod-feedback--restrict";
        fb.innerHTML = L("comm.fb_restricted", "<b>작성 일시 제한</b> — 경고 {w}/{limit}회 누적. 이 기기에서 {h}시간 동안 서평을 작성할 수 없습니다. 관리자 검토 대기열에 기록되었습니다.",
          { w: m.warnCount, limit: c.warn_limit, h: Math.max(1, Math.ceil((m.until - Date.now()) / 3600000)) });
        fb.hidden = false;
      } else if (S.feedback) {
        fb.className = "mod-feedback mod-feedback--" + S.feedback.kind;
        fb.textContent = S.feedback.text;
        fb.hidden = false;
      } else {
        fb.className = "mod-feedback"; fb.textContent = ""; fb.hidden = true;
      }
      renderComments();
      bind();
    }

    function setFeedback(kind, text) { S.feedback = { kind: kind, text: text }; }

    function bind() {
      var heartBtn = root.querySelector(".heart-btn");
      if (heartBtn) heartBtn.addEventListener("click", onHeart);
      var form = root.querySelector(".comment-form");
      if (form) form.addEventListener("submit", onSubmit);
    }

    function onHeart() {
      if (S.busy) return;
      S.busy = true;
      var nextLike = !S.liked;
      if (RUNTIME.mode === "shared") {
        apiFetch("/heart", { method: "POST", body: { site_id: siteId(), work_id: workId, visitor_id: visitorId(), action: nextLike ? "like" : "unlike" } })
          .then(function (j) {
            if (j && j.ok && j.hearts) { S.hearts = j.hearts.count || 0; S.liked = !!j.liked; }
            S.busy = false; render();
          }).catch(function () {
            RUNTIME.mode = "local"; RUNTIME.detail = "하트 전송 실패 → 로컬 폴백";
            var r = localToggleHeart(workId); S.hearts = r.hearts.count; S.liked = r.liked;
            S.busy = false; render();
          });
        return;
      }
      var r = localToggleHeart(workId);
      S.hearts = r.hearts.count; S.liked = r.liked;
      S.busy = false; render();
    }

    function onSubmit(ev) {
      ev.preventDefault();
      if (S.busy) return;
      var m = getModState();
      if (isRestricted(m)) { render(); return; }
      var ta = root.querySelector(".comment-body");
      var na = root.querySelector(".comment-name");
      var text = (ta && ta.value || "").trim();
      var author = ((na && na.value) || "").trim().slice(0, c.author_max) || L("comm.anon", "익명 독자");

      if (text.length < c.min_length) {
        setFeedback("error", L("comm.err_min", "서평은 {n}자 이상 입력해 주세요.", { n: c.min_length }));
        render(); return;
      }
      if (text.length > c.max_length) text = text.slice(0, c.max_length);

      var mod = moderate(text);

      if (mod.verdict === "block") {
        var after = bumpWarning(workId, "block", mod.reason, text);
        var rest = isRestricted(after);
        setFeedback(rest ? "restrict" : "block",
          L("comm.fb_block", "게시 차단 — {reason} 표현이 감지되어 등록되지 않았습니다. (경고 {w}/{limit})", { reason: reasonText(mod.reason), w: after.warnCount, limit: c.warn_limit }) +
          (rest ? L("comm.fb_restrict_suffix", " 경고 누적으로 이 기기에서 {h}시간 작성이 제한됩니다.", { h: c.restrict_hours }) : ""));
        render(); return;
      }

      var entry = {
        id: "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        work_id: workId, author: author,
        body: mod.verdict === "hide" ? mod.masked : text,
        status: mod.verdict === "hide" ? "hidden" : "visible",
        reason: mod.verdict === "hide" ? mod.reason : "",
        created_at: new Date().toISOString(),
        visitor_id: visitorId()
      };

      S.busy = true;
      var p;
      var serverBlocked = false;
      if (RUNTIME.mode === "shared") {
        p = apiFetch("/comments", { method: "POST", body: { site_id: siteId(), work_id: workId, author: author, body: text, visitor_id: visitorId() } })
          .then(function (j) {
            if (j && j.ok && j.comment) {
              entry = j.comment;
              if (j.moderation && j.moderation.verdict === "hide") { entry.status = "hidden"; entry.reason = j.moderation.reason || entry.reason; }
            } else if (j && j.code === "BLOCKED") {
              serverBlocked = true;
            }
          }).catch(function () {
            RUNTIME.mode = "local"; RUNTIME.detail = "댓글 전송 실패 → 로컬 폴백";
            localAddComment(workId, entry);
          });
      } else {
        localAddComment(workId, entry);
        p = Promise.resolve();
      }

      p.then(function () {
        S.busy = false;
        if (serverBlocked) {
          var ab = bumpWarning(workId, "block", "서버 2차 검사", text);
          setFeedback(isRestricted(ab) ? "restrict" : "block",
            L("comm.fb_server_block", "게시 차단 — 서버 검사에서 욕설·비방·스팸 표현이 감지되었습니다. (경고 {w}/{limit})", { w: ab.warnCount, limit: c.warn_limit }) +
            (isRestricted(ab) ? L("comm.fb_restrict_suffix", " 경고 누적으로 이 기기에서 {h}시간 작성이 제한됩니다.", { h: c.restrict_hours }) : ""));
          render(); return;
        }
        if (mod.verdict === "hide") {
          var after = bumpWarning(workId, "hide", mod.reason, text);
          setFeedback(isRestricted(after) ? "restrict" : "hide",
            L("comm.fb_hide", "등록됨 — 비방·모욕 표현이 감지되어 '가림 처리'되었습니다. (사유: {reason} · 경고 {w}/{limit})", { reason: reasonText(mod.reason), w: after.warnCount, limit: c.warn_limit }) +
            (isRestricted(after) ? L("comm.fb_restrict_suffix", " 경고 누적으로 이 기기에서 {h}시간 작성이 제한됩니다.", { h: c.restrict_hours }) : ""));
        } else {
          setFeedback("ok", L("comm.fb_ok", "서평이 등록되었습니다. 감사합니다!"));
        }
        // 목록 갱신
        if (RUNTIME.mode === "shared") {
          apiFetch("/comments?site_id=" + encodeURIComponent(siteId()) + "&work_id=" + encodeURIComponent(workId) + "&limit=50")
            .then(function (list) { if (list && list.comments) S.comments = list.comments; render(); })
            .catch(function () { S.comments.unshift(entry); render(); });
        } else {
          S.comments = localListComments(workId);
          render();
        }
      });
    }

    return load().then(function () { render(); return { refresh: function () { return load().then(render); }, workId: workId }; });
  }

  var api = {
    version: "1.0.0",
    init: init,
    moderate: moderate,
    detect: detect,
    status: status,
    mount: mount,
    _rules: { block: BLOCK_RULES, hide: HIDE_RULES }
  };
  return api;
});
