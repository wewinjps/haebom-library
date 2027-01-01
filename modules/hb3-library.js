/*!
 * 책을 나누다 · 모두의 도서관 — modules/hb3-library.js  (v3.0 Phase 2 · 2027-01-01)
 * ─────────────────────────────────────────────────────────────
 * · #/lib/<slug>          작은도서관 공개 페이지 (대구 달빛 작은도서관 = 가상 예시 LIB-DG-001)
 *                         최상단 is_demo_notice · 테마 색상 반영 · 7종 섹션 · QR 2종 시각화 · 공익 적립금 원장 요약
 * · #/lib/<slug>/ledger   공개 도서지원 원장 상세 (기간별 · 플랫폼 공익 적립금)
 * · #/lib/<slug>/admin    작은도서관 관리자 CMS (LIBRARY_ADMIN/SUPER_ADMIN 만 편집 · 일반 회원은 읽기 전용 안내)
 * · HaebomV3.showLegalNotice()  GET /meta/legal-notice 연동 법적 고지 모달
 *
 * 금액·원장 문구는 '공익 적립금 · 도서지원 원장 · 지원 예정액 · 지원 배정액 · 도서 구입 지원 집행' 용어만 사용한다.
 * 서버가 정화해 준 CMS 문구는 항상 esc() 로만 렌더한다(innerHTML 에 원문 삽입 금지).
 */
