/* 책을 나누다 · 모두의 도서관 — app.js (v2.0)
 * 단일 페이지 정적 앱: #/ (장르 탭·오늘의 대표작·검색·그리드) · #/g/<genre> · #/read/<id>/<ch>
 * 전역 모듈: HaebomDaily(매일 대표작) · HaebomMonetization(광고·후원·모금함) · HaebomCommunity(하트·서평·감시)
 *            HaebomI18n(10개 언어 번역 팩) · HaebomIntro(황금빛 문 오프닝)
 * 브랜드 표기·기본 언어는 config/site.json 한 곳에서 바꾼다.
 */
(function () {
  "use strict";

  var S = {
    site: null, catalog: null, monet: null, comm: null,
    lang: "ko", defaultLang: "ko",
    dateKey: "", dateParam: null, todayKey: "",
    genre: "all", query: "",
    byId: {}, genreById: {},
    lastRoute: "", commMode: "local"
  };
  var VIEW = document.getElementById("view");
  var HUB_URL = "https://wewinjps.github.io/haebom-books/";
  var LS_LANG = "hb2.lang";
  var I18n = window.HaebomI18n;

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
  function interp(str, vars) {
    if (!vars) return str;
    return String(str).replace(/\{(\w+)\}/g, function (m, k) {
      return Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k]) : m;
    });
  }
  /** UI 문자열: 번역 팩(현재 언어) → 없으면 한국어 팩 → 없으면 fallback */
  function t(key, vars, fallback) { return I18n.t(key, vars, fallback); }
  function hasK(key) { return I18n.has(key); }
  /** config 원문(한국어)이 원본인 문자열: ko 는 config 값, 다른 언어는 번역 팩 */
  function cfg(key, fallback, vars) { return I18n.tcfg(key, fallback, vars); }
  function brandName() { return t("brand.name"); }
  function brandTagline() { return t("brand.tagline"); }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function fmtKRW(n) { return Number(n || 0).toLocaleString("ko-KR"); }
  function pad2(n) { return (n < 10 ? "0" : "") + n; }

  function genreLabel(id) {
    if (id === "all") return t("genre.all", null, "전체");
    if (hasK("genre." + id)) return t("genre." + id);
    var g = S.genreById[id];
    return g ? g.label : id;
  }
  function genreTagline(id) {
    if (hasK("genre." + id + ".tag")) return t("genre." + id + ".tag");
    var g = S.genreById[id];
    return g ? g.tagline : "";
  }

  // ── 제목 표시: 한국어 = 한글 제목 우선(원제 작게) · 그 외 언어 = 원제 우선(한글 제목 작게)
  function workTitle(w) { return (S.lang === S.defaultLang && w.title_ko) ? w.title_ko : w.title; }
  function workSubTitle(w) { return (S.lang === S.defaultLang) ? w.title : (w.title_ko || ""); }
  function workBlurb(w) { return (S.lang === S.defaultLang) ? (w.blurb || "") : ""; }

  // ── 접근 정책: 단편 = 상시 무료 전체 공개 / 장편 = 1편(1장) 무료 · 2편(2장~) 부분 유료 예정(기부 연계)
  function workFormat(w) { return w && w.format === "long" ? "long" : "short"; }
  function accessCfg(fmt) {
    var a = (S.monet && S.monet.access) || {};
    return a[fmt === "long" ? "long" : "short"] || {};
  }
  function accessLabelFor(fmt) {
    var a = accessCfg(fmt);
    return cfg("access." + fmt + ".label", a.label || (fmt === "long"
      ? "1편(1장) 무료 · 2편(2장~) 부분 유료 예정(기부 연계)" : "상시 무료 전체 공개"));
  }
  function accessBadgeFor(fmt) {
    var a = accessCfg(fmt);
    return cfg("access." + fmt + ".badge", a.badge || (fmt === "long" ? "장편 1편 무료·2편~ 기부유료" : "단편 무료"));
  }
  function accessNoteFor(fmt) {
    var a = accessCfg(fmt);
    return cfg("access." + fmt + ".note", a.note || "");
  }
  function accessLabel(w) { return accessLabelFor(workFormat(w)); }
  function accessBadge(w) { return accessBadgeFor(workFormat(w)); }

  function mountDonationBox(container) {
    if (!container) return;
    var box = HaebomMonetization.createDonationBox();
    if (box) container.appendChild(box);
    else if (container.parentNode) container.parentNode.removeChild(container);
  }
  function paidNoticeHtml(w, idx) {
    if (workFormat(w) !== "long" || idx < 1) return "";
    var a = accessCfg("long");
    var enabled = !!(S.monet && S.monet.donation_micro_fee_enabled);
    var msg = enabled
      ? cfg("access.long.paid_notice_enabled", a.paid_notice_enabled || "장편 2편부터는 소액 기부 유료 전환 예정 — 결제 개통 전이라 지금도 열람할 수 있습니다 (미리보기 안내)")
      : cfg("access.long.paid_notice", a.paid_notice || "장편 2편부터는 차후 소액 기부 유료 전환 예정 — ㈜선행 설립·법무 확인 후 개통 (현재 열람 가능 / 미리보기 안내)");
    return '<aside class="paid-notice" data-testid="paid-notice" data-format="long" data-chapter="' + (idx + 1) + '" role="note">' +
      '<b>' + esc(t("access.long.paid_badge", null, "유료 전환 예정 안내")) + '</b> · ' + esc(msg) + '</aside>';
  }

  // ───────────────────────── boot ─────────────────────────
  function boot() {
    var qs = new URLSearchParams(location.search);
    S.dateParam = qs.get("date");
    var savedLang = null;
    try { savedLang = localStorage.getItem(LS_LANG); } catch (e) {}

    fetchJSON("config/site.json").then(function (site) {
      S.site = site;
      S.defaultLang = site.default_lang || "ko";
      if (site.hub_url) HUB_URL = site.hub_url;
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

        S.catalog.works.forEach(function (w) { S.byId[w.id] = w; });
        S.catalog.genres.forEach(function (g) { S.genreById[g.id] = g; });

        S.todayKey = HaebomDaily.todayKST();
        S.dateKey = HaebomDaily.resolveDate(S.dateParam).key;

        bindChrome();
        applyStaticI18n();
        updateMeta();

        window.addEventListener("hashchange", route);
        window.addEventListener("popstate", route);
        route();
        HaebomCommunity.detect().then(footerStatus);

        // 대표작 교체 카운트다운
        setInterval(function () {
          var el = document.querySelector("[data-countdown]");
          if (!el) return;
          var ms = HaebomDaily.msUntilNextChange();
          var s = Math.max(0, Math.floor(ms / 1000));
          el.textContent = pad2(Math.floor(s / 3600)) + ":" + pad2(Math.floor((s % 3600) / 60)) + ":" + pad2(s % 60);
        }, 1000);

        // 황금빛 문 오프닝 — 같은 세션 재방문 시 자동 스킵(sessionStorage)
        startIntroAuto();
      });
    }).catch(function (err) {
      VIEW.innerHTML = '<div style="padding:48px 0;color:#f7f1e3"><h1 style="font-family:Georgia,serif">서재를 불러오지 못했습니다</h1>' +
        '<p style="color:#c2b9a2">' + esc(err && err.message) + '</p>' +
        '<p><a href="./">다시 시도</a></p></div>';
    });
  }

  /** site.json 의 brand_name · tagline 을 기본 언어(한국어) 사전에 심는다 → 한 줄 교체로 전체 UI 반영 */
  function seedBrand() {
    var d = I18n.dict(S.defaultLang);
    if (d && S.site) {
      if (S.site.brand_name) d["brand.name"] = S.site.brand_name;
      if (S.site.tagline) d["brand.tagline"] = S.site.tagline;
    }
  }

  function introOpts() {
    var ic = (S.site && S.site.intro) || {};
    return {
      brand: brandName(), tagline: brandTagline(),
      duration_ms: ic.duration_ms || 6500,
      door_open_deg: ic.door_open_deg || 82
    };
  }
  function startIntroAuto() {
    if (!window.HaebomIntro) return;
    window.HaebomIntro.autoPlay(introOpts());
  }

  function setMeta(attr, name, content) {
    var m = document.head.querySelector('meta[' + attr + '="' + name + '"]');
    if (m) m.setAttribute("content", content);
  }
  function updateMeta() {
    var n = S.catalog ? S.catalog.works.length : 55;
    var v = { brand: brandName(), tagline: brandTagline(), n: n };
    document.title = t("meta.title", v);
    setMeta("name", "description", t("meta.description", v));
    setMeta("property", "og:site_name", brandName());
    setMeta("property", "og:title", t("meta.og_title", v));
    setMeta("property", "og:description", t("meta.og_desc", v));
    document.documentElement.lang = S.lang;
  }

  function applyStaticI18n() {
    $all("[data-i18n]").forEach(function (el) { el.textContent = t(el.getAttribute("data-i18n")); });
    $all("[data-i18n-html]").forEach(function (el) {
      el.innerHTML = t(el.getAttribute("data-i18n-html"), { brand: esc(brandName()), tagline: esc(brandTagline()) });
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
    });
  }

  // ───────────────────────── routing ─────────────────────────
  function parseHash() {
    var h = location.hash.replace(/^#\/?/, "");
    var parts = h.split("/").filter(Boolean).map(function (p) { try { return decodeURIComponent(p); } catch (e) { return p; } });
    if (parts[0] === "g" && parts[1]) return { name: "home", genre: parts[1] };
    if (parts[0] === "read" && parts[1]) return { name: "reader", id: parts[1], chapter: parts[2] ? parseInt(parts[2], 10) || 0 : 0 };
    return { name: "home", genre: "all" };
  }

  function route() {
    if (!S.catalog) return;
    var r = parseHash();
    if (r.name === "reader") { renderReader(r.id, r.chapter); return; }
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

  // ───────────────────────── home ─────────────────────────
  function filteredWorks() {
    var w = S.catalog.works;
    if (S.genre !== "all") w = w.filter(function (x) { return x.genre === S.genre; });
    var q = S.query.trim().toLowerCase();
    if (q) {
      w = w.filter(function (x) {
        return (x.title + " " + x.title_ko + " " + x.author + " " + x.blurb + " " + (x.year || "")).toLowerCase().indexOf(q) >= 0;
      });
    }
    return w;
  }

  function heroHtml() {
    var c = S.catalog;
    var total = c.works.length;
    var funding = cfg("funding.note", (S.monet.funding && S.monet.funding.note) || "");
    var legal = cfg("funding.legal", (S.monet.funding && S.monet.funding.legal_disclaimer) || "");
    return '<section class="hero" aria-label="' + esc(t("hero.aria", null, "소개")) + '">' +
      '<p class="hero__eyebrow">PUBLIC DOMAIN ONLY · ' + total + ' WORKS · 7 GENRES</p>' +
      '<h1>' + esc(brandName()) + ' <em>· ' + esc(brandTagline()) + '</em></h1>' +
      '<p class="hero__lede">' + esc(t("hero.lede", { n: total })) + '</p>' +
      '<ul class="hero__chips">' +
        '<li><b>' + esc(t("hero.chip_short", null, "단편")) + '</b> · ' + esc(accessLabelFor("short")) + '</li>' +
        '<li><b>' + esc(t("hero.chip_long", null, "장편")) + '</b> · ' + esc(accessLabelFor("long")) + '</li>' +
        '<li>' + esc(funding) + '</li>' +
        '<li>' + esc(t("hero.chip_nosign", null, "가입 0건 · 결제 0원")) + '</li>' +
        '<li>' + esc(t("hero.chip_daily", null, "매일 자정(KST) 장르별 대표작 자동 교체")) + '</li>' +
      '</ul>' +
      '<p class="hero__legal">' + esc(legal) + '</p>' +
    '</section>';
  }

  function genresHtml() {
    var c = S.catalog;
    var counts = {};
    c.works.forEach(function (w) { counts[w.genre] = (counts[w.genre] || 0) + 1; });
    var cur = S.genre === "all" ? "all" : S.genre;
    var html = '<nav class="genres" id="genres" aria-label="' + esc(t("genre.tabs_aria", null, "장르 탭")) + '">';
    html += '<button type="button" class="genre-tab" data-genre="all" aria-pressed="' + (cur === "all") + '">' + esc(genreLabel("all")) + ' <span class="cnt">' + c.works.length + '</span></button>';
    c.genres.forEach(function (g) {
      html += '<button type="button" class="genre-tab" data-genre="' + esc(g.id) + '" aria-pressed="' + (cur === g.id) + '" title="' + esc(genreTagline(g.id)) + '">' +
        esc(genreLabel(g.id)) + ' <span class="cnt">' + (counts[g.id] || 0) + '</span></button>';
    });
    html += '</nav>';
    return html;
  }

  function editionLink(w, cls) {
    if (!w.edition) return "";
    return '<a class="' + cls + '" href="' + esc(w.edition.url) + '" target="_blank" rel="noopener sponsored">' +
      esc(t("feat.edition", { price: w.edition.price }, "해봄 소장용 완결판 {price} ↗")) + '</a>';
  }

  function countdownText() {
    var s = Math.max(0, Math.floor(HaebomDaily.msUntilNextChange() / 1000));
    return pad2(Math.floor(s / 3600)) + ":" + pad2(Math.floor((s % 3600) / 60)) + ":" + pad2(s % 60);
  }

  function featureHtml() {
    var gid = S.genre === "all" ? "fantasy" : S.genre;
    var pick = HaebomDaily.dailyFor(S.catalog.works, gid, S.dateKey);
    if (!pick) return "";
    var w = pick.work;
    var next = HaebomDaily.upcoming(S.catalog.works, gid, S.dateKey, 1)[0];
    var isPreview = S.dateKey !== S.todayKey;
    var fitCls = w.kind === "comic" ? " is-contain" : "";
    var wt = workTitle(w), ws = workSubTitle(w);
    var byline = esc(w.author) + " · " + esc(w.year) + " · " + (w.kind === "comic"
      ? esc(t("feat.comic_meta", { pages: w.pages }, "고전 만화 {pages}면"))
      : esc(accessLabel(w)));
    var blurb = workBlurb(w);
    var html = '<section class="feature" id="featured" data-featured-id="' + esc(w.id) + '" data-featured-genre="' + esc(gid) + '" data-featured-date="' + esc(S.dateKey) + '" aria-label="' + esc(t("feat.aria", null, "오늘의 대표작")) + '">' +
      '<a class="feature__cover' + fitCls + '" href="#/read/' + esc(w.id) + '" aria-label="' + esc(t("feat.read_aria", { title: wt }, wt + " 읽기")) + '">' +
        '<img src="' + esc(w.cover) + '" alt="' + esc(t("feat.cover_alt", { title: wt }, wt + " 표지")) + '" loading="eager"></a>' +
      '<div class="feature__body">' +
        '<div class="feature__kicker">' +
          '<span class="pill pill--gold">' + esc(t("feat.today", null, "오늘의 대표작")) + '</span>' +
          '<span class="pill pill--access pill--access-' + workFormat(w) + '" data-format="' + workFormat(w) + '">' + esc(accessBadge(w)) + '</span>' +
          '<span class="feature__genre">' + esc(genreLabel(gid)) + '</span>' +
          '<span class="feature__date">· ' + esc(S.dateKey) + ' (KST)' + (isPreview ? ' · ' + esc(t("feat.preview", null, "미리보기")) : '') + '</span>' +
        '</div>' +
        '<h2 class="feature__title">' + esc(wt) + '</h2>' +
        '<p class="feature__ko">' + esc(ws) + '</p>' +
        '<p class="feature__byline">' + byline + '</p>' +
        (blurb ? '<p class="feature__blurb">' + esc(blurb) + '</p>' : '') +
        '<div class="feature__actions">' +
          '<a class="btn btn--gold" href="#/read/' + esc(w.id) + '">' + esc(workFormat(w) === "long" ? t("feat.read_long", null, "1편 무료로 읽기 →") : t("feat.read_short", null, "지금 무료로 읽기 →")) + '</a>' +
          editionLink(w, "btn btn--ghost") +
        '</div>' +
        '<p class="feature__note">' + esc(t("feat.note", null, "매일 자정(KST) 자동 교체 · 다음 교체까지")) + ' <b data-countdown>' + countdownText() + '</b>' +
          (next ? ' · ' + esc(t("feat.next", null, "내일의 대표작")) + ': ' + esc(workTitle(next.work)) : '') + '</p>' +
      '</div>' +
    '</section>';
    return html;
  }

  function toolbarHtml(n) {
    return '<div class="toolbar">' +
      '<div class="search-box"><input id="search-input" type="search" inputmode="search" autocomplete="off" placeholder="' + esc(t("search.placeholder")) + '" aria-label="' + esc(t("search.aria", null, "작품 검색")) + '" value="' + esc(S.query) + '"></div>' +
      '<span class="result-count" id="result-count">' + resultCountText(n) + '</span>' +
    '</div>';
  }
  function resultCountText(n) {
    var html = S.genre === "all"
      ? t("search.count_all", { n: n }, "<b>{n}</b>편 · 전체")
      : t("search.count_genre", { n: n, genre: esc(genreLabel(S.genre)) }, "<b>{n}</b>편 · {genre} 장르");
    if (S.query.trim()) html += t("search.query", { q: esc(S.query.trim()) }, " · 검색어 “{q}”");
    return html;
  }

  function cardHtml(w) {
    var fmt = workFormat(w);
    var wt = workTitle(w), ws = workSubTitle(w);
    var tag = "";
    if (w.kind === "comic") tag = '<span class="card__tag">' + esc(t("card.pages", { n: w.pages }, w.pages + "면")) + '</span>';
    else if (w.edition) tag = '<span class="card__tag card__tag--buy">' + esc(t("card.edition", { price: w.edition.price }, "소장판 " + w.edition.price)) + '</span>';
    else tag = '<span class="card__tag">' + esc(t("card.chapters", { n: w.chapters }, w.chapters + "장 수록")) + '</span>';
    var fit = w.kind === "comic" ? " is-contain" : "";
    return '<article class="card" data-id="' + esc(w.id) + '" data-genre="' + esc(w.genre) + '" data-kind="' + esc(w.kind) + '" data-format="' + fmt + '">' +
      '<a class="card__cover' + fit + '" href="#/read/' + esc(w.id) + '" aria-label="' + esc(t("card.read_aria", { title: wt }, wt + " 읽기")) + '">' +
        '<img src="' + esc(w.cover) + '" alt="' + esc(t("card.cover_alt", { title: wt }, wt + " 표지")) + '" loading="lazy">' +
        '<span class="card__badge">' + esc(genreLabel(w.genre)) + '</span>' +
      '</a>' +
      '<div class="card__body">' +
        '<h3 class="card__title"><a href="#/read/' + esc(w.id) + '">' + esc(wt) + '</a></h3>' +
        '<p class="card__ko">' + esc(ws) + '</p>' +
        '<span class="card__format card__format--' + fmt + '">' + esc(accessBadge(w)) + '</span>' +
        '<p class="card__meta">' + esc(w.author) + ' · ' + esc(w.year) + '</p>' +
        '<div class="card__foot">' + tag + '<a class="card__read" href="#/read/' + esc(w.id) + '">' + esc(t("card.read", null, "읽기 →")) + '</a></div>' +
      '</div>' +
    '</article>';
  }

  function fillGrid(works) {
    var grid = document.getElementById("grid");
    if (!grid) return;
    if (!works.length) {
      grid.innerHTML = '<div class="empty-state">' + esc(t("search.empty", null, "조건에 맞는 작품이 없습니다. 검색어를 지우거나 다른 장르 탭을 눌러 보세요.")) + '</div>';
      return;
    }
    var html = "";
    for (var i = 0; i < works.length; i++) {
      html += cardHtml(works[i]);
      if (HaebomMonetization.shouldInsert("list_infeed", i + 1) && (i + 1) < works.length) {
        html += '<div data-ad-infeed="' + (i + 1) + '"></div>';
      }
    }
    grid.innerHTML = html;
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
      if (S.lang === S.defaultLang) st = p.status || (p.enabled ? t("about.prov_active") : t("about.prov_none"));
      else st = (p.enabled && p.approved) ? t("about.prov_active", null, "활성") : t("about.prov_none", null, "미가입");
      return '<span class="pill pill--ghost" style="margin:2px 4px 2px 0">' + esc(p.label) + ' · ' + esc(st) + '</span>';
    }).join("");
    return '<section class="about" id="notice" aria-label="' + esc(t("about.aria", null, "이용 안내와 운영 원칙")) + '">' +
      '<h2>' + esc(t("about.title", null, "이용 안내 · 운영 원칙")) + '</h2>' +
      '<div class="about__grid">' +
        '<div class="about__card">' +
          '<h3>' + esc(t("about.short_h", { label: accessLabelFor("short") }, "단편 · " + accessLabelFor("short"))) + '</h3>' +
          '<p>' + esc(accessNoteFor("short")) + '</p>' +
          '<h3 style="margin-top:10px">' + esc(t("about.long_h", { label: accessLabelFor("long") }, "장편 · " + accessLabelFor("long"))) + '</h3>' +
          '<p>' + esc(accessNoteFor("long")) + '</p>' +
          '<p class="about__legal">' + esc(legal) + '</p>' +
        '</div>' +
        '<div class="about__card">' +
          '<h3>' + esc(funding) + '</h3>' +
          '<p>' + esc(t("about.ad_p", null, "광고 슬롯은 승인 후 자동 활성화됩니다. 지금 거는 외부 광고는 0건이며, 자체하우스 배너만 표시합니다.")) + '</p>' +
          '<p class="about__honest">' + esc(t("ad.honest", null, "이 공간은 여러분의 짧디짧은 광고 시청으로만 유지됩니다. 감사합니다.")) + '</p>' +
          '<p>' + provHtml + '</p>' +
          '<div id="donation-mount"></div>' +
        '</div>' +
        '<div class="about__card">' +
          '<h3>' + esc(t("about.pd_h", null, "저작권료 0원 · 퍼블릭 도메인만")) + '</h3>' +
          '<p>' + esc(t("about.pd_p1")) + '</p>' +
          '<p class="about__legal">' + esc(t("about.pd_p2")) + '</p>' +
        '</div>' +
        '<div class="about__card">' +
          '<h3>' + esc(t("about.ed_h", null, "해봄 소장용 완결판 ($2.99~$3.99)")) + '</h3>' +
          '<p>' + esc(t("about.ed_p")) + '</p>' +
          '<p><a href="' + esc(HUB_URL) + '" target="_blank" rel="noopener">' + esc(t("about.ed_link", null, "해봄 클래식 허브(19종 LIVE) ↗")) + '</a></p>' +
          '<p class="about__legal">' + esc(t("about.translate_note")) + '</p>' +
        '</div>' +
      '</div>' +
    '</section>';
  }

  function hubHtml() {
    var rows = S.catalog.hub_titles || [];
    var html = '<section class="hub" id="hub" aria-label="' + esc(t("hub.aria", null, "해봄 소장용 완결판 LIVE 판매처")) + '">' +
      '<h2>' + esc(t("hub.title", null, "해봄 소장용 완결판 · LIVE 판매처")) + '</h2>' +
      '<p class="sub">' + esc(t("hub.sub")) + '</p>' +
      '<p class="hub__pub">' + esc(t("hub.publisher", null, "출판사: 해봄 (Haebom)")) + '</p>' +
      '<ul class="hub__list">';
    rows.forEach(function (h) {
      html += '<li class="hub__item">' +
        '<span style="min-width:0"><span class="hub__t">' + esc(h.t) + '</span><br><span class="hub__a">' + esc(h.a) + ' · ' + esc(h.lang) + '</span></span>' +
        '<a class="hub__link" href="' + esc(h.url) + '" target="_blank" rel="noopener sponsored">' + esc(h.store) + ' ' + esc(h.price) + ' ↗</a>' +
      '</li>';
    });
    html += '</ul></section>';
    return html;
  }

  function renderHome() {
    var cat = S.catalog;
    var works = filteredWorks();
    updateMeta();
    var td = document.getElementById("top-date");
    if (td) td.textContent = S.dateKey + " (KST)" + (S.dateKey !== S.todayKey ? " · " + t("feat.preview", null, "미리보기") : "");
    VIEW.innerHTML = heroHtml() + genresHtml() + featureHtml() + toolbarHtml(works.length) +
      '<section class="grid" id="grid" aria-label="' + esc(t("card.list_aria", null, "작품 목록")) + '"></section>' +
      '<div id="fundbox-mount"></div>' + aboutHtml() + hubHtml();

    fillGrid(works);
    mountDonationBox(document.getElementById("fundbox-mount"));
    HaebomMonetization.renderDonation(document.getElementById("donation-mount"));

    $all(".genre-tab").forEach(function (b) {
      b.addEventListener("click", function () { selectGenre(b.getAttribute("data-genre")); });
    });
    var si = document.getElementById("search-input");
    if (si) {
      si.addEventListener("input", function () {
        S.query = si.value;
        var w = filteredWorks();
        fillGrid(w);
        var rc = document.getElementById("result-count");
        if (rc) rc.innerHTML = resultCountText(w.length);
      });
    }
  }

  // ───────────────────────── reader ─────────────────────────
  function notFoundHtml(msg) {
    return '<div class="reader"><a class="reader__back" href="#/">' + esc(t("reader.back", null, "← 서재로")) + '</a>' +
      '<h1 class="reader__title">' + esc(t("reader.not_found_h", null, "작품을 찾을 수 없습니다")) + '</h1><p class="reader__byline">' + esc(msg || "") + '</p></div>';
  }

  function renderReader(id, chapter) {
    var w = S.byId[id];
    if (!w) { VIEW.innerHTML = notFoundHtml(id); window.scrollTo(0, 0); return; }
    document.title = workTitle(w) + " · " + brandName();
    VIEW.innerHTML = '<div class="reader"><p style="padding:40px 0;color:#c2b9a2">' + esc(t("reader.loading", null, "불러오는 중…")) + '</p></div>';
    window.scrollTo(0, 0);
    fetchJSON(w.reader).then(function (doc) {
      if (w.kind === "comic") renderComic(w, doc); else renderNovel(w, doc, chapter || 0);
    }).catch(function (err) {
      VIEW.innerHTML = notFoundHtml(t("reader.fetch_error", { msg: (err && err.message) || "" }, "본문을 불러오지 못했습니다: " + ((err && err.message) || "")));
    });
  }

  function editionRow(w) {
    if (w.edition) {
      var storeLinks = (w.edition.stores && w.edition.stores.length) ? w.edition.stores.map(function (st) {
        return '<a class="btn btn--ghost" href="' + esc(st.url) + '" target="_blank" rel="noopener sponsored">' +
          esc(t("reader.edition_store", { store: st.store, price: st.price }, "해봄 소장용 완결판 · " + st.store + " " + st.price + " ↗")) + '</a>';
      }).join("") : "";
      var one = '<a class="btn btn--ghost" href="' + esc(w.edition.url) + '" target="_blank" rel="noopener sponsored">' +
        esc(t("reader.edition_one", { price: w.edition.price }, "해봄 소장용 완결판 " + w.edition.price + " 소장하기 ↗")) + '</a>';
      return '<div class="reader__edition">' + (storeLinks || one) +
        (w.edition.hub ? '<a class="btn btn--link" href="' + esc(w.edition.hub) + '" target="_blank" rel="noopener">' + esc(t("reader.edition_hub", null, "해봄 허브에서 보기")) + '</a>' : '') +
      '</div>';
    }
    return '<div class="reader__edition"><a class="btn btn--link" href="' + esc(HUB_URL) + '" target="_blank" rel="noopener">' + esc(t("reader.edition_hub_link", null, "해봄 소장용 완결판 허브 보기 ↗")) + '</a></div>';
  }

  function renderNovel(w, doc, chapter) {
    var chs = doc.chapters || [];
    var idx = Math.max(0, Math.min(chs.length - 1, chapter));
    var c = chs[idx];
    var wt = workTitle(w), ws = workSubTitle(w);
    var tabs = chs.map(function (ch, i) {
      var tip = (workFormat(w) === "long" && i >= 1) ? ' title="' + esc(t("reader.chapter_tip", null, "장편 2편(2장~) — 부분 유료 예정(현재 열람 가능)")) + '"' : '';
      return '<button type="button" class="chapter-tab" role="tab" data-ch="' + i + '" aria-current="' + (i === idx ? "true" : "false") + '"' + tip + '>' +
        (i + 1) + '. ' + esc(ch.title) + '</button>';
    }).join("");

    var paras = (c.paras || []).map(function (p) { return '<p>' + esc(p) + '</p>'; }).join("");

    var nav = "";
    if (idx > 0) nav += '<button type="button" class="btn btn--link" data-nav="prev">' + esc(t("reader.prev", null, "← 이전 장")) + '</button>';
    if (idx < chs.length - 1) {
      nav += '<button type="button" class="btn btn--gold" data-nav="next">' + esc(t("reader.next", { title: chs[idx + 1].title }, "다음 장: " + chs[idx + 1].title + " →")) + '</button>';
    } else {
      nav += '<a class="btn btn--gold" href="' + esc(w.source.url) + '" target="_blank" rel="noopener">' + esc(t("reader.gutenberg_continue", null, "전문은 Project Gutenberg에서 계속 읽기 ↗")) + '</a>';
    }

    VIEW.innerHTML = '<div class="reader" data-testid="reader" data-kind="novel" data-work-id="' + esc(w.id) + '">' +
      '<a class="reader__back" href="#/">' + esc(t("reader.back", null, "← 서재로")) + '</a>' +
      '<header class="reader__head">' +
        '<p class="reader__kicker">' + esc(t("reader.kicker", { genre: genreLabel(w.genre), n: idx + 1, total: chs.length }, genreLabel(w.genre) + " · CHAPTER " + (idx + 1) + " / " + chs.length)) + '</p>' +
        '<h1 class="reader__title">' + esc(wt) + '</h1>' +
        '<p class="reader__sub">' + esc(ws) + '</p>' +
        '<p class="reader__byline">' + esc(t("reader.byline_gutenberg", { author: w.author, year: w.year, src: w.source.name, id: w.source.id }, w.author + " · " + w.year + " · " + w.source.name + " #" + w.source.id + " 정본 발췌(퍼블릭 도메인)")) + '</p>' +
        '<p class="reader__src">' + esc(workFormat(w) === "long" ? t("access.long.reader_src", null, "장편 1편(1장) 무료 · 2편(2장~) 부분 유료 예정(현재 열람 가능)") : t("access.short.reader_src", null, "단편 상시 무료 전체 공개")) +
          ' · ' + esc(t("reader.src_prefix", null, "원문 전문: ")) + '<a href="' + esc(w.source.url) + '" target="_blank" rel="noopener">' + esc(t("reader.gutenberg_link", null, "Project Gutenberg 공식 페이지 ↗")) + '</a></p>' +
        editionRow(w) +
      '</header>' +
      '<div class="chapters" role="tablist" aria-label="' + esc(t("reader.chapter_tabs_aria", null, "장 선택")) + '">' + tabs + '</div>' +
      paidNoticeHtml(w, idx) +
      '<article class="reader__text" data-testid="reader-text">' +
        '<h2 class="chapter-title">' + esc(c.title) + '</h2>' + paras +
        (c.truncated ? '<p class="reader__note">' + esc(t("reader.truncated", null, "이 장은 발췌입니다 — 나머지 본문은 Project Gutenberg 원문에서 이어서 읽을 수 있습니다.")) + '</p>' : '') +
      '</article>' +
      '<div id="chapter-ad-mount"></div>' +
      '<nav class="reader__nav" aria-label="' + esc(t("reader.nav_aria", null, "장 이동")) + '">' + nav + '</nav>' +
      '<div id="community-mount"></div>' +
      '<div id="fundbox-mount"></div>' +
      '<p class="reader__note" style="margin-top:18px">' + esc(t("reader.footnote", { id: w.source.id }, "원문 출처: Project Gutenberg #" + w.source.id + " (퍼블릭 도메인). 발췌 본문은 정본 표기를 그대로 옮겼습니다. · 커뮤니티 의견은 자동 감시(욕설·비방·스팸)를 거칩니다.")) + '</p>' +
    '</div>';

    var mount = document.getElementById("chapter-ad-mount");
    if (mount) mount.parentNode.replaceChild(HaebomMonetization.createSlot({ placement: "novel_chapter", index: idx + 1, work: w }), mount);

    $all(".chapter-tab").forEach(function (b) {
      b.addEventListener("click", function () { location.hash = "#/read/" + w.id + "/" + b.getAttribute("data-ch"); });
    });
    $all("[data-nav]").forEach(function (b) {
      b.addEventListener("click", function () {
        var nv = b.getAttribute("data-nav") === "next" ? idx + 1 : idx - 1;
        location.hash = "#/read/" + w.id + "/" + Math.max(0, Math.min(chs.length - 1, nv));
      });
    });

    HaebomCommunity.mount(document.getElementById("community-mount"), { workId: w.id, workTitle: wt });
    mountDonationBox(document.getElementById("fundbox-mount"));
  }

  function renderComic(w, doc) {
    var pages = doc.pages || [];
    var every = HaebomMonetization.placements().comic_pages_every;
    var wt = workTitle(w), ws = workSubTitle(w);
    var html = "";
    for (var i = 0; i < pages.length; i++) {
      var p = pages[i], n = i + 1;
      html += '<figure class="comic-page" data-page="' + n + '">' +
        '<img src="' + esc(p.thumb) + '" width="' + esc(p.w) + '" height="' + esc(p.h) + '" alt="' + esc(t("reader.comic_page_alt", { title: wt, n: n }, wt + " " + n + "면")) + '" loading="lazy" referrerpolicy="no-referrer">' +
        '<figcaption><span class="comic-page__n">' + esc(String(n).padStart(2, "0")) + ' / ' + pages.length + ' · ' + esc(p.file) + '</span>' +
        '<a href="' + esc(p.page) + '" target="_blank" rel="noopener">' + esc(t("reader.comic_original", null, "Wikimedia Commons 원본 문서 ↗")) + '</a></figcaption>' +
      '</figure>';
      if (n % every === 0 && n < pages.length) {
        html += '<div data-comic-ad="' + n + '"></div>';
      }
    }

    VIEW.innerHTML = '<div class="reader" data-testid="reader" data-kind="comic" data-work-id="' + esc(w.id) + '">' +
      '<a class="reader__back" href="#/">' + esc(t("reader.back", null, "← 서재로")) + '</a>' +
      '<header class="reader__head">' +
        '<p class="reader__kicker">' + esc(genreLabel(w.genre)) + ' · ' + esc(t("reader.comic_pages", { n: pages.length }, pages.length + "면")) + '</p>' +
        '<h1 class="reader__title">' + esc(wt) + '</h1>' +
        '<p class="reader__sub">' + esc(ws) + '</p>' +
        '<p class="reader__byline">' + esc(w.author) + ' · ' + esc(w.year) + ' · ' + esc(doc.credit || t("reader.comic_credit", null, "Public domain · Wikimedia Commons")) + '</p>' +
        '<p class="reader__src">' + esc(t("reader.comic_source", null, "공개 문서: ")) + '<a href="' + esc(doc.source.url) + '" target="_blank" rel="noopener">Wikimedia Commons ↗</a></p>' +
        editionRow(w) +
      '</header>' +
      ((S.lang === S.defaultLang && doc.note) ? '<p class="comic-meta">' + esc(doc.note) + '</p>' : '') +
      '<div class="comic-pages" data-testid="comic-pages">' + html + '</div>' +
      '<div id="community-mount"></div>' +
      '<div id="fundbox-mount"></div>' +
    '</div>';

    $all("[data-comic-ad]").forEach(function (ph) {
      var idx = parseInt(ph.getAttribute("data-comic-ad"), 10);
      ph.parentNode.replaceChild(HaebomMonetization.createSlot({ placement: "comic_page", index: idx, work: w }), ph);
    });

    HaebomCommunity.mount(document.getElementById("community-mount"), { workId: w.id, workTitle: wt });
    mountDonationBox(document.getElementById("fundbox-mount"));
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  // 테스트·디버그용 읽기 전용 훅
  window.__haebom = {
    state: S,
    selectGenre: selectGenre,
    route: route,
    filteredWorks: filteredWorks,
    setLanguage: setLanguage
  };
})();
