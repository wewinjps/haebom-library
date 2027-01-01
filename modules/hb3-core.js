/*!
 * 책을 나누다 · 모두의 도서관 — modules/hb3-core.js  (v3.0 Phase 2 · 2027-01-01)
 * ─────────────────────────────────────────────────────────────
 * v3.0 API 클라이언트 · 세션 · 내 서재 동기화(v2.3 localStorage ↔ 서버) · 페이지 라우터 · 공용 UI 헬퍼
 *
 *   window.HaebomV3.api(method, path, body, opts)        → Promise<json>  (실패 시 {ok:false,error,message,_status})
 *   HaebomV3.register(data) / login(u,p) / logout() / me() / recoverWithCode(...) / requestEmailReset(...)
 *   HaebomV3.resetPassword(token,newPw) / deleteAccount(pw)
 *   HaebomV3.isLoggedIn() / user() / token() / isAdmin() / isSuper()
 *   HaebomV3.favorites.list() / has(id) / toggle(id)     (비로그인 hb3.favorites.v1 · 로그인 서버 동기화)
 *   HaebomV3.bookmarks.raw() / listAll() / remove(bookId, ts)
 *   HaebomV3.positions.all() / list()                    (hb22.reader.pos.<id>)
 *   HaebomV3.mergeLocal() / pullLibrary() / libraryCache()
 *   HaebomV3.getLibrary(slug) / getLedger(slug) / linkQr(slug, code) / legalNotice() / health()
 *   HaebomV3.admin.*                                     (PATCH 도서관 · CMS · QR · QA큐)
 *   HaebomV3.registerPage(name, fn) / handleRoute(route)
 *   HaebomV3.ui.esc / toast / copy / modal / fmtWon / setView
 *   HaebomV3.on(event, fn) / emit(event, detail)         (document 이벤트 hb3:<event>)
 *
 * 규칙: 토큰은 localStorage(hb3.session.v1) · Authorization: Bearer. 401 이면 세션 해제.
 *      오프라인·비로그인에서도 로컬 즐겨찾기·책갈피는 그대로 동작한다(회원가입은 선택).
 */
