/* 책을 나누다 · 모두의 도서관 — app.js (v3.0.2 · 2027-01-01)
 * 한국어 완역 고전 49권(페이지형 읽기 전용 리더) + 실제 성우 MP3 오디오북 완역해설 7종(140트랙)
 * 해시 라우트: #/ (홈) · #/g/<genre> · #/book/<id>
 * 전역 모듈: HaebomAudio(modules/audiobook-player.js) · HaebomReader(modules/book-reader.js)
 *            HaebomGuard(modules/content-guard.js) · HaebomMonetization · HaebomCommunity
 *            HaebomI18n(10개 언어) · HaebomIntro(황금빛 문 오프닝 3.8초)
 * v2.3: 리더 책갈피(hb23.bookmarks.v1) — 홈 '🔖 내 책갈피' 바로가기 코너 · 도서 카드 🔖 N 배지
 * v2.3.1: 황금빛 문 오프닝 무조건 기본 재생 — 홈 진입(#/, ?v=…, 빈 hash)이면 OS 모션 설정과 무관하게 항상 1회 재생
 *         (#/book/<id> 직접 진입만 오프닝 없이 리더로 직행 · 내 책갈피 카드 클릭은 HaebomReader.open 직행으로 그대로 유지)
 * v2.3.2: 오프닝을 6건의 fetchJSON(site/i18n/monet/comm/catalog) 대기 없이 DOM 준비 즉시 시작한다.
 *         데이터 로딩·홈 렌더링은 문이 열리는 오프닝 동안 병렬로 끝나고, i18n 도착 시 타이틀만 갱신.
 *         부트 커튼(#intro-boot-curtain)·html.intro-booting은 intro.js 첫 프레임 후 해제.
 * v3.0.2: 빠른 가동 — 오프닝 3.8초(10초→3.8초) + 즉시 "바로 입장 ›" · 공유 서버(donjul-api) 사전연결(preconnect)
 *         + 부팅 직후 논블로킹 워밍 1회 호출(오프닝·렌더링을 절대 기다리게 하지 않음)
 * v3.0.4: 홈 '실제 성우/MP3 오디오북 완역 7선' 카드의 '▶ 오디오북 듣기'([data-audio-open]) 먹통 수리
 *         — renderHome()에서 bindAudioOpeners(VIEW)가 빠져 있어 홈 버튼에 클릭 리스너가 0개였음.
 *         renderHome·renderBook·fillGrid 모두에서 바인딩 + document 이벤트 위임(안전망)으로 어떤 렌더 경로에서도 열린다.
 * 브랜드 표기·기본 언어는 config/site.json 한 곳에서 바꾼다.
 */
