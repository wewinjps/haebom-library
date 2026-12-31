# 해봄 공용 모듈 3종 — 설명서 (v2.0 · 2026-12-31)

> **v2.0 추가**
> - `config/i18n/<lang>.json` 번역 팩이 있으면 `monetization-slots.js` · `haebom-community.js` 가 자동으로 그 언어 문구를 쓴다(window.HaebomI18n.tcfg — 한국어일 때는 config 원문 그대로).
> - `config/monetization.json → honest_ad_note` : 모든 광고 슬롯 **최상단 1줄 고정** `이 공간은 여러분의 짧디짧은 광고 시청으로만 유지됩니다. 감사합니다.` (`HaebomMonetization.honestNote()`)
> - `config/monetization.json → donation_box.use_of_funds` · `general_site_note` : 기부금 사용처·일반 사이트 모금액 배분 고지(모금함 카드에 표시).
> - `assets/js/i18n.js`(HaebomI18n) · `assets/js/intro.js`(HaebomIntro · 황금빛 문 오프닝) 는 이 저장소 전용 v2 모듈.
>
> 아래는 v1.0 설명 그대로 유효하다.

> `haebom-library v1`에서 처음 만들어, **다른 해봄 앱·홈피(`haebom-books` 95권, 차후 모든 사이트)에
> 레고처럼 그대로 재사용**할 수 있게 만든 의존성 없는 바닐라 JS 모듈입니다.
> 세 모듈 모두 UMD(브라우저 전역 + CommonJS) · 외부 라이브러리 0 · 서버 없이 동작합니다.

```
modules/daily-featured.js      → window.HaebomDaily         (매일 자동 교체 대표작 로테이션)
modules/monetization-slots.js  → window.HaebomMonetization  (광고·제휴·후원 슬롯 공용 엔진)
modules/haebom-community.js    → window.HaebomCommunity     (하트 + 댓글 + 욕설·비방 자동 감시)
```

재사용 순서(어느 정적 사이트든):
1. `<script src=".../modules/*.js">` 3개를 붙인다.
2. `config/monetization.json` · `config/community.json` 을 복사해 `site_id` 만 바꾼다.
3. 아래 각 모듈의 `configure/init` → `render/mount` 를 호출한다.
4. 광고·기부 스위치는 `config/monetization.json` 한 곳에서만 켠다.

---

## 1. `modules/daily-featured.js` — 매일 자동 교체 대표작 로테이션

**하는 일** — 한국시간(KST) 날짜를 시드로, 각 장르의 대표작 1권을 **매일 자정(KST)에 자동으로**
다음 권으로 바꾸는 **결정론적 로테이션 엔진**. 서버·빌드·AI 호출 0회.

**왜 결정론적이어야 하나** — 같은 날짜면 누가 언제 열어도 같은 책이어야 하고(캐시·OG·공유 가능),
날짜가 하루 넘어가면 정확히 다음 권으로 넘어가야 한다(중복·건너뜀 없음).
`index = (dayNum + genreOffset(genre)) mod N`, `genreOffset = 장르순번 × 3`.
장르별 권수가 달라도(6~11권) 나머지 연산으로 안전하고, 장르마다 출발점이 달라 같은 날 같은 책이 겹치지 않는다.

**API**

| 호출 | 반환 | 설명 |
|---|---|---|
| `HaebomDaily.resolveDate('2027-01-01')` | `{key,y,m,d,dayNum}` \| `null` | `?date=` 값 검증 후 날짜 객체 |
| `HaebomDaily.todayKST(now?)` | `'YYYY-MM-DD'` | 지금 시각의 KST 날짜(now 밀리초로 테스트 가능) |
| `HaebomDaily.dailyFor(works, genre, dateKey)` | `{work,index,date,dayNum,poolSize}` | 그 날짜·장르의 대표작 1권 |
| `HaebomDaily.dailyAll(works, dateKey)` | `[{genre,work,date}]` | 7장르 대표작 일괄 |
| `HaebomDaily.upcoming(works, genre, dateKey, n)` | `[{date,work}]` | 다음 n일 미리보기 |
| `HaebomDaily.msUntilNextChange(now?)` | ms | 다음 KST 자정까지(카운트다운) |
| `HaebomDaily.indexFor(genre, dayNum, n)` | index | 로테이션 수식 그대로(검증용) |

