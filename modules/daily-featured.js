/*!
 * 해봄 공용 모듈 · daily-featured.js  (v1.0 · 2026-12-31)
 * ─────────────────────────────────────────────────────────────
 * 한국시간(KST) 날짜를 시드로, 각 장르의 대표작 1권을 매일 자동으로 교체하는
 * 결정론적 로테이션 엔진. 서버·빌드 없이 브라우저에서만 돈다.
 *
 *   HaebomDaily.resolveDate('2027-01-01')   → { key:'2027-01-01', dayNum:… }
 *   HaebomDaily.todayKST()                  → 'YYYY-MM-DD' (KST)
 *   HaebomDaily.dailyFor(works, 'fantasy', dateKey) → 그 날의 대표작 1권
 *   HaebomDaily.upcoming(works, 'fantasy', dateKey, 7) → 다음 7일 미리보기
 *   HaebomDaily.isValidDateParam('2027-01-02') → true
 *
 * 규칙: 같은 날짜·같은 장르 → 언제나 같은 책. 다음 날 → 다음 권.
 *      장르마다 시작 위치를 어긋나게 두어(장르 순번 × 3) 하루에 여러 장르가
 *      같은 책을 가리키지 않게 한다. (장르 권수가 바뀌어도 나머지 연산으로 안전)
 * ?date=YYYY-MM-DD 쿼리로 다른 날짜를 미리 확인할 수 있다.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) { module.exports = factory(); }
  else { root.HaebomDaily = factory(); }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  var KST_OFFSET_MS = 9 * 60 * 60 * 1000;
  var MS_PER_DAY = 24 * 60 * 60 * 1000;
  var DEFAULT_GENRE_ORDER = ["fantasy", "mystery", "scifi", "gothic", "adventure", "classics", "comics"];

  function pad2(n) { return (n < 10 ? "0" : "") + n; }

  /** 'YYYY-MM-DD' 문자열을 검증해 {y,m,d,key,dayNum} 으로. 잘못된 값이면 null. */
  function parseDate(str) {
    if (!str) return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(str).trim());
    if (!m) return null;
    var y = parseInt(m[1], 10), mo = parseInt(m[2], 10), d = parseInt(m[3], 10);
    var t = Date.UTC(y, mo - 1, d);
    var dt = new Date(t);
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return { y: y, m: mo, d: d, key: m[1] + "-" + m[2] + "-" + m[3], dayNum: Math.floor(t / MS_PER_DAY) };
  }

  /** 지금 시각(밀리초)의 한국시간 날짜 키. now 를 주면 그 시각 기준. */
  function todayKST(now) {
    var t = new Date((typeof now === "number" ? now : Date.now()) + KST_OFFSET_MS);
    return t.getUTCFullYear() + "-" + pad2(t.getUTCMonth() + 1) + "-" + pad2(t.getUTCDate());
  }

  /** ?date= 파라미터가 유효하면 그 날짜를, 아니면 오늘(KST)을. */
  function resolveDate(param, now) {
    return parseDate(param) || parseDate(todayKST(now));
  }

  function isValidDateParam(param) { return !!parseDate(param); }

  /** 장르별 오프셋(장르 순번 × 3). */
  function genreOffset(genre) {
    var i = DEFAULT_GENRE_ORDER.indexOf(genre);
    if (i < 0) i = 0;
    return i * 3;
  }

  function worksOfGenre(works, genre) {
    var out = [];
    for (var i = 0; i < (works || []).length; i++) {
      if (!genre || works[i].genre === genre) out.push(works[i]);
    }
    return out;
  }

  /**
   * 결정론적 로테이션: index = (dayNum + genreOffset) mod N
   * → 날짜가 하루 넘어가면 정확히 다음 권으로 넘어간다(N>1 이면 매일 바뀜).
   */
  function indexFor(genre, dayNum, n) {
    if (!n) return -1;
    var v = (dayNum + genreOffset(genre)) % n;
    return v < 0 ? v + n : v;
  }

  /** 그 날짜·장르의 대표작 1권. (works 는 카탈로그 순서 그대로) */
  function dailyFor(works, genre, dateKey) {
    var d = parseDate(dateKey);
    if (!d) return null;
    var pool = worksOfGenre(works, genre);
    if (!pool.length) return null;
    var idx = indexFor(genre, d.dayNum, pool.length);
    return { work: pool[idx], index: idx, date: d.key, dayNum: d.dayNum, poolSize: pool.length };
  }

  /** 다음 count 일 동안의 대표작 미리보기 [{date, work}] */
  function upcoming(works, genre, dateKey, count) {
    var d = parseDate(dateKey);
    if (!d) return [];
    var out = [], n = count || 7;
    for (var k = 1; k <= n; k++) {
      var nd = new Date((d.dayNum + k) * MS_PER_DAY);
      var key = nd.getUTCFullYear() + "-" + pad2(nd.getUTCMonth() + 1) + "-" + pad2(nd.getUTCDate());
      var r = dailyFor(works, genre, key);
      if (r) out.push({ date: key, work: r.work });
    }
    return out;
  }

  /** 모든 장르의 그 날 대표작 목록 [{genre, work, date}] */
  function dailyAll(works, dateKey, genreOrder) {
    var order = genreOrder || DEFAULT_GENRE_ORDER, out = [];
    for (var i = 0; i < order.length; i++) {
      var r = dailyFor(works, order[i], dateKey);
      if (r) out.push({ genre: order[i], work: r.work, date: r.date });
    }
    return out;
  }

  /** 다음 교체까지 남은 밀리초(다음 KST 자정까지). */
  function msUntilNextChange(now) {
    var ms = typeof now === "number" ? now : Date.now();
    var kst = ms + KST_OFFSET_MS;
    var sinceMidnight = kst % MS_PER_DAY;
    return MS_PER_DAY - sinceMidnight;
  }

  return {
    version: "1.0.0",
    GENRE_ORDER: DEFAULT_GENRE_ORDER,
    parseDate: parseDate,
    todayKST: todayKST,
    resolveDate: resolveDate,
    isValidDateParam: isValidDateParam,
    genreOffset: genreOffset,
    indexFor: indexFor,
    worksOfGenre: worksOfGenre,
    dailyFor: dailyFor,
    dailyAll: dailyAll,
    upcoming: upcoming,
    msUntilNextChange: msUntilNextChange
  };
});
