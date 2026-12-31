/* 해봄 명작 만화·소설방 v1 — app.js
 * 단일 페이지 정적 앱: #/ (장르 탭·오늘의 대표작·검색·그리드) · #/g/<genre> · #/read/<id>/<ch>
 * 전역 모듈: HaebomDaily (매일 대표작) · HaebomMonetization (광고·후원 슬롯) · HaebomCommunity (하트·서평·감시)
 */
(function () {
  "use strict";

  var S = {
    catalog: null, monet: null, comm: null,
    dateKey: "", dateParam: null, todayKey: "",
    genre: "all", query: "",
    byId: {}, genreById: {},
    lastRoute: ""
  };
  var VIEW = document.getElementById("view");
  var HUB_URL = "https://wewinjps.github.io/haebom-books/";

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
  function genreLabel(id) {
    var g = S.genreById[id];
    return g ? g.label : id;
  }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function fmtKRW(n) { return Number(n || 0).toLocaleString("ko-KR"); }
  function pad2(n) { return (n < 10 ? "0" : "") + n; }

  // ── 접근 정책: 단편 = 상시 무료 전체 공개 / 장편 = 1편(1장) 무료 · 2편(2장~) 부분 유료 예정(기부 연계)
  function workFormat(w) { return w && w.format === "long" ? "long" : "short"; }
  function accessCfg(fmt) {
    var a = (S.monet && S.monet.access) || {};
    return a[fmt === "long" ? "long" : "short"] || {};
  }
  function accessLabel(w) {
    var a = accessCfg(workFormat(w));
    return a.label || (workFormat(w) === "long"
      ? "1편(1장) 무료 · 2편(2장~) 부분 유료 예정(기부 연계)" : "상시 무료 전체 공개");
  }
  function accessBadge(w) {
    var a = accessCfg(workFormat(w));
    return a.badge || (workFormat(w) === "long" ? "장편 1편 무료·2편~ 기부유료" : "단편 무료");
  }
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
      ? (a.paid_notice_enabled || "장편 2편부터는 소액 기부 유료 전환 예정 — 결제 개통 전이라 지금도 열람할 수 있습니다 (미리보기 안내)")
      : (a.paid_notice || "장편 2편부터는 차후 소액 기부 유료 전환 예정 — ㈜선행 설립·법무 확인 후 개통 (현재 열람 가능 / 미리보기 안내)");
    return '<aside class="paid-notice" data-testid="paid-notice" data-format="long" data-chapter="' + (idx + 1) + '" role="note">' +
      '<b>유료 전환 예정 안내</b> · ' + esc(msg) + '</aside>';
  }

  // ───────────────────────── boot ─────────────────────────
  function boot() {
    var qs = new URLSearchParams(location.search);
    S.dateParam = qs.get("date");

    Promise.all([
      fetchJSON("config/monetization.json"),
      fetchJSON("config/community.json"),
      fetchJSON("data/catalog.json")
    ]).then(function (arr) {
      S.monet = arr[0]; S.comm = arr[1]; S.catalog = arr[2];
      HaebomMonetization.configure(S.monet);
      HaebomCommunity.init(S.comm);

      S.catalog.works.forEach(function (w) { S.byId[w.id] = w; });
      S.catalog.genres.forEach(function (g) { S.genreById[g.id] = g; });

      S.todayKey = HaebomDaily.todayKST();
      S.dateKey = HaebomDaily.resolveDate(S.dateParam).key;
      var td = document.getElementById("top-date");
      if (td) td.textContent = S.dateKey + " (KST)" + (S.dateKey !== S.todayKey ? " · 미리보기" : "");

      // 커뮤니티 백엔드 상태(공유 서버 응답 여부)를 정직하게 푸터에 표시
      HaebomCommunity.detect().then(function (mode) {
        var st = HaebomCommunity.status();
        var fs = document.getElementById("footer-status");
        if (fs) fs.textContent = "커뮤니티 백엔드: " + (mode === "shared" ? "공유 서버 연결됨 (donjul-api)" : "공유 서버 연동 준비됨 (미배포/점검) — 이 기기 체험 모드로 동작") + " · site_id=" + (S.comm.site_id || "haebom-library");
      });

      window.addEventListener("hashchange", route);
      window.addEventListener("popstate", route);
      route();

      // 대표작 교체 카운트다운
      setInterval(function () {
        var el = document.querySelector("[data-countdown]");
        if (!el) return;
        var ms = HaebomDaily.msUntilNextChange();
        var s = Math.max(0, Math.floor(ms / 1000));
        el.textContent = pad2(Math.floor(s / 3600)) + ":" + pad2(Math.floor((s % 3600) / 60)) + ":" + pad2(s % 60);
      }, 1000);
    }).catch(function (err) {
      VIEW.innerHTML = '<div style="padding:48px 0;color:#f7f1e3"><h1 style="font-family:Georgia,serif">서재를 불러오지 못했습니다</h1>' +
        '<p style="color:#c2b9a2">' + esc(err && err.message) + '</p>' +
        '<p><a href="./">다시 시도</a></p></div>';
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
    var aShort = accessCfg("short"), aLong = accessCfg("long");
    var funding = (S.monet.funding && S.monet.funding.note) || "";
    var legal = (S.monet.funding && S.monet.funding.legal_disclaimer) || "";
    return '<section class="hero" aria-label="소개">' +
      '<p class="hero__eyebrow">HAEBOM CLASSIC LIBRARY · PUBLIC DOMAIN ONLY · ' + total + ' WORKS · 7 GENRES</p>' +
      '<h1>해봄 <em>명작 만화·소설방</em></h1>' +
      '<p class="hero__lede">저작권료 0원, 퍼블릭 도메인 명작만 모았습니다. 판타지·추리·SF·고딕·모험·고전문학·고전 만화 ' + total + '편을 읽고, 하트와 한 줄 서평을 남기세요.</p>' +
      '<ul class="hero__chips">' +
        '<li><b>단편</b> · ' + esc(aShort.label || "상시 무료 전체 공개") + '</li>' +
        '<li><b>장편</b> · ' + esc(aLong.label || "1편(1장) 무료 · 2편(2장~) 부분 유료 예정(기부 연계)") + '</li>' +
        '<li>' + esc(funding) + '</li>' +
        '<li>가입 0건 · 결제 0원</li>' +
        '<li>매일 자정(KST) 장르별 대표작 자동 교체</li>' +
      '</ul>' +
      '<p class="hero__legal">' + esc(legal) + '</p>' +
    '</section>';
  }

  function genresHtml() {
    var c = S.catalog;
    var counts = {};
    c.works.forEach(function (w) { counts[w.genre] = (counts[w.genre] || 0) + 1; });
    var cur = S.genre === "all" ? "all" : S.genre;
    var html = '<nav class="genres" id="genres" aria-label="장르 탭">';
    html += '<button type="button" class="genre-tab" data-genre="all" aria-pressed="' + (cur === "all") + '">전체 <span class="cnt">' + c.works.length + '</span></button>';
    c.genres.forEach(function (g) {
      html += '<button type="button" class="genre-tab" data-genre="' + esc(g.id) + '" aria-pressed="' + (cur === g.id) + '" title="' + esc(g.tagline) + '">' +
        esc(g.label) + ' <span class="cnt">' + (counts[g.id] || 0) + '</span></button>';
    });
    html += '</nav>';
    return html;
  }

  function editionLink(w, cls) {
    if (!w.edition) return "";
    return '<a class="' + cls + '" href="' + esc(w.edition.url) + '" target="_blank" rel="noopener sponsored">' +
      '해봄 소장용 완결판 ' + esc(w.edition.price) + ' ↗</a>';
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
    var g = S.genreById[gid] || { label: gid };
    var next = HaebomDaily.upcoming(S.catalog.works, gid, S.dateKey, 1)[0];
    var isPreview = S.dateKey !== S.todayKey;
    var fitCls = w.kind === "comic" ? " is-contain" : "";
    var html = '<section class="feature" id="featured" data-featured-id="' + esc(w.id) + '" data-featured-genre="' + esc(gid) + '" data-featured-date="' + esc(S.dateKey) + '" aria-label="오늘의 대표작">' +
      '<a class="feature__cover' + fitCls + '" href="#/read/' + esc(w.id) + '" aria-label="' + esc(w.title) + ' 읽기">' +
        '<img src="' + esc(w.cover) + '" alt="' + esc(w.title) + ' 표지" loading="eager"></a>' +
      '<div class="feature__body">' +
        '<div class="feature__kicker">' +
          '<span class="pill pill--gold">오늘의 대표작</span>' +
          '<span class="pill pill--access pill--access-' + workFormat(w) + '" data-format="' + workFormat(w) + '">' + esc(accessBadge(w)) + '</span>' +
          '<span class="feature__genre">' + esc(g.label) + '</span>' +
          '<span class="feature__date">· ' + esc(S.dateKey) + ' (KST)' + (isPreview ? ' · 미리보기' : '') + '</span>' +
        '</div>' +
        '<h2 class="feature__title">' + esc(w.title) + '</h2>' +
        '<p class="feature__ko">' + esc(w.title_ko) + '</p>' +
        '<p class="feature__byline">' + esc(w.author) + ' · ' + esc(w.year) + ' · ' + (w.kind === "comic" ? "고전 만화 " + w.pages + "면" : esc(accessLabel(w))) + '</p>' +
        '<p class="feature__blurb">' + esc(w.blurb) + '</p>' +
        '<div class="feature__actions">' +
          '<a class="btn btn--gold" href="#/read/' + esc(w.id) + '">' + (workFormat(w) === "long" ? '1편 무료로 읽기 →' : '지금 무료로 읽기 →') + '</a>' +
          editionLink(w, "btn btn--ghost") +
        '</div>' +
        '<p class="feature__note">매일 자정(KST) 자동 교체 · 다음 교체까지 <b data-countdown>' + countdownText() + '</b>' +
          (next ? ' · 내일의 대표작: ' + esc(next.work.title_ko || next.work.title) : '') + '</p>' +
      '</div>' +
    '</section>';
    return html;
  }

  function toolbarHtml(n) {
    return '<div class="toolbar">' +
      '<div class="search-box"><input id="search-input" type="search" inputmode="search" autocomplete="off" placeholder="제목 · 작가 · 키워드 검색 (예: sherlock, 셜록, 드라큘라)" aria-label="작품 검색" value="' + esc(S.query) + '"></div>' +
      '<span class="result-count" id="result-count">' + resultCountText(n) + '</span>' +
    '</div>';
  }
  function resultCountText(n) {
    var g = S.genre === "all" ? "전체" : genreLabel(S.genre) + " 장르";
    return '<b>' + n + '</b>편 · ' + esc(g) + (S.query.trim() ? ' · 검색어 “' + esc(S.query.trim()) + '”' : '');
  }

  function cardHtml(w) {
    var fmt = workFormat(w);
    var tag = "";
    if (w.kind === "comic") tag = '<span class="card__tag">' + w.pages + '면</span>';
    else if (w.edition) tag = '<span class="card__tag card__tag--buy">소장판 ' + esc(w.edition.price) + '</span>';
    else tag = '<span class="card__tag">' + w.chapters + '장 수록</span>';
    var fit = w.kind === "comic" ? " is-contain" : "";
    return '<article class="card" data-id="' + esc(w.id) + '" data-genre="' + esc(w.genre) + '" data-kind="' + esc(w.kind) + '" data-format="' + fmt + '">' +
      '<a class="card__cover' + fit + '" href="#/read/' + esc(w.id) + '" aria-label="' + esc(w.title) + ' 읽기">' +
        '<img src="' + esc(w.cover) + '" alt="' + esc(w.title) + ' 표지" loading="lazy">' +
        '<span class="card__badge">' + esc(genreLabel(w.genre)) + '</span>' +
      '</a>' +
      '<div class="card__body">' +
        '<h3 class="card__title"><a href="#/read/' + esc(w.id) + '">' + esc(w.title) + '</a></h3>' +
        '<p class="card__ko">' + esc(w.title_ko) + '</p>' +
        '<span class="card__format card__format--' + fmt + '">' + esc(accessBadge(w)) + '</span>' +
        '<p class="card__meta">' + esc(w.author) + ' · ' + esc(w.year) + '</p>' +
        '<div class="card__foot">' + tag + '<a class="card__read" href="#/read/' + esc(w.id) + '">읽기 →</a></div>' +
      '</div>' +
    '</article>';
  }

  function fillGrid(works) {
    var grid = document.getElementById("grid");
    if (!grid) return;
    if (!works.length) {
      grid.innerHTML = '<div class="empty-state">조건에 맞는 작품이 없습니다. 검색어를 지우거나 다른 장르 탭을 눌러 보세요.</div>';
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
    // 인피드 광고 슬롯 삽입 (공용 모듈)
    $all("[data-ad-infeed]", grid).forEach(function (ph) {
      var idx = parseInt(ph.getAttribute("data-ad-infeed"), 10);
      var slot = HaebomMonetization.createSlot({ placement: "list_infeed", index: idx });
      ph.parentNode.replaceChild(slot, ph);
    });
  }

  function aboutHtml() {
    var m = S.monet;
    var aShort = accessCfg("short"), aLong = accessCfg("long");
    var funding = (m.funding && m.funding.note) || "";
    var legal = (m.funding && m.funding.legal_disclaimer) || "";
    var ps = HaebomMonetization.providerSummary();
    var provHtml = ps.providers.map(function (p) {
      return '<span class="pill pill--ghost" style="margin:2px 4px 2px 0">' + esc(p.label) + ' · ' + esc(p.status || (p.enabled ? "활성" : "미가입")) + '</span>';
    }).join("");
    return '<section class="about" id="notice" aria-label="이용 안내와 운영 원칙">' +
      '<h2>이용 안내 · 운영 원칙</h2>' +
      '<div class="about__grid">' +
        '<div class="about__card">' +
          '<h3>단편 · ' + esc(aShort.label || "상시 무료 전체 공개") + '</h3>' +
          '<p>' + esc(aShort.note || "") + '</p>' +
          '<h3 style="margin-top:10px">장편 · ' + esc(aLong.label || "1편(1장) 무료 · 2편(2장~) 부분 유료 예정(기부 연계)") + '</h3>' +
          '<p>' + esc(aLong.note || "") + '</p>' +
          '<p class="about__legal">' + esc(legal) + '</p>' +
        '</div>' +
        '<div class="about__card">' +
          '<h3>' + esc(funding) + '</h3>' +
          '<p>광고 슬롯은 승인 후 자동 활성화됩니다. 지금 거는 외부 광고는 0건이며, 해봄 자체하우스 배너만 표시합니다.</p>' +
          '<p>' + provHtml + '</p>' +
          '<div id="donation-mount"></div>' +
        '</div>' +
        '<div class="about__card">' +
          '<h3>저작권료 0원 · 퍼블릭 도메인만</h3>' +
          '<p>소설 원문은 Project Gutenberg 공개 정본(퍼블릭 도메인), 고전 만화는 1930년 이전 미국 발행 퍼블릭 도메인 작품의 Wikimedia Commons 공식 썸네일 링크입니다. 원본 이미지를 복제 저장하지 않습니다.</p>' +
          '<p class="about__legal">유아용 그림동화·아기용 그림책은 수록하지 않았습니다. 청소년·성인 독자를 위한 명작만 담았습니다.</p>' +
        '</div>' +
        '<div class="about__card">' +
          '<h3>해봄 소장용 완결판 ($2.99~$3.99)</h3>' +
          '<p>해봄이 새로 편집·해설한 PDF 완역판은 아래 LIVE 판매처에서 바로 소장할 수 있습니다. 무료 발췌 너머의 전체 본문과 해설이 담겨 있습니다.</p>' +
          '<p><a href="' + HUB_URL + '" target="_blank" rel="noopener">해봄 클래식 허브(19종 LIVE) ↗</a></p>' +
        '</div>' +
      '</div>' +
    '</section>';
  }

  function hubHtml() {
    var rows = S.catalog.hub_titles || [];
    var html = '<section class="hub" id="hub" aria-label="해봄 소장용 완결판 LIVE 판매처">' +
      '<h2>해봄 소장용 완결판 · LIVE 판매처</h2>' +
      '<p class="sub">해봄이 직접 편집·해설한 완역 PDF. 가격은 판매처 기준이며, 아래 버튼은 실제 LIVE 구매 링크입니다.</p>' +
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
    document.title = "해봄 명작 만화·소설방 — 무료 퍼블릭 도메인 클래식 " + cat.works.length + "편";
    VIEW.innerHTML = heroHtml() + genresHtml() + featureHtml() + toolbarHtml(works.length) +
      '<section class="grid" id="grid" aria-label="작품 목록"></section>' +
      '<div id="fundbox-mount"></div>' + aboutHtml() + hubHtml();

    fillGrid(works);
    mountDonationBox(document.getElementById("fundbox-mount"));
    HaebomMonetization.renderDonation(document.getElementById("donation-mount"));

    // 이벤트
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
    return '<div class="reader"><a class="reader__back" href="#/">← 서재로</a>' +
      '<h1 class="reader__title">작품을 찾을 수 없습니다</h1><p class="reader__byline">' + esc(msg || "") + '</p></div>';
  }

  function renderReader(id, chapter) {
    var w = S.byId[id];
    if (!w) { VIEW.innerHTML = notFoundHtml(id); window.scrollTo(0, 0); return; }
    document.title = w.title + " · 해봄 명작 만화·소설방";
    VIEW.innerHTML = '<div class="reader"><p style="padding:40px 0;color:#c2b9a2">불러오는 중…</p></div>';
    window.scrollTo(0, 0);
    fetchJSON(w.reader).then(function (doc) {
      if (w.kind === "comic") renderComic(w, doc); else renderNovel(w, doc, chapter || 0);
    }).catch(function (err) {
      VIEW.innerHTML = notFoundHtml("본문을 불러오지 못했습니다: " + (err && err.message));
    });
  }

  function editionRow(w) {
    if (w.edition) {
      var storeLinks = (w.edition.stores && w.edition.stores.length) ? w.edition.stores.map(function (st) {
        return '<a class="btn btn--ghost" href="' + esc(st.url) + '" target="_blank" rel="noopener sponsored">해봄 소장용 완결판 · ' + esc(st.store) + ' ' + esc(st.price) + ' ↗</a>';
      }).join('') : '';
      return '<div class="reader__edition">' +
        (storeLinks || ('<a class="btn btn--ghost" href="' + esc(w.edition.url) + '" target="_blank" rel="noopener sponsored">해봄 소장용 완결판 ' + esc(w.edition.price) + ' 소장하기 ↗</a>')) +
        (w.edition.hub ? '<a class="btn btn--link" href="' + esc(w.edition.hub) + '" target="_blank" rel="noopener">해봄 허브에서 보기</a>' : '') +
      '</div>';
    }
    return '<div class="reader__edition"><a class="btn btn--link" href="' + HUB_URL + '" target="_blank" rel="noopener">해봄 소장용 완결판 허브 보기 ↗</a></div>';
  }

  function renderNovel(w, doc, chapter) {
    var chs = doc.chapters || [];
    var idx = Math.max(0, Math.min(chs.length - 1, chapter));
    var c = chs[idx];
    var tabs = chs.map(function (ch, i) {
      var tip = (workFormat(w) === "long" && i >= 1) ? ' title="장편 2편(2장~) — 부분 유료 예정(현재 열람 가능)"' : '';
      return '<button type="button" class="chapter-tab" role="tab" data-ch="' + i + '" aria-current="' + (i === idx ? "true" : "false") + '"' + tip + '>' +
        (i + 1) + '. ' + esc(ch.title) + '</button>';
    }).join("");

    var paras = (c.paras || []).map(function (p) { return '<p>' + esc(p) + '</p>'; }).join("");

    var nav = "";
    if (idx > 0) nav += '<button type="button" class="btn btn--link" data-nav="prev">← 이전 장</button>';
    if (idx < chs.length - 1) {
      nav += '<button type="button" class="btn btn--gold" data-nav="next">다음 장: ' + esc(chs[idx + 1].title) + ' →</button>';
    } else {
      nav += '<a class="btn btn--gold" href="' + esc(w.source.url) + '" target="_blank" rel="noopener">전문은 Project Gutenberg에서 계속 읽기 ↗</a>';
    }

    VIEW.innerHTML = '<div class="reader" data-testid="reader" data-kind="novel" data-work-id="' + esc(w.id) + '">' +
      '<a class="reader__back" href="#/">← 서재로</a>' +
      '<header class="reader__head">' +
        '<p class="reader__kicker">' + esc(genreLabel(w.genre)) + ' · CHAPTER ' + (idx + 1) + ' / ' + chs.length + '</p>' +
        '<h1 class="reader__title">' + esc(w.title) + '</h1>' +
        '<p class="reader__sub">' + esc(w.title_ko) + '</p>' +
        '<p class="reader__byline">' + esc(w.author) + ' · ' + esc(w.year) + ' · ' + esc(w.source.name) + ' #' + esc(w.source.id) + ' 정본 발췌(퍼블릭 도메인)</p>' +
        '<p class="reader__src">' + esc(workFormat(w) === "long" ? "장편 1편(1장) 무료 · 2편(2장~) 부분 유료 예정(현재 열람 가능)" : "단편 상시 무료 전체 공개") + ' · 원문 전문: <a href="' + esc(w.source.url) + '" target="_blank" rel="noopener">Project Gutenberg 공식 페이지 ↗</a></p>' +
        editionRow(w) +
      '</header>' +
      '<div class="chapters" role="tablist" aria-label="장 선택">' + tabs + '</div>' +
      paidNoticeHtml(w, idx) +
      '<article class="reader__text" data-testid="reader-text">' +
        '<h2 class="chapter-title">' + esc(c.title) + '</h2>' + paras +
        (c.truncated ? '<p class="reader__note">이 장은 발췌입니다 — 나머지 본문은 Project Gutenberg 원문에서 이어서 읽을 수 있습니다.</p>' : '') +
      '</article>' +
      '<div id="chapter-ad-mount"></div>' +
      '<nav class="reader__nav" aria-label="장 이동">' + nav + '</nav>' +
      '<div id="community-mount"></div>' +
      '<div id="fundbox-mount"></div>' +
      '<p class="reader__note" style="margin-top:18px">원문 출처: Project Gutenberg #' + esc(w.source.id) + ' (퍼블릭 도메인). 발췌 본문은 정본 표기를 그대로 옮겼습니다. · 커뮤니티 의견은 자동 감시(욕설·비방·스팸)를 거칩니다.</p>' +
    '</div>';

    // 광고 슬롯(챕터 전환마다) — 공용 모듈
    var mount = document.getElementById("chapter-ad-mount");
    if (mount) mount.parentNode.replaceChild(HaebomMonetization.createSlot({ placement: "novel_chapter", index: idx + 1, work: w }), mount);

    // 장 이동
    $all(".chapter-tab").forEach(function (b) {
      b.addEventListener("click", function () { location.hash = "#/read/" + w.id + "/" + b.getAttribute("data-ch"); });
    });
    $all("[data-nav]").forEach(function (b) {
      b.addEventListener("click", function () {
        var nv = b.getAttribute("data-nav") === "next" ? idx + 1 : idx - 1;
        location.hash = "#/read/" + w.id + "/" + Math.max(0, Math.min(chs.length - 1, nv));
      });
    });

    HaebomCommunity.mount(document.getElementById("community-mount"), { workId: w.id, workTitle: w.title });
    mountDonationBox(document.getElementById("fundbox-mount"));
  }

  function renderComic(w, doc) {
    var pages = doc.pages || [];
    var every = HaebomMonetization.placements().comic_pages_every;
    var html = "";
    for (var i = 0; i < pages.length; i++) {
      var p = pages[i], n = i + 1;
      html += '<figure class="comic-page" data-page="' + n + '">' +
        '<img src="' + esc(p.thumb) + '" width="' + esc(p.w) + '" height="' + esc(p.h) + '" alt="' + esc(w.title) + ' ' + n + '면" loading="lazy" referrerpolicy="no-referrer">' +
        '<figcaption><span class="comic-page__n">' + esc(String(n).padStart(2, "0")) + ' / ' + pages.length + ' · ' + esc(p.file) + '</span>' +
        '<a href="' + esc(p.page) + '" target="_blank" rel="noopener">Wikimedia Commons 원본 문서 ↗</a></figcaption>' +
      '</figure>';
      if (n % every === 0 && n < pages.length) {
        html += '<div data-comic-ad="' + n + '"></div>';
      }
    }

    VIEW.innerHTML = '<div class="reader" data-testid="reader" data-kind="comic" data-work-id="' + esc(w.id) + '">' +
      '<a class="reader__back" href="#/">← 서재로</a>' +
      '<header class="reader__head">' +
        '<p class="reader__kicker">' + esc(genreLabel(w.genre)) + ' · ' + pages.length + '면</p>' +
        '<h1 class="reader__title">' + esc(w.title) + '</h1>' +
        '<p class="reader__sub">' + esc(w.title_ko) + '</p>' +
        '<p class="reader__byline">' + esc(w.author) + ' · ' + esc(w.year) + ' · ' + esc(doc.credit || "Public domain · Wikimedia Commons") + '</p>' +
        '<p class="reader__src">공개 문서: <a href="' + esc(doc.source.url) + '" target="_blank" rel="noopener">Wikimedia Commons ↗</a></p>' +
        editionRow(w) +
      '</header>' +
      '<p class="comic-meta">' + esc(doc.note || "") + '</p>' +
      '<div class="comic-pages" data-testid="comic-pages">' + html + '</div>' +
      '<div id="community-mount"></div>' +
      '<div id="fundbox-mount"></div>' +
    '</div>';

    $all("[data-comic-ad]").forEach(function (ph) {
      var idx = parseInt(ph.getAttribute("data-comic-ad"), 10);
      ph.parentNode.replaceChild(HaebomMonetization.createSlot({ placement: "comic_page", index: idx, work: w }), ph);
    });

    HaebomCommunity.mount(document.getElementById("community-mount"), { workId: w.id, workTitle: w.title });
    mountDonationBox(document.getElementById("fundbox-mount"));
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  // 테스트·디버그용 읽기 전용 훅
  window.__haebom = {
    state: S,
    selectGenre: selectGenre,
    route: route,
    filteredWorks: filteredWorks
  };
})();