**이 사이트에서의 사용** — `assets/js/app.js`
- 히어로 카드 `#featured[data-featured-id][data-featured-genre][data-featured-date]`
- `?date=YYYY-MM-DD` 로 다른 날 미리보기 (`?date=2027-01-01` vs `2027-01-02` → 다른 책, E2E 확인)
- 카드 문구: “매일 자정(KST) 자동 교체 · 다음 교체까지 `HH:MM:SS` · 내일의 대표작: …”

**다른 앱에 붙일 때** — `haebom-books` 장르/시리즈 탭 상단에:
```js
const pick = HaebomDaily.dailyFor(catalogWorks, 'fantasy', HaebomDaily.resolveDate(qs.get('date')).key);
renderHero(pick.work);
```

---

## 2. `modules/monetization-slots.js` — 광고·제휴·후원 슬롯 공용 엔진

**하는 일** — `config/monetization.json` **한 곳만 수정하면 전 사이트(전 작품)에** 광고·제휴·후원
슬롯이 한 번에 켜지는 공용 엔진. 상세 DB는 `deliverables/picle-monetization-infra-20261231/monetization_db.json`
(PICLE 1차 수익 인프라 DB · 80개 서비스)과 `program_ref`(`monetization_db:<행번호>`)로 연결했습니다.

**배치 규칙 (config.placements, 2026-12-31 값)**

| 구역 | 키 | 값 | 뜻 |
|---|---|---|---|
| 소설 뷰어 | `novel_chapter_every` | `1` | **챕터 전환마다**(장이 바뀔 때마다) 슬롯 1개 |
| 만화 뷰어 | `comic_pages_every` | `5` | **4~6장 간격** 중 5면마다 슬롯 1개 |
| 목록 그리드 | `list_infeed_every` | `6` | 카드 6장마다 인피드 슬롯 1개 |

**지금 상태 — 승인 전(허위 광고 0건)**
`config.providers.adsense / adfit / adpost` 모두 `enabled:false · approved:false` 이므로 **실제 광고 코드는
한 줄도 나가지 않습니다**. 대신 슬롯 자리에는 ① 자체하우스 배너(해봄 소장용 완결판·해봄 허브 등)와
② `광고 슬롯 준비 완료 · 승인 후 자동 활성` 표기, ③ `운용: 광고 수익 · 차후 소액 이용료는 ㈜선행 연계 전액 기부 예정` 문구만 표시합니다.
승인 후에는 `enabled:true, approved:true, client/unit`만 채우면 **같은 자리 그대로** AdSense `<ins class="adsbygoogle">`
· AdFit `<ins class="kakao_ad_area">` · 애드포스트 유닛으로 자동 교체됩니다(코드 수정 0).

**API**

| 호출 | 설명 |
|---|---|
| `HaebomMonetization.configure(cfg)` | `config/monetization.json` 객체 등록 |
| `HaebomMonetization.placements()` | `{novel_chapter_every, comic_pages_every, list_infeed_every}` |
| `HaebomMonetization.shouldInsert(placement, n)` | n번째(1-based) 뒤에 슬롯을 넣나? |
| `HaebomMonetization.createSlot({placement, index, work})` | 슬롯 DOM 노드 생성(`data-ad-state="house"\|"provider"`) |
| `HaebomMonetization.houseAdFor(index, work)` | 자체하우스 배너 결정론 선택(작품 소장판 있으면 우선) |
| `HaebomMonetization.renderDonation(container)` | **소액 이용료·기부 버튼** — `donation_micro_fee_enabled:false`면 `disabled` + “준비 중” |
| `HaebomMonetization.createDonationBox()` | **「해봄 도서·나눔 모금함」 자발적 자율 모금 카드** — 금액 칩 `1,000/3,000/5,000/자유 금액` · 진행 게이지 · 법적 고지. `donation_box.unlocked_url` 비어 있으면 결제 버튼은 항상 `disabled`("준비 중 — ㈜선행 설립·기부금품법 등록 요건 확인 후 개통") |
| `HaebomMonetization.providerSummary()` | 광고 네트워크별 상태 요약(사이트 안내 카드에 표시) |

