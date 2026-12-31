/*!
 * 해봄 공용 모듈 · monetization-slots.js  (v2.0 · 2026-12-31)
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
 * v2.0 변경
 *   · 모든 광고 슬롯 최상단에 '솔직한 광고 멘트' 1줄 고정:
 *     "이 공간은 여러분의 짧디짧은 광고 시청으로만 유지됩니다. 감사합니다." (config.honest_ad_note)
 *   · 모금함에 기부금 사용처 고지 2줄 추가(config.donation_box.use_of_funds · general_site_note)
 *   · 다국어: window.HaebomI18n 이 있으면 한국어(기본)는 config 원문, 다른 언어는 번역 팩 사용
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
  var G = (typeof window !== "undefined" ? window : globalThis);

  function interp(str, vars) {
    if (!vars) return str;
    return String(str).replace(/\{(\w+)\}/g, function (m, k) {
      return Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k]) : m;
    });
  }
  /** 번역 조회: ko(기본)는 config 원문 fallback, 그 외 언어는 번역 팩 우선. */
  function L(key, fallback, vars) {
    try {
      if (G.HaebomI18n && typeof G.HaebomI18n.tcfg === "function") {
        return G.HaebomI18n.tcfg(key, fallback == null ? "" : fallback, vars);
      }
    } catch (e) { /* no-op */ }
    return interp(fallback == null ? "" : String(fallback), vars);
  }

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
      var label = work.edition.label || "해봄 소장용 완결판";
      var price = work.edition.price || "";
      return {
        id: "edition-" + work.id,
        badge: L("ad.edition_badge", "해봄 소장용 완결판"),
        title: L("ad.edition_title", work.title + " — " + label + " " + price, { title: work.title, label: label, price: price }),
        body: L("ad.edition_body",
          "무료 발췌 너머 완역·해설·아트표지 PDF를 " + (work.edition.store || "해봄 판매처") + "에서 바로 소장하세요. 구매 수익도 같은 기부 운용에 들어갑니다.",
          { store: work.edition.store || "해봄 판매처" }),
        cta: L("ad.edition_cta", price + " 소장하기", { price: price }),
        url: work.edition.url,
        hub: work.edition.hub || ""
      };
    }
    var list = houseList();
    if (!list.length) return null;
    var i = Math.abs(parseInt(index, 10) || 0) % list.length;
    var ad = list[i];
    var p = "ad.house." + ad.id + ".";
    return {
      id: ad.id,
      badge: L(p + "badge", ad.badge || ""),
      title: L(p + "title", ad.title || ""),
      body: L(p + "body", ad.body || ""),
      cta: L(p + "cta", ad.cta || "보기"),
      url: ad.url,
      hub: ad.hub || ""
    };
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

  function honestNote() {
    return L("ad.honest", (CFG && CFG.honest_ad_note) || "이 공간은 여러분의 짧디짧은 광고 시청으로만 유지됩니다. 감사합니다.");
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
    slot.setAttribute("aria-label", L("ad.aria", "후원 · 광고 슬롯"));

    // ▲ 솔직한 광고 직전 멘트 (모든 광고 슬롯·하우스 배너 상단 고정)
    var honest = el("p", "ad-slot__honest", honestNote());
    honest.setAttribute("data-testid", "ad-honest");
    slot.appendChild(honest);

    var top = el("div", "ad-slot__top");
    top.appendChild(el("span", "ad-slot__tag", L("ad.tag", labels.house || "후원")));
    var prov = activeProvider();
    top.appendChild(el("span", "ad-slot__ready", prov
      ? L("ad.live", "광고 게재 중")
      : L("ad.ready", labels.ready || "광고 슬롯 준비 완료 · 승인 후 자동 활성")));
    slot.appendChild(top);

    var body = el("div", "ad-slot__body");

    if (prov) {
      slot.setAttribute("data-ad-state", "provider");
      slot.setAttribute("data-ad-provider", prov);
      body.appendChild(buildProviderUnit(prov));
      slot.appendChild(body);
      slot.appendChild(el("div", "ad-slot__foot", L("ad.donated", labels.donated || "운용: 광고 수익 · 차후 소액 이용료는 ㈜선행 연계 전액 기부 예정")));
      return slot;
    }

    slot.setAttribute("data-ad-state", "house");
    var ad = houseAdFor(index, work);
    if (!ad) {
      body.appendChild(el("p", "ad-slot__empty", L("ad.empty", labels.ready || "광고 슬롯 준비 완료")));
      slot.appendChild(body);
      return slot;
    }
    if (ad.badge) body.appendChild(el("span", "ad-slot__badge", ad.badge));
    var txt = el("div", "ad-slot__txt");
    txt.appendChild(el("strong", "ad-slot__title", ad.title || ""));
    txt.appendChild(el("p", "ad-slot__desc", ad.body || ""));
    body.appendChild(txt);

    var cta = el("a", "ad-slot__cta", ad.cta || L("ad.cta", "보기"));
    cta.href = safeUrl(ad.url);
    if (isExternal(ad.url)) { cta.target = "_blank"; cta.rel = "noopener sponsored"; }
    body.appendChild(cta);

    slot.appendChild(body);

    var foot = el("div", "ad-slot__foot", L("ad.donated", labels.donated || "운용: 광고 수익 · 차후 소액 이용료는 ㈜선행 연계 전액 기부 예정"));
    slot.appendChild(foot);
    return slot;
  }

  function fmtWon(n) { return (Number(n) || 0).toLocaleString("ko-KR"); }

  /**
   * 「책을 나누다 도서·나눔 모금함」 자발적 자율 모금 카드(공용 모듈).
   * config.donation_box 한 곳으로 문구·금액 칩·목표·법적 고지를 바꾼다.
   * · 실제 결제·기부 집행은 잠금: config.donation_box.unlocked_url 이 비어 있으면 버튼은 항상 disabled.
   * · 선택한 금액 칩은 화면 표시만 바꾸며 어떤 결제 요청도 보내지 않는다.
   */
  function createDonationBox() {
    var d = (CFG && CFG.donation_box) || {};
    if (d.enabled === false) return null;
    var unlocked = !!d.unlocked_url;

    var box = el("section", "fundbox");
    box.setAttribute("data-testid", "fundbox");
    box.setAttribute("data-donation-locked", unlocked ? "false" : "true");
    box.setAttribute("aria-label", L("fund.aria", d.title || "책을 나누다 도서·나눔 모금함"));

    var head = el("div", "fundbox__head");
    head.appendChild(el("span", "fundbox__badge", L("fund.badge", d.badge || "자발적 나눔")));
    var ht = el("div", "fundbox__heading");
    ht.appendChild(el("h3", "fundbox__title", L("fund.title", d.title || "책을 나누다 도서·나눔 모금함")));
    ht.appendChild(el("p", "fundbox__tagline", L("fund.tagline", d.tagline || "책 무료로 읽고 성의껏")));
    head.appendChild(ht);
    box.appendChild(head);

    if (d.desc) box.appendChild(el("p", "fundbox__desc", L("fund.desc", d.desc)));

    var chips = el("div", "fundbox__chips");
    chips.setAttribute("role", "group");
    chips.setAttribute("aria-label", L("fund.chips_aria", "참여 금액 선택 (결제 아님 · 개통 전)"));
    var amounts = (Object.prototype.toString.call(d.amounts_krw) === "[object Array]" && d.amounts_krw.length)
      ? d.amounts_krw : [1000, 3000, 5000];
    var buttons = [], customInput = null;
    function clearSelected() {
      for (var i = 0; i < buttons.length; i++) {
        buttons[i].setAttribute("aria-pressed", "false");
        buttons[i].classList.remove("is-on");
      }
    }
    amounts.forEach(function (amt) {
      var b = el("button", "fundbox__chip", L("fund.chip", fmtWon(amt) + "원", { amount: fmtWon(amt) }));
      b.type = "button";
      b.setAttribute("data-amount", String(amt));
      b.setAttribute("aria-pressed", "false");
      b.addEventListener("click", function () {
        var on = b.getAttribute("aria-pressed") === "true";
        clearSelected();
        if (!on) { b.setAttribute("aria-pressed", "true"); b.classList.add("is-on"); }
        if (customInput) customInput.value = "";
      });
      buttons.push(b);
      chips.appendChild(b);
    });
    var customWrap = el("label", "fundbox__custom");
    customWrap.appendChild(el("span", "fundbox__custom-label", L("fund.custom_label", d.custom_label || "자유 금액")));
    customInput = document.createElement("input");
    customInput.type = "number";
    customInput.min = "1";
    customInput.step = "100";
    customInput.inputMode = "numeric";
    customInput.className = "fundbox__input";
    customInput.setAttribute("data-testid", "fundbox-custom");
    customInput.setAttribute("placeholder", L("fund.input_placeholder", "직접 입력 (원)"));
    customInput.setAttribute("aria-label", L("fund.input_aria", "자유 금액 (원)"));
    customInput.addEventListener("input", function () { if (customInput.value) clearSelected(); });
    customWrap.appendChild(customInput);
    chips.appendChild(customWrap);
    box.appendChild(chips);

    var goal = Math.max(1, parseInt(d.goal_krw, 10) || 5000000);
    var raised = Math.max(0, parseInt(d.raised_krw, 10) || 0);
    var pct = Math.min(100, Math.round((raised / goal) * 1000) / 10);
    var goalLabel = L("fund.goal_label", d.goal_label || ("목표 " + fmtWon(goal) + "원"));
    var prog = el("div", "fundbox__progress");
    var bar = el("div", "fundbox__bar");
    bar.setAttribute("role", "progressbar");
    bar.setAttribute("aria-valuemin", "0");
    bar.setAttribute("aria-valuemax", String(goal));
    bar.setAttribute("aria-valuenow", String(raised));
    bar.setAttribute("aria-label", L("fund.bar_aria", "모금 진행 (투명 공개)"));
    var fill = el("span", "fundbox__fill");
    fill.style.width = pct + "%";
    bar.appendChild(fill);
    prog.appendChild(bar);
    prog.appendChild(el("p", "fundbox__prog-text",
      L("fund.progress_text", "모금 현황 " + fmtWon(raised) + "원 / " + goalLabel + " (" + pct + "%)",
        { raised: fmtWon(raised), goal: goalLabel, pct: pct })));
    if (d.progress_note) prog.appendChild(el("p", "fundbox__note", L("fund.progress_note", d.progress_note)));
    box.appendChild(prog);

    // v2.0 — 기부금 사용처 · 일반 사이트 모금액 배분 고지
    if (d.use_of_funds !== false) {
      var useTxt = L("fund.use_of_funds", d.use_of_funds || "기부금은 전액 작은도서관 책 구입자금으로 쓰입니다 (㈜선행 이익 0원 · 협약 후 가동 예정, 연말정산 소득·세액공제 불가)");
      var useP = el("p", "fundbox__use", useTxt);
      useP.setAttribute("data-testid", "fundbox-use");
      box.appendChild(useP);
    }
    if (d.general_site_note !== false) {
      var allocTxt = L("fund.general_site_note", d.general_site_note || "일반 사이트 이용자 모금액은 협약 도서관 순환·추첨 도서 및 비품 지원");
      var allocP = el("p", "fundbox__alloc", allocTxt);
      allocP.setAttribute("data-testid", "fundbox-alloc");
      box.appendChild(allocP);
    }

    var cta;
    if (!unlocked) {
      cta = el("button", "fundbox__pay", L("fund.cta_locked", d.cta_locked || "준비 중 — ㈜선행 설립·기부금품법 등록 요건 확인 후 개통"));
      cta.type = "button";
      cta.disabled = true;
      cta.setAttribute("aria-disabled", "true");
    } else {
      cta = el("a", "fundbox__pay is-on", L("fund.cta_label", d.cta_label || "모금함 참여하기"));
      cta.href = safeUrl(d.unlocked_url);
      if (isExternal(d.unlocked_url)) { cta.target = "_blank"; cta.rel = "noopener"; }
    }
    cta.setAttribute("data-testid", "fundbox-pay");
    box.appendChild(cta);

    if (d.transparency) box.appendChild(el("p", "fundbox__transparency", L("fund.transparency", d.transparency)));

    var legal = el("ul", "fundbox__legal");
    var notes = (Object.prototype.toString.call(d.legal_notes) === "[object Array]") ? d.legal_notes : [];
    for (var i = 0; i < notes.length; i++) legal.appendChild(el("li", "", L("fund.legal" + (i + 1), notes[i])));
    if (legal.childNodes.length) box.appendChild(legal);

    return box;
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

    var label = L("donate.label", d.label || "소액 이용료·기부 참여");
    var btn = el("button", "donate-btn", enabled
      ? label + " (" + L("fund.chip", (d.amount_krw || 1000).toLocaleString("ko-KR") + "원", { amount: (d.amount_krw || 1000).toLocaleString("ko-KR") }) + ")"
      : label + " · " + L("donate.ready", "준비 중"));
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
      ? L("funding.note", (CFG.funding && CFG.funding.note) || "")
      : L("donate.locked_note", d.locked_note || "준비 중입니다.")));
    if (container) container.appendChild(wrap);
    return btn;
  }

  return {
    version: "2.0.0",
    configure: configure,
    config: config,
    placements: placements,
    shouldInsert: shouldInsert,
    activeProvider: activeProvider,
    providerSummary: providerSummary,
    houseAdFor: houseAdFor,
    honestNote: honestNote,
    createSlot: createSlot,
    createDonationBox: createDonationBox,
    renderDonation: renderDonation
  };
});
