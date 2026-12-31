/*!
 * 책을 나누다 — i18n.js  (v2.0 · 2026-12-31)
 * ─────────────────────────────────────────────────────────────
 * 정적 JSON 번역 팩(config/i18n/<lang>.json)을 불러와 UI 문자열을 바꾸는 공용 엔진.
 *
 *   HaebomI18n.init({ defaultLang: 'ko' })            → 기본(한국어) 팩 로드
 *   HaebomI18n.setLang('en')                          → 언어 전환(팩 로드 + <html lang>)
 *   HaebomI18n.t('hero.lede', { n: 55 })              → 번역 + {변수} 치환
 *   HaebomI18n.tcfg('access.long.label', cfgValue)    → ko 이면 config 원문, 그 외엔 번역 팩
 *   HaebomI18n.has('ad.honest')                       → 현재 언어 팩에 키 존재?
 *   HaebomI18n.lang() / .defaultLang / .available()
 *   HaebomI18n.onChange(fn)                           → 언어 변경 리스너
 *
 * 규칙: 한국어(기본 언어)의 광고·모금함·기부 문구는 config/monetization.json 이 원본이다.
 *      (tcfg 는 ko 일 때 config 값을 그대로 돌려주고, 다른 언어일 때만 번역 팩을 쓴다.)
 *      10개 핵심 언어: ko · en · ja · zh-CN · zh-TW · es · fr · de · pt · hi
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) { module.exports = factory(); }
  else { root.HaebomI18n = factory(); }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  var DEFAULT_LANG = "ko";
  var LANGS = ["ko", "en", "ja", "zh-CN", "zh-TW", "es", "fr", "de", "pt", "hi"];
  var DICTS = {};      // lang -> dict (loaded)
  var CUR = DEFAULT_LANG;
  var BASE = {};       // default-lang dict = fallback
  var LISTENERS = [];
  var BASE_LOADED = false;

  function fetchJSON(url) {
    return fetch(url, { cache: "no-cache" }).then(function (r) {
      if (!r.ok) throw new Error(url + " → HTTP " + r.status);
      return r.json();
    });
  }

  function loadDict(lang) {
    var l = String(lang || DEFAULT_LANG);
    if (DICTS[l]) return Promise.resolve(DICTS[l]);
    return fetchJSON("config/i18n/" + encodeURIComponent(l) + ".json").then(function (j) {
      DICTS[l] = j || {};
      return DICTS[l];
    }, function () {
      DICTS[l] = {};
      return DICTS[l];
    });
  }

  function interp(str, vars) {
    if (!vars) return str;
    return String(str).replace(/\{(\w+)\}/g, function (m, k) {
      return Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k]) : m;
    });
  }

  function init(opts) {
    opts = opts || {};
    DEFAULT_LANG = opts.defaultLang || DEFAULT_LANG;
    return loadDict(DEFAULT_LANG).then(function (base) {
      BASE = base || {};
      BASE_LOADED = true;
      return loadDict(CUR === DEFAULT_LANG ? DEFAULT_LANG : CUR);
    }).then(function (d) {
      applyHtmlLang(CUR);
      return d;
    });
  }

  function setLang(lang) {
    var l = LANGS.indexOf(lang) >= 0 ? lang : DEFAULT_LANG;
    return loadDict(l).then(function (d) {
      CUR = l;
      applyHtmlLang(l);
      for (var i = 0; i < LISTENERS.length; i++) { try { LISTENERS[i](l); } catch (e) {} }
      return d;
    });
  }

  function applyHtmlLang(l) {
    if (typeof document !== "undefined" && document.documentElement) {
      document.documentElement.setAttribute("lang", l);
    }
  }

  function raw(key) {
    var d = DICTS[CUR] || {};
    if (Object.prototype.hasOwnProperty.call(d, key)) return d[key];
    if (Object.prototype.hasOwnProperty.call(BASE, key)) return BASE[key];
    return undefined;
  }

  /** 번역 + 변수 치환. 없으면 fallback(또는 키) 반환. */
  function t(key, vars, fallback) {
    var v = raw(key);
    if (v === undefined || v === null) return fallback === undefined ? key : interp(fallback, vars);
    return interp(v, vars);
  }

  /** config 원문(한국어)이 원본인 문자열용: ko 에서는 config 값, 다른 언어는 번역 팩 → 없으면 config 값. */
  function tcfg(key, cfgFallback, vars) {
    if (CUR === DEFAULT_LANG) return interp(cfgFallback == null ? "" : cfgFallback, vars);
    var v = raw(key);
    if (v === undefined || v === null) return interp(cfgFallback == null ? "" : cfgFallback, vars);
    return interp(v, vars);
  }

  function has(key) {
    var d = DICTS[CUR] || {};
    return Object.prototype.hasOwnProperty.call(d, key);
  }

  function lang() { return CUR; }
  function defaultLang() { return DEFAULT_LANG; }
  function available() { return LANGS.slice(); }
  function onChange(fn) { if (typeof fn === "function") LISTENERS.push(fn); }
  function dict(l) { return DICTS[l || CUR] || {}; }
  function baseDict() { return BASE; }

  return {
    version: "2.0.0",
    LANGS: LANGS,
    init: init,
    setLang: setLang,
    t: t,
    tcfg: tcfg,
    has: has,
    lang: lang,
    defaultLang: defaultLang,
    available: available,
    onChange: onChange,
    dict: dict,
    baseDict: baseDict,
    interp: interp
  };
});