**소액 결제·기부 안전 잠금** — `config/monetization.json`:
```json
"donation_micro_fee_enabled": false,
"donation_micro_fee": { "locked_note": "㈜선행 설립 및 법무 확인 전까지 결제·기부 버튼은 잠겨 있습니다. (현재 결제 0원 …)" }
```
→ `false` 인 동안 버튼은 `disabled`, 결제 수단·결제 코드·가격 청구 0건. ㈜선행 설립(2027-01-02 예정)·법무 확인 후
`true` + `unlocked_url` 을 채우면 같은 버튼이 활성화됩니다.

**문구 고정** — 상단·히어로·안내 카드·푸터에
`단편 · 상시 무료 전체 공개`, `장편 · 1편(1장) 무료 · 2편(2장~) 부분 유료 예정(기부 연계)`,
`운용: 광고 수익 · 차후 소액 이용료는 ㈜선행 연계 전액 기부 예정`,
그리고 **`※ 일반 법인(주식회사) 매출 기부 방식이므로 이용자의 연말정산 기부금 소득·세액공제는 적용되지 않습니다.`**
를 눈에 띄게(숨김 없이) 표시합니다. (v1.1 — 30일 무료 체험 문구는 제거)

**접근 정책 (`config.access` · 작품 메타 `works[].format`)** — `short`(단편·단편선집·고전 만화 22편)는 전 편 상시 무료,
`long`(장편·중편 소설 33편)은 1장 무료 · 2장부터 부붐 유료 예정(현재는 `donation_micro_fee_enabled:false` 이므로 막지 않고
`paid-notice` 안내 배너만 보여 주며 그대로 열람).

**자율 모금함 (`config.donation_box`)** — 금액 칩 `amounts_krw:[1000,3000,5000]` + `자유 금액` 입력 · `goal_krw` 건진 게이지 ·
`transparency` · `legal_notes`(① 반대급부 없는 자율 모금은 연 1,000만 원 이상 모집 시 기부금품법 사전 등록 대상 ② 연말정산 소득·세액공제 불가)를
그린다. **실제 결제·기부 집행은 잠금**: `unlocked_url` 이 비어 있으면 버튼은 `disabled`고, 금액 칩은 `aria-pressed` 표시만 바꿀 뿐
어떤 결제 요청도 보내지 않는다.

**placements / index 의미** — `novel_chapter`: `index = 장 번호(1-based)` · `comic_page`: `index = 그 면 번호`(5의 배수) · `list_infeed`: `index = 카드 번호`.
`work.edition`(해봄 소장용 완결판 — LIVE Payhip 링크·가격)이 있는 작품은 그 슬롯의 배너가 자동으로 그 책의 소장판 링크가 됩니다.

**다른 앱에 붙일 때** — `haebom-books` 상세 카드 아래:
```js
HaebomMonetization.configure(cfg);
cardEl.appendChild(HaebomMonetization.createSlot({placement:'list_infeed', index: i+1, work}));
```

---

## 3. `modules/haebom-community.js` — 하트 + 공유 댓글 + 욕설·비방 자동 감시

**하는 일** — `site_id` + `work_id` 단위로 동작하는 **하트(공감 수치) · 한 줄 서평 · 자동 감시 위젯**.
어느 정적 페이지든 `HaebomCommunity.mount(el, {workId})` 한 번으로 붙습니다.

### 감시 3단계 (한국어·영어)
| 단계 | 대상 | 동작 |
|---|---|---|
| ① **게시 차단(block)** | 욕설(한·영) · 혐오 · 스팸(URL·연락처) · 도배(같은 문자 20회+) | 글이 **올라가지 않음** + 사유 표시 + **경고 +1** + 관리자 검토 대기열 기록 |
| ② **가림 처리(hide)** | 비방·모욕(한심·멍청·무식·쓰레기·ㅉㅉ·수준 떨어·사기꾼·표절·바보·호구 …) | 글이 **가림 처리**(단어 `●` 마스킹 + CSS 블러 + `가림 처리` 배지 + 사유)로 등록 + **경고 +1** |
| ③ **작성 제한** | 경고 3회 누적(`moderation.warn_limit`) | **이 기기에서 24시간**(`restrict_hours`) 입력창·버튼 비활성 + 남은 시간 안내 + 대기열 기록 |