(function (root) {
  "use strict";

  var LS_SESSION = "hb3.session.v1";      // 자동 로그인 유지(remember=ON) — localStorage
  var SS_SESSION = "hb3.session.v1";      // 자동 로그인 해제(remember=OFF) — sessionStorage(탭·브라우저 닫으면 소멸)
  var LS_FAV = "hb3.favorites.v1";
  var LS_LIB = "hb3.library.v1";
  var LS_BM = "hb23.bookmarks.v1";
  var SS_QR = "hb3.qr.v1";
  var LS_POS_PREFIX = "hb22.reader.pos.";
  var LS_AUDIO = "hb21.audio.v1";

  var CFG_FALLBACK = {
    api_base: "https://donjul-api.onrender.com/api/haebom/v3",
    library_slug: "dg-dalbit", library_id: "LIB-DG-001",
    public_base: "https://wewinjps.github.io/haebom-library/",
    request_timeout_ms: 25000,
    demo_notice_fallback: "[가상 예시 · 실제 제휴 도서관 아님] 이 도서관과 적립금 수치는 시연용 가상 데이터이며, 실제 제휴 도서관·실제 모금·실제 정산 내역이 아닙니다.",
    qr_assets: {}
  };

  var CFG = null, cfgPromise = null;
  var PAGES = {};
  var pushing = false;
  var changeEpoch = { fav: 0, bm: 0 };
  var applyingLibrary = false;

  // ───────────────────────── events ─────────────────────────
  function emit(name, detail) {
    try { document.dispatchEvent(new CustomEvent("hb3:" + name, { detail: detail === undefined ? null : detail })); } catch (e) {}
  }
  function on(name, fn) {
    document.addEventListener("hb3:" + name, function (e) { try { fn(e.detail); } catch (err) {} });
  }

  // ───────────────────────── storage helpers ─────────────────────────
  function lsGet(k, fb) { try { var v = localStorage.getItem(k); return v == null ? fb : JSON.parse(v); } catch (e) { return fb; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) {} }
  function ssGet(k, fb) { try { var v = sessionStorage.getItem(k); return v == null ? fb : JSON.parse(v); } catch (e) { return fb; } }
  function ssSet(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function ssDel(k) { try { sessionStorage.removeItem(k); } catch (e) {} }

  // ───────────────────────── config ─────────────────────────
  function ready() {
    if (CFG) return Promise.resolve(CFG);
    if (cfgPromise) return cfgPromise;
    cfgPromise = fetch("config/v3.json", { cache: "no-cache" }).then(function (r) {
      if (!r.ok) throw new Error("config/v3.json HTTP " + r.status);
      return r.json();
    }).then(function (j) {
      CFG = {};
      for (var k in CFG_FALLBACK) CFG[k] = CFG_FALLBACK[k];
      for (var k2 in (j || {})) CFG[k2] = j[k2];
      return CFG;
    }, function () {
      CFG = {};
      for (var k in CFG_FALLBACK) CFG[k] = CFG_FALLBACK[k];
      return CFG;
    });
    return cfgPromise;
  }
  function config() { return CFG || CFG_FALLBACK; }

  // ───────────────────────── ui helpers ─────────────────────────
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function qs(sel, r) { return (r || document).querySelector(sel); }
  function qsa(sel, r) { return Array.prototype.slice.call((r || document).querySelectorAll(sel)); }
  function fmtWon(n) {
    var v = Number(n || 0);
    try { return v.toLocaleString("ko-KR") + "원"; } catch (e) { return String(v) + "원"; }
  }
  function toast(text) {
    try {
      if (root.HaebomGuard && root.HaebomGuard.toast) { root.HaebomGuard.toast(String(text || "")); return; }
    } catch (e) {}
  }
  function setView(html) {
    var v = document.getElementById("view");
    if (v) v.innerHTML = html;
    try { root.scrollTo(0, 0); } catch (e) {}
  }
  function copyText(text) {
    text = String(text == null ? "" : text);
    if (root.navigator && root.navigator.clipboard && root.navigator.clipboard.writeText) {
      return new Promise(function (resolve) {
        var done = false;
        function finish(ok) { if (done) return; done = true; resolve(ok); }
        // 클립보드 권한이 막혀 promise 가 끝나지 않는 환경(헤드리스 등)에서도 600ms 안에 레거시 복사로 폴백
        var tm = setTimeout(function () { finish(legacyCopy(text)); }, 600);
        try {
          root.navigator.clipboard.writeText(text).then(function () { clearTimeout(tm); finish(true); },
            function () { clearTimeout(tm); finish(legacyCopy(text)); });
        } catch (e) { clearTimeout(tm); finish(legacyCopy(text)); }
      });
    }
    return Promise.resolve(legacyCopy(text));
  }
  function legacyCopy(text) {
    try {
      var ta = document.createElement("textarea");
      ta.value = text; ta.setAttribute("readonly", "readonly");
      ta.style.position = "fixed"; ta.style.left = "-9999px"; ta.style.top = "0";
      document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
      var ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return !!ok;
    } catch (e) { return false; }
  }

  // ── modal ──
  var activeModal = null;
  function closeModal() {
    if (activeModal && activeModal.parentNode) activeModal.parentNode.removeChild(activeModal);
    activeModal = null;
    document.removeEventListener("keydown", modalKey, true);
  }
  function modalKey(e) { if (e.key === "Escape") { closeModal(); } }
  function modal(opts) {
    opts = opts || {};
    closeModal();
    var ov = document.createElement("div");
    ov.className = "hb3-modal" + (opts.className ? " " + opts.className : "");
    ov.setAttribute("data-testid", opts.testid || "hb3-modal");
    ov.setAttribute("role", "dialog");
    ov.setAttribute("aria-modal", "true");
    ov.innerHTML =
      '<div class="hb3-modal__backdrop" data-modal-close></div>' +
      '<div class="hb3-modal__card" role="document">' +
        '<div class="hb3-modal__head"><h2 class="hb3-modal__title">' + esc(opts.title || "") + '</h2>' +
          '<button type="button" class="hb3-modal__x" data-modal-close aria-label="닫기" data-testid="hb3-modal-close">✕</button></div>' +
        '<div class="hb3-modal__body">' + (opts.html || "") + '</div>' +
      '</div>';
    document.body.appendChild(ov);
    activeModal = ov;
    document.addEventListener("keydown", modalKey, true);
    ov.addEventListener("click", function (e) {
      var t = e.target;
      if (t && t.closest && t.closest("[data-modal-close]")) { e.preventDefault(); if (opts.onClose) opts.onClose(); closeModal(); }
    });
    return ov;
  }

  // ───────────────────────── HTTP ─────────────────────────
  var ACTIVE_AUTH = []; // 로그인이 필요한 진행 중 요청(로그아웃/탈퇴 시 즉시 중단해 401 소음 0)
  function abortAuthRequests() {
    ACTIVE_AUTH.slice().forEach(function (entry) { try { entry.ctrl.abort(); } catch (e) {} });
    ACTIVE_AUTH.length = 0;
  }
  function api(method, path, body, opts) {
    opts = opts || {};
    var cfg = config();
    var url = cfg.api_base + path;
    var headers = { "Accept": "application/json" };
    if (body !== undefined && body !== null) headers["Content-Type"] = "application/json";
    var s = session();
    var tok = opts.auth_token || (s && s.token) || "";
    var isAuth = !!tok && !opts.anon;
    if (isAuth) headers["Authorization"] = "Bearer " + tok;
    var ctrl = (typeof AbortController !== "undefined") ? new AbortController() : null;
    var entry = { ctrl: ctrl };
    if (isAuth && ctrl) ACTIVE_AUTH.push(entry);
    var timer = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, opts.timeout_ms || cfg.request_timeout_ms || 25000) : null;
    function cleanup() {
      if (timer) clearTimeout(timer);
      var i = ACTIVE_AUTH.indexOf(entry);
      if (i >= 0) ACTIVE_AUTH.splice(i, 1);
    }
    return fetch(url, {
      method: method, headers: headers,
      body: (body !== undefined && body !== null) ? JSON.stringify(body) : undefined,
      cache: "no-store", signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) {
      cleanup();
      return r.text().then(function (txt) {
        var j = null;
        try { j = txt ? JSON.parse(txt) : {}; } catch (e) { j = { ok: false, error: "bad_response", message: "응답을 해석하지 못했습니다." }; }
        if (!j || typeof j !== "object") j = { ok: false, error: "bad_response", message: "응답을 해석하지 못했습니다." };
        if (!r.ok && j.ok !== false) { j = { ok: false, error: "http_" + r.status, message: "요청을 처리하지 못했습니다. (HTTP " + r.status + ")" }; }
        j._status = r.status;
        if (r.status === 401 && !opts.anon && !opts.keepSession) {
          clearSession(true);
        }
        return j;
      });
    }, function (err) {
      cleanup();
      var aborted = !!(err && (err.name === "AbortError" || /abort/i.test(String(err.message || err))));
      return { ok: false, error: aborted ? "aborted" : "network_error", message: "서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.", _status: 0, _net: true, _aborted: aborted, _raw: String(err && err.message || err) };
    });
  }

  // ───────────────────────── auth / session ─────────────────────────
  // v3.0.3: 저장소에는 서버 발급 세션 토큰과 최소 표시 정보(아이디·역할)만 — 비밀번호·이메일 저장 0건.
  function readSession() {
    var a = lsGet(LS_SESSION, null);
    var b = ssGet(SS_SESSION, null);
    var s = (a && a.token) ? a : ((b && b.token) ? b : null);
    if (!s) { if (a) lsDel(LS_SESSION); if (b) ssDel(SS_SESSION); return null; }
    if (s.expires_at) {
      var t = Date.parse(s.expires_at);
      if (!isNaN(t) && t < Date.now()) { lsDel(LS_SESSION); ssDel(SS_SESSION); return null; }
    }
    return s;
  }
  function session() { return readSession(); }
  function storageKind() {
    var a = lsGet(LS_SESSION, null);
    if (a && a.token) return "local";
    var b = ssGet(SS_SESSION, null);
    return (b && b.token) ? "session" : null;
  }
  function token() { var s = session(); return s ? s.token : null; }
  function user() { var s = session(); return s ? (s.user || null) : null; }
  function isLoggedIn() { return !!token(); }
  function isAdmin() { var u = user(); return !!(u && (u.role === "LIBRARY_ADMIN" || u.role === "SUPER_ADMIN")); }
  function isSuper() { var u = user(); return !!(u && u.role === "SUPER_ADMIN"); }
  function slimUser(u) {
    if (!u || typeof u !== "object") return null;
    return { id: u.id || null, username: u.username || null, role: u.role || "MEMBER",
             origin_type: u.origin_type || null, origin_library_id: u.origin_library_id || null };
  }
  function setSession(res, remember) {
    if (!res || !res.session || !res.session.token) return;
    var keep = remember !== false;
    var data = { token: res.session.token, expires_at: res.session.expires_at || null, user: slimUser(res.user), remember: keep };
    lsDel(LS_SESSION); ssDel(SS_SESSION);
    if (keep) lsSet(LS_SESSION, data); else ssSet(SS_SESSION, data);
    emit("session", slimUser(res.user));
  }
  function clearSession(silent) {
    abortAuthRequests();
    lsDel(LS_SESSION);
    ssDel(SS_SESSION);
    stopSyncEngine();
    emit("session", null);
    if (!silent) emit("library-changed");
  }

  function register(data) {
    return ready().then(function () {
      return api("POST", "/auth/register", data || {}, { anon: true });
    }).then(function (res) {
      if (res && res.ok) {
        // v3.0.3: 가입 직후 자동 로그인하지 않는다 — 환영 안내 확인 → [로그인하러 가기] → 로그인 탭(아이디 프리필).
        //   가입 응답의 미사용 세션 토큰은 저장하지 않고 서버에서도 곧바로 폐기한다.
        var rtok = res.session && res.session.token;
        if (rtok) { try { api("POST", "/auth/logout", {}, { auth_token: rtok, keepSession: true }); } catch (e) {} }
        emit("recovery-code", res.recovery_code || null);
        return res;
      }
      return res;
    });
  }
  function login(username, password, remember) {
    var keep = remember !== false;
    return ready().then(function () {
      return api("POST", "/auth/login", { username: username, password: password, remember: keep }, { anon: true });
    }).then(function (res) {
      if (res && res.ok) {
        setSession(res, keep);
        return mergeLocal().then(function (m) {
          res.merge = (m && m.ok) ? (m.merged || null) : null;
          res.merged = !!(m && m.ok);
          return res;
        });
      }
      return res;
    });
  }
  function logout() {
    if (!isLoggedIn()) { clearSession(); return Promise.resolve({ ok: true, logged_out: true }); }
    return api("POST", "/auth/logout", {}, {}).then(function (res) {
      clearSession();
      return res && res.ok ? res : { ok: true, logged_out: true };
    });
  }
  function me() { return api("GET", "/auth/me"); }
  function recoverWithCode(username, code, newPassword) {
    return api("POST", "/auth/recover-with-code", { username: username, recovery_code: code, new_password: newPassword }, { anon: true }).then(function (res) {
      if (res && res.ok) {
        if (res.session) setSession(res, false);   // 셀프 재설정 직후에는 이 탭에서만 로그인 유지
        else if (res.user) ssSet(SS_SESSION, { token: null, expires_at: null, user: slimUser(res.user), remember: false });
        emit("recovery-code", res.new_recovery_code || null);
        if (res.session && res.session.token) return mergeLocal().then(function () { return res; });
      }
      return res;
    });
  }
  function requestEmailReset(payload) { return api("POST", "/auth/request-email-reset", payload || {}, { anon: true }); }
  function resetPassword(tok, newPassword) { return api("POST", "/auth/reset-password", { token: tok, new_password: newPassword }, { anon: true }); }
  function deleteAccount(password) {
    return api("DELETE", "/auth/account", { password: password }, {}).then(function (res) {
      if (res && res.ok) { clearSession(); }
      return res;
    });
  }

  // ───────────────────────── favorites (local mirror ↔ server) ─────────────────────────
  function favList() {
    var a = lsGet(LS_FAV, []);
    return Array.isArray(a) ? a.filter(function (x) { return typeof x === "string"; }) : [];
  }
  function setFavList(a) {
    var seen = {}, out = [];
    (a || []).forEach(function (id) { if (typeof id === "string" && id && !seen[id]) { seen[id] = 1; out.push(id); } });
    var cur = favList();
    if (cur.length === out.length && cur.every(function (x, i) { return x === out[i]; })) return false;
    lsSet(LS_FAV, out);
    return true;
  }
  function isFavorite(id) { return favList().indexOf(id) >= 0; }
  function setFavoriteLocal(id, on) {
    var arr = favList().filter(function (x) { return x !== id; });
    if (on) arr.unshift(id);
    setFavList(arr);
  }
  function toggleFavorite(id) {
    if (!id) return Promise.resolve({ ok: false, message: "책 ID가 없습니다." });
    var on = !isFavorite(id);
    changeEpoch.fav += 1;
    setFavoriteLocal(id, on);
    emit("library-changed");
    if (!isLoggedIn()) return Promise.resolve({ ok: true, local: true, favorite: on, bookId: id });
    var p = on ? api("PUT", "/me/library/" + encodeURIComponent(id), { favorite: true })
               : api("DELETE", "/me/library/" + encodeURIComponent(id) + "/favorite");
    return p.then(function (res) {
      if (res && res.ok) {
        if (res.item) patchCacheItem(res.item);
        else {
          var c = libraryCache();
          (c.items || []).forEach(function (it) { if (it.bookId === id) it.favorite = on; });
          recomputeCounts(c);
          setCache(c);
        }
        emit("library-changed");
        return res;
      }
      // 실패 → 낙관적 변경 되돌리기(401 은 세션만 해제되고 로컬 즐겨찾기는 유지)
      if (!res || res._status !== 401) { setFavoriteLocal(id, !on); emit("library-changed"); }
      return res || { ok: false, message: "연결에 실패했습니다." };
    });
  }

  // ───────────────────────── bookmarks / positions / audio (v2.3 localStorage) ─────────────────────────
  function bookmarksRaw() {
    var o = lsGet(LS_BM, null);
    if (!o || typeof o !== "object") return { v: 1, items: {} };
    var items = (o.items && typeof o.items === "object") ? o.items : {};
    return { v: 1, items: items };
  }
  function bookmarksWrite(items) {
    var prev = JSON.stringify(bookmarksRaw().items || {});
    var next = JSON.stringify(items || {});
    lsSet(LS_BM, { v: 1, items: items || {} });
    if (prev !== next) { try { document.dispatchEvent(new CustomEvent("hb-bookmarks-changed")); } catch (e) {} }
    return prev !== next;
  }
  function bookmarksListAll() {
    var items = bookmarksRaw().items, all = [];
    Object.keys(items).forEach(function (id) {
      (items[id] || []).forEach(function (b) {
        if (b && typeof b === "object") {
          var o = {}; for (var k in b) o[k] = b[k];
          o.bookId = o.bookId || id; all.push(o);
        }
      });
    });
    all.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
    return all;
  }
  function removeBookmark(bookId, ts) {
    ts = Number(ts) || 0;
    changeEpoch.bm += 1;
    var all = bookmarksRaw();
    var arr = (all.items[bookId] || []).filter(function (b) { return Number(b.ts) !== ts; });
    var items = {};
    Object.keys(all.items).forEach(function (k) { items[k] = all.items[k]; });
    if (arr.length) items[bookId] = arr; else delete items[bookId];
    bookmarksWrite(items);
    emit("library-changed");
    if (!isLoggedIn()) return Promise.resolve({ ok: true, local: true, removed: ts, bookmarks: arr });
    return api("DELETE", "/me/library/" + encodeURIComponent(bookId) + "/bookmarks/" + encodeURIComponent(String(ts))).then(function (res) {
      if (res && res.ok) {
        // 서버가 돌려준 남은 목록으로 로컬을 정합
        var cur = bookmarksRaw(); var its = cur.items || {};
        if (res.bookmarks && res.bookmarks.length) its[bookId] = res.bookmarks; else delete its[bookId];
        bookmarksWrite(its);
        if (res.item) patchCacheItem(res.item);
        emit("library-changed");
        return res;
      }
      if (res && res._status === 404) { return res; } // 이미 없음 → 로컬 제거 유지
      // 실패 → 되돌리기
      var back = bookmarksRaw(); var bit = back.items || {};
      var list = (bit[bookId] || []).slice();
      if (!list.some(function (b) { return Number(b.ts) === ts; })) list.push({ bookId: bookId, pageIndex: 0, paraIndex: -1, snippet: "", chapter: "", ts: ts });
      bit[bookId] = list; bookmarksWrite(bit); emit("library-changed");
      return res || { ok: false, message: "연결에 실패했습니다." };
    });
  }
  function positionsAll() {
    var out = {};
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf(LS_POS_PREFIX) === 0) {
          var id = k.slice(LS_POS_PREFIX.length);
          var o = null; try { o = JSON.parse(localStorage.getItem(k) || "null"); } catch (e) {}
          if (o && typeof o.p === "number") out[id] = { p: o.p, ts: +o.ts || 0 };
        }
      }
    } catch (e) {}
    return out;
  }
  function positionsList() {
    var all = positionsAll(), out = [];
    Object.keys(all).forEach(function (id) { out.push({ bookId: id, p: all[id].p, ts: all[id].ts }); });
    out.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
    return out;
  }
  function readAudioRaw() {
    var o = lsGet(LS_AUDIO, null);
    if (!o || typeof o !== "object" || !o.bookId) return null;
    return { bookId: String(o.bookId), index: o.index | 0, time: Number(o.time) || 0, speed: Number(o.speed) || 1, at: Number(o.at) || 0 };
  }
  function pctFor(bookId, page) {
    var pages = 0;
    try { var st = root.__haebom && root.__haebom.state; if (st && st.byId && st.byId[bookId]) pages = st.byId[bookId].pages || 0; } catch (e) {}
    if (!pages) return 0;
    var pct = ((Number(page) || 0) + 1) / pages * 100;
    return Math.max(0, Math.min(100, Math.round(pct * 100) / 100));
  }

  // ───────────────────────── 내 서재 cache / merge / sync ─────────────────────────
  function libraryCache() {
    var c = lsGet(LS_LIB, null);
    if (!c || typeof c !== "object") c = {};
    if (!Array.isArray(c.items)) c.items = [];
    if (!Array.isArray(c.favorites)) c.favorites = [];
    if (!c.counts) c.counts = {};
    if (typeof c.counts.books !== "number") c.counts.books = c.items.length;
    if (typeof c.counts.favorites !== "number") c.counts.favorites = c.favorites.length;
    if (typeof c.counts.bookmarks !== "number") c.counts.bookmarks = c.items.reduce(function (s, x) { return s + (x.bookmarkCount || 0); }, 0);
    return c;
  }
  function setCache(c) { lsSet(LS_LIB, c); }
  function recomputeCounts(c) {
    c.items = c.items || [];
    c.favorites = c.items.filter(function (x) { return !!x.favorite; }).map(function (x) { return x.bookId; });
    c.counts = {
      books: c.items.length, favorites: c.favorites.length,
      bookmarks: c.items.reduce(function (s, x) { return s + (Number(x.bookmarkCount) || (x.bookmarks ? x.bookmarks.length : 0)); }, 0)
    };
    return c;
  }
  function patchCacheItem(item) {
    if (!item || !item.bookId) return;
    var c = libraryCache(), found = false;
    for (var i = 0; i < c.items.length; i++) {
      if (c.items[i].bookId === item.bookId) {
        var merged = {};
        for (var k in c.items[i]) merged[k] = c.items[i][k];
        for (var k2 in item) merged[k2] = item[k2];
        if (!merged.bookmarks && c.items[i].bookmarks) merged.bookmarks = c.items[i].bookmarks;
        if (typeof merged.bookmarkCount !== "number") merged.bookmarkCount = (merged.bookmarks || []).length;
        c.items[i] = merged; found = true; break;
      }
    }
    if (!found) { if (typeof item.bookmarkCount !== "number") item.bookmarkCount = (item.bookmarks || []).length; c.items.push(item); }
    recomputeCounts(c);
    setCache(c);
  }

  function stateSnapshot() {
    var c = libraryCache();
    return JSON.stringify({
      f: favList().slice().sort(),
      b: bookmarksRaw().items || {},
      i: (c.items || []).map(function (x) { return [x.bookId, !!x.favorite, x.bookmarkCount || 0, x.lastPage || 0, Math.round((x.progressPercent || 0) * 100) / 100]; })
        .sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; }),
      c: [c.counts.books || 0, c.counts.favorites || 0, c.counts.bookmarks || 0]
    });
  }
  function applyLibrary(res, opts) {
    opts = opts || {};
    if (!res || !res.ok) return false;
    var before = stateSnapshot();
    applyingLibrary = true;
    try {
      if (Array.isArray(res.favorites) && !opts.skipFav) setFavList(res.favorites);
      if (res.bookmarksV23 && res.bookmarksV23.items && !opts.skipBm) {
        bookmarksWrite(res.bookmarksV23.items);
      }
      if (Array.isArray(res.items)) {
        var c = libraryCache();
        c.items = res.items;
        if (opts.skipFav) {
          // 병합/조회 중 사용자가 방금 바꾼 즐겨찾기를 오래된 응답이 덮어쓰지 않는다
          c.favorites = favList();
          c.items.forEach(function (it) { it.favorite = c.favorites.indexOf(it.bookId) >= 0; });
        } else {
          c.favorites = Array.isArray(res.favorites) ? res.favorites : res.items.filter(function (x) { return x.favorite; }).map(function (x) { return x.bookId; });
        }
        c.counts = res.counts || {};
        c.serverTime = res.serverTime || c.serverTime || null;
        c.at = Date.now();
        recomputeCounts(c);
        if (opts.skipFav) { /* 즐겨찾기 수는 로컬 기준 유지 */ c.favorites = favList(); recomputeCounts(c); c.favorites = favList(); }
        setCache(c);
      }
    } finally { applyingLibrary = false; }
    var changed = stateSnapshot() !== before;
    if (changed || opts.force) { emit("library", res); emit("library-changed"); }
    return changed;
  }

  function collectLocalMerge() {
    var pos = positionsAll(), progress = {}, payload = {};
    var byId = (root.__haebom && root.__haebom.state && root.__haebom.state.byId) || {};
    Object.keys(pos).forEach(function (id) {
      var b = byId[id];
      if (b && b.pages) {
        var pct = ((pos[id].p + 1) / b.pages) * 100;
        progress[id] = Math.max(0, Math.min(100, Math.round(pct * 100) / 100));
      }
    });
    var favs = favList();
    if (favs.length) payload.favorites = favs;
    var bm = bookmarksRaw();
    if (Object.keys(bm.items).length) payload.bookmarks = bm;
    if (Object.keys(pos).length) payload.positions = pos;
    if (Object.keys(progress).length) payload.progress = progress;
    var au = readAudioRaw();
    if (au) payload.audio = au;
    return payload;
  }

  function mergeLocal() {
    if (!isLoggedIn()) return Promise.resolve(null);
    var payload = collectLocalMerge();
    var epF = changeEpoch.fav, epB = changeEpoch.bm;
    return api("POST", "/me/library/merge", payload, { timeout_ms: 20000 }).then(function (res) {
      if (res && res.ok) {
        mergePending = false;
        // 응답이 오는 동안 사용자가 즐겨찾기·책갈피를 바꿨다면 그 필드는 로컬 값을 유지한다
        applyLibrary(res, { force: true, skipFav: changeEpoch.fav !== epF, skipBm: changeEpoch.bm !== epB });
        startSyncEngine();
        return res;
      }
      if (res && res._status === 401) return res;
      // 네트워크 실패 → 잠시 후 재시도(로컬은 그대로)
      mergePending = true;
      startRetryLoop();
      return res;
    });
  }

  /** GET /me/library → 로컬 미러 갱신. 바뀐 게 있으면 true */
  var pulling = false;
  function pullLibrary() {
    if (!isLoggedIn() || pulling) return Promise.resolve(false);
    pulling = true;
    var epF = changeEpoch.fav, epB = changeEpoch.bm;
    return api("GET", "/me/library").then(function (res) {
      pulling = false;
      if (!res || !res.ok) return false;
      var changed = applyLibrary(res, { pull: true, skipFav: changeEpoch.fav !== epF, skipBm: changeEpoch.bm !== epB });
      if (!syncTimer && !mergePending) startSyncEngine();
      return changed;
    }, function () { pulling = false; return false; });
  }

  // ── sync engine: 로그인 중 로컬 변경(책갈피·이어읽기·오디오)을 서버로 밀어 올린다 ──
  var syncTimer = null, retryTimer = null, syncing = false, mergePending = false;
  var pushed = { bm: {}, pos: {}, audio: "null" };

  function startSyncEngine() {
    if (!isLoggedIn()) return;
    pushed = { bm: {}, pos: {}, audio: "null" };
    var items = bookmarksRaw().items || {};
    Object.keys(items).forEach(function (id) { pushed.bm[id] = JSON.stringify(items[id] || []); });
    var pos = positionsAll();
    Object.keys(pos).forEach(function (id) { pushed.pos[id] = pos[id].p; });
    var au = readAudioRaw();
    pushed.audio = JSON.stringify(au || null);
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
    if (!syncTimer) syncTimer = setInterval(syncTick, 2500);
  }
  function stopSyncEngine() {
    if (syncTimer) { clearInterval(syncTimer); syncTimer = null; }
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
    syncing = false; mergePending = false;
  }
  function startRetryLoop() {
    if (retryTimer) return;
    retryTimer = setTimeout(function () {
      retryTimer = null;
      if (isLoggedIn() && mergePending) mergeLocal();
    }, 6000);
  }
  function settle(res, okCb, failCb) {
    if (res && res.ok) { okCb(); return; }
    if (res && res._status >= 400 && res._status < 500 && res._status !== 401 && res._status !== 429) { failCb(); }
  }
  function syncTick() {
    if (syncing || !isLoggedIn()) return;
    if (mergePending) { mergeLocal(); return; }
    var tasks = [];
    var items = bookmarksRaw().items || {};
    var ids = {};
    Object.keys(items).forEach(function (k) { ids[k] = 1; });
    Object.keys(pushed.bm).forEach(function (k) { ids[k] = 1; });
    Object.keys(ids).forEach(function (id) {
      var arr = items[id] || [];
      var curS = JSON.stringify(arr);
      var prevS = pushed.bm[id] || "[]";
      if (curS === prevS) return;
      tasks.push(api("PUT", "/me/library/" + encodeURIComponent(id), { bookmarks: arr }).then(function (res) {
        settle(res, function () { pushed.bm[id] = curS; if (res.item) patchCacheItem(res.item); },
          function () { pushed.bm[id] = curS; });
        if (res && res.ok && res.item) emit("library-changed");
      }));
    });
    var pos = positionsAll();
    Object.keys(pos).forEach(function (id) {
      var p = pos[id].p;
      if (p === pushed.pos[id]) return;
      var pct = pctFor(id, p);
      tasks.push(api("PUT", "/me/library/" + encodeURIComponent(id), { lastPage: p, progressPercent: pct }).then(function (res) {
        settle(res, function () { pushed.pos[id] = p; if (res.item) patchCacheItem(res.item); },
          function () { pushed.pos[id] = p; });
      }));
    });
    var au = readAudioRaw();
    var auS = JSON.stringify(au || null);
    if (au && au.bookId && auS !== pushed.audio) {
      tasks.push(api("PUT", "/me/library/" + encodeURIComponent(au.bookId), { lastAudioPos: au }).then(function (res) {
        settle(res, function () { pushed.audio = auS; if (res.item) patchCacheItem(res.item); },
          function () { pushed.audio = auS; });
      }));
    }
    if (!tasks.length) return;
    syncing = true;
    Promise.all(tasks).then(function () { syncing = false; }, function () { syncing = false; });
  }

  // ───────────────────────── library / ledger / legal ─────────────────────────
  function getLibrary(slug) { return api("GET", "/libraries/" + encodeURIComponent(slug || config().library_slug), null, { anon: true }); }
  function getLedger(slug) { return api("GET", "/libraries/" + encodeURIComponent(slug || config().library_slug) + "/ledger", null, { anon: true }); }
  function linkQr(slug, qrCode) {
    return api("POST", "/libraries/" + encodeURIComponent(slug || config().library_slug) + "/link-qr", { qr_code: String(qrCode || "").trim() });
  }
  var legalCache = null;
  function legalNotice(force) {
    if (legalCache && !force) return Promise.resolve(legalCache);
    return api("GET", "/meta/legal-notice", null, { anon: true }).then(function (res) { if (res && res.ok) legalCache = res; return res; });
  }
  function health() { return api("GET", "/health", null, { anon: true }); }

  // ───────────────────────── admin ─────────────────────────
  function libId() { return config().library_id || "LIB-DG-001"; }
  var admin = {
    patchLibrary: function (id, body) { return api("PATCH", "/admin/libraries/" + encodeURIComponent(id || libId()), body || {}); },
    cmsList: function (id, kind) { return api("GET", "/admin/libraries/" + encodeURIComponent(id || libId()) + "/cms" + (kind ? "?kind=" + encodeURIComponent(kind) : "")); },
    cmsCreate: function (id, body) { return api("POST", "/admin/libraries/" + encodeURIComponent(id || libId()) + "/cms", body || {}); },
    cmsUpdate: function (id, itemId, body) { return api("PATCH", "/admin/libraries/" + encodeURIComponent(id || libId()) + "/cms/" + encodeURIComponent(itemId), body || {}); },
    cmsDelete: function (id, itemId) { return api("DELETE", "/admin/libraries/" + encodeURIComponent(id || libId()) + "/cms/" + encodeURIComponent(itemId)); },
    qrList: function (id) { return api("GET", "/admin/libraries/" + encodeURIComponent(id || libId()) + "/qr"); },
    qrCreate: function (id, body) { return api("POST", "/admin/libraries/" + encodeURIComponent(id || libId()) + "/qr", body || {}); },
    qrUpdate: function (id, qrId, body) { return api("PATCH", "/admin/libraries/" + encodeURIComponent(id || libId()) + "/qr/" + encodeURIComponent(qrId), body || {}); },
    qaQueue: function (status, limit) { return api("GET", "/admin/qa-queue?status=" + encodeURIComponent(status || "PENDING") + "&limit=" + encodeURIComponent(String(limit || 50))); },
    ledgerCreate: function (id, body) { return api("POST", "/admin/libraries/" + encodeURIComponent(id || libId()) + "/ledger", body || {}); }
  };

  // ───────────────────────── pending QR / reset token ─────────────────────────
  function pendingQr() {
    try { return sessionStorage.getItem(SS_QR) || null; } catch (e) { return null; }
  }
  function setPendingQr(code) {
    try { if (code) sessionStorage.setItem(SS_QR, String(code)); else sessionStorage.removeItem(SS_QR); } catch (e) {}
  }
  function captureQueryQr() {
    try {
      var q = new URLSearchParams(location.search).get("qr");
      if (q) { setPendingQr(q); return q; }
    } catch (e) {}
    return null;
  }
  function clearPendingQr() { setPendingQr(null); }
  function hasResetToken() {
    try { return !!new URLSearchParams(location.search).get("hb3_reset"); } catch (e) { return false; }
  }
  function resetToken() {
    try { return new URLSearchParams(location.search).get("hb3_reset") || ""; } catch (e) { return ""; }
  }
  /** 재설정 완료 후 주소창에서 ?hb3_reset 토큰 제거 */
  function stripResetToken() {
    try {
      var u = new URL(location.href);
      if (u.searchParams.has("hb3_reset")) {
        u.searchParams.delete("hb3_reset");
        history.replaceState(null, "", u.pathname + (u.search || "") + (u.hash || "#/account"));
      }
    } catch (e) {}
  }

  // ───────────────────────── pages / route ─────────────────────────
  function registerPage(name, fn) { PAGES[name] = fn; }
  function handleRoute(r) {
    var fn = PAGES[r && r.name];
    if (!fn) return false;
    try { fn(r); return true; }
    catch (err) {
      setView('<div class="wrap hb3-pad"><div class="hb3-card hb3-card--pad"><h1 class="hb3-h1">화면을 불러오지 못했습니다</h1><p class="hb3-muted">' + esc(err && err.message || err) + '</p><p><a class="btn btn--ghost btn--sm" href="#/">← 서재로</a></p></div></div>');
      return true;
    }
  }

  // ── 즐겨찾기 버튼 상태 일괄 갱신(card · detail · my-library) ──
  function refreshFavButtons() {
    var favs = favList();
    qsa("[data-fav-toggle]").forEach(function (n) {
      var id = n.getAttribute("data-fav-toggle");
      var on = favs.indexOf(id) >= 0;
      if (on) n.classList.add("is-on"); else n.classList.remove("is-on");
      n.setAttribute("aria-pressed", on ? "true" : "false");
      var ico = n.querySelector("[data-fav-ico]"); if (ico) ico.textContent = on ? "★" : "☆";
    });
  }

  // ── 부팅 시 초기화 ──
  function init() {
    ready().then(function () {
      captureQueryQr();
      refreshFavButtons();
      // 책갈피 변경(리더 저장/삭제·홈 삭제) → 즐겨찾기 버튼 갱신 + 로그인 중이면 서버 동기화
      document.addEventListener("hb-bookmarks-changed", function () {
        if (!applyingLibrary) changeEpoch.bm += 1;
        emit("library-changed");
        if (isLoggedIn() && !mergePending) setTimeout(syncTick, 500);
      });
      on("library-changed", function () { refreshFavButtons(); });
      on("session", function () { refreshFavButtons(); });
      if (isLoggedIn()) mergeLocal();
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

  // ───────────────────────── 가입·비번 규칙 (v3.0.3 — 백엔드 security.py 와 동일) ─────────────────────────
  var USERNAME_JS_RE = /^[가-힣a-z0-9_.-]{2,30}$/;
  var PW_WEAK = {};
  ("password password1 password123 passw0rd 123456 1234567 12345678 123456789 1234567890 " +
   "qwerty qwerty123 qwertyuiop 111111 11111111 000000 00000000 abcd1234 abc123 abc123456 " +
   "abcdef asdf1234 asdfgh zxcvbn zxcvbnm admin123 admin1234 iloveyou iloveyou1 letmein1 " +
   "welcome1 123123 654321 1q2w3e4r q1w2e3r4 a1234567 korea123").split(" ").forEach(function (w) { PW_WEAK[w] = 1; });
  var PW_SEQ = ["0123456789", "abcdefghijklmnopqrstuvwxyz", "qwertyuiop", "asdfghjkl", "zxcvbnm"];

  function normalizeUsername(raw) {
    var s = String(raw == null ? "" : raw).trim();
    try { if (s.normalize) s = s.normalize("NFKC"); } catch (e) {}
    return s.toLowerCase();
  }
  function usernameError(raw) {
    var u = normalizeUsername(raw);
    if (!u) return "아이디를 입력해 주세요.";
    if (!USERNAME_JS_RE.test(u) || !/[가-힣a-z0-9]/.test(u)) return "아이디는 한글·영문·숫자·밑줄(_)·점(.)·하이픈(-) 2~30자로 입력해 주세요. (예: 독서왕303)";
    return null;
  }
  function _obviousPattern(low) {
    if (low.length >= 4) {
      var same = true;
      for (var i = 1; i < low.length; i++) if (low.charAt(i) !== low.charAt(0)) { same = false; break; }
      if (same) return true;
    }
    if (low.length < 6) return false;
    for (var s = 0; s < PW_SEQ.length; s++) {
      var seq = PW_SEQ[s];
      for (var j = 0; j + low.length <= seq.length; j++) {
        var part = seq.slice(j, j + low.length);
        if (low === part || low === part.split("").reverse().join("")) return true;
      }
    }
    for (var n = 1; n <= 3; n++) {
      if (low.length % n !== 0) continue;
      var piece = low.slice(0, n), rep = "";
      while (rep.length < low.length) rep += piece;
      if (rep === low) return true;
    }
    return false;
  }
  function passwordError(pw, username) {
    if (typeof pw !== "string" || !pw) return "비밀번호를 입력해 주세요.";
    if (pw.length < 6 || pw.length > 128) return "비밀번호는 6~128자로 정해 주세요.";
    var low = pw.toLowerCase();
    if (username && low === normalizeUsername(username)) return "비밀번호는 아이디와 같을 수 없습니다.";
    if (PW_WEAK[low] || _obviousPattern(low)) return "너무 짐작하기 쉬운 비밀번호입니다(연속된 숫자·같은 글자 반복 등). 다른 비밀번호를 사용해 주세요.";
    return null;
  }

  root.HaebomV3 = {
    version: "3.0.3",
    ready: ready, config: config, api: api,
    register: register, login: login, logout: logout, me: me,
    recoverWithCode: recoverWithCode, requestEmailReset: requestEmailReset,
    resetPassword: resetPassword, deleteAccount: deleteAccount,
    isLoggedIn: isLoggedIn, user: user, token: token, isAdmin: isAdmin, isSuper: isSuper,
    session: session, sessionStore: storageKind,
    rules: { normalizeUsername: normalizeUsername, usernameError: usernameError, passwordError: passwordError },
    favorites: {
      list: favList, has: isFavorite, toggle: toggleFavorite, setLocal: setFavoriteLocal
    },
    bookmarks: { raw: bookmarksRaw, listAll: bookmarksListAll, remove: removeBookmark, write: bookmarksWrite },
    positions: { all: positionsAll, list: positionsList },
    audio: { raw: readAudioRaw },
    libraryCache: libraryCache, pullLibrary: pullLibrary, mergeLocal: mergeLocal,
    applyLibrary: applyLibrary, patchCacheItem: patchCacheItem,
    getLibrary: getLibrary, getLedger: getLedger, linkQr: linkQr, legalNotice: legalNotice, health: health,
    admin: admin,
    pendingQr: pendingQr, setPendingQr: setPendingQr, clearPendingQr: clearPendingQr,
    hasResetToken: hasResetToken, resetToken: resetToken, stripResetToken: stripResetToken,
    registerPage: registerPage, handleRoute: handleRoute, refreshFavButtons: refreshFavButtons,
    emit: emit, on: on,
    ui: { esc: esc, qs: qs, qsa: qsa, fmtWon: fmtWon, toast: toast, setView: setView, copyText: copyText, modal: modal, closeModal: closeModal }
  };
})(typeof window !== "undefined" ? window : globalThis);
