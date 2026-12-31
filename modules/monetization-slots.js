/*!
 * 해봄 공용 모듈 · monetization-slots.js  (v1.0 · 2026-12-31)
 * ─────────────────────────────────────────────────────────────
 * config/monetization.json 한 곳만 고치면 전 사이트(전 작품)에 광고·제휴·후원 슬롯이
 * 한 번에 켜지는 공용 엔진. (PICLE 1차 수익 인프라 DB monetization_db.json 과 연결)
 *
 *   HaebomMonetization.configure(cfg)                   ← config/monetization.json 객체
 *   HaebomMonetization.shouldInsert('novel_chapter', n) ← n번째 전환 뒤에 슬롯을 넣나?
 *   HaebomMonetization.createSlot({placement, index, work}) → 광고 슬롯 DOM 노드
 *   HaebomMonetization.renderDonation(container)        ← 소액 결제·기부 버튼(스위치로 잠금)
 *   HaebomMonetization.providerSummary()                ← 승인 전/후 상태 요약
 *
 * 지금 상태(2026-12-31): AdSense·AdFit·애드포스트 모두 enabled:false · approved:false
 * → 실제 광고 코드는 0건(허위 광고 없음). 대신 자체하우스 배너(해봄 소장용 완결판 등)와
 *   "광고 슬롯 준비 완료 · 승인 후 자동 활성" 표기만 나간다.
 *   승인 후에는 config 의 해당 provider 를 enabled:true, approved:true, client/unit 채우면
 *   그 즉시 같은 슬롯 자리에 진짜 광고 유닛이 붙는다.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) { module.exports = factory(); }
  else { root.HaebomMonetization = factory(); }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  var CFG = null;
  var PROVIDER_ORDER = ["adsense", "adfit", "adpost"];

  function configure(cfg) { CFG = cfg || {}; return CFG; }
  function config() { return CFG || {}; }

  function placements() {
    var p = (CFG && CFG.placements) || {};
    return {
      novel_chapter_every: Math.max(1, parseInt(p.novel_chapter_every, 10) || 1),
      comic_pages_every: Math.max(1, parseInt(p.comic_pages_every, 10) || 5),
      list_infeed_every: Math.max(1, parseInt(p.list_infeed_every, 10) || 6)
    };
  }

  /** n번째(1-based) 챕터 전환·만화 페이지·목록 카드 뒤에 슬롯을 넣을지. */
  function shouldInsert(placement, n) {
    var p = placements();
    if (placement === "novel_chapter") return n % p.novel_chapter_every === 0;
    if (placement === "comic_page") return n % p.comic_pages_every === 0;
    if (placement === "list_infeed") return n % p.list_infeed_every === 0;
    return false;
  }

  /** 승인·활성화된 광고 네트워크가 있으면 그 provider 키를 돌려준다. */
  function activeProvider() {
    var prov = (CFG && CFG.providers) || {};
    for (var i = 0; i < PROVIDER_ORDER.length; i++) {
      var k = PROVIDER_ORDER[i], v = prov[k];
      if (v && v.enabled && v.approved) {
        if (k === "adsense" && v.client) return k;
        if (k === "adfit" && v.unit) return k;
        if (k === "adpost" && v.publisher) return k;
      }
    }
    return null;
  }

  function providerSummary() {
    var prov = (CFG && CFG.providers) || {};
    var out = [];
    for (var i = 0; i < PROVIDER_ORDER.length; i++) {
      var k = PROVIDER_ORDER[i], v = prov[k] || {};
      out.push({
        key: k, label: v.label || k, status: v.status || "",
        enabled: !!v.enabled, approved: !!v.approved, program_ref: v.program_ref || ""
      });
    }
    return { active: activeProvider(), providers: out };
  }

  function houseList() {
    var list = (CFG && CFG.house_ads) || [];
    var out = [];
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].enabled !== false) out.push(list[i]);
    return out;
  }

  /** 이 슬롯에 넣을 자체하우스 배너 한 건(결정론적 순환). 작품 소장판이 있으면 우선. */
  function houseAdFor(index, work) {
    if (work && work.edition && work.edition.url) {
      return {
        id: "edition-" + work.id,
        badge: "해봄 소장용 완결판",
        title: work.title + " — " + (work.edition.label || "해봄 소장용 완결판") + " " + (work.edition.price || ""),
        body: "무료 발췌 너머 완역·해설·아트표지 PDF를 " + (work.edition.store || "해봄 판매처") + "에서 바로 소장하세요. 구매 수익도 같은 기부 운용에 들어갑니다.",
        cta: (work.edition.price || "") + " 소장하기",
        url: work.edition.url,
        hub: work.edition.hub || ""
      };
    }
    var list = houseList();
    if (!list.length) return null;
    var i = Math.abs(parseInt(index, 10) || 0) % list.length;
    return list[i];
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function safeUrl(u) {
    if (!u) return "#";
    if (/^(https?:\/\/|\/|#)/i.test(u)) return u;
    return "#";
  }

  function isExternal(u) { return /^https?:\/\//i.test(u || ""); }

  function buildProviderUnit(provider) {
    var prov = (CFG && CFG.providers) || {};
    if (provider === "adsense") {
      var v = prov.adsense;
      var ins = el("ins", "adsbygoogle");
      ins.style.display = "block";
      ins.setAttribute("data-ad-client", v.client);
      ins.setAttribute("data-ad-slot", v.slot || "");
      ins.setAttribute("data-ad-format", "auto");
      ins.setAttribute("data-full-width-responsive", "true");
      try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { /* no-op */ }
      return ins;
    }
    if (provider === "adfit") {
      var a = el("ins", "kakao_ad_area");
      a.style.display = "none";
      a.setAttribute("data-ad-unit", prov.adfit.unit);
      return a;
    }
    if (provider === "adpost") {
      var d = el("div", "adpost-unit");
      d.setAttribute("data-publisher", prov.adpost.publisher);
      return d;
    }
    return null;
  }

  /**
   * 광고 슬롯 하나를 만든다.
   * opts = { placement, index, work }
   */
  function createSlot(opts) {
    opts = opts || {};
    var placement = opts.placement || "generic";
    var index = opts.index || 0;
    var work = opts.work || null;
    var labels = (CFG && CFG.slot_labels) || {};

    var slot = el("aside", "ad-slot ad-slot--" + placement);
    slot.setAttribute("data-ad-placement", placement);
    slot.setAttribute("data-ad-index", String(index));
    slot.setAttribute("role", "complementary");
    slot.setAttribute("aria-label", "후원 · 광고 슬롯");

    var top = el("div", "ad-slot__top");
    top.appendChild(el("span", "ad-slot__tag", labels.house || "해봄 후원"));
    var prov = activeProvider();
    top.appendChild(el("span", "ad-slot__ready", prov
      ? "광고 게재 중"
      : (labels.ready || "광고 슬롯 준비 완료 · 승인 후 자동 활성")));
    slot.appendChild(top);

    var body = el("div", "ad-slot__body");

    if (prov) {
      slot.setAttribute("data-ad-state", "provider");
      slot.setAttribute("data-ad-provider", prov);
      body.appendChild(buildProviderUnit(prov));
      slot.appendChild(body);
      return slot;
    }

    slot.setAttribute("data-ad-state", "house");
    var ad = houseAdFor(index, work);
    if (!ad) {
      body.appendChild(el("p", "ad-slot__empty", labels.ready || "광고 슬롯 준비 완료"));
      slot.appendChild(body);
      return slot;
    }
    if (ad.badge) body.appendChild(el("span", "ad-slot__badge", ad.badge));
    var txt = el("div", "ad-slot__txt");
    txt.appendChild(el("strong", "ad-slot__title", ad.title || ""));
    txt.appendChild(el("p", "ad-slot__desc", ad.body || ""));
    body.appendChild(txt);

    var cta = el("a", "ad-slot__cta", ad.cta || "보기");
    cta.href = safeUrl(ad.url);
    if (isExternal(ad.url)) { cta.target = "_blank"; cta.rel = "noopener sponsored"; }
    body.appendChild(cta);

    slot.appendChild(body);

    var foot = el("div", "ad-slot__foot", labels.donated || "광고 수익은 ㈜선행 연계 전액 기부 예정");
    slot.appendChild(foot);
    return slot;
  }

  /**
   * 소액 이용료·기부 버튼. config.donation_micro_fee_enabled 가 false 면 잠금(disabled).
   * 컨테이너가 있으면 그 안에 그리고, 버튼을 돌려준다.
   */
  function renderDonation(container) {
    var d = (CFG && CFG.donation_micro_fee) || {};
    var enabled = !!(CFG && CFG.donation_micro_fee_enabled);
    var wrap = el("div", "donation-box");
    wrap.setAttribute("data-donation-enabled", enabled ? "true" : "false");

    var btn = el("button", "donate-btn", enabled
      ? (d.label || "소액 이용료·기부 참여") + " (" + (d.amount_krw || 1000).toLocaleString("ko-KR") + "원)"
      : (d.label || "소액 이용료·기부 참여") + " · 준비 중");
    btn.type = "button";
    btn.setAttribute("data-testid", "donate-btn");
    if (enabled) {
      btn.classList.add("is-on");
      btn.addEventListener("click", function () {
        if (d.unlocked_url) window.location.href = d.unlocked_url;
      });
    } else {
      btn.disabled = true;
      btn.setAttribute("aria-disabled", "true");
    }
    wrap.appendChild(btn);
    wrap.appendChild(el("p", "donation-note", enabled
      ? (CFG.funding && CFG.funding.note) || ""
      : (d.locked_note || "준비 중입니다.")));
    if (container) container.appendChild(wrap);
    return btn;
  }

  return {
    version: "1.0.0",
    configure: configure,
    config: config,
    placements: placements,
    shouldInsert: shouldInsert,
    activeProvider: activeProvider,
    providerSummary: providerSummary,
    houseAdFor: houseAdFor,
    createSlot: createSlot,
    renderDonation: renderDonation
  };
});