- 클라이언트 1차 검사 + **서버 2차 검사**(`api/haebom_community_api.py` 가 같은 규칙 재검증, 우회 방지).
- 모든 문구는 “이 기기에서” 기준임을 명시(계정 개념 없음·IP 저장 없음).
- 개인정보 0: 익명 기기ID(무작위 난수, localStorage) · 닉네임(선택, 16자) · 본문(600자)만 저장.

### 저장소 이중화 — 공유 서버 / 로컬 폴백
`config/community.json`
```json
{ "site_id": "haebom-library", "api_base": "https://donjul-api.onrender.com", "api_prefix": "/api/community", "timeout_ms": 2500 }
```
- 부팅 시 `GET {api_base}/api/community/summary?site_id=…&work_id=__health__` 를 2.5초 타임아웃으로 탐색.
- **공유 모드(응답 ok)**: 하트 `POST /heart`, 댓글 `GET/POST /comments`, 경고 `POST /warnings` — 모든 방문자에게 공유.
  위젯 상태줄: `● 공유 서버 연결됨 · 모든 방문자에게 함께 보입니다` (`data-mode="shared"`).
- **로컬 모드(서버 미응답/미배포)**: `localStorage` 에만 저장하고 **정직하게** 표기
  `● 공유 서버 연동 준비됨 · 현재는 이 기기에서만 저장되는 체험 모드입니다` (`data-mode="local"`).
- 2026-12-31 실측: `donjul-api.onrender.com` 은 Render 무료 가동시간 소진으로 **503 Service Suspended**
  → 현재 사이트는 자동으로 **로컬 모드**로 뜨고, 서버가 살아나면(2027-01-01 09:00 리셋 예정) 스펙만 장착하면 그대로 공유 모드로 전환됩니다.
- 로컬 참조 백엔드(`api/haebom_community_api.py` · Flask+SQLite)로 **공유 모드 E2E 실측 완료**(하트·댓글·가림·재접속 유지).

### API (주요 호출)
| 호출 | 설명 |
|---|---|
| `HaebomCommunity.init(config)` | `config/community.json` 등록 |
| `HaebomCommunity.mount(el, {workId, workTitle})` | 위젯 렌더(Promise). DOM: `[data-testid=community]` |
| `HaebomCommunity.moderate(text)` | `{verdict:'allow'\|'hide'\|'block', reason, masked}` — 다른 폼에도 재사용 |
| `HaebomCommunity.detect()` | 공유 서버 탐색(Promise<'shared'\|'local'>) |
| `HaebomCommunity.status()` | `{mode, label, detail}` |

위젯 DOM 훅(테스트/다른 앱 재사용): `[data-testid=heart-btn]` `[data-testid=heart-count]` `[data-testid=community-status]`
`[data-testid=comment-name]` `[data-testid=comment-body]` `[data-testid=comment-submit]` `[data-testid=mod-feedback]`
`[data-testid=warn-meter]` `[data-testid=comment-list]` · `.comment-item--hidden`

### 백엔드
- 스펙: `api/HAEBOM_COMMUNITY_API_SPEC.md`
- 격리 테이블 3종: `api/migrations/20261231_haebom_community.sql` — `haebom_hearts`, `haebom_comments`, `haebom_mod_warnings`
  (기존 `martpop_*`·`captain_*`·`captain_docs` 무접촉)
- 장착용 Blueprint + 로컬 참조 서버: `api/haebom_community_api.py` (`register_blueprint(app)` 한 줄, Flask+SQLite)
- `donjul-api` 는 이번 작업에서 **수정하지 않았습니다**(라이브 백엔드·martpop v3.7 무훼손 원칙).

---

## 재사용 체크리스트 (다른 사이트에 붙이는 5분)

1. `modules/` 3파일 + `config/` 2파일 복사 → `site_id` 변경.
2. HTML `<head>` 근처에 스크립트 3줄.
3. `HaebomMonetization.configure(monetizationCfg)` → 목록/뷰어에 `createSlot`.
4. `HaebomCommunity.init(communityCfg)` → 상세 화면에 `<div id="hc"></div>` + `mount`.
5. 대표작이 필요하면 `HaebomDaily.dailyFor(works, genre, dateKey)`.