(function () {
  "use strict";

  var INTRO_MS = 3800; // v3.0.2 — 황금빛 문 오프닝 3.8초(0~2.4s 문 열림·진행바 / 2.4~3.35s 황금빛 폭발 / 3.35~3.8s 페이드아웃)
  var API_WARM_URL = "https://donjul-api.onrender.com/api/haebom/v3/health";

  var S = {
    site: null, catalog: null, monet: null, comm: null,
    lang: "ko", defaultLang: "ko",
    genre: "all", query: "",
    byId: {}, genreById: {},
    commMode: "local", currentBook: null, tts: { state: "idle", idx: 0, chunks: [], rate: 1.0, utter: null }
  };
  var VIEW = document.getElementById("view");
  var LS_LANG = "hb2.lang";
  var I18n = window.HaebomI18n;
  var bmCountsCache = null;

  // v2.3.2 — 부트 커튼(#intro-boot-curtain)과 html.intro-booting(헤더/메인/푸터 숨김) 해제
  function dropBootCurtain() {
    try { document.documentElement.classList.remove("intro-booting"); } catch (e) {}
    var c = document.getElementById("intro-boot-curtain");
    if (c && c.parentNode) c.parentNode.removeChild(c);
  }
  function isDirectBookHash() { return /^#\/book\/[^/]+/.test(location.hash); }
  /** v3.0 — 계정·내 서재·작은도서관(#/account · #/my-library · #/lib/…) 직접 진입과 ?hb3_reset= 토큰은 오프닝을 건너뛴다 */
  function isV3DirectHash() {
    return /^#\/(account|my-library|lib\/)/.test(location.hash) || /[?&]hb3_reset=/.test(location.search || "");
  }
  function isDirectEntry() { return isDirectBookHash() || isV3DirectHash(); }

  // ───────────────────────── helpers ─────────────────────────
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function fetchJSON(url) {
    return fetch(url, { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error(url + " → HTTP " + r.status);
      return r.json();
    });
  }
  function t(key, vars, fallback) { return I18n.t(key, vars, fallback); }
  function hasK(key) { return I18n.has(key); }
  function cfg(key, fallback, vars) { return I18n.tcfg(key, fallback, vars); }
  function brandName() { return t("brand.name"); }
  function brandTagline() { return t("brand.tagline"); }
  function brandSlogan() { return t("brand.slogan"); }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    var m = Math.floor(sec / 60), s = sec % 60;
    if (m >= 60) return Math.floor(m / 60) + ":" + pad2(m % 60) + ":" + pad2(s);
    return m + ":" + pad2(s);
  }
  function genreLabel(id) {
    if (id === "all") return t("genre.all", null, "전체");
    if (hasK("genre." + id)) return t("genre." + id);
    var g = S.genreById[id];
    return g ? g.label : id;
  }
  function isKo() { return S.lang === S.defaultLang; }
  /** 제목: 한국어 UI = 한국어 제목(원제 작게) · 다른 언어 UI = 원제 우선(한국어 제목 작게) */
  function bookTitle(b) { return isKo() ? b.title : b.title_en; }
  function bookSub(b) { return isKo() ? b.title_en : b.title; }
  function bookAuthor(b) { return isKo() ? b.author : b.author_en; }

  /** v3.0.2 — 공유 서버 조용한 예열: 논블로킹 1회 호출, 실패해도 절대 기다리거나 막지 않는다 */
  function warmApi() {
    if (S.apiWarm) return S.apiWarm;
    S.apiWarmState = "pending";
    try {
      S.apiWarm = fetch(API_WARM_URL, { mode: "cors", cache: "no-store" }).then(function (r) {
        S.apiWarmState = (r && r.ok) ? "ok" : ("http" + (r ? r.status : 0));
        return r;
      }).catch(function () { S.apiWarmState = "error"; });
    } catch (e) { S.apiWarmState = "error"; }
    return S.apiWarm;
  }

  // ───────────────────────── boot ─────────────────────────
  function boot() {
    // v3.0.2 — 오프닝/렌더링과 병렬로 공유 서버를 조용히 예열한다(결과 기다리지 않음).
    warmApi();
    var savedLang = null;
    try { savedLang = localStorage.getItem(LS_LANG); } catch (e) {}
    // v2.3.2: 오프닝은 site/i18n/monet/comm/catalog 6건의 fetchJSON을 기다리지 않고
    //         DOM 준비 즉시 시작한다. 데이터 로딩·홈 렌더링은 문 연출 동안 병렬로 끝난다.
    // v3.0: #/account · #/my-library · #/lib/… · ?hb3_reset= 직접 진입도 오프닝 없이 직행한다.
    var directBook = isDirectEntry();
    if (window.HaebomIntro && !directBook) {
      window.HaebomIntro.autoPlay({ duration_ms: INTRO_MS, door_open_deg: 82 });
    }
    fetchJSON("config/site.json").then(function (site) {
      S.site = site;
      S.defaultLang = site.default_lang || "ko";
      var lang = (savedLang && (!site.languages || site.languages.indexOf(savedLang) >= 0)) ? savedLang : S.defaultLang;
      return Promise.all([
        I18n.init({ defaultLang: S.defaultLang }),
        I18n.setLang(lang),
        fetchJSON("config/monetization.json"),
        fetchJSON("config/community.json"),
        fetchJSON("data/catalog.json")
      ]).then(function (arr) {
        S.monet = arr[2]; S.comm = arr[3]; S.catalog = arr[4];
        S.lang = I18n.lang();
        seedBrand();
        HaebomMonetization.configure(S.monet);
        HaebomCommunity.init(S.comm);
        S.catalog.books.forEach(function (b) { S.byId[b.id] = b; });
        S.catalog.genres.forEach(function (g) { S.genreById[g.id] = g; });
        if (window.HaebomAudio) window.HaebomAudio.configure({ catalog: S.catalog, i18n: window.HaebomI18n });
        bindChrome();
        applyStaticI18n();
        updateMeta();
        window.addEventListener("hashchange", route);
        window.addEventListener("popstate", route);
        bindBookmarkHomeActions();
        route();
        HaebomCommunity.detect().then(footerStatus);
        // v2.3.1: 최상위 홈 진입이면 항상 autoPlay 1회(스토리지 스킵 없음).
        //         #/book/<id> 직접 진입만 오프닝 없이 리더로 직행(v2.3 동작 보존).
        // v2.3.2: 홈 진입은 boot() 첫머리에서 이미 즉시 시작했다. i18n 사전이 도착하면 타이틀 텍스트만 갱신하고,
        //         직접 도서 진입(#/book/<id>)만 카탈로그 확인 후 예외 처리한다.
        if (window.HaebomIntro && window.HaebomIntro.setTexts) window.HaebomIntro.setTexts(introOpts());
        if (directBook) {
          if (window.HaebomIntro && shouldAutoPlayIntro()) window.HaebomIntro.autoPlay(introOpts());
          else dropBootCurtain();
        } else if (!window.HaebomIntro) {
          dropBootCurtain();
        }
      });
    }).catch(function (err) {
      dropBootCurtain();
      VIEW.innerHTML = '<div class="wrap" style="padding:48px 0;color:#f7f1e3"><h1 style="font-family:Georgia,serif">서재를 불러오지 못했습니다</h1>' +
        '<p style="color:#c2b9a2">' + esc(err && err.message) + '</p><p><a href="./">다시 시도</a></p></div>';
    });
  }

  function seedBrand() {
    var d = I18n.dict(S.defaultLang);
    if (d && S.site) {
      if (S.site.brand_name) d["brand.name"] = S.site.brand_name;
      if (S.site.tagline) d["brand.tagline"] = S.site.tagline;
      if (S.site.slogan) d["brand.slogan"] = S.site.slogan;
    }
  }

  function introOpts() {
    var ic = (S.site && S.site.intro) || {};
    return {
      brand: brandName(), tagline: brandTagline(),
      duration_ms: ic.duration_ms || INTRO_MS,
      door_open_deg: ic.door_open_deg || 82
    };
  }

  /** v2.3.1 — 홈 진입(#/, 빈 hash, ?v=…, #/g/…)은 항상 오프닝 재생. 책 리더·v3 직접 진입(#/book/<id>, #/account, #/lib/…)만 예외 */
  function shouldAutoPlayIntro() {
    var r = parseHash();
    if (r.name === "book" && r.id && S.byId[r.id]) return false;
    if (isV3DirectHash()) return false;
    return true;
  }

  function setMeta(attr, name, content) {
    var m = document.head.querySelector('meta[' + attr + '="' + name + '"]');
    if (m) m.setAttribute("content", content);
  }
  function updateMeta() {
    if (!S.catalog) return;
    var n = S.catalog.books.filter(function (b) { return !b.wing; }).length;
    var na = S.catalog.books.filter(function (b) { return !!b.audio; }).length;
    var v = { brand: brandName(), tagline: brandTagline(), slogan: brandSlogan(), n: n, na: na };
    document.title = t("meta.title", v);
    setMeta("name", "description", t("meta.description", v));
    setMeta("property", "og:site_name", brandName());
    setMeta("property", "og:title", t("meta.og_title", v));
    setMeta("property", "og:description", t("meta.og_desc", v));
    setMeta("name", "twitter:title", t("meta.og_title", v));
    setMeta("name", "twitter:description", t("meta.og_desc", v));
    document.documentElement.lang = S.lang;
  }

  function applyStaticI18n() {
    $all("[data-i18n]").forEach(function (el) { el.textContent = t(el.getAttribute("data-i18n")); });
    $all("[data-i18n-html]").forEach(function (el) {
      var n = S.catalog ? S.catalog.books.filter(function (b) { return !b.wing; }).length : 56;
      el.innerHTML = t(el.getAttribute("data-i18n-html"), { brand: esc(brandName()), tagline: esc(brandTagline()), n: n });
    });
    $all("[data-i18n-title]").forEach(function (el) { el.setAttribute("title", t(el.getAttribute("data-i18n-title"))); });
    $all("[data-i18n-aria]").forEach(function (el) { el.setAttribute("aria-label", t(el.getAttribute("data-i18n-aria"))); });
    var bl = document.getElementById("brand-link");
    if (bl) bl.setAttribute("aria-label", t("brand.home_aria", { brand: brandName() }));
    var ff = document.getElementById("footer-funding");
    if (ff) ff.textContent = cfg("funding.note", (S.monet && S.monet.funding && S.monet.funding.note) || "");
    var fl = document.getElementById("footer-legal");
    if (fl) fl.textContent = cfg("funding.legal", (S.monet && S.monet.funding && S.monet.funding.legal_disclaimer) || "");
  }

  function footerStatus(mode) {
    S.commMode = mode;
    var fs = document.getElementById("footer-status");
    if (!fs) return;
    fs.textContent = (mode === "shared"
      ? t("footer.community_shared", null, "커뮤니티 백엔드: 공유 서버 연결됨 (donjul-api)")
      : t("footer.community_local", null, "커뮤니티 백엔드: 공유 서버 연동 준비됨 (미배포/점검) — 이 기기 체험 모드로 동작")) +
      t("footer.site_id", { id: (S.comm && S.comm.site_id) || "haebom-library" }, " · site_id={id}");
  }

  function showLangHint() {
    var h = document.getElementById("lang-hint");
    if (!h) return;
    var cur = I18n.lang();
    var native = { "ko": "한국어", "en": "English", "ja": "日本語", "zh-CN": "简体中文", "zh-TW": "繁體中文", "es": "Español", "fr": "Français", "de": "Deutsch", "pt": "Português", "hi": "हिन्दी" }[cur] || cur;
    h.textContent = t("lang.other_hint", { lang: native, n: 10 },
      "목록에 없는 언어는 브라우저 번역(Google 번역 등)으로 보실 수 있습니다. 이 페이지의 lang 속성은 지금 " + native + "로 설정되어 있습니다.");
    h.hidden = false;
    clearTimeout(showLangHint._tm);
    showLangHint._tm = setTimeout(function () { h.hidden = true; }, 7000);
  }

  function bindChrome() {
    var sel = document.getElementById("lang-select");
    if (sel) {
      sel.value = S.lang;
      sel.addEventListener("change", function () {
        var v = sel.value;
        if (v === "__other") { sel.value = S.lang; showLangHint(); return; }
        setLanguage(v);
      });
    }
    var rp = document.getElementById("intro-replay");
    if (rp) rp.addEventListener("click", function () {
      if (window.HaebomIntro) window.HaebomIntro.play(introOpts());
    });
    // v3.0 — 헤더 계정 버튼(👤): 로그인 상태에 따라 내 서재 / 계정으로
    var acct = document.getElementById("account-btn");
    if (acct) {
      acct.addEventListener("click", function () {
        var logged = !!(window.HaebomV3 && window.HaebomV3.isLoggedIn && window.HaebomV3.isLoggedIn());
        acct.setAttribute("href", logged ? "#/my-library" : "#/account");
        acct.setAttribute("title", logged ? "내 서재" : "로그인 · 회원가입");
        acct.setAttribute("aria-label", logged ? "내 서재" : "로그인 · 회원가입");
      });
      if (window.HaebomV3 && window.HaebomV3.isLoggedIn && window.HaebomV3.isLoggedIn()) {
        acct.setAttribute("href", "#/my-library");
      }
    }
    // v3.0 — 푸터 법적 고지 버튼
    var lg = document.getElementById("legal-notice-btn");
    if (lg) lg.addEventListener("click", function (e) {
      e.preventDefault();
      if (window.HaebomV3 && window.HaebomV3.showLegalNotice) window.HaebomV3.showLegalNotice();
    });
    if (window.HaebomV3 && window.HaebomV3.on) {
      window.HaebomV3.on("session", function () {
        var b = document.getElementById("account-btn");
        if (!b) return;
        var logged = !!(window.HaebomV3 && window.HaebomV3.isLoggedIn && window.HaebomV3.isLoggedIn());
        b.setAttribute("href", logged ? "#/my-library" : "#/account");
        b.setAttribute("title", logged ? "내 서재" : "로그인 · 회원가입");
        b.setAttribute("aria-label", logged ? "내 서재" : "로그인 · 회원가입");
      });
    }
  }

  function setLanguage(lang) {
    I18n.setLang(lang).then(function () {
      S.lang = I18n.lang();
      seedBrand();
      try { localStorage.setItem(LS_LANG, S.lang); } catch (e) {}
      var sel = document.getElementById("lang-select");
      if (sel) sel.value = S.lang;
      applyStaticI18n();
      updateMeta();
      route();
      HaebomCommunity.detect().then(footerStatus);
      if (window.HaebomAudio && window.HaebomAudio.refreshLabels) window.HaebomAudio.refreshLabels();
    });
  }

  // ───────────────────────── routing ─────────────────────────
  function parseHash() {
    var h = location.hash.replace(/^#\/?/, "");
    var parts = h.split("/").filter(Boolean).map(function (p) { try { return decodeURIComponent(p); } catch (e) { return p; } });
    if (parts[0] === "g" && parts[1]) return { name: "home", genre: parts[1] };
    if (parts[0] === "book" && parts[1]) return { name: "book", id: parts[1] };
    // v3.0 — 계정 · 내 서재 · 작은도서관(공개 · 원장 · 관리자)
    if (parts[0] === "account") return { name: "account" };
    if (parts[0] === "my-library") return { name: "my-library" };
    if (parts[0] === "lib" && parts[1]) {
      if (parts[2] === "ledger") return { name: "lib-ledger", slug: parts[1] };
      if (parts[2] === "admin") return { name: "lib-admin", slug: parts[1] };
      return { name: "lib", slug: parts[1] };
    }
    return { name: "home", genre: "all" };
  }

  function route() {
    if (!S.catalog) return;
    // 내부 앵커(#books, #audiobooks, #notice …)는 라우트 재렌더 없이 브라우저 스크롤에 맡긴다
    if (VIEW.innerHTML && location.hash && location.hash.length > 1 && location.hash.indexOf("#/") !== 0) return;
    var r = parseHash();
    // v3.0 — 이메일 재설정 링크(?hb3_reset=<token>)는 새 비밀번호 화면으로
    if (window.HaebomV3 && window.HaebomV3.hasResetToken && window.HaebomV3.hasResetToken() && (r.name === "home" || r.name === "account")) {
      r = { name: "account", reset: true };
    }
    if (r.name === "book") { renderBook(r.id); return; }
    if (r.name !== "home") {
      ttsStop(true);
      if (window.HaebomV3 && window.HaebomV3.handleRoute && window.HaebomV3.handleRoute(r)) return;
    }
    S.genre = (r.genre === "all" || S.genreById[r.genre]) ? r.genre : "all";
    renderHome();
  }

  function selectGenre(g) {
    S.genre = g;
    var h = g === "all" ? "#/" : "#/g/" + encodeURIComponent(g);
    if (location.hash !== h) {
      try { history.pushState(null, "", h); } catch (e) { location.hash = h; }
    }
    renderHome();
    var bar = document.getElementById("genres");
    if (bar && bar.scrollIntoView) { try { bar.scrollIntoView({ block: "nearest" }); } catch (e) {} }
  }

  // ───────────────────────── v2.3 책갈피 (홈 바로가기 코너 · 카드 배지) ─────────────────────────
  function bmApi() { return (window.HaebomReader && window.HaebomReader.bookmark) || null; }
  function bookmarksFor(bookId) {
    var api = bmApi();
    if (!api) return [];
    try { return api.list(bookId) || []; } catch (e) { return []; }
  }
  function allBookmarks() {
    var api = bmApi();
    if (!api) return [];
    try { return api.list() || []; } catch (e) { return []; }
  }
  function bmCounts() {
    if (!bmCountsCache) {
      bmCountsCache = {};
      var all = allBookmarks();
      for (var i = 0; i < all.length; i++) bmCountsCache[all[i].bookId] = (bmCountsCache[all[i].bookId] || 0) + 1;
    }
    return bmCountsCache;
  }
  function findBookmark(bookId, ts, pageIndex) {
    var arr = bookmarksFor(bookId);
    for (var i = 0; i < arr.length; i++) {
      if (arr[i].ts === ts && arr[i].pageIndex === pageIndex) return arr[i];
    }
    return null;
  }
  function bookmarksCornerHtml() {
    var all = allBookmarks().filter(function (bm) { return !!S.byId[bm.bookId]; });
    if (!all.length) return "";
    var head = t("bm.home_title", null, "🔖 내 책갈피 — 보던 페이지 바로 열기");
    var html = '<section class="bm-home wrap" id="hb-bm-home" data-testid="home-bookmarks" aria-label="' + esc(head) + '">' +
      '<div class="bm-home__head"><h2>' + esc(head) + '</h2></div>' +
      '<div class="bm-home__row" data-testid="home-bm-row">';
    for (var i = 0; i < all.length; i++) {
      var bm = all[i];
      var b = S.byId[bm.bookId];
      var wt = bookTitle(b);
      var pi = bm.pageIndex | 0;
      var pageTxt = t("bm.page", { n: pi + 1 }, "{n}쪽");
      var meta = bm.chapter
        ? '<span class="bm-card__chap">' + esc(bm.chapter) + '</span><span class="bm-card__pg"> · ' + esc(pageTxt) + '</span>'
        : '<span class="bm-card__pg">' + esc(pageTxt) + '</span>';
      var aria = t("bm.open_aria", { title: wt, page: pi + 1 }, wt + " " + pageTxt + " 책갈피로 바로 열기");
      var attrs = ' data-home-bm-book="' + esc(b.id) + '" data-bm-ts="' + esc(String(bm.ts)) + '" data-bm-pi="' + pi + '"';
      html += '<article class="bm-card" data-testid="home-bm-card" data-book-id="' + esc(b.id) + '">' +
        '<button type="button" class="bm-card__open" data-home-bm-open' + attrs + ' data-testid="home-bm-open" aria-label="' + esc(aria) + '">' +
          '<img class="bm-card__cover" src="' + esc(b.cover) + '" alt="" loading="lazy">' +
          '<span class="bm-card__txt">' +
            '<span class="bm-card__title">' + esc(wt) + '</span>' +
            '<span class="bm-card__meta">🔖 ' + meta + '</span>' +
            '<span class="bm-card__snip">' + esc(bm.snippet || "") + '</span>' +
          '</span>' +
        '</button>' +
        '<button type="button" class="bm-card__x" data-home-bm-del' + attrs + ' data-testid="home-bm-del" aria-label="' + esc(t("bm.delete", null, "책갈피 빼기")) + '" title="' + esc(t("bm.delete", null, "책갈피 빼기")) + '">✕</button>' +
      '</article>';
    }
    html += '</div></section>';
    return html;
  }
  function bindBookmarkHomeActions() {
    VIEW.addEventListener("click", function (e) {
      var tgt = e.target;
      var openBtn = (tgt && tgt.closest) ? tgt.closest("[data-home-bm-open]") : null;
      if (openBtn) {
        e.preventDefault();
        var id = openBtn.getAttribute("data-home-bm-book");
        var ts = parseInt(openBtn.getAttribute("data-bm-ts"), 10) || 0;
        var pi = parseInt(openBtn.getAttribute("data-bm-pi"), 10) || 0;
        var bm = findBookmark(id, ts, pi);
        var b = S.byId[id];
        if (bm && window.HaebomReader) window.HaebomReader.open(id, { title: b ? bookTitle(b) : "", bookmark: bm });
        return;
      }
      var delBtn = (tgt && tgt.closest) ? tgt.closest("[data-home-bm-del]") : null;
      if (delBtn) {
        e.preventDefault(); e.stopPropagation();
        var did = delBtn.getAttribute("data-home-bm-book");
        var dts = parseInt(delBtn.getAttribute("data-bm-ts"), 10) || 0;
        var dpi = parseInt(delBtn.getAttribute("data-bm-pi"), 10) || 0;
        var dbm = findBookmark(did, dts, dpi);
        if (dbm && bmApi()) {
          bmApi().remove(did, dbm);
          if (window.HaebomGuard && window.HaebomGuard.toast) window.HaebomGuard.toast(t("bm.remove_toast", null, "책갈피를 뺐어요."));
        }
      }
    });
    document.addEventListener("hb-bookmarks-changed", function () {
      bmCountsCache = null;
      refreshHomeBookmarkUI();
    });
  }
  function refreshHomeBookmarkUI() {
    if (!S.catalog) return;
    var old = document.getElementById("hb-bm-home");
    var html = bookmarksCornerHtml();
    if (old) {
      if (html) old.outerHTML = html;
      else if (old.parentNode) old.parentNode.removeChild(old);
    } else if (html) {
      var hero = document.querySelector("[data-testid=hero]");
      if (hero) hero.insertAdjacentHTML("afterend", html);
    }
    var counts = bmCounts();
    $all("#grid .card[data-id]").forEach(function (card) {
      var id = card.getAttribute("data-id");
      var n = counts[id] || 0;
      var flag = card.querySelector(".card__bm-flag");
      if (n > 0) {
        if (flag) flag.textContent = "🔖 " + n;
        else {
          var cover = card.querySelector(".card__cover");
          if (cover) cover.insertAdjacentHTML("beforeend", '<span class="card__bm-flag" data-testid="card-bm-flag">🔖 ' + n + '</span>');
        }
      } else if (flag && flag.parentNode) {
        flag.parentNode.removeChild(flag);
      }
    });
  }

  // ───────────────────────── home ─────────────────────────
  function filteredBooks() {
    var q = S.query.trim().toLowerCase();
    var list;
    if (S.genre === "all") {
      // 기본 '전체' 탭은 기존 한국어 서고만 보여 주고(회귀 0), 검색어를 입력하면 구텐베르크 원문 학습관까지 함께 찾는다.
      list = S.catalog.books.filter(function (x) { return q ? true : !x.wing; });
    } else if (S.genre === "glib") {
      list = S.catalog.books.filter(function (x) { return x.wing === "glib"; });
    } else {
      list = S.catalog.books.filter(function (x) { return x.genre === S.genre; });
    }
    if (q) {
      list = list.filter(function (x) {
        var s = [x.title, x.title_en, x.author, x.author_en, x.blurb, (x.toc || []).join(" ")].join(" ").toLowerCase();
        return s.indexOf(q) >= 0;
      });
    }
    return list;
  }

  function heroHtml() {
    var n = S.catalog.books.filter(function (b) { return !b.wing; }).length;
    var na = S.catalog.books.filter(function (b) { return !!b.audio; }).length;
    var ng = S.catalog.books.filter(function (b) { return b.wing === "glib"; }).length;
    return '<section class="hero" data-testid="hero" aria-label="' + esc(t("hero.aria", null, "소개")) + '">' +
      '<div class="hero__bg" data-testid="hero-bg" role="img" aria-label="' + esc(t("hero.bg_alt", null, "따뜻한 고전 도서관 내부")) + '"></div>' +
      '<div class="hero__scrim" aria-hidden="true"></div>' +
      '<div class="hero__inner wrap">' +
        '<p class="hero__eyebrow">' + esc(t("hero.eyebrow", { n: n - na, na: na }, "PUBLIC DOMAIN · " + (n - na) + " BOOKS · " + na + " AUDIOBOOKS")) + '</p>' +
        '<h1 class="hero__title" data-testid="hero-title">' + esc(brandName()) + '</h1>' +
        '<p class="hero__tagline" data-testid="hero-tagline">' + esc(brandTagline()) + '</p>' +
        '<p class="hero__slogan" data-testid="hero-slogan">' + esc(brandSlogan()) + '</p>' +
        '<ul class="hero__chips" data-testid="hero-chips">' +
          '<li>' + esc(t("hero.chip_free", null, "무료 열람 · 결제 0원")) + '</li>' +
          '<li>' + esc(t("hero.chip_books", { n: n - na }, "한국어 완역 고전 {n}권")) + '</li>' +
          (ng > 0 ? '<li data-testid="hero-chip-glib">' + esc(t("hero.chip_glib", { n: ng }, "📜 구텐베르크 원문 학습판 {n}권")) + '</li>' : '') +
          '<li>' + esc(t("hero.chip_audio", null, "🎧 오디오북 7종 · 140트랙")) + '</li>' +
        '</ul>' +
        '<div class="hero__cta">' +
          '<a class="btn btn--gold" href="#books" data-testid="hero-cta-books">' + esc(t("hero.cta_books", null, "📚 도서 목록 보기")) + '</a>' +
          '<a class="btn btn--ghost" href="#audiobooks" data-testid="hero-cta-audio">' + esc(t("hero.cta_audio", null, "🎧 오디오북 듣기")) + '</a>' +
        '</div>' +
        '<nav class="hero__quick" aria-label="내 서재 · 작은도서관">' +
          '<a class="hero__quick-link" href="#/my-library" data-testid="hero-link-my-library"><span aria-hidden="true">📚</span> 내 서재</a>' +
          '<a class="hero__quick-link" href="#/lib/dg-dalbit" data-testid="hero-link-lib"><span aria-hidden="true">🏛️</span> 작은도서관 (예시)</a>' +
          '<a class="hero__quick-link" href="#/account" data-testid="hero-link-account"><span aria-hidden="true">👤</span> 로그인 · 회원가입</a>' +
        '</nav>' +
      '</div>' +
    '</section>';
  }

  function audioStripHtml() {
    var list = S.catalog.books.filter(function (b) { return !!b.audio; });
    if (!list.length) return "";
    var html = '<section class="audio-sec wrap" id="audiobooks" aria-label="' + esc(t("audio.sec_title", null, "🎧 실제 성우/MP3 오디오북 완역 7선")) + '">' +
      '<div class="sec-head"><h2>' + esc(t("audio.sec_title", null, "🎧 실제 성우/MP3 오디오북 완역 7선")) + '</h2>' +
      '<p>' + esc(t("audio.sec_sub", null, "완역·해설 7종을 실제 성우 MP3 140트랙으로 듣습니다.")) + '</p></div>' +
      '<div class="audio-row" data-testid="audio-row">';
    list.forEach(function (b) {
      html += '<article class="audio-card" data-id="' + esc(b.id) + '">' +
        '<a class="audio-card__cover" href="#/book/' + esc(b.id) + '" aria-label="' + esc(bookTitle(b)) + '">' +
          '<img src="' + esc(b.cover) + '" alt="' + esc(t("card.cover_alt", { title: bookTitle(b) }, bookTitle(b) + " 표지")) + '" loading="lazy">' +
          '<span class="audio-card__tag">🎧 ' + esc(t("audio.tracks", { n: b.audio.tracks }, b.audio.tracks + "트랙")) + '</span>' +
        '</a>' +
        '<div class="audio-card__body">' +
          '<h3 class="audio-card__title"><a href="#/book/' + esc(b.id) + '">' + esc(bookTitle(b)) + '</a></h3>' +
          '<p class="audio-card__author">' + esc(bookAuthor(b)) + '</p>' +
          '<p class="audio-card__meta">' + esc(b.audio.duration_text) + ' · ' + esc(t("audio.tracks", { n: b.audio.tracks }, b.audio.tracks + "트랙")) + '</p>' +
          '<div class="audio-card__acts">' +
            '<button type="button" class="btn btn--gold btn--sm" data-audio-open="' + esc(b.id) + '" data-testid="audio-open-' + esc(b.id) + '">' + esc(t("audio.listen", null, "▶ 오디오북 듣기")) + '</button>' +
            '<button type="button" class="btn btn--ghost btn--sm" data-read-open="' + esc(b.id) + '" data-testid="audio-read-' + esc(b.id) + '">' + esc(t("audio.read", null, "📖 읽기 전용")) + '</button>' +
          '</div>' +
        '</div>' +
      '</article>';
    });
    html += '</div></section>';
    return html;
  }

  function genresHtml() {
    var c = S.catalog;
    var counts = {};
    c.books.forEach(function (b) { counts[b.genre] = (counts[b.genre] || 0) + 1; });
    var cur = S.genre;
    var html = '<nav class="genres wrap" id="genres" aria-label="' + esc(t("genre.tabs_aria", null, "장르 탭")) + '">';
    var nMain = c.books.filter(function (b) { return !b.wing; }).length;
    html += '<button type="button" class="genre-tab" data-genre="all" aria-pressed="' + (cur === "all") + '">' + esc(genreLabel("all")) + ' <span class="cnt">' + nMain + '</span></button>';
    c.genres.forEach(function (g) {
      if (!(counts[g.id] > 0)) return;
      html += '<button type="button" class="genre-tab" data-genre="' + esc(g.id) + '" aria-pressed="' + (cur === g.id) + '" title="' + esc(g.tagline || "") + '">' +
        esc(genreLabel(g.id)) + ' <span class="cnt">' + (counts[g.id] || 0) + '</span></button>';
    });
    html += '</nav>';
    return html;
  }

  function toolbarHtml(n) {
    return '<div class="toolbar wrap" id="books">' +
      '<div class="search-box"><input id="search-input" type="search" inputmode="search" autocomplete="off" placeholder="' + esc(t("search.placeholder", null, "제목·작가 검색")) + '" aria-label="' + esc(t("search.aria", null, "책 검색")) + '" value="' + esc(S.query) + '"></div>' +
      '<span class="result-count" id="result-count">' + resultCountText(n) + '</span>' +
    '</div>';
  }
  function resultCountText(n) {
    var html = S.genre === "all"
      ? t("search.count_all", { n: n }, "<b>{n}</b>권 · 전체")
      : t("search.count_genre", { n: n, genre: esc(genreLabel(S.genre)) }, "<b>{n}</b>권 · {genre}");
    if (S.query.trim()) html += t("search.query", { q: esc(S.query.trim()) }, " · 검색어 “{q}”");
    return html;
  }

  function cardHtml(b) {
    var wt = bookTitle(b), ws = bookSub(b);
    var bmn = bmCounts()[b.id] || 0;
    var favOn = !!(window.HaebomV3 && window.HaebomV3.favorites && window.HaebomV3.favorites.has(b.id));
    return '<article class="card" data-id="' + esc(b.id) + '" data-genre="' + esc(b.genre) + '" data-type="' + esc(b.type) + '">' +
      '<a class="card__cover" href="#/book/' + esc(b.id) + '" aria-label="' + esc(t("card.read_aria", { title: wt }, wt + " 보기")) + '">' +
        '<img src="' + esc(b.cover) + '" alt="' + esc(t("card.cover_alt", { title: wt }, wt + " 표지")) + '" loading="lazy">' +
        '<span class="card__badge">' + esc(genreLabel(b.genre)) + '</span>' +
        (b.audio ? '<span class="card__audio-flag" data-testid="card-audio-flag">🎧 ' + esc(t("audio.badge", null, "오디오북")) + '</span>' : '') +
        (bmn > 0 ? '<span class="card__bm-flag" data-testid="card-bm-flag">🔖 ' + bmn + '</span>' : '') +
      '</a>' +
      '<div class="card__body">' +
        '<h3 class="card__title"><a href="#/book/' + esc(b.id) + '">' + esc(wt) + '</a></h3>' +
        '<p class="card__en">' + esc(ws) + '</p>' +
        '<p class="card__meta">' + esc(bookAuthor(b)) + ' · ' + esc(t("card.pages", { n: b.pages }, b.pages + "쪽")) + '</p>' +
        // v3.0 — ☆/★ 즐겨찾기 토글(비로그인 hb3.favorites.v1 · 로그인 서버 동기화). .card__acts 밖에 둠(v2.2 버튼 구제 유지)
        '<button type="button" class="card__fav' + (favOn ? ' is-on' : '') + '" data-fav-toggle="' + esc(b.id) + '" data-testid="card-fav-' + esc(b.id) + '" aria-pressed="' + (favOn ? 'true' : 'false') + '" title="즐겨찾기" aria-label="' + esc(wt) + ' 즐겨찾기">' +
          '<span data-fav-ico aria-hidden="true">' + (favOn ? '★' : '☆') + '</span><span class="card__fav-lbl">즐겨찾기</span></button>' +
        '<div class="card__acts">' +
          '<button type="button" class="card__act card__act--read" data-read-open="' + esc(b.id) + '" data-testid="card-read-' + esc(b.id) + '">' + esc(t("card.read_only", null, "📖 읽기 전용")) + '</button>' +
          '<button type="button" class="card__act card__act--listen" data-listen-open="' + esc(b.id) + '" data-testid="card-listen-' + esc(b.id) + '">' + esc(t("card.listen_only", null, "🎧 듣기 전용")) + '</button>' +
        '</div>' +
      '</div>' +
    '</article>';
  }

  function fillGrid(books) {
    var grid = document.getElementById("grid");
    if (!grid) return;
    if (!books.length) {
      grid.innerHTML = '<div class="empty-state">' + esc(t("search.empty", null, "조건에 맞는 책이 없습니다. 검색어를 지우거나 다른 장르 탭을 눌러 보세요.")) + '</div>';
      return;
    }
    var html = "";
    for (var i = 0; i < books.length; i++) {
      html += cardHtml(books[i]);
      if (HaebomMonetization.shouldInsert("list_infeed", i + 1) && (i + 1) < books.length) {
        html += '<div data-ad-infeed="' + (i + 1) + '"></div>';
      }
    }
    grid.innerHTML = html;
    bindCardActions(grid);
    $all("[data-ad-infeed]", grid).forEach(function (ph) {
      var idx = parseInt(ph.getAttribute("data-ad-infeed"), 10);
      var slot = HaebomMonetization.createSlot({ placement: "list_infeed", index: idx });
      ph.parentNode.replaceChild(slot, ph);
    });
  }

  function aboutHtml() {
    var m = S.monet;
    var funding = cfg("funding.note", (m.funding && m.funding.note) || "");
    var legal = cfg("funding.legal", (m.funding && m.funding.legal_disclaimer) || "");
    var ps = HaebomMonetization.providerSummary();
    var provHtml = ps.providers.map(function (p) {
      var st;
      if (isKo()) st = p.status || (p.enabled ? t("about.prov_active", null, "활성") : t("about.prov_none", null, "미가입"));
      else st = (p.enabled && p.approved) ? t("about.prov_active", null, "활성") : t("about.prov_none", null, "미가입");
      return '<span class="pill pill--ghost" style="margin:2px 4px 2px 0">' + esc(p.label) + ' · ' + esc(st) + '</span>';
    }).join("");
    return '<section class="about wrap" id="notice" aria-label="' + esc(t("about.aria", null, "이용 안내와 운영 원칙")) + '">' +
      '<h2>' + esc(t("about.title", null, "이용 안내 · 운영 원칙")) + '</h2>' +
      '<div class="about__grid">' +
        '<div class="about__card">' +
          '<h3>' + esc(t("about.free_h", null, "무료 열람 · 결제 0원")) + '</h3>' +
          '<p>' + esc(t("about.free_p", null, "모든 책은 회원가입·결제 없이 읽기 전용 뷰어로 열람할 수 있습니다. 오디오북 7종도 무료로 듣습니다.")) + '</p>' +
          '<p class="about__legal">' + esc(legal) + '</p>' +
        '</div>' +
        '<div class="about__card">' +
          '<h3>' + esc(t("about.pub_h", null, "출판사: 해봄 (Haebom)")) + '</h3>' +
          '<p>' + esc(t("about.pub_p", null, "모든 도서는 원작 작가의 퍼블릭 도메인 원전을 새로 완역·편집했고, 출판 표기는 해봄 (Haebom) 단독입니다.")) + '</p>' +
          '<p class="about__legal">' + esc(t("about.pd_p2", null, "원문 출처: Project Gutenberg · Wikisource · 1931년 이전 발행 퍼블릭 도메인.")) + '</p>' +
        '</div>' +
        '<div class="about__card about__wide">' +
          '<h3>' + esc(funding) + '</h3>' +
          '<p>' + esc(t("about.ad_p", null, "광고 슬롯은 승인 후 자동 활성화됩니다. 지금 거는 외부 광고는 0건이며, 자체 안내 배너만 표시합니다.")) + '</p>' +
          '<p class="about__honest">' + esc(t("ad.honest", null, "이 공간은 여러분의 짧디짧은 광고 시청으로만 유지됩니다. 감사합니다.")) + '</p>' +
          '<p>' + provHtml + '</p>' +
          '<div id="donation-mount"></div>' +
        '</div>' +
      '</div>' +
    '</section>';
  }

  function renderHome() {
    S.currentBook = null;
    bmCountsCache = null;
    ttsStop(true);
    updateMeta();
    var books = filteredBooks();
    VIEW.innerHTML = heroHtml() + bookmarksCornerHtml() + audioStripHtml() + genresHtml() + toolbarHtml(books.length) +
      '<section class="grid wrap" id="grid" aria-label="' + esc(t("card.list_aria", null, "도서 목록")) + '"></section>' +
      '<div id="fundbox-mount" class="wrap"></div>' + aboutHtml();

    // v3.0.4 — 홈 오디오북 7선 '▶ 오디오북 듣기' 버튼 바인딩(누락돼 먹통이었음). fillGrid보다 먼저 붙인다.
    bindAudioOpeners(VIEW);
    fillGrid(books);
    mountDonationBox(document.getElementById("fundbox-mount"));
    HaebomMonetization.renderDonation(document.getElementById("donation-mount"));
    if (window.HaebomV3 && window.HaebomV3.refreshFavButtons) window.HaebomV3.refreshFavButtons();

    $all(".genre-tab").forEach(function (b) {
      b.addEventListener("click", function () { selectGenre(b.getAttribute("data-genre")); });
    });
    var si = document.getElementById("search-input");
    if (si) {
      si.addEventListener("input", function () {
        S.query = si.value;
        var w = filteredBooks();
        fillGrid(w);
        var rc = document.getElementById("result-count");
        if (rc) rc.innerHTML = resultCountText(w.length);
      });
    }
    bindCardActions(VIEW);
  }

  function bindCardActions(root) {
    $all("[data-read-open]", root || document).forEach(function (btn) {
      if (btn.__boundRead) return;
      btn.__boundRead = true;
      btn.addEventListener("click", function (e) {
        e.preventDefault();
        var id = btn.getAttribute("data-read-open");
        var b = S.byId[id];
        if (window.HaebomReader) window.HaebomReader.open(id, { title: b ? bookTitle(b) : "" });
      });
    });
    $all("[data-listen-open]", root || document).forEach(function (btn) {
      if (btn.__boundListen) return;
      btn.__boundListen = true;
      btn.addEventListener("click", function (e) {
        e.preventDefault();
        var id = btn.getAttribute("data-listen-open");
        var b = S.byId[id];
        if (b && b.audio) {
          if (window.HaebomAudio) window.HaebomAudio.open(id, { autoplay: true, sheet: false });
        } else if (window.HaebomReader) {
          window.HaebomReader.open(id, { title: b ? bookTitle(b) : "", tts: true });
        }
      });
    });
    // v3.0.4 — 어느 렌더 경로(root=grid·VIEW·document)에서도 오디오북 버튼을 빠짐없이 연결
    bindAudioOpeners(root || document);
  }

  function bindAudioOpeners(root) {
    $all("[data-audio-open]", root || document).forEach(function (btn) {
      if (btn.__bound) return;
      btn.__bound = true;
      btn.addEventListener("click", function (e) {
        e.preventDefault();
        var id = btn.getAttribute("data-audio-open");
        if (window.HaebomAudio) window.HaebomAudio.open(id, { autoplay: true, sheet: false });
      });
    });
  }

  function mountDonationBox(container) {
    if (!container) return;
    var box = HaebomMonetization.createDonationBox();
    if (box) container.appendChild(box);
    else if (container.parentNode) container.parentNode.removeChild(container);
  }

  // ───────────────────────── book detail ─────────────────────────
  function renderBook(id) {
    var b = S.byId[id];
    ttsStop(true);
    window.scrollTo(0, 0);
    if (!b) {
      VIEW.innerHTML = '<div class="book wrap"><a class="book__back" href="#/">' + esc(t("book.back", null, "← 서재로")) + '</a>' +
        '<h1 class="book__title">' + esc(t("book.not_found", null, "책을 찾을 수 없습니다")) + '</h1></div>';
      return;
    }
    S.currentBook = b;
    var wt = bookTitle(b), ws = bookSub(b);
    var favOn = !!(window.HaebomV3 && window.HaebomV3.favorites && window.HaebomV3.favorites.has(b.id));
    document.title = wt + " · " + brandName();
    var isAudio = !!b.audio;
    var html = '<div class="book wrap" data-testid="book" data-book-id="' + esc(b.id) + '">' +
      '<a class="book__back" href="#/">' + esc(t("book.back", null, "← 서재로")) + '</a>' +
      '<header class="book__head">' +
        '<div class="book__cover"><img src="' + esc(b.cover) + '" alt="' + esc(t("card.cover_alt", { title: wt }, wt + " 표지")) + '"></div>' +
        '<div>' +
          '<p class="book__kicker">' + esc(genreLabel(b.genre)) + ' · BOOK ' + b.n + '</p>' +
          '<h1 class="book__title" data-testid="book-title">' + esc(wt) + '</h1>' +
          '<p class="book__sub">' + esc(ws) + '</p>' +
          '<p class="book__byline">' + esc(bookAuthor(b)) + ' · ' + esc(t("card.pages", { n: b.pages }, b.pages + "쪽")) + ' · ' + esc(t("book.publisher", null, "출판사: 해봄 (Haebom)")) + '</p>' +
          '<div class="book__badges">' +
            '<span class="pill pill--gold">' + esc(t("card.pages", { n: b.pages }, b.pages + "쪽")) + '</span>' +
            (isAudio ? '<span class="pill pill--audio">🎧 ' + esc(t("audio.tracks", { n: b.audio.tracks }, b.audio.tracks + "트랙")) + ' · ' + esc(b.audio.duration_text) + '</span>' : '') +
            (b.wing === "glib" ? '<span class="pill pill--ghost" data-testid="book-glib-badge">' + esc(t("book.pill_guide", null, "영문 원문 · 한국어 안내")) + '</span>' : '') +
            '<span class="pill pill--ghost">' + esc(t("book.pill_free", null, "무료 열람 · 결제 0원")) + '</span>' +
          '</div>' +
          '<p class="book__blurb">' + esc(b.blurb) + '</p>' +
          '<div class="book__actions">' +
            '<button type="button" class="btn btn--gold btn--xl" data-read-open="' + esc(b.id) + '" data-testid="book-read">' + esc(t("book.read_only", null, "📖 읽기 전용")) + '</button>' +
            '<button type="button" class="btn btn--gold" data-listen-open="' + esc(b.id) + '" data-testid="book-listen">' + esc(t("book.listen_only", null, "🎧 듣기 전용")) + '</button>' +
          '</div>' +
          // v3.0 — ☆/★ 즐겨찾기 토글(.book__actions 밖에 두어 v2.2 버튼 구성 보존)
          '<div class="book__favrow">' +
            '<button type="button" class="book__fav' + (favOn ? ' is-on' : '') + '" data-fav-toggle="' + esc(b.id) + '" data-testid="book-fav" aria-pressed="' + (favOn ? 'true' : 'false') + '">' +
              '<span data-fav-ico aria-hidden="true">' + (favOn ? '★' : '☆') + '</span><span>즐겨찾기</span></button>' +
            '<span class="book__favhint">내 서재에 담아 두고 언제든 1탭으로 해제할 수 있어요.</span>' +
          '</div>' +
          '<p class="book__keepnote" data-testid="book-keep-note">' + esc(t("book.keep_note", null, "평생소장 파일 구매 기능은 추후 오픈 예정입니다.")) + '</p>' +
        '</div>' +
      '</header>' +
      (isAudio ? audioTracksHtml(b) : '') +
      '<div class="book__cols">' +
        '<section class="panel"><h2>' + esc(t("book.toc", null, "차례")) + '</h2>' +
          ((b.toc && b.toc.length) ? '<ol class="toc-list">' + b.toc.map(function (x, i) { return '<li><span class="n">' + pad2(i + 1) + '</span><span>' + esc(x) + '</span></li>'; }).join("") + '</ol>'
            : '<p style="color:var(--muted);font-size:13px">' + esc(t("book.toc_none", null, "차례 정보가 없습니다.")) + '</p>') +
        '</section>' +
        '<section class="panel"><h2>' + esc(t("book.info", null, "도서 정보")) + '</h2>' +
          '<dl class="meta-list">' +
            '<dt>' + esc(t("book.info_title", null, "제목")) + '</dt><dd>' + esc(wt) + '</dd>' +
            '<dt>' + esc(t("book.info_author", null, "원작자")) + '</dt><dd>' + esc(bookAuthor(b)) + '</dd>' +
            '<dt>' + esc(t("book.info_publisher", null, "출판사")) + '</dt><dd>' + esc(t("book.publisher_val", null, "해봄 (Haebom)")) + '</dd>' +
            '<dt>' + esc(t("book.info_pages", null, "쪽수")) + '</dt><dd>' + esc(t("card.pages", { n: b.pages }, b.pages + "쪽")) + '</dd>' +
            (isAudio ? '<dt>' + esc(t("book.info_audio", null, "오디오북")) + '</dt><dd>' + esc(t("audio.tracks", { n: b.audio.tracks }, b.audio.tracks + "트랙")) + ' · ' + esc(b.audio.duration_text) + '</dd>' : '') +
            '<dt>' + esc(t("book.info_lang", null, "언어")) + '</dt><dd>' + esc(b.lang_note ? b.lang_note : t("book.info_lang_val", null, "한국어 (기본) · UI 10개 언어")) + '</dd>' +
          '</dl>' +
        '</section>' +
      '</div>' +
      '<div id="community-mount"></div>' +
      '<div id="fundbox-mount"></div>' +
    '</div>';

    VIEW.innerHTML = html;
    bindCardActions(VIEW);
    bindAudioOpeners(VIEW);
    if (isAudio) bindTrackList(b);

    var cm = document.getElementById("community-mount");
    if (cm) HaebomCommunity.mount(cm, { workId: b.id, workTitle: wt });
    mountDonationBox(document.getElementById("fundbox-mount"));
  }

  // ───────────────────────── TTS (Web Speech API) ─────────────────────────
  function ttsSupported() { return !!(window.speechSynthesis && window.SpeechSynthesisUtterance); }

  function ttsBarHtml(b) {
    return '<section class="ttsbar" id="ttsbar" data-testid="ttsbar" aria-label="' + esc(t("book.tts_start", null, "🔊 책 소개 낭독")) + '">' +
      '<div class="ttsbar__row">' +
        '<span class="ttsbar__label">🔊 ' + esc(t("book.tts_label", null, "음성 낭독 (TTS)")) + '</span>' +
        '<button type="button" class="btn btn--gold btn--sm" id="tts-toggle" data-testid="tts-toggle">' + esc(t("book.tts_start", null, "🔊 소개 낭독")) + '</button>' +
        '<button type="button" class="btn btn--ghost btn--sm" id="tts-stop" data-testid="tts-stop" disabled>' + esc(t("book.tts_stop", null, "⏹ 정지")) + '</button>' +
        '<label style="font-size:12px;color:var(--muted)">' + esc(t("book.tts_speed", null, "배속")) + ' ' +
          '<select id="tts-rate" data-testid="tts-rate">' +
            '<option value="0.8">0.8×</option><option value="1.0" selected>1.0×</option><option value="1.2">1.2×</option><option value="1.5">1.5×</option><option value="1.8">1.8×</option>' +
          '</select></label>' +
      '</div>' +
      '<p class="ttsbar__note">' + esc(t("book.tts_note", null, "현재 화면의 책 제목·소개·차례를 브라우저 음성으로 읽어 드립니다. MP3 오디오북이 없는 고전 전 권에서 동작합니다.")) + '</p>' +
      '<p class="ttsbar__msg" id="tts-msg" data-testid="tts-msg" hidden></p>' +
    '</section>';
  }

  function ttsChunksFor(b) {
    var text = bookTitle(b) + ". " + bookAuthor(b) + " 지음. " + b.blurb;
    if (b.toc && b.toc.length) text += " " + t("book.toc", null, "차례") + ". " + b.toc.join(", ") + ".";
    var out = [], buf = "";
    var parts = text.match(/[^.!?。]+[.!?。]*/g) || [text];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i].trim();
      if (!p) continue;
      if ((buf + " " + p).trim().length > 140 && buf) { out.push(buf.trim()); buf = p; }
      else buf = (buf ? buf + " " : "") + p;
    }
    if (buf.trim()) out.push(buf.trim());
    return out;
  }

  function ttsPickVoice(uiLang) {
    try {
      var vs = window.speechSynthesis.getVoices() || [];
      if (!vs.length) return null;
      var ko = vs.filter(function (v) { return /^ko([-_]|$)/i.test(v.lang || ""); });
      if (ko.length) return ko[0];
      var want = (uiLang || "ko").toLowerCase().split("-")[0];
      var ui = vs.filter(function (v) { return (v.lang || "").toLowerCase().indexOf(want) === 0; });
      if (ui.length) return ui[0];
      return vs[0];
    } catch (e) { return null; }
  }

  function ttsSetMsg(text) {
    var m = document.getElementById("tts-msg");
    if (!m) return;
    if (text) { m.textContent = text; m.hidden = false; } else { m.hidden = true; m.textContent = ""; }
  }

  function ttsUpdateButtons() {
    var tg = document.getElementById("tts-toggle"), sp = document.getElementById("tts-stop");
    var st = S.tts.state;
    if (tg) tg.textContent = (st === "playing") ? t("book.tts_pause", null, "⏸ 일시정지") : t("book.tts_start", null, "🔊 소개 낭독");
    if (sp) sp.disabled = (st === "idle");
    var bar = document.getElementById("ttsbar");
    if (bar) bar.classList.toggle("is-on", st !== "idle");
  }

  function ttsSpeakNext() {
    var st = S.tts;
    if (st.state !== "playing") return;
    if (st.idx >= st.chunks.length) { ttsStop(true); return; }
    var b = S.currentBook;
    var u = new window.SpeechSynthesisUtterance(st.chunks[st.idx]);
    var voice = ttsPickVoice(S.lang);
    if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = "ko-KR";
    u.rate = st.rate || 1.0;
    u.pitch = 1.0;
    u.onend = function () {
      if (S.tts.state !== "playing") return;
      S.tts.idx += 1;
      ttsSpeakNext();
    };
    u.onerror = function () { ttsStop(true); };
    st.utter = u;
    try { window.speechSynthesis.speak(u); } catch (e) { ttsStop(true); }
  }

  function ttsStart() {
    var b = S.currentBook;
    if (!b) return;
    if (!ttsSupported()) { ttsSetMsg(t("book.tts_unsupported", null, "이 브라우저는 음성 낭독(TTS)을 지원하지 않습니다. Chrome·Edge·Safari에서 이용해 주세요.")); return; }
    try { window.speechSynthesis.cancel(); } catch (e) {}
    S.tts.chunks = ttsChunksFor(b);
    S.tts.idx = 0;
    S.tts.state = "playing";
    ttsSetMsg("");
    ttsUpdateButtons();
    var rateEl = document.getElementById("tts-rate");
    if (rateEl) S.tts.rate = parseFloat(rateEl.value) || 1.0;
    ttsSpeakNext();
  }

  function ttsPause() {
    if (!ttsSupported()) return;
    try { window.speechSynthesis.pause(); } catch (e) {}
    S.tts.state = "paused";
    ttsUpdateButtons();
  }

  function ttsResume() {
    if (!ttsSupported()) return;
    try { window.speechSynthesis.resume(); } catch (e) {}
    S.tts.state = "playing";
    ttsUpdateButtons();
  }

  function ttsStop(silent) {
    if (ttsSupported()) { try { window.speechSynthesis.cancel(); } catch (e) {} }
    S.tts.state = "idle"; S.tts.idx = 0; S.tts.chunks = []; S.tts.utter = null;
    if (!silent) { ttsSetMsg(""); ttsUpdateButtons(); }
  }

  function bindTts(b) {
    var tg = document.getElementById("tts-toggle"), sp = document.getElementById("tts-stop"), rt = document.getElementById("tts-rate");
    if (!ttsSupported()) {
      ttsSetMsg(t("book.tts_unsupported", null, "이 브라우저는 음성 낭독(TTS)을 지원하지 않습니다. Chrome·Edge·Safari에서 이용해 주세요."));
    }
    if (tg) tg.addEventListener("click", function () {
      if (S.tts.state === "playing") ttsPause();
      else if (S.tts.state === "paused") ttsResume();
      else ttsStart();
    });
    if (sp) sp.addEventListener("click", function () { ttsStop(false); });
    if (rt) rt.addEventListener("change", function () {
      S.tts.rate = parseFloat(rt.value) || 1.0;
      if (S.tts.state !== "idle") { // 재시작해 새 배속 반영
        var st = S.tts.state === "paused";
        ttsStart();
        if (st) ttsPause();
      }
    });
  }

  // ───────────────────────── 오디오북 트랙 목록 (책 상세) ─────────────────────────
  function audioTracksHtml(b) {
    var list = (b.audio && b.audio.list) || [];
    var html = '<section class="panel" id="tracks" data-testid="track-panel" style="margin:22px 0 0">' +
      '<h2>🎧 ' + esc(t("book.tracks_title", null, "오디오북 트랙")) + ' · ' + esc(t("audio.tracks", { n: b.audio.tracks }, b.audio.tracks + "트랙")) + ' · ' + esc(b.audio.duration_text) + '</h2>' +
      '<ol class="track-list" data-testid="track-list">';
    list.forEach(function (tr, i) {
      html += '<li><button type="button" class="track-item" data-track-play="' + i + '" data-testid="track-item-' + i + '">' +
        '<span class="n">' + pad2(i + 1) + '</span><span class="t">' + esc(tr.title) + '</span><span class="d">' + fmtTime(tr.sec) + '</span></button></li>';
    });
    html += '</ol></section>';
    return html;
  }

  function bindTrackList(b) {
    $all("[data-track-play]", VIEW).forEach(function (btn) {
      btn.addEventListener("click", function () {
        var i = parseInt(btn.getAttribute("data-track-play"), 10) || 0;
        if (window.HaebomAudio) window.HaebomAudio.open(b.id, { autoplay: true, startIndex: i, sheet: false });
      });
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  // ───────────────────────── v3.0.4 — [data-audio-open] 이벤트 위임 안전망 ─────────────────────────
  // 직접 바인딩(__bound)이 이미 붙은 버튼은 그 리스너 하나만 동작하고, 어떤 이유로든 아직 안 붙은
  // [data-audio-open] 버튼은 여기서 반드시 연다. (홈 오디오북 7선 먹통 재발 방지)
  document.addEventListener("click", function (e) {
    var tgt = e.target;
    var aBtn = (tgt && tgt.closest) ? tgt.closest("[data-audio-open]") : null;
    if (!aBtn || aBtn.__bound) return;
    e.preventDefault();
    if (window.HaebomAudio) window.HaebomAudio.open(aBtn.getAttribute("data-audio-open"), { autoplay: true, sheet: false });
  });

  // ───────────────────────── v3.0 — 전역 즐겨찾기 토글(카드 · 상세 · 내 서재) ─────────────────────────
  document.addEventListener("click", function (e) {
    var tgt = e.target;
    var btn = (tgt && tgt.closest) ? tgt.closest("[data-fav-toggle]") : null;
    if (!btn) return;
    e.preventDefault(); e.stopPropagation();
    var id = btn.getAttribute("data-fav-toggle");
    if (!window.HaebomV3 || !window.HaebomV3.favorites) return;
    var wasOn = window.HaebomV3.favorites.has(id);
    window.HaebomV3.favorites.toggle(id).then(function (res) {
      var msg = (res && res.ok === false) ? (res.message || "즐겨찾기를 바꾸지 못했습니다.")
        : (wasOn ? "즐겨찾기에서 뺐어요." : "즐겨찾기에 담았어요" + (window.HaebomV3.isLoggedIn() ? " · 내 서재에 동기화했어요." : " · 이 기기에 보관했어요."));
      if (window.HaebomGuard && window.HaebomGuard.toast) window.HaebomGuard.toast(msg);
    });
  });
  document.addEventListener("hb3:library-changed", function () {
    if (window.HaebomV3 && window.HaebomV3.refreshFavButtons) window.HaebomV3.refreshFavButtons();
  });

  // 테스트·디버그용 읽기 전용 훅
  window.__haebom = {
    state: S,
    warmApi: warmApi,
    selectGenre: selectGenre,
    route: route,
    filteredBooks: filteredBooks,
    setLanguage: setLanguage,
    ttsStart: ttsStart,
    ttsStop: ttsStop,
    // v3.0 — 모듈(hb3-my 등)에서 쓰는 읽기 전용 헬퍼
    bookById: function (id) { return S.byId[id] || null; },
    titleOf: function (id) { var b = S.byId[id]; return b ? bookTitle(b) : id; },
    authorOf: function (id) { var b = S.byId[id]; return b ? bookAuthor(b) : ""; },
    coverOf: function (id) { var b = S.byId[id]; return b ? b.cover : ""; },
    openReader: function (id, opts) { var b = S.byId[id]; if (window.HaebomReader) window.HaebomReader.open(id, Object.assign({ title: b ? bookTitle(b) : "" }, opts || {})); }
  };
})();