(function () {
  "use strict";
  var V3 = window.HaebomV3, U = V3.ui, esc = U.esc;

  var SECTION_ORDER = ["notice", "loan_guide", "new_arrival", "paper_book", "curator_pick", "meeting", "event"];
  var SECTION_LABEL = {
    notice: "공지", loan_guide: "대출 안내", new_arrival: "신간 안내", paper_book: "종이책 소개",
    curator_pick: "사서 추천", meeting: "독서 모임", event: "행사 안내"
  };
  var STATUS_LABEL = { estimated: "지원 예정액", allocated: "지원 배정액", disbursed: "도서 구입 지원 집행" };
  var SOURCE_LABEL = { revenue_share_pool: "수익 환원 공익 적립금", book_support_grant: "도서지원 배정", disbursement: "도서 구입 지원 집행" };
  var META_LABEL = {
    author: "글쓴이", publisher: "출판", callNumber: "청구기호", shelf: "서가", copies: "권수", curator: "사서",
    schedule: "일시", place: "장소", capacity: "정원", date: "날짜", dateEnd: "~", time: "시간",
    arrivedAt: "입고일", maxBooks: "최대 권수", loanDays: "대출일", renewDays: "연장일", qrDesk: "대출 데스크 QR", qrLobby: "로비 QR",
    pinned: "고정", season: "계절"
  };
  var ADMIN_ROLES = { LIBRARY_ADMIN: 1, SUPER_ADMIN: 1 };

  function hex(v, fb) { return /^#[0-9a-fA-F]{6}$/.test(String(v || "")) ? String(v) : fb; }
  function qrUrl(qrId) {
    var base = (V3.config() && V3.config().public_base) || "https://wewinjps.github.io/haebom-library/";
    return base + (base.indexOf("?") >= 0 ? "&" : "?") + "qr=" + encodeURIComponent(qrId);
  }
  function qrAsset(qrId) {
    var map = (V3.config() && V3.config().qr_assets) || {};
    return map[qrId] || "";
  }
  function demoBanner(notice, testid) {
    var text = notice || (V3.config() && V3.config().demo_notice_fallback) || "[가상 예시 · 실제 제휴 도서관 아님] 이 페이지의 도서관과 적립금 수치는 시연용 가상 데이터입니다.";
    return '<div class="hb3-demobanner" role="note" data-testid="' + esc(testid || "demo-banner") + '">' +
      '<span class="hb3-demobanner__ico" aria-hidden="true">⚑</span>' +
      '<span class="hb3-demobanner__txt" data-testid="demo-banner-text">' + esc(text) + '</span></div>';
  }
  function metaChips(meta) {
    if (!meta || typeof meta !== "object") return "";
    var out = "";
    Object.keys(meta).forEach(function (k) {
      var v = meta[k];
      if (v === null || v === undefined || v === "") return;
      if (Object.prototype.toString.call(v) === "[object Array]") v = v.join(", ");
      if (typeof v === "boolean") v = v ? "예" : "아니오";
      var label = META_LABEL[k] || k;
      out += '<span class="hb3-metachip">' + esc(label) + ' <b>' + esc(String(v)) + '</b></span>';
    });
    return out ? '<div class="hb3-metachips">' + out + '</div>' : "";
  }
  function legalBtn() {
    return '<button type="button" class="hb3-linkbtn" data-open-legal data-testid="open-legal">⚖️ 법적 고지 · 운영 원칙 보기</button>';
  }
  function errorCard(msg, retryAttr) {
    return '<div class="wrap hb3-pad"><div class="hb3-card hb3-card--pad"><h1 class="hb3-h1">불러오지 못했습니다</h1>' +
      '<p class="hb3-muted">' + esc(msg || "잠시 후 다시 시도해 주세요.") + '</p>' +
      '<p><button type="button" class="btn btn--ghost btn--sm" ' + (retryAttr || 'data-retry="1"') + '>다시 시도</button> <a class="btn btn--ghost btn--sm" href="#/">← 서재로</a></p></div></div>';
  }

  // ═════════════════════════ 법적 고지 모달 ═════════════════════════
  function showLegalNotice() {
    var ov = U.modal({ title: "법적 고지 · 운영 원칙", testid: "legal-modal", html: '<p class="hb3-muted" data-testid="legal-loading">법적 고지를 불러오는 중…</p>' });
    V3.legalNotice().then(function (res) {
      if (!ov || !document.body.contains(ov)) return;
      var body = ov.querySelector(".hb3-modal__body");
      if (!res || !res.ok) {
        body.innerHTML = '<p class="hb3-alert hb3-alert--err" role="alert" data-testid="legal-error">' + esc((res && res.message) || "법적 고지를 불러오지 못했습니다.") + '</p>' +
          '<p class="hb3-small hb3-muted">잠시 후 다시 시도해 주세요.</p>';
        return;
      }
      var terms = res.safe_terms || {};
      var termHtml = Object.keys(terms).map(function (k) { return '<li><code>' + esc(k) + '</code> → <b>' + esc(terms[k]) + '</b></li>'; }).join("");
      var adHtml = (res.ad_principles || []).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join("");
      body.innerHTML =
        '<div class="hb3-legal" data-testid="legal-content">' +
          '<p class="hb3-small hb3-muted">버전 ' + esc(res.version || "") + ' · 최종 갱신 ' + esc(res.updated_at || "") + ' · ' + esc(res.service || "책을 나누다 · 모두의 도서관") + '</p>' +
          '<p>' + esc(res.summary || "") + '</p>' +
          '<div class="hb3-legal__demo" data-testid="legal-demo-notice"><b>가상 예시 고지</b><p>' + esc(res.demo_notice || "") + '</p><p>' + esc(res.demo_data_statement || "") + '</p></div>' +
          '<h3 class="hb3-h3">수익 환원 · 공익 적립금 원칙</h3>' +
          '<p class="hb3-legal__statement" data-testid="legal-funding-statement">' + esc(res.funding_statement || "") + '</p>' +
          '<h3 class="hb3-h3">안전 용어</h3><ul class="hb3-legal__terms">' + termHtml + '</ul>' +
          '<h3 class="hb3-h3">광고 · 운영 원칙</h3><ul class="hb3-legal__list" data-testid="legal-ad-principles">' + adHtml + '</ul>' +
          '<h3 class="hb3-h3">개인정보</h3><p data-testid="legal-privacy">' + esc(res.privacy || "") + '</p>' +
          '<h3 class="hb3-h3">콘텐츠 정책</h3><p>' + esc(res.content_policy || "") + '</p>' +
        '</div>';
    });
  }
  V3.showLegalNotice = showLegalNotice;

  function bindLegalOpeners(root) {
    U.qsa("[data-open-legal]", root || document).forEach(function (b) {
      if (b.__legalBound) return;
      b.__legalBound = true;
      b.addEventListener("click", function (e) { e.preventDefault(); showLegalNotice(); });
    });
  }

  // ═════════════════════════ 작은도서관 공개 페이지 ═════════════════════════
  var LAST_LIB = null;

  function libThemeStyle(theme) {
    var c = (theme && theme.colors) || {};
    return 'style="--lib-primary:' + hex(c.primary, "#1F3D2B") + ';--lib-accent:' + hex(c.accent, "#C9A227") +
      ';--lib-bg:' + hex(c.bg, "#F7F1E3") + ';--lib-text:' + hex(c.text, "#2B2B2B") + ';"';
  }

  function ledgerSummaryHtml(res) {
    var s = res.ledger_summary || {};
    return '<section class="hb3-card hb3-card--pad hb3-ledgersum" data-testid="ledger-summary" aria-label="공익 적립금 · 도서지원 원장 요약">' +
      '<div class="hb3-sechead"><h2 class="hb3-h2">공익 적립금 · 도서지원 원장</h2><span class="hb3-chip hb3-chip--warn">[가상 예시]</span></div>' +
      '<p class="hb3-small hb3-muted">플랫폼 자체 수익 일부를 <b>공익 적립금</b>으로 배분해 <b>도서지원 원장</b>에 기록한 공개 요약입니다. 모든 금액은 시연용 가상 예시입니다.</p>' +
      '<div class="hb3-stats">' +
        '<div class="hb3-stat"><span class="hb3-stat__label">지원 예정액</span><span class="hb3-stat__value" data-testid="summary-estimated">' + esc(U.fmtWon(s.totalEstimatedKrw)) + '</span></div>' +
        '<div class="hb3-stat"><span class="hb3-stat__label">지원 배정액</span><span class="hb3-stat__value" data-testid="summary-allocated">' + esc(U.fmtWon(s.totalAllocatedKrw)) + '</span></div>' +
        '<div class="hb3-stat"><span class="hb3-stat__label">도서 구입 지원 집행</span><span class="hb3-stat__value" data-testid="summary-disbursed">' + esc(U.fmtWon(s.totalDisbursedKrw)) + '</span></div>' +
      '</div>' +
      '<div class="hb3-ledgersum__foot"><span class="hb3-small hb3-muted">원장 항목 ' + (s.entryCount || 0) + '건 · [가상 예시]</span>' +
        '<a class="btn btn--ghost btn--sm" href="#/lib/' + esc(res.library.slug) + '/ledger" data-testid="ledger-detail-link">도서지원 원장 자세히 보기 →</a></div>' +
    '</section>';
  }

  function qrSectionHtml(res) {
    var qrs = res.qr_campaigns || [];
    var html = '<section class="hb3-card hb3-card--pad" data-testid="qr-section" aria-label="도서관 QR 코드">' +
      '<div class="hb3-sechead"><h2 class="hb3-h2">도서관 QR 코드</h2><span class="hb3-chip">스캔 · 링크 복사 테스트용</span></div>' +
      '<p class="hb3-small hb3-muted">QR을 스캔(또는 링크를 열면) 가입 화면에 QR 코드가 자동으로 채워집니다. 이미 계정이 있다면 로그인 후 <b>내 소속/QR 연결</b>에서 연결할 수 있어요.</p>';
    if (!qrs.length) html += '<p class="hb3-muted">활성 QR 코드가 없습니다.</p>';
    html += '<div class="hb3-qrgrid">';
    qrs.forEach(function (q) {
      var url = qrUrl(q.qrId);
      var asset = qrAsset(q.qrId);
      html += '<article class="hb3-qrcard" data-testid="qr-card" data-qr-id="' + esc(q.qrId) + '">' +
        (asset ? '<img class="hb3-qrcard__img" src="' + esc(asset) + '" alt="' + esc(q.qrId) + ' 가입 링크 QR 코드" width="148" height="148" loading="lazy" data-testid="qr-img-' + esc(q.qrId) + '">'
               : '<div class="hb3-qrcard__noimg" aria-hidden="true">▣</div>') +
        '<div class="hb3-qrcard__body">' +
          '<p class="hb3-qrcard__label">' + esc(q.label || q.qrId) + '</p>' +
          '<p class="hb3-qrcard__meta"><code data-testid="qr-id">' + esc(q.qrId) + '</code> · 캠페인 ' + esc(q.campaign || "-") + '</p>' +
          '<p class="hb3-qrcard__url" data-testid="qr-url">' + esc(url) + '</p>' +
          '<div class="hb3-qrcard__acts">' +
            '<button type="button" class="btn btn--ghost btn--sm" data-copy-qr="' + esc(url) + '" data-testid="qr-copy-' + esc(q.qrId) + '">📋 링크 복사</button>' +
            '<a class="btn btn--gold btn--sm" href="?qr=' + encodeURIComponent(q.qrId) + '#/account" data-testid="qr-open-' + esc(q.qrId) + '">이 QR로 가입 화면 열기 →</a>' +
          '</div>' +
        '</div>' +
      '</article>';
    });
    html += '</div></section>';
    return html;
  }

  function qrLinkWidgetHtml() {
    var logged = V3.isLoggedIn(), u = V3.user() || {};
    return '<section class="hb3-card hb3-card--pad" data-testid="lib-qr-link" aria-label="회원 QR 연결">' +
      '<div class="hb3-sechead"><h2 class="hb3-h2">회원 QR 연결</h2><span class="hb3-chip">기존 회원용</span></div>' +
      (logged
        ? '<p class="hb3-small hb3-muted">@' + esc(u.username || "") + ' 로그인됨 — QR 코드를 입력해 이 도서관과 연결합니다. ' +
          '<a href="#/my-library" data-mylib-tab-link>내 서재 › 내 소속/QR 연결</a>에서도 같은 연결을 관리할 수 있습니다.</p>' +
          '<div class="hb3-inline"><input class="hb3-input hb3-input--code" id="lib-qr-input" data-testid="lib-qr-input" type="text" placeholder="QR-DG001-DESK" maxlength="41" autocapitalize="characters">' +
          '<button type="button" class="btn btn--gold btn--sm" data-lib-qr-link data-testid="lib-qr-link-btn">QR 연결</button></div>' +
          '<div class="hb3-qrquick"><span class="hb3-small hb3-muted">예시 QR:</span>' +
          '<button type="button" class="hb3-chipbtn" data-lib-qr-fill="QR-DG001-LOBBY" data-testid="lib-qr-quick-lobby">QR-DG001-LOBBY</button>' +
          '<button type="button" class="hb3-chipbtn" data-lib-qr-fill="QR-DG001-DESK" data-testid="lib-qr-quick-desk">QR-DG001-DESK</button></div>' +
          '<div data-lib-qr-result></div>'
        : '<p class="hb3-small hb3-muted">로그인한 회원이라면 QR 코드로 이 도서관(가상 예시 · LIB-DG-001)과 내 계정을 연결할 수 있습니다.</p>' +
          '<p><a class="btn btn--gold btn--sm" href="#/account" data-testid="lib-qr-goto-login">👤 로그인 / 회원가입</a></p>') +
    '</section>';
  }

  function sectionsHtml(res) {
    var secs = res.sections || {};
    var html = "";
    SECTION_ORDER.forEach(function (kind) {
      var items = secs[kind] || [];
      html += '<section class="hb3-libsec" data-kind="' + kind + '" data-testid="lib-section-' + kind + '" aria-label="' + esc(SECTION_LABEL[kind]) + '">' +
        '<div class="hb3-sechead"><h2 class="hb3-h2">' + esc(SECTION_LABEL[kind]) + ' <span class="hb3-tabcnt">(' + items.length + ')</span></h2></div>';
      if (!items.length) {
        html += '<p class="hb3-muted hb3-small">등록된 글이 없습니다.</p>';
      } else {
        items.forEach(function (it) {
          html += '<article class="hb3-cmsitem" data-testid="cms-item" data-cms-id="' + esc(it.id) + '">' +
            '<h3 class="hb3-cmsitem__title">' + esc(it.title || "") + '</h3>' +
            '<p class="hb3-cmsitem__body">' + esc(it.body || "") + '</p>' +
            metaChips(it.meta) +
          '</article>';
        });
      }
      html += '</section>';
    });
    return html;
  }

  function renderLibraryPage(res) {
    LAST_LIB = res;
    var lib = res.library || {};
    var notice = res.is_demo_notice || (lib.isDemo ? (V3.config() && V3.config().demo_notice_fallback) : null);
    var theme = lib.theme || {};
    var html = '<section class="hb3-page hb3-lib" data-testid="lib-page" data-slug="' + esc(lib.slug || "") + '" ' + libThemeStyle(theme) + '>' +
      '<div class="wrap">' +
        (notice ? demoBanner(notice, "demo-banner") : '') +
        '<header class="hb3-libhero hb3-libhero--' + esc(theme.banner_preset || "classic_desk") + '">' +
          '<p class="hb3-pagehead__eyebrow">SMALL LIBRARY · ' + esc(lib.id || "") + (lib.isDemo ? ' · [가상 예시]' : '') + '</p>' +
          '<h1 class="hb3-libhero__title" data-testid="lib-name">' + esc(lib.name || "") + '</h1>' +
          '<p class="hb3-libhero__region" data-testid="lib-region">' + esc(lib.region || "") + '</p>' +
          '<p class="hb3-libhero__desc" data-testid="lib-desc">' + esc(lib.description || "") + '</p>' +
          (lib.greeting ? '<p class="hb3-libhero__greeting" data-testid="lib-greeting">' + esc(lib.greeting) + '</p>' : '') +
          '<dl class="hb3-libinfo">' +
            '<div><dt>주소</dt><dd data-testid="lib-address">' + esc(lib.address || "-") + '</dd></div>' +
            '<div><dt>운영시간</dt><dd data-testid="lib-hours">' + esc(lib.hours || "-") + '</dd></div>' +
            '<div><dt>연락처</dt><dd data-testid="lib-contact">' + esc(lib.contactPublic || "-") + '</dd></div>' +
          '</dl>' +
          '<div class="hb3-libhero__acts">' +
            (ADMIN_ROLES[V3.user() && V3.user().role] ? '<a class="btn btn--ghost btn--sm" href="#/lib/' + esc(lib.slug) + '/admin" data-testid="lib-admin-link">🛠️ 관리자 CMS</a>' : '') +
            '<a class="btn btn--ghost btn--sm" href="#/my-library" data-testid="lib-mylib-link">📚 내 서재</a>' +
          '</div>' +
        '</header>' +
        ledgerSummaryHtml(res) +
        '<div class="hb3-libcols">' +
          '<div class="hb3-libcol">' + sectionsHtml(res) + '</div>' +
          '<aside class="hb3-libcol hb3-libcol--side">' + qrSectionHtml(res) + qrLinkWidgetHtml() +
            '<div class="hb3-card hb3-card--pad hb3-legalmini"><h3 class="hb3-h3">법적 고지 · 운영 원칙</h3>' +
              '<p class="hb3-small hb3-muted">외부 모금·성금·후원금을 모집하지 않으며, 수익 환원은 자체 수익 일부를 공익 적립금으로 배분해 도서지원 원장에 기록하는 방식으로만 이루어집니다.</p>' +
              legalBtn() + '</div>' +
          '</aside>' +
        '</div>' +
        '<p class="hb3-small hb3-muted hb3-center">도서관 데이터 갱신 ' + esc(res.generated_at || "") + ' · CMS ' + ((res.stats && res.stats.cms_items) || 0) + '건 · QR ' + ((res.stats && res.stats.qr_campaigns) || 0) + '개 · [가상 예시 · 실제 제휴 도서관 아님]</p>' +
      '</div></section>';
    U.setView(html);
    document.title = (lib.name || "작은도서관") + " · 책을 나누다";
    bindLibraryPage(res);
  }

  function bindLibraryPage(res) {
    bindLegalOpeners(document.getElementById("view"));
    U.qsa("[data-copy-qr]").forEach(function (b) {
      b.addEventListener("click", function () {
        var url = b.getAttribute("data-copy-qr");
        U.copyText(url).then(function (ok) {
          U.toast(ok ? "가입 링크를 복사했습니다." : "복사할 수 없습니다 — 링크를 길게 눌러 복사해 주세요.");
          if (ok) b.textContent = "✓ 복사됨";
        });
      });
    });
    U.qsa("[data-lib-qr-fill]").forEach(function (b) {
      b.addEventListener("click", function () { var i = document.getElementById("lib-qr-input"); if (i) { i.value = b.getAttribute("data-lib-qr-fill"); i.focus(); } });
    });
    var linkBtn = document.querySelector("[data-lib-qr-link]");
    if (linkBtn) linkBtn.addEventListener("click", function () {
      var inp = document.getElementById("lib-qr-input");
      var code = ((inp && inp.value) || "").trim().toUpperCase();
      var out = document.querySelector("[data-lib-qr-result]");
      if (!out) return;
      if (!code) { out.innerHTML = '<p class="hb3-alert hb3-alert--err" role="alert" data-testid="lib-qr-error">QR 코드를 입력해 주세요. 예: QR-DG001-DESK</p>'; return; }
      linkBtn.disabled = true;
      V3.linkQr(res.library.slug || "dg-dalbit", code).then(function (r) {
        linkBtn.disabled = false;
        if (r && r.ok) {
          var q = r.qr || {};
          out.innerHTML = '<p class="hb3-alert hb3-alert--ok" role="status" data-testid="lib-qr-result">' +
            esc((r.already_linked ? "이미 연결되어 있습니다 · " : "연결되었습니다 · ") + (q.qrId || code) + (q.label ? " (" + q.label + ")" : "") +
              (r.attribution_locked ? " · 귀속 도서관은 첫 연결 도서관으로 유지됩니다." : " · 귀속 도서관 " + (r.origin_library_id || "LIB-DG-001")) + " [가상 예시 · 실제 제휴 도서관 아님]") + '</p>';
          U.toast(r.already_linked ? "이미 연결된 QR입니다." : "도서관과 연결되었습니다.");
        } else {
          out.innerHTML = '<p class="hb3-alert hb3-alert--err" role="alert" data-testid="lib-qr-error">' + esc((r && r.message) || "QR을 연결하지 못했습니다.") + '</p>';
        }
      });
    });
  }

  function renderLib(route) {
    var slug = (route && route.slug) || (V3.config() && V3.config().library_slug) || "dg-dalbit";
    U.setView('<div class="wrap hb3-pad"><div class="hb3-card hb3-card--pad"><p class="hb3-muted" data-testid="lib-loading">작은도서관 정보를 불러오는 중…</p></div></div>');
    V3.getLibrary(slug).then(function (res) {
      if (!res || !res.ok) {
        if (res && res.error === "library_not_found") {
          U.setView(demoBanner(null, "demo-banner") + errorCard("도서관을 찾을 수 없습니다. (slug: " + slug + ")", 'data-retry-lib="1"'));
          var rb = document.querySelector("[data-retry-lib]"); if (rb) rb.addEventListener("click", function () { renderLib(route); });
        } else {
          U.setView(demoBanner(null, "demo-banner") + errorCard((res && res.message) || "도서관 정보를 불러오지 못했습니다.", 'data-retry-lib="1"'));
          var rb2 = document.querySelector("[data-retry-lib]"); if (rb2) rb2.addEventListener("click", function () { renderLib(route); });
        }
        return;
      }
      renderLibraryPage(res);
    });
  }

  // ═════════════════════════ 공개 도서지원 원장 ═════════════════════════
  function entryHtml(e, terms) {
    var st = e.status || "estimated";
    var statusLabel = (terms && terms[st]) || STATUS_LABEL[st] || st;
    return '<li class="hb3-ledgerrow" data-testid="ledger-entry" data-entry-id="' + esc(e.id || "") + '" data-status="' + esc(st) + '">' +
      '<div class="hb3-ledgerrow__main">' +
        '<span class="hb3-status hb3-status--' + esc(st) + '">' + esc(statusLabel) + '</span>' +
        '<span class="hb3-ledgerrow__desc">' + esc(e.description || "") + '</span>' +
      '</div>' +
      '<div class="hb3-ledgerrow__side">' +
        '<span class="hb3-ledgerrow__amt" data-testid="ledger-amount">' + esc(U.fmtWon(e.amountKrw)) + '</span>' +
        (e.isDemo ? '<span class="hb3-chip hb3-chip--warn">[가상 예시]</span>' : '') +
        '<span class="hb3-ledgerrow__src">' + esc(SOURCE_LABEL[e.sourceType] || e.sourceType || "") + '</span>' +
      '</div>' +
    '</li>';
  }

  function renderLedgerPage(res) {
    var lib = res.library || {};
    var summary = res.summary || {};
    var terms = res.terms || {};
    var periods = res.periods || [];
    var platform = res.platform_entries || [];
    var html = '<section class="hb3-page hb3-ledger-page" data-testid="ledger-page" data-slug="' + esc(lib.slug || "") + '">' +
      '<div class="wrap">' +
        demoBanner(res.is_demo_notice, "ledger-demo-banner") +
        '<header class="hb3-pagehead">' +
          '<p class="hb3-pagehead__eyebrow">PUBLIC LEDGER · ' + esc(lib.id || "LIB-DG-001") + '</p>' +
          '<h1 class="hb3-pagehead__title">' + esc(terms.ledger || "도서지원 원장") + '</h1>' +
          '<p class="hb3-pagehead__sub"><b>' + esc(lib.name || "") + '</b>의 공개 투명 원장입니다 — ' +
            esc(terms.revenue_pool || "공익 적립금") + '을 ' + esc(terms.estimated || "지원 예정액") + ' · ' + esc(terms.allocated || "지원 배정액") + ' · ' + esc(terms.disbursed || "도서 구입 지원 집행") + ' 단계로 기록합니다. <b>[가상 예시]</b></p>' +
          '<div class="hb3-pagehead__acts"><a class="btn btn--ghost btn--sm" href="#/lib/' + esc(lib.slug) + '" data-testid="ledger-back-lib">← 도서관 페이지로</a></div>' +
        '</header>' +
        '<section class="hb3-card hb3-card--pad" data-testid="ledger-summary-cards">' +
          '<div class="hb3-stats hb3-stats--4">' +
            '<div class="hb3-stat"><span class="hb3-stat__label">' + esc(terms.estimated || "지원 예정액") + '</span><span class="hb3-stat__value" data-testid="ledger-estimated">' + esc(U.fmtWon(summary.totalEstimatedKrw)) + '</span></div>' +
            '<div class="hb3-stat"><span class="hb3-stat__label">' + esc(terms.allocated || "지원 배정액") + '</span><span class="hb3-stat__value" data-testid="ledger-allocated">' + esc(U.fmtWon(summary.totalAllocatedKrw)) + '</span></div>' +
            '<div class="hb3-stat"><span class="hb3-stat__label">' + esc(terms.disbursed || "도서 구입 지원 집행") + '</span><span class="hb3-stat__value" data-testid="ledger-disbursed">' + esc(U.fmtWon(summary.totalDisbursedKrw)) + '</span></div>' +
            '<div class="hb3-stat"><span class="hb3-stat__label">원장 항목</span><span class="hb3-stat__value" data-testid="ledger-count">' + (summary.entryCount || 0) + '건</span></div>' +
          '</div>' +
          '<p class="hb3-small hb3-muted" data-testid="ledger-note">' + esc(res.notice || "모든 금액은 시연용 가상 예시이며 실제 수익·정산·집행 내역이 아닙니다.") + '</p>' +
        '</section>' +
        '<div class="hb3-ledgerwrap">';
    periods.forEach(function (p) {
      var ps = p.summary || {};
      html += '<section class="hb3-card hb3-card--pad hb3-period" data-testid="ledger-period" data-period="' + esc(p.periodKey) + '">' +
        '<div class="hb3-sechead"><h2 class="hb3-h2">' + esc(p.periodKey) + ' <span class="hb3-chip hb3-chip--warn">[가상 예시]</span></h2>' +
          '<span class="hb3-small hb3-muted">' + esc(terms.estimated || "지원 예정액") + ' ' + esc(U.fmtWon(ps.totalEstimatedKrw)) + ' · ' + esc(terms.allocated || "지원 배정액") + ' ' + esc(U.fmtWon(ps.totalAllocatedKrw)) + ' · ' + esc(terms.disbursed || "도서 구입 지원 집행") + ' ' + esc(U.fmtWon(ps.totalDisbursedKrw)) + '</span></div>' +
        '<ul class="hb3-ledgerlist">' + (p.entries || []).map(function (e) { return entryHtml(e, terms); }).join("") + '</ul>' +
      '</section>';
    });
    if (platform.length) {
      html += '<section class="hb3-card hb3-card--pad hb3-period" data-testid="ledger-platform">' +
        '<div class="hb3-sechead"><h2 class="hb3-h2">' + esc(terms.platform_fund || terms.revenue_pool || "플랫폼 공익 적립금") + ' <span class="hb3-chip hb3-chip--warn">[가상 예시]</span></h2></div>' +
        '<p class="hb3-small hb3-muted">개인에게 귀속되지 않는 플랫폼 공익 적립금의 공개 기록입니다.</p>' +
        '<ul class="hb3-ledgerlist">' + platform.map(function (e) { return entryHtml(e, terms); }).join("") + '</ul>' +
      '</section>';
    }
    html += '</div>' +
        '<div class="hb3-card hb3-card--pad hb3-legalmini"><h3 class="hb3-h3">법적 고지 · 운영 원칙</h3>' +
          '<p class="hb3-small hb3-muted">이 서비스는 외부 모금·성금·후원금을 모집하지 않습니다. 수익 환원은 공익 적립금을 도서지원 원장에 기록하는 방식으로만 이루어지며, 화면에는 지원 예정액 · 지원 배정액 · 도서 구입 지원 집행 용어만 사용합니다.</p>' +
          legalBtn() + '</div>' +
        '<p class="hb3-small hb3-muted hb3-center">생성 ' + esc(res.generated_at || "") + ' · [가상 예시 · 실제 제휴 도서관 아님]</p>' +
      '</div></section>';
    U.setView(html);
    document.title = (terms.ledger || "도서지원 원장") + " · " + (lib.name || "") + " · 책을 나누다";
    bindLegalOpeners(document.getElementById("view"));
  }

  function renderLedger(route) {
    var slug = (route && route.slug) || (V3.config() && V3.config().library_slug) || "dg-dalbit";
    U.setView('<div class="wrap hb3-pad"><div class="hb3-card hb3-card--pad"><p class="hb3-muted" data-testid="ledger-loading">도서지원 원장을 불러오는 중…</p></div></div>');
    V3.getLedger(slug).then(function (res) {
      if (!res || !res.ok) {
        U.setView(demoBanner(null, "ledger-demo-banner") + errorCard((res && res.message) || "도서지원 원장을 불러오지 못했습니다.", 'data-retry-ledger="1"'));
        var rb = document.querySelector("[data-retry-ledger]"); if (rb) rb.addEventListener("click", function () { renderLedger(route); });
        return;
      }
      renderLedgerPage(res);
    });
  }

  // ═════════════════════════ 관리자 CMS (#/lib/<slug>/admin) ═════════════════════════
  var ADM = { slug: "dg-dalbit", lib: null, cms: [], qr: [], qa: null, editing: null, msgs: {}, qaStatus: "PENDING", busy: false };

  function admMsg(key, kind, text) {
    if (!text) return "";
    return '<p class="hb3-alert hb3-alert--' + (kind === "ok" ? "ok" : "err") + '" role="' + (kind === "ok" ? "status" : "alert") + '" data-testid="admin-msg-' + key + '">' + esc(text) + '</p>';
  }
  function setAdmMsg(key, kind, text) { ADM.msgs[key] = { kind: kind, text: text }; }

  function cmsMetaHint(it) { return it && it.meta && Object.keys(it.meta).length ? JSON.stringify(it.meta) : ""; }

  function adminCmsHtml(role) {
    var canEdit = !!ADMIN_ROLES[role];
    var order = {};
    SECTION_ORDER.forEach(function (k, i) { order[k] = i; });
    var items = (ADM.cms || []).slice().sort(function (a, b) {
      return (order[a.kind] - order[b.kind]) || ((a.sortOrder || 0) - (b.sortOrder || 0)) || String(a.id).localeCompare(String(b.id));
    });
    var html = '<section class="hb3-card hb3-card--pad" data-testid="admin-cms-section">' +
      '<div class="hb3-sechead"><h2 class="hb3-h2">콘텐츠 CMS <span class="hb3-tabcnt">(' + items.length + ')</span></h2>' +
        '<span class="hb3-small hb3-muted">7종: 공지 · 대출 안내 · 신간 안내 · 종이책 소개 · 사서 추천 · 독서 모임 · 행사 안내</span></div>' +
      admMsg("cms", ADM.msgs.cms && ADM.msgs.cms.kind, ADM.msgs.cms && ADM.msgs.cms.text);
    if (!canEdit) {
      html += '<p class="hb3-small hb3-muted">읽기 전용 — 편집 컨트롤은 도서관 관리자(LIBRARY_ADMIN) · 총괄 관리자(SUPER_ADMIN)에게만 활성화됩니다.</p>';
    }
    html += '<div class="hb3-cmslist" data-testid="admin-cms-list">';
    if (!items.length) html += '<p class="hb3-muted hb3-small">CMS 항목이 없습니다.</p>';
    items.forEach(function (it) {
      var editing = ADM.editing === it.id;
      html += '<article class="hb3-adminitem" data-cms-id="' + esc(it.id) + '" data-testid="admin-cms-item">' +
        '<div class="hb3-adminitem__head">' +
          '<span class="hb3-chip">' + esc(SECTION_LABEL[it.kind] || it.kind) + '</span>' +
          '<b class="hb3-adminitem__title">' + esc(it.title || "") + '</b>' +
          '<span class="hb3-chip ' + (it.published ? "hb3-chip--ok" : "hb3-chip--dim") + '" data-testid="admin-cms-published">' + (it.published ? "공개" : "비공개") + '</span>' +
          '<span class="hb3-small hb3-muted">sort ' + (it.sortOrder || 0) + ' · ' + esc(it.id) + '</span>' +
        '</div>' +
        (editing
          ? '<form class="hb3-form hb3-adminform" data-cms-edit-form="' + esc(it.id) + '" data-testid="admin-cms-edit-form">' +
              '<label class="hb3-field"><span class="hb3-field__label">제목</span><input class="hb3-input" name="title" data-testid="cms-edit-title" maxlength="120" value="' + esc(it.title || "") + '"></label>' +
              '<label class="hb3-field"><span class="hb3-field__label">본문</span><textarea class="hb3-textarea" name="body" data-testid="cms-edit-body" rows="3" maxlength="4000">' + esc(it.body || "") + '</textarea></label>' +
              '<div class="hb3-inline">' +
                '<label class="hb3-small">sortOrder <input class="hb3-input hb3-input--num" name="sortOrder" data-testid="cms-edit-sort" type="number" value="' + (it.sortOrder || 0) + '"></label>' +
                '<label class="hb3-check hb3-check--inline"><input type="checkbox" name="published" data-testid="cms-edit-published"' + (it.published ? ' checked' : '') + '> 공개</label>' +
              '</div>' +
              '<label class="hb3-field"><span class="hb3-field__label">meta (JSON 객체 · 선택)</span><textarea class="hb3-textarea hb3-input--mono" name="meta" data-testid="cms-edit-meta" rows="2">' + esc(cmsMetaHint(it)) + '</textarea></label>' +
              '<div class="hb3-form__actions">' +
                '<button type="submit" class="btn btn--gold btn--sm" data-testid="cms-edit-save"' + (canEdit ? '' : ' disabled') + '>저장</button>' +
                '<button type="button" class="btn btn--ghost btn--sm" data-cms-cancel data-testid="cms-edit-cancel">취소</button>' +
              '</div>' +
            '</form>'
          : '<p class="hb3-adminitem__body hb3-small hb3-muted">' + esc((it.body || "").slice(0, 140)) + ((it.body || "").length > 140 ? "…" : "") + '</p>' +
            '<div class="hb3-adminitem__acts">' +
              '<button type="button" class="btn btn--ghost btn--sm" data-cms-edit="' + esc(it.id) + '" data-testid="cms-edit-' + esc(it.id) + '"' + (canEdit ? '' : ' disabled') + '>✎ 수정</button>' +
              '<button type="button" class="hb3-btn-x" data-cms-del="' + esc(it.id) + '" data-testid="cms-del-' + esc(it.id) + '"' + (canEdit ? '' : ' disabled') + '>🗑 삭제</button>' +
            '</div>') +
      '</article>';
    });
    html += '</div>';
    // 추가 폼
    var kindOpts = SECTION_ORDER.map(function (k) { return '<option value="' + k + '">' + esc(SECTION_LABEL[k]) + '</option>'; }).join("");
    html += '<form class="hb3-form hb3-adminadd" data-cms-add-form data-testid="admin-cms-add-form">' +
      '<h3 class="hb3-h3">CMS 새 글 추가</h3>' +
      '<div class="hb3-inline">' +
        '<label class="hb3-field hb3-field--grow"><span class="hb3-field__label">종류</span><select class="hb3-input" name="kind" data-testid="cms-add-kind">' + kindOpts + '</select></label>' +
        '<label class="hb3-field hb3-field--num"><span class="hb3-field__label">정렬</span><input class="hb3-input" name="sortOrder" data-testid="cms-add-sort" type="number" value="1"></label>' +
      '</div>' +
      '<label class="hb3-field"><span class="hb3-field__label">제목</span><input class="hb3-input" name="title" data-testid="cms-add-title" maxlength="120" placeholder="예: 여름 독서 교실 안내" required></label>' +
      '<label class="hb3-field"><span class="hb3-field__label">본문</span><textarea class="hb3-textarea" name="body" data-testid="cms-add-body" rows="3" maxlength="4000" placeholder="안내 문구 (태그 없이 평문)"></textarea></label>' +
      '<label class="hb3-field"><span class="hb3-field__label">meta (JSON 객체 · 선택)</span><textarea class="hb3-textarea hb3-input--mono" name="meta" data-testid="cms-add-meta" rows="2" placeholder=\'{"author":"가상 작가"}\'></textarea></label>' +
      '<label class="hb3-check hb3-check--inline"><input type="checkbox" name="published" data-testid="cms-add-published" checked> 바로 공개</label>' +
      '<div class="hb3-form__actions"><button type="submit" class="btn btn--gold btn--sm" data-testid="cms-add-submit"' + (canEdit ? '' : ' disabled') + '>＋ CMS 추가</button></div>' +
    '</form></section>';
    return html;
  }

  function adminQrHtml(role) {
    var canEdit = !!ADMIN_ROLES[role];
    var html = '<section class="hb3-card hb3-card--pad" data-testid="admin-qr-section">' +
      '<div class="hb3-sechead"><h2 class="hb3-h2">QR 캠페인 <span class="hb3-tabcnt">(' + (ADM.qr || []).length + ')</span></h2></div>' +
      admMsg("qr", ADM.msgs.qr && ADM.msgs.qr.kind, ADM.msgs.qr && ADM.msgs.qr.text) +
      '<div class="hb3-cmslist" data-testid="admin-qr-list">';
    (ADM.qr || []).forEach(function (q) {
      html += '<article class="hb3-adminitem" data-qr-id="' + esc(q.qrId) + '" data-testid="admin-qr-item">' +
        '<div class="hb3-adminitem__head">' +
          '<b class="hb3-adminitem__title"><code>' + esc(q.qrId) + '</code></b>' +
          '<span class="hb3-chip ' + (q.active ? "hb3-chip--ok" : "hb3-chip--dim") + '" data-testid="admin-qr-active">' + (q.active ? "활성" : "비활성") + '</span>' +
          '<span class="hb3-small hb3-muted">' + esc(q.label || "-") + ' · ' + esc(q.campaign || "-") + '</span>' +
        '</div>' +
        '<p class="hb3-small hb3-muted hb3-qrurl"><span data-testid="admin-qr-url">' + esc(q.signupUrl || qrUrl(q.qrId)) + '</span> ' +
          '<button type="button" class="hb3-linkbtn hb3-linkbtn--inline" data-adm-copy="' + esc(q.signupUrl || qrUrl(q.qrId)) + '" data-testid="admin-qr-copy">복사</button></p>' +
        '<div class="hb3-adminitem__acts">' +
          '<button type="button" class="btn btn--ghost btn--sm" data-qr-toggle="' + esc(q.qrId) + '" data-qr-next="' + (!q.active) + '" data-testid="admin-qr-toggle-' + esc(q.qrId) + '"' + (canEdit ? '' : ' disabled') + '>' + (q.active ? "비활성으로 전환" : "활성으로 전환") + '</button>' +
        '</div>' +
      '</article>';
    });
    html += '</div>' +
      '<form class="hb3-form hb3-adminadd" data-qr-add-form data-testid="admin-qr-add-form">' +
        '<h3 class="hb3-h3">새 QR 캠페인 발급</h3>' +
        '<div class="hb3-inline">' +
          '<label class="hb3-field hb3-field--grow"><span class="hb3-field__label">QR ID (선택 · 비우면 자동 QR-XXXXXX)</span><input class="hb3-input hb3-input--code" name="qr_id" data-testid="qr-add-id" maxlength="41" placeholder="QR-DG001-2F"></label>' +
          '<label class="hb3-field hb3-field--grow"><span class="hb3-field__label">라벨</span><input class="hb3-input" name="label" data-testid="qr-add-label" maxlength="80" placeholder="2층 안내판"></label>' +
        '</div>' +
        '<div class="hb3-inline">' +
          '<label class="hb3-field hb3-field--grow"><span class="hb3-field__label">캠페인</span><input class="hb3-input" name="campaign" data-testid="qr-add-campaign" maxlength="80" placeholder="2027-02-spring"></label>' +
          '<label class="hb3-check hb3-check--inline"><input type="checkbox" name="active" data-testid="qr-add-active" checked> 활성</label>' +
        '</div>' +
        '<div class="hb3-form__actions"><button type="submit" class="btn btn--gold btn--sm" data-testid="qr-add-submit"' + (canEdit ? '' : ' disabled') + '>＋ QR 발급</button></div>' +
      '</form></section>';
    return html;
  }

  function adminQaHtml(role) {
    var isSuper = role === "SUPER_ADMIN";
    var html = '<section class="hb3-card hb3-card--pad" data-testid="admin-qa-section">' +
      '<div class="hb3-sechead"><h2 class="hb3-h2">콘텐츠 QA 큐 <span class="hb3-chip">SUPER_ADMIN 전용</span></h2></div>' +
      admMsg("qa", ADM.msgs.qa && ADM.msgs.qa.kind, ADM.msgs.qa && ADM.msgs.qa.text);
    if (isSuper) {
      var qa = ADM.qa;
      var counts = (qa && qa.counts) || {};
      html += '<div class="hb3-inline"><label class="hb3-field hb3-field--grow"><span class="hb3-field__label">상태</span>' +
        '<select class="hb3-input" data-qa-status data-testid="qa-status">' +
        ["PENDING", "PASS", "HOLD", "REJECT", "ALL"].map(function (s) { return '<option value="' + s + '"' + (ADM.qaStatus === s ? ' selected' : '') + '>' + s + '</option>'; }).join("") +
        '</select></label><button type="button" class="btn btn--ghost btn--sm" data-qa-reload data-testid="qa-reload">새로고침</button></div>';
      html += '<p class="hb3-small hb3-muted" data-testid="qa-counts">대기(PENDING) ' + (counts.PENDING || 0) + ' · 통과(PASS) ' + (counts.PASS || 0) + ' · 보류(HOLD) ' + (counts.HOLD || 0) + ' · 반려(REJECT) ' + (counts.REJECT || 0) + '</p>';
      var items = (qa && qa.items) || [];
      html += '<div class="hb3-cmslist" data-testid="qa-list">';
      if (!items.length) html += '<p class="hb3-muted hb3-small">이 상태의 QA 항목이 없습니다.</p>';
      items.forEach(function (it) {
        var reasons = [].concat(it.rejectReasons || [], it.holdReasons || []).map(function (r) { return (r && r.message) || (r && r.code) || String(r); }).join(" / ");
        html += '<article class="hb3-adminitem" data-testid="qa-item"><div class="hb3-adminitem__head">' +
          '<b class="hb3-adminitem__title">' + esc(it.bookId || "") + ' · ' + esc(it.title || "") + '</b>' +
          '<span class="hb3-chip">' + esc(it.qaStatus || "") + '</span>' +
          '<span class="hb3-small hb3-muted">' + (it.charCount || 0) + '자 · ' + (it.pageCount || 0) + '쪽 · ' + esc((it.languages || []).join("/")) + ' · ' + esc(it.audioType || "") + '</span></div>' +
          (reasons ? '<p class="hb3-small hb3-alert hb3-alert--err">' + esc(reasons) + '</p>' : '') + '</article>';
      });
      html += '</div>';
    } else {
      html += '<p class="hb3-small hb3-muted">QA 큐는 총괄 관리자(SUPER_ADMIN)만 볼 수 있습니다. 도서관 관리자 권한으로 조회하면 서버가 403으로 거절합니다.</p>' +
        '<button type="button" class="btn btn--ghost btn--sm" data-qa-try data-testid="qa-try-btn">QA 큐 조회 시도 (권한 확인)</button>';
    }
    html += '</section>';
    return html;
  }

  function adminInfoHtml(role) {
    var canEdit = !!ADMIN_ROLES[role];
    var lib = ADM.lib || {};
    var th = lib.theme || {}, colors = th.colors || {};
    var presets = ["classic_green", "moonlit_green", "warm_cream", "night_blue", "rose_library"];
    var bannerPresets = ["classic_desk", "golden_door", "bookshelf_warm", "moonlit_window", "none"];
    return '<section class="hb3-card hb3-card--pad" data-testid="admin-lib-section">' +
      '<div class="hb3-sechead"><h2 class="hb3-h2">도서관 정보 · 테마</h2><span class="hb3-small hb3-muted">PATCH /admin/libraries/' + esc(lib.id || "LIB-DG-001") + '</span></div>' +
      admMsg("lib", ADM.msgs.lib && ADM.msgs.lib.kind, ADM.msgs.lib && ADM.msgs.lib.text) +
      '<form class="hb3-form hb3-adminform" data-lib-form data-testid="admin-lib-form">' +
        '<div class="hb3-inline">' +
          '<label class="hb3-field hb3-field--grow"><span class="hb3-field__label">도서관 이름</span><input class="hb3-input" name="name" data-testid="lib-name-input" maxlength="80" value="' + esc(lib.name || "") + '"></label>' +
          '<label class="hb3-field hb3-field--grow"><span class="hb3-field__label">지역</span><input class="hb3-input" name="region" data-testid="lib-region-input" maxlength="60" value="' + esc(lib.region || "") + '"></label>' +
        '</div>' +
        '<label class="hb3-field"><span class="hb3-field__label">소개</span><textarea class="hb3-textarea" name="description" data-testid="lib-desc-input" rows="2" maxlength="400">' + esc(lib.description || "") + '</textarea></label>' +
        '<label class="hb3-field"><span class="hb3-field__label">인사말</span><textarea class="hb3-textarea" name="greeting" data-testid="lib-greeting-input" rows="3" maxlength="500">' + esc(lib.greeting || "") + '</textarea></label>' +
        '<div class="hb3-inline">' +
          '<label class="hb3-field hb3-field--grow"><span class="hb3-field__label">주소</span><input class="hb3-input" name="address" data-testid="lib-address-input" maxlength="200" value="' + esc(lib.address || "") + '"></label>' +
          '<label class="hb3-field hb3-field--grow"><span class="hb3-field__label">운영시간</span><input class="hb3-input" name="hours" data-testid="lib-hours-input" maxlength="200" value="' + esc(lib.hours || "") + '"></label>' +
        '</div>' +
        '<label class="hb3-field"><span class="hb3-field__label">공개 연락처</span><input class="hb3-input" name="contactPublic" data-testid="lib-contact-input" maxlength="120" value="' + esc(lib.contactPublic || "") + '"></label>' +
        '<div class="hb3-inline">' +
          '<label class="hb3-field hb3-field--grow"><span class="hb3-field__label">테마 프리셋</span><select class="hb3-input" name="theme_preset" data-testid="lib-theme-preset">' + presets.map(function (p) { return '<option value="' + p + '"' + ((th.preset || "") === p ? ' selected' : '') + '>' + p + '</option>'; }).join("") + '</select></label>' +
          '<label class="hb3-field hb3-field--grow"><span class="hb3-field__label">배너 프리셋</span><select class="hb3-input" name="banner_preset" data-testid="lib-banner-preset">' + bannerPresets.map(function (p) { return '<option value="' + p + '"' + ((th.banner_preset || "") === p ? ' selected' : '') + '>' + p + '</option>'; }).join("") + '</select></label>' +
        '</div>' +
        '<div class="hb3-colorfields">' +
          ['primary', 'accent', 'bg', 'text'].map(function (k) {
            return '<label class="hb3-field hb3-field--color"><span class="hb3-field__label">' + k + '</span><input class="hb3-input" name="color_' + k + '" data-testid="lib-color-' + k + '" maxlength="7" value="' + esc(colors[k] || "") + '" placeholder="#RRGGBB"></label>';
          }).join("") +
        '</div>' +
        '<p class="hb3-small hb3-muted">금액·원장 문구에는 공익 적립금 · 도서지원 원장 · 지원 예정액 · 지원 배정액 · 도서 구입 지원 집행 용어만 사용합니다.</p>' +
        '<div class="hb3-form__actions"><button type="submit" class="btn btn--gold btn--sm" data-testid="admin-lib-save"' + (canEdit ? '' : ' disabled') + '>정보 · 테마 저장</button></div>' +
      '</form></section>';
  }

  function renderAdminPage(role) {
    var isAdminRole = !!ADMIN_ROLES[role];
    var notice = (ADM.lib && ADM.lib.isDemo) ? null : (V3.config() && V3.config().demo_notice_fallback);
    var html = '<section class="hb3-page hb3-admin" data-testid="admin-page" data-role="' + esc(role || "") + '">' +
      '<div class="wrap">' +
        demoBanner(notice, "admin-demo-banner") +
        '<header class="hb3-pagehead hb3-pagehead--row">' +
          '<div><p class="hb3-pagehead__eyebrow">LIBRARY ADMIN CMS · ' + esc((ADM.lib && ADM.lib.id) || "LIB-DG-001") + '</p>' +
            '<h1 class="hb3-pagehead__title">작은도서관 관리자 CMS</h1>' +
            '<p class="hb3-pagehead__sub">대구 달빛 작은도서관 (가상 예시 · LIB-DG-001) — 인사말·테마 수정 · 7종 CMS · QR 캠페인 · QA 큐(SUPER)</p></div>' +
          '<div class="hb3-pagehead__acts"><span class="hb3-chip hb3-chip--gold" data-testid="admin-role">' + esc(role) + '</span>' +
            '<a class="btn btn--ghost btn--sm" href="#/lib/' + esc(ADM.slug) + '" data-testid="admin-back-lib">← 도서관 페이지</a></div>' +
        '</header>';
    if (!isAdminRole) {
      html += '<div class="hb3-card hb3-card--pad" data-testid="admin-forbidden">' +
        '<h2 class="hb3-h2">🔒 읽기 전용 — 편집 권한이 없습니다</h2>' +
        '<p class="hb3-muted">현재 계정은 <b>일반 회원(MEMBER)</b>입니다. 관리자 CMS 편집(테마·인사말·CMS·QR)은 <b>도서관 관리자(LIBRARY_ADMIN)</b> 또는 <b>총괄 관리자(SUPER_ADMIN)</b> 권한이 있어야 활성화되며, 서버도 일반 회원의 관리자 API 요청을 <b>403 forbidden_role</b> 로 거절합니다.</p>' +
        '<p class="hb3-small hb3-muted">아래 화면은 공개된 도서관 정보를 읽기 전용으로 보여 줍니다.</p>' +
        '<div class="hb3-form__actions"><a class="btn btn--gold btn--sm" href="#/account" data-testid="admin-forbidden-account">계정 확인</a><a class="btn btn--ghost btn--sm" href="#/lib/dg-dalbit" data-testid="admin-forbidden-lib">도서관 페이지 보기</a>' +
          '<button type="button" class="btn btn--ghost btn--sm" data-member-try data-testid="admin-member-try">관리자 API 권한 확인 (403)</button></div>' +
      '</div>';
      html += '<div class="hb3-adminro" aria-disabled="true">' + adminInfoHtml(role) + adminCmsHtml(role) + adminQrHtml(role) + '</div>';
      html += '</div></section>';
      U.setView(html);
      document.title = "관리자 CMS (읽기 전용) · " + ((window.HaebomI18n && window.HaebomI18n.t("brand.name")) || "책을 나누다");
      bindAdmin(role);
      return;
    }
    html += adminInfoHtml(role) + adminCmsHtml(role) + adminQrHtml(role) + adminQaHtml(role) +
      '<p class="hb3-small hb3-muted hb3-center">모든 변경은 감사 로그에 기록됩니다 · [가상 예시 도서관]</p>' +
      '</div></section>';
    U.setView(html);
    document.title = "관리자 CMS · " + ((window.HaebomI18n && window.HaebomI18n.t("brand.name")) || "책을 나누다");
    bindAdmin(role);
  }

  function libFromApiToAdmin(lib) {
    ADM.lib = {
      id: lib.id, slug: lib.slug, name: lib.name, region: lib.region, description: lib.description,
      address: lib.address, hours: lib.hours, contactPublic: lib.contactPublic, greeting: lib.greeting,
      theme: lib.theme, isDemo: lib.isDemo, active: lib.active
    };
  }

  function reloadAdminData(role, then) {
    var jobs = [];
    jobs.push(V3.getLibrary(ADM.slug).then(function (r) { if (r && r.ok) libFromApiToAdmin(r.library); }));
    if (ADMIN_ROLES[role]) {
      jobs.push(V3.admin.cmsList().then(function (r) { if (r && r.ok) ADM.cms = r.items || []; else if (r && r._status === 401) throw new Error("401"); else if (r && r._status === 403) setAdmMsg("cms", "err", r.message || "권한이 없습니다."); }));
      jobs.push(V3.admin.qrList().then(function (r) { if (r && r.ok) ADM.qr = r.qr_codes || []; else if (r && r._status === 403) setAdmMsg("qr", "err", r.message || "권한이 없습니다."); }));
      if (role === "SUPER_ADMIN") jobs.push(loadQa());
    } else {
      // 일반 회원: 관리자 API 를 호출하지 않고 공개 CMS 로 읽기 전용 목록만 구성한다(불필요한 403 요청 0건)
      jobs.push(V3.getLibrary(ADM.slug).then(function (r) {
        if (r && r.ok) {
          var arr = [];
          var secs = r.sections || {};
          Object.keys(secs).forEach(function (k) { (secs[k] || []).forEach(function (it) { arr.push({ id: it.id, kind: it.kind, title: it.title, body: it.body, meta: it.meta, sortOrder: it.sortOrder, published: true }); }); });
          if (!ADM.cms.length) ADM.cms = arr;
        }
      }));
    }
    Promise.all(jobs).then(function () { if (then) then(); }, function (e) {
      if (String(e && e.message) === "401") {
        U.toast("로그인이 만료되었습니다. 다시 로그인해 주세요.");
        location.hash = "#/account";
      } else if (then) then();
    });
  }

  function loadQa() {
    return V3.admin.qaQueue(ADM.qaStatus, 50).then(function (r) {
      if (r && r.ok) { ADM.qa = r; setAdmMsg("qa", "ok", ""); }
      else if (r) {
        ADM.qa = null;
        var prefix = (r._status === 403) ? "403 " + (r.error || "") + " — " : "";
        setAdmMsg("qa", "err", prefix + (r.message || "QA 큐를 불러오지 못했습니다."));
      }
    });
  }

  function parseMeta(v) {
    v = String(v || "").trim();
    if (!v) return null;
    var o = JSON.parse(v);
    if (!o || typeof o !== "object" || Object.prototype.toString.call(o) === "[object Array]") throw new Error("meta 는 JSON 객체여야 합니다.");
    return o;
  }

  function bindAdmin(role) {
    var canEdit = !!ADMIN_ROLES[role];
    bindLegalOpeners(document.getElementById("view"));
    var mtry = document.querySelector("[data-member-try]");
    if (mtry) mtry.addEventListener("click", function () {
      V3.admin.cmsList().then(function (r) {
        if (r && r.ok) { ADM.cms = r.items || []; setAdmMsg("cms", "ok", "권한이 확인되었습니다."); }
        else setAdmMsg("cms", "err", ((r && r._status ? r._status + " " + (r.error || "") + " — " : "")) + ((r && r.message) || "권한이 없습니다."));
        renderAdminPage(role);
      });
    });

    // 도서관 정보 · 테마 저장
    var lf = document.querySelector("[data-lib-form]");
    if (lf) lf.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!canEdit) { setAdmMsg("lib", "err", "일반 회원은 편집할 수 없습니다. (403 forbidden_role)"); renderAdminPage(role); return; }
      var f = lf.elements;
      var theme = { preset: f.theme_preset.value, banner_preset: f.banner_preset.value, colors: {} };
      ["primary", "accent", "bg", "text"].forEach(function (k) { var v = (f["color_" + k].value || "").trim(); if (v) theme.colors[k] = v; });
      var body = {
        name: f.name.value.trim(), region: f.region.value.trim(), description: f.description.value.trim(),
        greeting: f.greeting.value.trim(), address: f.address.value.trim(), hours: f.hours.value.trim(),
        contactPublic: f.contactPublic.value.trim(), theme: theme
      };
      var btn = lf.querySelector('[data-testid=admin-lib-save]'); if (btn) btn.disabled = true;
      V3.admin.patchLibrary(ADM.lib && ADM.lib.id, body).then(function (r) {
        if (r && r.ok) {
          if (r.library) libFromApiToAdmin(r.library);
          setAdmMsg("lib", "ok", "저장되었습니다 — 도서관 정보와 테마가 갱신되었습니다.");
          U.toast("도서관 정보·테마를 저장했습니다.");
        } else {
          setAdmMsg("lib", "err", ((r && r._status === 403) ? "403 " + (r.error || "") + " — " : "") + ((r && r.message) || "저장하지 못했습니다."));
        }
        renderAdminPage(role);
      });
    });

    // CMS 수정 폼 열기/취소
    U.qsa("[data-cms-edit]").forEach(function (b) {
      b.addEventListener("click", function () { ADM.editing = b.getAttribute("data-cms-edit"); renderAdminPage(role); });
    });
    U.qsa("[data-cms-cancel]").forEach(function (b) {
      b.addEventListener("click", function () { ADM.editing = null; renderAdminPage(role); });
    });
    // CMS 수정 저장
    U.qsa("[data-cms-edit-form]").forEach(function (form) {
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        if (!canEdit) { setAdmMsg("cms", "err", "일반 회원은 편집할 수 없습니다. (403 forbidden_role)"); renderAdminPage(role); return; }
        var id = form.getAttribute("data-cms-edit-form");
        var f = form.elements;
        var body = { title: f.title.value.trim(), body: f.body.value, sortOrder: parseInt(f.sortOrder.value, 10) || 0, published: !!f.published.checked };
        try { var m = parseMeta(f.meta.value); if (m) body.meta = m; else body.meta = {}; }
        catch (err) { setAdmMsg("cms", "err", "meta JSON 형식을 확인해 주세요: " + err.message); renderAdminPage(role); return; }
        V3.admin.cmsUpdate(ADM.lib && ADM.lib.id, id, body).then(function (r) {
          if (r && r.ok) {
            ADM.cms = (ADM.cms || []).map(function (x) { return x.id === id ? r.item : x; });
            ADM.editing = null; setAdmMsg("cms", "ok", "CMS 항목을 수정했습니다.");
            U.toast("CMS 항목을 수정했습니다.");
          } else setAdmMsg("cms", "err", ((r && r._status === 403) ? "403 " + (r.error || "") + " — " : "") + ((r && r.message) || "수정하지 못했습니다."));
          renderAdminPage(role);
        });
      });
    });
    // CMS 삭제
    U.qsa("[data-cms-del]").forEach(function (b) {
      b.addEventListener("click", function () {
        var id = b.getAttribute("data-cms-del");
        V3.admin.cmsDelete(ADM.lib && ADM.lib.id, id).then(function (r) {
          if (r && r.ok) { ADM.cms = (ADM.cms || []).filter(function (x) { return x.id !== id; }); setAdmMsg("cms", "ok", "CMS 항목을 삭제했습니다."); U.toast("CMS 항목을 삭제했습니다."); }
          else setAdmMsg("cms", "err", ((r && r._status === 403) ? "403 " + (r.error || "") + " — " : "") + ((r && r.message) || "삭제하지 못했습니다."));
          renderAdminPage(role);
        });
      });
    });
    // CMS 추가
    var caf = document.querySelector("[data-cms-add-form]");
    if (caf) caf.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!canEdit) { setAdmMsg("cms", "err", "일반 회원은 편집할 수 없습니다. (403 forbidden_role)"); renderAdminPage(role); return; }
      var f = caf.elements;
      var body = { kind: f.kind.value, title: f.title.value.trim(), body: f.body.value, sortOrder: parseInt(f.sortOrder.value, 10) || 0, published: !!f.published.checked };
      try { var m = parseMeta(f.meta.value); if (m) body.meta = m; }
      catch (err) { setAdmMsg("cms", "err", "meta JSON 형식을 확인해 주세요: " + err.message); renderAdminPage(role); return; }
      if (!body.title) { setAdmMsg("cms", "err", "제목을 입력해 주세요."); renderAdminPage(role); return; }
      V3.admin.cmsCreate(ADM.lib && ADM.lib.id, body).then(function (r) {
        if (r && r.ok) {
          ADM.cms = (ADM.cms || []).concat([r.item]);
          setAdmMsg("cms", "ok", "CMS 항목을 추가했습니다: " + (r.item && r.item.id));
          U.toast("CMS 항목을 추가했습니다.");
        } else setAdmMsg("cms", "err", ((r && r._status === 403) ? "403 " + (r.error || "") + " — " : "") + ((r && r.message) || "추가하지 못했습니다."));
        renderAdminPage(role);
      });
    });

    // QR 토글
    U.qsa("[data-qr-toggle]").forEach(function (b) {
      b.addEventListener("click", function () {
        var qrId = b.getAttribute("data-qr-toggle");
        var next = b.getAttribute("data-qr-next") === "true";
        V3.admin.qrUpdate(ADM.lib && ADM.lib.id, qrId, { active: next }).then(function (r) {
          if (r && r.ok) {
            ADM.qr = (ADM.qr || []).map(function (x) { return x.qrId === qrId ? r.qr : x; });
            setAdmMsg("qr", "ok", qrId + " → " + (next ? "활성" : "비활성") + " 전환 완료");
            U.toast("QR 캠페인 상태를 바꿨습니다.");
          } else setAdmMsg("qr", "err", ((r && r._status === 403) ? "403 " + (r.error || "") + " — " : "") + ((r && r.message) || "QR 상태를 바꾸지 못했습니다."));
          renderAdminPage(role);
        });
      });
    });
    // QR 추가
    var qaf = document.querySelector("[data-qr-add-form]");
    if (qaf) qaf.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!canEdit) { setAdmMsg("qr", "err", "일반 회원은 편집할 수 없습니다. (403 forbidden_role)"); renderAdminPage(role); return; }
      var f = qaf.elements;
      var body = { label: f.label.value.trim(), campaign: f.campaign.value.trim(), active: !!f.active.checked };
      var qid = (f.qr_id.value || "").trim().toUpperCase();
      if (qid) body.qr_id = qid;
      V3.admin.qrCreate(ADM.lib && ADM.lib.id, body).then(function (r) {
        if (r && r.ok) {
          ADM.qr = (ADM.qr || []).concat([r.qr]);
          setAdmMsg("qr", "ok", "QR 캠페인을 발급했습니다: " + (r.qr && r.qr.qrId));
          U.toast("새 QR 캠페인을 발급했습니다.");
        } else setAdmMsg("qr", "err", ((r && r._status === 403) ? "403 " + (r.error || "") + " — " : "") + ((r && r.message) || "QR을 발급하지 못했습니다."));
        renderAdminPage(role);
      });
    });
    // QR 링크 복사
    U.qsa("[data-adm-copy]").forEach(function (b) {
      b.addEventListener("click", function () {
        U.copyText(b.getAttribute("data-adm-copy")).then(function (ok) { U.toast(ok ? "가입 링크를 복사했습니다." : "복사할 수 없습니다."); });
      });
    });

    // QA 큐
    var qsel = document.querySelector("[data-qa-status]");
    if (qsel) qsel.addEventListener("change", function () { ADM.qaStatus = qsel.value; loadQa().then(function () { renderAdminPage(role); }); });
    var qrel = document.querySelector("[data-qa-reload]");
    if (qrel) qrel.addEventListener("click", function () { loadQa().then(function () { renderAdminPage(role); }); });
    var qtry = document.querySelector("[data-qa-try]");
    if (qtry) qtry.addEventListener("click", function () {
      V3.admin.qaQueue("PENDING", 10).then(function (r) {
        if (r && r.ok) setAdmMsg("qa", "ok", "QA 큐를 불러왔습니다.");
        else setAdmMsg("qa", "err", ((r && r._status ? r._status + " " + (r.error || "") + " — " : "")) + ((r && r.message) || "QA 큐 조회에 실패했습니다."));
        renderAdminPage(role);
      });
    });
  }

  function renderAdmin(route) {
    ADM.slug = (route && route.slug) || (V3.config() && V3.config().library_slug) || "dg-dalbit";
    ADM.editing = null; ADM.msgs = {}; ADM.cms = []; ADM.qr = []; ADM.qa = null;
    if (!V3.isLoggedIn()) {
      U.setView('<section class="hb3-page hb3-admin" data-testid="admin-page" data-role="guest"><div class="wrap">' +
        demoBanner(null, "admin-demo-banner") +
        '<div class="hb3-card hb3-card--pad" data-testid="admin-login-required"><h1 class="hb3-h1">관리자 CMS</h1>' +
        '<p class="hb3-muted">관리자 화면은 <b>도서관 관리자(LIBRARY_ADMIN)</b> · <b>총괄 관리자(SUPER_ADMIN)</b> 계정으로 로그인해야 편집할 수 있습니다.</p>' +
        '<div class="hb3-form__actions"><a class="btn btn--gold btn--sm" href="#/account" data-testid="admin-goto-login">👤 로그인</a>' +
        '<a class="btn btn--ghost btn--sm" href="#/lib/' + esc(ADM.slug) + '">← 도서관 페이지</a></div></div></div></section>');
      return;
    }
    var role = (V3.user() || {}).role || "MEMBER";
    U.setView('<div class="wrap hb3-pad"><div class="hb3-card hb3-card--pad"><p class="hb3-muted" data-testid="admin-loading">관리자 화면을 불러오는 중…</p></div></div>');
    reloadAdminData(role, function () { renderAdminPage(role); });
  }

  // ───────────────────────── 라우터 등록 ─────────────────────────
  V3.registerPage("lib", renderLib);
  V3.registerPage("lib-ledger", renderLedger);
  V3.registerPage("lib-admin", renderAdmin);

  V3.library = { renderLib: renderLib, renderLedger: renderLedger, renderAdmin: renderAdmin, state: ADM, lastLib: function () { return LAST_LIB; } };
})();
