/*!
 * 책을 나누다 · 모두의 도서관 — modules/hb3-my.js  (v3.0 Phase 2 · 2027-01-01)
 * ─────────────────────────────────────────────────────────────
 * 내 서재 (#/my-library) — 즐겨찾기 · 책갈피 · 이어읽기 · 내 소속/QR 연결 통합
 *   · 비로그인: 이 기기의 로컬 값(hb3.favorites.v1 · hb23.bookmarks.v1 · hb22.reader.pos.*) 그대로 표시
 *   · 로그인: 서버 /me/library 와 동기화 · 즐겨찾기/책갈피 1탭 해제(DELETE …/favorite · …/bookmarks/<ts>)
 *   · 내 소속/QR 연결: 자체 회원 ↔ LIB-DG-001(가상 예시) QR — POST /libraries/dg-dalbit/link-qr
 */
(function () {
  "use strict";
  var V3 = window.HaebomV3, U = V3.ui, esc = U.esc;
  var M = { tab: "favorites", me: null, linkMsg: null, linkErr: null, linking: false, renderTm: null };

  function isMyLibRoute() { return (location.hash || "").indexOf("#/my-library") === 0; }
  function bookOf(id) {
    try { var st = window.__haebom && window.__haebom.state; return (st && st.byId && st.byId[id]) || null; } catch (e) { return null; }
  }
  function titleOf(id) { try { if (window.__haebom && window.__haebom.titleOf) return window.__haebom.titleOf(id); } catch (e) {} var b = bookOf(id); return b ? b.title : id; }
  function authorOf(id) { var b = bookOf(id); return b ? b.author : ""; }
  function coverOf(id) { var b = bookOf(id); return b ? b.cover : ""; }
  function openReader(id, opts) {
    if (window.__haebom && window.__haebom.openReader) { window.__haebom.openReader(id, opts || {}); return; }
    if (window.HaebomReader) window.HaebomReader.open(id, opts || {});
  }

  function data() {
    var favs = V3.favorites.list().filter(function (id) { return !!bookOf(id); });
    var bms = V3.bookmarks.listAll().filter(function (b) { return !!bookOf(b.bookId); });
    var pos = V3.positions.list().filter(function (p) { return !!bookOf(p.bookId); });
    var cache = V3.libraryCache();
    var items = (cache.items || []).filter(function (x) { return !!bookOf(x.bookId); });
    // 이어읽기: 로컬 위치 우선, 없으면 서버 lastPage
    var cont = {};
    items.forEach(function (it) { if ((it.lastPage || 0) > 0) cont[it.bookId] = { p: it.lastPage, pct: it.progressPercent || 0, ts: 0, src: "server" }; });
    pos.forEach(function (p) {
      var pages = (bookOf(p.bookId) || {}).pages || 0;
      var pct = pages ? Math.round(((p.p + 1) / pages) * 10000) / 100 : 0;
      cont[p.bookId] = { p: p.p, pct: pct, ts: p.ts || 0, src: "local" };
    });
    var contList = Object.keys(cont).map(function (id) { var o = cont[id]; o.bookId = id; return o; });
    contList.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
    return { favs: favs, bms: bms, cont: contList, items: items, cache: cache };
  }

  function headHtml(d) {
    var logged = V3.isLoggedIn(), u = V3.user() || {};
    var counts = logged ? (V3.libraryCache().counts || {}) : null;
    var sub = logged
      ? '@' + esc(u.username || "") + ' 로그인됨 · 서버 <b>내 서재</b>와 동기화 중' + (counts ? ' · 책 ' + (counts.books || 0) + '권 · 즐겨찾기 ' + (counts.favorites || 0) + ' · 책갈피 ' + (counts.bookmarks || 0) : '')
      : '지금은 이 기기에만 보관 중 — 로그인하면 서버 <b>내 서재</b>로 책갈피·이어읽기가 자동 병합됩니다. (로그인 없이도 그대로 동작)';
    return '<header class="hb3-pagehead hb3-pagehead--row">' +
      '<div><p class="hb3-pagehead__eyebrow">MY LIBRARY</p><h1 class="hb3-pagehead__title">내 서재</h1>' +
      '<p class="hb3-pagehead__sub" data-testid="mylib-sub">' + sub + '</p></div>' +
      '<div class="hb3-pagehead__acts">' +
        (logged ? '<a class="btn btn--ghost btn--sm" href="#/account" data-testid="mylib-account-link">👤 계정</a>'
                : '<a class="btn btn--gold btn--sm" href="#/account" data-testid="mylib-login-link">👤 로그인 / 회원가입</a>') +
        '<a class="btn btn--ghost btn--sm" href="#/lib/dg-dalbit" data-testid="mylib-lib-link">🏛️ 작은도서관 (예시)</a>' +
      '</div>' +
    '</header>';
  }

  function tabsHtml(d) {
    function tab(id, label, testid) {
      return '<button type="button" class="hb3-tab' + (M.tab === id ? ' is-on' : '') + '" role="tab" aria-selected="' + (M.tab === id) + '" data-mylib-tab="' + id + '" data-testid="' + testid + '">' + label + '</button>';
    }
    return '<div class="hb3-tabs hb3-tabs--mylib" role="tablist">' +
      tab("favorites", '★ 즐겨찾기 <span class="hb3-tabcnt">(' + d.favs.length + ')</span>', "mylib-tab-favorites") +
      tab("bookmarks", '🔖 책갈피 <span class="hb3-tabcnt">(' + d.bms.length + ')</span>', "mylib-tab-bookmarks") +
      tab("continue", '📖 이어읽기 <span class="hb3-tabcnt">(' + d.cont.length + ')</span>', "mylib-tab-continue") +
      tab("membership", '🔗 내 소속/QR 연결', "mylib-tab-membership") +
    '</div>';
  }

  function favPanel(d) {
    if (!d.favs.length) {
      return '<div class="hb3-empty" data-testid="myfav-empty">' +
        '<p class="hb3-empty__ico" aria-hidden="true">☆</p>' +
        '<h3>아직 즐겨찾기한 책이 없습니다</h3>' +
        '<p>도서 카드나 책 상세 화면의 <b>☆ 즐겨찾기</b>를 누르면 여기에 모입니다. 로그인하지 않아도 이 기기에 보관됩니다.</p>' +
        '<a class="btn btn--gold btn--sm" href="#/" data-testid="myfav-goto-home">📚 서재 둘러보기</a>' +
      '</div>';
    }
    var html = '<div class="hb3-libgrid" data-testid="myfav-grid">';
    d.favs.forEach(function (id) {
      var wt = titleOf(id);
      html += '<article class="hb3-bookcard" data-testid="myfav-card-' + esc(id) + '">' +
        '<a class="hb3-bookcard__cover" href="#/book/' + esc(id) + '" aria-label="' + esc(wt) + '">' +
          '<img src="' + esc(coverOf(id)) + '" alt="' + esc(wt) + ' 표지" loading="lazy"></a>' +
        '<div class="hb3-bookcard__body">' +
          '<h3 class="hb3-bookcard__title"><a href="#/book/' + esc(id) + '">' + esc(wt) + '</a></h3>' +
          '<p class="hb3-bookcard__meta">' + esc(authorOf(id)) + '</p>' +
          '<div class="hb3-bookcard__acts">' +
            '<button type="button" class="hb3-btn-star is-on" data-fav-toggle="' + esc(id) + '" data-testid="myfav-remove-' + esc(id) + '" aria-pressed="true" title="1탭으로 즐겨찾기 해제">' +
              '<span data-fav-ico aria-hidden="true">★</span> <span>즐겨찾기 해제</span></button>' +
            '<button type="button" class="btn btn--gold btn--sm" data-open-read="' + esc(id) + '" data-testid="myfav-open-' + esc(id) + '">📖 읽기 전용</button>' +
          '</div>' +
        '</div>' +
      '</article>';
    });
    html += '</div>';
    return html;
  }

  function bmPanel(d) {
    if (!d.bms.length) {
      return '<div class="hb3-empty" data-testid="mybm-empty">' +
        '<p class="hb3-empty__ico" aria-hidden="true">🔖</p>' +
        '<h3>아직 꽂아 둔 책갈피가 없습니다</h3>' +
        '<p>리더 화면 위쪽의 <b>🔖</b> 버튼을 누르면 그 쪽에 책갈피가 꽂히고, 여기에서 책을 열거나 1탭으로 해제할 수 있어요.</p>' +
        '<a class="btn btn--gold btn--sm" href="#/" data-testid="mybm-goto-home">📚 서재 둘러보기</a>' +
      '</div>';
    }
    var html = '<ul class="hb3-bmlist" data-testid="mybm-list">';
    d.bms.forEach(function (b) {
      var wt = titleOf(b.bookId);
      html += '<li class="hb3-bm" data-testid="mybm-item">' +
        '<img class="hb3-bm__cover" src="' + esc(coverOf(b.bookId)) + '" alt="" loading="lazy">' +
        '<div class="hb3-bm__txt">' +
          '<span class="hb3-bm__book">' + esc(wt) + '</span>' +
          '<span class="hb3-bm__meta">🔖 ' + (b.chapter ? esc(b.chapter) + ' · ' : '') + ((b.pageIndex | 0) + 1) + '쪽</span>' +
          '<span class="hb3-bm__snip">' + esc(b.snippet || "") + '</span>' +
        '</div>' +
        '<div class="hb3-bm__acts">' +
          '<button type="button" class="btn btn--gold btn--sm" data-mybm-open data-book-id="' + esc(b.bookId) + '" data-bm-ts="' + esc(String(b.ts)) + '" data-testid="mybm-open">열기</button>' +
          '<button type="button" class="hb3-btn-x" data-mybm-remove data-book-id="' + esc(b.bookId) + '" data-bm-ts="' + esc(String(b.ts)) + '" data-testid="mybm-remove" aria-label="책갈피 1탭 해제" title="1탭으로 해제">✕ 해제</button>' +
        '</div>' +
      '</li>';
    });
    html += '</ul>';
    return html;
  }

  function contPanel(d) {
    if (!d.cont.length) {
      return '<div class="hb3-empty" data-testid="mycont-empty">' +
        '<p class="hb3-empty__ico" aria-hidden="true">📖</p>' +
        '<h3>읽던 책이 아직 없습니다</h3>' +
        '<p>책을 펼쳐 한 쪽이라도 넘기면 마지막으로 보던 쪽이 여기에 이어집니다.</p>' +
        '<a class="btn btn--gold btn--sm" href="#/">📚 서재 둘러보기</a>' +
      '</div>';
    }
    var html = '<div class="hb3-libgrid" data-testid="mycont-grid">';
    d.cont.forEach(function (c) {
      var wt = titleOf(c.bookId);
      var b = bookOf(c.bookId) || {};
      html += '<article class="hb3-bookcard" data-testid="mycont-card-' + esc(c.bookId) + '">' +
        '<a class="hb3-bookcard__cover" href="#/book/' + esc(c.bookId) + '"><img src="' + esc(coverOf(c.bookId)) + '" alt="' + esc(wt) + ' 표지" loading="lazy"></a>' +
        '<div class="hb3-bookcard__body">' +
          '<h3 class="hb3-bookcard__title"><a href="#/book/' + esc(c.bookId) + '">' + esc(wt) + '</a></h3>' +
          '<p class="hb3-bookcard__meta">' + esc(authorOf(c.bookId)) + ' · ' + ((c.p | 0) + 1) + '쪽' + (b.pages ? ' / ' + b.pages + '쪽' : '') + ' · ' + (c.pct || 0) + '%</p>' +
          '<div class="hb3-progress" aria-hidden="true"><span style="width:' + Math.max(0, Math.min(100, c.pct || 0)) + '%"></span></div>' +
          '<div class="hb3-bookcard__acts">' +
            '<button type="button" class="btn btn--gold btn--sm" data-mycont-open data-book-id="' + esc(c.bookId) + '" data-page="' + (c.p | 0) + '" data-testid="mycont-open">▶ 이어 읽기</button>' +
          '</div>' +
        '</div>' +
      '</article>';
    });
    html += '</div>';
    return html;
  }

  function membershipPanel() {
    if (!V3.isLoggedIn()) {
      return '<div class="hb3-card hb3-card--pad" data-testid="mylib-membership-guest">' +
        '<h3 class="hb3-h2">내 소속 · QR 연결</h3>' +
        '<p class="hb3-muted">로그인하면 가입 경로와 연결된 작은도서관을 확인하고, 도서관 QR을 추가로 연결할 수 있습니다.</p>' +
        '<p class="hb3-muted hb3-small">도서관 QR 예시: <code>QR-DG001-LOBBY</code> (1층 로비 안내판) · <code>QR-DG001-DESK</code> (대출 데스크) — <b>대구 달빛 작은도서관 (가상 예시 · LIB-DG-001)</b></p>' +
        '<p><a class="btn btn--gold btn--sm" href="#/account" data-testid="membership-goto-login">👤 로그인 / 회원가입</a></p>' +
      '</div>';
    }
    if (!M.me) {
      return '<div class="hb3-card hb3-card--pad" data-testid="mylib-membership-loading"><p class="hb3-muted">내 소속 정보를 불러오는 중…</p></div>';
    }
    var me = M.me;
    var u = V3.user() || {};
    var origin = (me && me.origin) || { type: u.origin_type, library_id: u.origin_library_id };
    var mems = (me && me.memberships) || [];
    var memHtml = mems.length ? mems.map(function (m) {
      return '<li class="hb3-mem" data-testid="membership-item"><b>' + esc(m.libraryName || m.libraryId) + '</b> <span class="hb3-chip">' + esc(m.libraryId) + '</span>' +
        '<span class="hb3-mem__meta">QR ' + esc(m.qrId || "-") + ' · ' + (m.source === "signup_qr" ? "가입 때 QR 연결" : "기존 회원 QR 연결") + ' · ' + esc(m.status || "active") + '</span></li>';
    }).join("") : '<li class="hb3-muted hb3-small" data-testid="membership-empty">아직 연결된 도서관이 없습니다. 아래에서 QR 코드를 연결해 보세요.</li>';
    return '<div class="hb3-card hb3-card--pad" data-testid="mylib-membership">' +
      '<h3 class="hb3-h2">내 소속 · QR 연결</h3>' +
      '<dl class="hb3-kv">' +
        '<dt>계정</dt><dd>@' + esc(u.username || "") + ' · ' + esc(u.role || "MEMBER") + '</dd>' +
        '<dt>가입 경로</dt><dd data-testid="membership-origin">' + (origin.type === "library_qr" ? "도서관 QR 가입 (library_qr)" : "직접 가입 (direct)") + (origin.library_id ? " · 귀속 " + esc(origin.library_id) : " · 첫 QR 연결 시 귀속 확정") + '</dd>' +
        '<dt>내 소속</dt><dd><ul class="hb3-memlist" data-testid="membership-list">' + memHtml + '</ul></dd>' +
      '</dl>' +
      '<div class="hb3-qrlink">' +
        '<h4 class="hb3-h3">QR 코드로 도서관 연결 <span class="hb3-chip">가상 예시 · LIB-DG-001</span></h4>' +
        '<p class="hb3-small hb3-muted">도서관에 비치된 QR(또는 아래 예시 코드)을 입력하면 내 계정이 그 도서관과 연결됩니다. 이미 연결된 QR을 다시 입력해도 중복 없이 안전합니다.</p>' +
        '<div class="hb3-inline">' +
          '<input class="hb3-input hb3-input--code" id="qr-link-input" data-testid="qr-link-input" type="text" placeholder="QR-DG001-DESK" maxlength="41" autocapitalize="characters">' +
          '<button type="button" class="btn btn--gold btn--sm" data-qr-link data-testid="qr-link-btn"' + (M.linking ? ' disabled' : '') + '>QR 연결</button>' +
        '</div>' +
        '<div class="hb3-qrquick">' +
          '<span class="hb3-small hb3-muted">예시 QR 빠른 입력:</span>' +
          '<button type="button" class="hb3-chipbtn" data-qr-fill="QR-DG001-LOBBY" data-testid="qr-quick-lobby">QR-DG001-LOBBY</button>' +
          '<button type="button" class="hb3-chipbtn" data-qr-fill="QR-DG001-DESK" data-testid="qr-quick-desk">QR-DG001-DESK</button>' +
        '</div>' +
        (M.linkErr ? '<p class="hb3-alert hb3-alert--err" role="alert" data-testid="qr-link-error">' + esc(M.linkErr) + '</p>' : '') +
        (M.linkMsg ? '<p class="hb3-alert hb3-alert--ok" role="status" data-testid="qr-link-result">' + esc(M.linkMsg) + '</p>' : '') +
        '<p class="hb3-small hb3-muted">[가상 예시 · 실제 제휴 도서관 아님] 대구 달빛 작은도서관(LIB-DG-001)은 시연용 가상 도서관입니다.</p>' +
      '</div>' +
    '</div>';
  }

  function render() {
    var d = data();
    var body;
    if (M.tab === "favorites") body = favPanel(d);
    else if (M.tab === "bookmarks") body = bmPanel(d);
    else if (M.tab === "continue") body = contPanel(d);
    else body = membershipPanel(d);
    U.setView('<section class="hb3-page hb3-mylib" data-testid="my-library-page" data-tab="' + esc(M.tab) + '">' +
      '<div class="wrap">' + headHtml(d) + tabsHtml(d) +
      '<div class="hb3-tabpanel" role="tabpanel" data-testid="mylib-panel-' + esc(M.tab) + '">' + body + '</div>' +
      '</div></section>');
    document.title = "내 서재 · " + ((window.HaebomI18n && window.HaebomI18n.t("brand.name")) || "책을 나누다");
    bind();
  }

  function scheduleRender(ms) {
    if (M.renderTm) clearTimeout(M.renderTm);
    M.renderTm = setTimeout(function () { M.renderTm = null; if (isMyLibRoute()) render(); }, ms || 40);
  }

  function refreshMe(then) {
    if (!V3.isLoggedIn()) { M.me = null; if (then) then(); return; }
    var tok = V3.token();
    var prev = M.me ? JSON.stringify(M.me) : null;
    V3.me().then(function (res) {
      if (V3.token() !== tok) return; // 그 사이 로그아웃됐으면 무시
      var next;
      if (res && res.ok) next = res;
      else if (res && res._status === 401) next = null;
      else next = { user: V3.user(), memberships: [], origin: {}, recovery_code_set: null, stats: null, _fallback: true };
      // 내용이 그대로면 다시 그리지 않는다(입력 중인 QR 코드가 지워지지 않게)
      if (M.me && JSON.stringify(next) === JSON.stringify(M.me)) return;
      if (JSON.stringify(next) !== prev) { M.me = next; if (then) then(); }
      else if (M.me === null && next !== null) { M.me = next; if (then) then(); }
    });
  }

  function bind() {
    U.qsa("[data-mylib-tab]").forEach(function (b) {
      b.addEventListener("click", function () {
        M.tab = b.getAttribute("data-mylib-tab");
        M.linkErr = null; M.linkMsg = null;
        render();
        if (M.tab === "membership") { refreshMe(function () { if (isMyLibRoute() && M.tab === "membership") render(); }); }
      });
    });
    U.qsa("[data-open-read]").forEach(function (b) {
      b.addEventListener("click", function (e) {
        e.preventDefault();
        var id = b.getAttribute("data-open-read");
        openReader(id, { title: titleOf(id) });
      });
    });
    U.qsa("[data-mybm-open]").forEach(function (b) {
      b.addEventListener("click", function () {
        var id = b.getAttribute("data-book-id");
        var ts = parseInt(b.getAttribute("data-bm-ts"), 10) || 0;
        var bm = null;
        var all = V3.bookmarks.raw().items[id] || [];
        for (var i = 0; i < all.length; i++) { if (Number(all[i].ts) === ts) { bm = all[i]; break; } }
        openReader(id, bm ? { title: titleOf(id), bookmark: bm } : { title: titleOf(id) });
      });
    });
    U.qsa("[data-mybm-remove]").forEach(function (b) {
      b.addEventListener("click", function () {
        var id = b.getAttribute("data-book-id");
        var ts = parseInt(b.getAttribute("data-bm-ts"), 10) || 0;
        b.disabled = true;
        V3.bookmarks.remove(id, ts).then(function (res) {
          if (res && res.ok) U.toast("책갈피를 해제했어요.");
          else if (res && res._status === 404) U.toast("이미 해제된 책갈피입니다.");
          else U.toast((res && res.message) || "책갈피를 해제하지 못했습니다.");
          scheduleRender(30);
        });
      });
    });
    U.qsa("[data-mycont-open]").forEach(function (b) {
      b.addEventListener("click", function () {
        var id = b.getAttribute("data-book-id");
        var page = parseInt(b.getAttribute("data-page"), 10) || 0;
        openReader(id, { title: titleOf(id), page: page });
      });
    });
    U.qsa("[data-qr-fill]").forEach(function (b) {
      b.addEventListener("click", function () {
        var inp = document.getElementById("qr-link-input");
        if (inp) { inp.value = b.getAttribute("data-qr-fill"); inp.focus(); }
      });
    });
    var qbtn = document.querySelector("[data-qr-link]");
    if (qbtn) qbtn.addEventListener("click", function () {
      var inp = document.getElementById("qr-link-input");
      var code = ((inp && inp.value) || "").trim().toUpperCase();
      M.linkErr = null; M.linkMsg = null;
      if (!code) { M.linkErr = "QR 코드를 입력해 주세요. 예: QR-DG001-DESK"; render(); return; }
      M.linking = true; render();
      V3.linkQr("dg-dalbit", code).then(function (res) {
        M.linking = false;
        if (res && res.ok) {
          var q = res.qr || {};
          M.linkMsg = (res.already_linked ? "이미 연결되어 있습니다 · " : "연결되었습니다 · ") +
            (q.qrId || code) + (q.label ? " (" + q.label + ")" : "") +
            (res.attribution_locked ? " · 귀속 도서관은 첫 연결 도서관으로 유지됩니다." : " · 귀속 도서관 " + (res.origin_library_id || "LIB-DG-001")) +
            " [가상 예시 · 실제 제휴 도서관 아님]";
          M.linkErr = null;
          U.toast(res.already_linked ? "이미 연결된 QR입니다." : "도서관과 연결되었습니다.");
          refreshMe(function () { if (isMyLibRoute()) render(); });
        } else {
          M.linkErr = (res && res.message) || "QR을 연결하지 못했습니다.";
          if (res && res._status === 401) M.linkErr = "로그인이 필요합니다. 다시 로그인해 주세요.";
          render();
        }
      });
    });
  }

  V3.on("library-changed", function () { if (isMyLibRoute()) scheduleRender(50); });
  V3.on("session", function () { if (isMyLibRoute()) scheduleRender(30); });

  V3.registerPage("my-library", function (route) {
    M.tab = "favorites"; M.linkErr = null; M.linkMsg = null; M.linking = false; M.me = null;
    if (route && route.tab) M.tab = route.tab;
    render();
    if (V3.isLoggedIn()) {
      refreshMe(function () { if (isMyLibRoute()) render(); });
      V3.pullLibrary().then(function (changed) { if (changed && isMyLibRoute()) scheduleRender(10); });
    }
  });

  V3.myLibrary = { render: render, state: M };
})();
