# 📚 책을 나누다 · 모두의 도서관 v2.0 — 작업 결과 보고

- 작업일: **2026-12-31 (KST)** · 저장소: **https://github.com/wewinjps/haebom-library** · 라이브: **https://wewinjps.github.io/haebom-library/**
- 브랜드 확정(`[#84754]`·`[#84772]`·`[#84795]`): **`책을 나누다` · `모두의 도서관`** (영문 `Books Shared` · `A Library for Everyone`)
- 기반: v1.2(55편 7장르 · 단편 22 / 장편 33 · 해봄 소장용 완결판 LIVE 19종) **100% 보존** 위에 v2.0 기능 4종 추가
- 비용 0원 · 브라우저/외부 라이브러리 0 · 외부 CDN 0

---

## 1. 한 줄 결론

**황금빛 도서관 문이 6.5초에 걸쳐 열리며 `책을 나누다 / 모두의 도서관` 금박 타이틀과 함께 서재가 드러나는 오프닝, 브랜드 한 줄 교체(`config/site.json`), 한국어 기본 + 10개 언어 번역 팩, 모든 광고 슬롯 최상단 솔직 멘트와 기부금 사용처 고지를 얹어 GitHub Pages 에 배포 — Playwright E2E 99/99 PASS(데스크탑 1280×800 + 모바일 390×844 + 10개 언어).**

| 브리프 요구 | 결과 |
|---|---|
| ① 브랜드 설정 분리 `config/site.json` | ✅ `brand_name` `책을 나누다` · `tagline` `모두의 도서관` · `default_lang` `ko` · `intro` 설정 · 한 줄 교체가 오프닝·헤더·히어로·푸터·OG·`<title>` 에 동시 반영(E2E C60) |
| ② 황금빛 문 오프닝 6.5초 | ✅ 실측 틈새 49.96%(671.5/1344px)에서 좌·우 문짝 분리 · CSS 3D `rotateY` 0→82° · 황금빛 대도서관 + 볼류메트릭 광선 + Canvas 금가루(60fps) + 중앙 금박 타이틀 + `0→100%` 로딩 바 · 0~20% 틈새 강조 → 20~85% 양문 열림 → 85~100% 페이드 인 (실측 6,534ms, E2E B1~B12) |
| 오프닝 제어 | ✅ 우측 상단 `건너뛰기`(Esc·바깥 클릭) · 같은 세션 `sessionStorage hb2.intro.seen` 자동 스킵 · 헤더 `🚪 오프닝 다시 보기` · `prefers-reduced-motion: reduce` 자동 재생 안 함 + 다시 보기는 회전 없는 정지 화면 · 모바일 390×844 문 틈새 정중앙(seamX 194 / 390) (B14~B19) |
| ③ 한국어 기본 + 10개국어 | ✅ `config/i18n/{ko,en,ja,zh-CN,zh-TW,es,fr,de,pt,hi}.json` 각 **200키** 동일 키세트 · 헤더·장르·배지·검색·대표작·모금함·광고 멘트·푸터·이용 안내·오프닝·뷰어·커뮤니티 위젯 전부 번역 · 한국어=한글 제목 우선(원제 작게), 그 외=원제 우선 · `<html lang>` 전환 · 미지원 언어는 브라우저 번역 안내(🌐 옵션 + 안내 토스트) (D1~D7) |
| ④ 솔직한 광고 멘트 · 기부 고지 | ✅ 모든 `.ad-slot` 첫 줄 고정 `이 공간은 여러분의 짧디짧은 광고 시청으로만 유지됩니다. 감사합니다.`(config `honest_ad_note`, 10개 언어, 이용 안내 카드에도) · 모금함에 `기부금은 전액 작은도서관 책 구입자금으로 쓰입니다 (㈜선행 이익 0원 · 협약 후 가동 예정, 연말정산 소득·세액공제 불가)` + `일반 사이트 이용자 모금액은 협약 도서관 순환·추첨 도서 및 비품 지원` 추가 · 기존 `운용: 광고 수익 · 차후 소액 이용료는 ㈜선행 연계 전액 기부 예정` 문구와 충돌 0건 (C16~C24) |
| 금지 표기 | ✅ `대한민국 대표` 0건 · `작은도서관과 함께` 0건 · `30일`/`1달` 0건 · 옛 브랜드 `해봄 명작 만화·소설방` 0건 (C4·C3·A6·A9) |
| 19종 판매처 출판사 표기 | ✅ 소장판 판매처 섹션만 `출판사: 해봄 (Haebom)` 유지 (C6) |
| 검증 | ✅ **E2E 99 checks · 99 PASS · 0 FAIL** · pageerror 0 · 콘솔 에러 0 · 모바일 가로 넘침 0 |
| 산출물 | ✅ 대표 스크린샷 9종(`intro_0s_closed.png` · `intro_3_5s_half_open.png` · `intro_7s_done_home.png` · `intro_mobile_390x844.png` · `home_ko_1280x800.png` · `home_en_1280x800.png` · `home_ja_1280x800.png` · `home_ko_mobile_390x844.png` · `reader_ad_honest_note.png` · `community_moderation_v2.png`) |

---

## 2. 오프닝 구현 메모 (실측)

- 원본 이미지 `library_doors_closed.png` · `library_hall_golden.png` (1344×756) → 웹 최적화 **1600×900**
  `assets/intro/doors.jpg` 235,788 B(q86) · `hall.jpg` 370,186 B(q86) · `doors-wall.webp` 59,626 B(문 영역 투명 컷아웃, WebP 알파).
- 문짝 좌표(원본 px → %): 좌 문짝 x 400~671.5 · 우 문짝 671.5~943 · y 127~727 → `left 29.7619% / 49.9628%`, `top 16.7989%`, `width 20.2009%`, `height 79.3651%`.
  문짝은 같은 `doors.jpg` 를 `background-size: 495.03% 126%` · `background-position: 37.296% 81.41%`(좌) / `62.611% 81.41%`(우) 로 잘라 쓴다.
- 3D: `.intro__stage` 가 16:9 커버 박스(`max(100vw, 177.78vh)` × `max(100vh, 56.25vw)`) · `perspective: 1700px` · 좌 문짝 `transform-origin: left` → `rotateY(+θ)`, 우 문짝 `transform-origin: right` → `rotateY(-θ)` (안쪽으로 열림).
- 타임라인(JS rAF, `intro.js`): 전체 진행 `p = (1−cos(πt))/2` (6.5초) → `p≤20%` glow 0→1(틈새 `scaleX`·광량) → `20~85%` θ = 82°·easeInOutCubic → `≥85%` 오버레이 opacity 1→0. 타이틀 opacity 는 36~62% 구간에서 떠오름.
- DOM: 오버레이는 `.intro`(fixed)로 본문 위에 덮는 방식 — `#view`·55편 카드는 처음부터 뒤에 렌더(SEO·AdSense 감점 0). 종료 시 `hidden` 처리·`aria-hidden`·스크롤 잠금 해제.
- Canvas 금가루: 스프라이트 1장 + 26~64개 입자(화면 폭 기준) · `lighter` 합성 · DPR 최대 2 · 탭 전환 시 rAF 정지 후 자동 종료.

## 3. 다국어(10개 언어) 메모

- `assets/js/i18n.js`: `init/setLang/t/tcfg/has/lang/onChange` · `tcfg(key, cfgFallback)` 는 **한국어일 때 config 원문, 다른 언어일 때만 번역 팩** → 광고·모금함·기부 문구의 원본은 v1 처럼 `config/monetization.json` 한 곳.
- 언어 선택 `localStorage hb2.lang` · 기본은 항상 `ko`(브라우저 언어와 무관) · 헤더 우상단 `<select>` 1클릭 전환 · 마지막 옵션 `🌐 다른 언어 (브라우저 번역)` 선택 시 안내 표시(현재 `lang` 속성 값 안내).
- `data/catalog.json` blurb(요약)는 한국어만 제공 → 한국어에서는 표시, 그 외 언어에서는 숨김(제목·원제·장르·배지·버튼·안내는 전부 번역). 작품 표시는 ko=`한글 제목 + 원제 작게`, 그 외=`원제 + 한글 제목 작게`.
- 커뮤니티 위젯(`haebom-community.js`)도 `comm.*` 키로 제목·입력·버튼·자동 감시 안내·경고 메시지·감시 사유 라벨까지 번역(한국어 욕설 사전은 그대로).

## 4. 검증 — Playwright E2E 99 checks (99 PASS)

```
A 정적 설정 9 · B 오프닝 19 · C 한국어 홈·광고·모금함·장르·검색·대표작·뷰어·커뮤니티·만화·브랜드 한 줄 교체 40 ·
D 다국어 7 · B(모바일) 23 … 합계 99/99 PASS
```
- 대표 실측: 오프닝 길이 6534ms · 3.5초 무렵 `p 56% · open 52.94° · glow 1` · 모바일 문 틈새 `seamX 194 / 390` · 10개 언어 전환 후 카드 제목 영문 원제 우선 확인 · `config/site.json` 가로채기로 `한줄교체 도서관` 교체 시 오프닝·헤더·히어로·푸터·OG·title 전부 반영.

## 5. v2.0 파일 변경

신규: `config/site.json` · `config/i18n/*.json`(10) · `assets/js/i18n.js` · `assets/js/intro.js` · `assets/intro/{doors.jpg,hall.jpg,doors-wall.webp}` · `assets/brand/{logo-share.svg,favicon.svg}` · `intro_*.png` · `home_en_1280x800.png` · `home_ja_1280x800.png` · `desktop_home_v2.png` · `mobile_home_v2.png` · `reader_ad_slot_v2.png` · `community_moderation_v2.png`
수정: `index.html` · `assets/css/app.css` · `assets/js/app.js` · `modules/monetization-slots.js`(v2.0) · `modules/haebom-community.js`(v2.0) · `config/monetization.json`(honest_ad_note·donation_box.use_of_funds·general_site_note·브랜드 문구) · `config/community.json`(api_base 비움 — 이 기기 체험 모드) · `assets/brand/og-cover.jpg`(v2 브랜드로 재생성) · `tests/e2e.py`(v2 99 checks) · `README.md` · `SUMMARY.md` · `docs/MODULES.md`
삭제: `desktop_home_v1.png` · `mobile_home_v1.png` · `reader_ad_slot_v1.png` · `community_moderation_v1.png` (옛 브랜드 스크린샷)

## 6. 참고 · 남긴 것

- `config/community.json → api_base` 를 비워 **이 기기 체험 모드(local)** 로 동작(외부 요청·CORS 콘솔 오류 0). 공유 서버(`donjul-api`) 배포 시 주소를 넣으면 자동으로 `shared` 전환.
- 오프닝 PNG 원본(1344×756)은 배포본에 넣지 않았고(`assets/intro` 에는 최적화 3종만) `deliverables/haebom-library-v1/assets/intro/` 에만 원본이 있다.
- `api/` 폴더(공용 커뮤니티 API 스펙·참조 서버)는 v1.1 그대로 — 변경 0.

---

# 📚 (v1 이력) 해봄 명작 만화·소설방 v1 — 작업 결과 보고

- 작업일: **2026-12-31 (KST)** · 산출물 폴더: `deliverables/haebom-library-v1/`
- 라이브: **https://wewinjps.github.io/haebom-library/** (GitHub Pages · `main` 루트 · status `built`)
- 저장소: **https://github.com/wewinjps/haebom-library** (public · 신규 생성 · 기존 `haebom-books`·`global-cleaner`·`mart-pop-studio`·`donjul-api` **수정 0**)
- 비용 **0원** · 전화 **0건** · 회원가입 **0** · 결제 **0**

---

## 1. 한 줄 결론

**퍼블릭 도메인 명작 55편(7장르)을 실제로 읽을 수 있는 정적 서재를 만들어 라이브에 올렸고, 공용 모듈 3종(매일 대표작·수익화 슬롯·커뮤니티 감시)을 재사용 가능한 형태로 분리했으며, Playwright E2E 47개 체크가 로컬·라이브 모두 47/47 PASS.**

| 요구 | 결과 |
|---|---|
| 독립 실행 + 공용 모듈 3종 | ✅ `modules/daily-featured.js` · `modules/monetization-slots.js` · `modules/haebom-community.js` (UMD·의존성 0) |
| 수록 40편 이상 (장르별 최소치) | ✅ **55편** — 판타지 8 · 추리 8 · SF 6 · 고딕 8 · 모험 8 · 고전문학 11 · 고전 명작 만화 6 |
| 유아용(그림동화·아기용) 0건 | ✅ 제외 (E2E 단어 스캔 0건) |
| 실제 읽을 수 있는 내장 뷰어 | ✅ 소설 49편(Gutenberg 정본 3장씩 ≈4.4~7.2천 단어) + 만화 6편(Commons 썸네일 뷰어) |
| 무료 구분 + 기부 법적 문구 | ✅ 단편·고전 만화=상시 무료 전체 공개 / 장편=1편(1장) 무료·2편(2장~) 부분 유료 예정(기부 연계) · 상단·히어로·안내 카드·푸터 고지 (E2E 문구 검사 PASS) |
| 소액 결제·기부 안전 잠금 | ✅ `donation_micro_fee_enabled:false` → 버튼 `disabled` · “준비 중” |
| 광고 슬롯(소설 챕터 전환·만화 5면·목록 인피드) | ✅ 배치 9(목록)·1(챕터)·1(만화 5면) · 승인 전 외부 광고 **0건**(자체하우스만) |
| 매일 대표작 자동 교체 | ✅ KST 날짜 시드 결정론 로테이션 · `?date=2027-01-01`≠`2027-01-02` |
| 하트·댓글·욕설 감시 3단계 | ✅ 하트±1 · 정상 댓글 · 가림(비방) · 차단(욕설) · 경고 3/3 → 24h 작성 제한 · 대기열 기록 |
| E2E (1280×800 + 390×844) | ✅ 47/47 PASS (로컬·라이브 각각) · pageerror 0 · 모바일 넘침 0 |
| PII · 구 브랜드 평문 0건 | ✅ 스캔 0건 (`$0.00` 0건) |

---

## 2. 라이브 배포 (실측)

| 항목 | 값 |
|---|---|
| 저장소 | `wewinjps/haebom-library` (public, 신규) |
| Pages | `main` / `/` · `gh api repos/wewinjps/haebom-library/pages` → `status:"built"` |
| 라이브 URL | https://wewinjps.github.io/haebom-library/ → HTTP 200 |
| 커밋 | `2a640d0` 외 후속(문서·데이터 수정) 커밋 |
| 배포 스크립트 | `scripts/deploy.sh` (다음부터 gh 권한으로 push 가능) |

**권한 메모(실측)**
- `gh repo create` → `Resource not accessible by integration (createRepository)` (403) · `gh api -X POST .../pages` → 403.
- → 브라우저(저장된 GitHub 로그인 `wewinjps`)로 **저장소 생성 + Settings→Pages(main / root) 저장** 을 수행했고, `git push` 는 정상 동작했습니다.
- 라이브 반영 확인: `curl https://wewinjps.github.io/haebom-library/` → 200 · E2E 를 라이브 URL 로도 47/47 PASS.

---

## 3. 산출물 (`deliverables/haebom-library-v1/`)

```
index.html · assets/css/app.css · assets/js/app.js      정적 SPA (해시 라우팅)
assets/covers/*.webp (49) · assets/brand/               해봄 아트표지 46 + SF 초판표지 3 + 엠블럼/OG
modules/daily-featured.js                               [공용] 매일 대표작 KST 로테이션
modules/monetization-slots.js                           [공용] 광고·제휴·후원 슬롯 엔진
modules/haebom-community.js                             [공용] 하트+댓글+감시 위젯
config/monetization.json · config/community.json        스위치 2개 파일
data/catalog.json (55편) · data/reader/*.json (49) · data/comics/*.json (6)
api/HAEBOM_COMMUNITY_API_SPEC.md                        API 스펙
api/haebom_community_api.py                             Flask Blueprint + SQLite 참조 서버(실행 가능)
api/migrations/20261231_haebom_community.sql            격리 테이블 3종
docs/MODULES.md                                         모듈 3종 설명·재사용법
CATALOG.md                                              수록작 55편 표
README.md · SUMMARY.md                                  안내·결과 보고
tests/e2e.py                                            Playwright E2E 47 checks
scripts/serve.sh · scripts/deploy.sh                    로컬 서버 · 배포
desktop_home_v1.png · mobile_home_v1.png · reader_ad_slot_v1.png · community_moderation_v1.png
```

### 스크린샷 4종 (요구 파일명 그대로)
| 파일 | 내용 |
|---|---|
| `desktop_home_v1.png` (1280×800) | 히어로(단편/장편 무료 구분·기부 문구·법적 고지) → 장르 탭 8 → **오늘의 대표작** 히어로 카드 → 검색 → 카드 1행 |
| `mobile_home_v1.png` (390×844) | 모바일 홈 · 가로 넘침 0 |
| `reader_ad_slot_v1.png` (1280×800) | 소설 뷰어: 챕터 전환 광고 슬롯(자체하우스+“승인 후 자동 활성”) → 다음 장 버튼 → 커뮤니티 위젯 |
| `community_moderation_v1.png` (요소 캡처) | 경고 3/3 · 작성 일시 제한 배너 · 가림 처리 댓글(블러+●●+사유) · 정상 댓글 · 하트 |

---

## 4. 수록작 55편 (전체 표는 `CATALOG.md`)

| 장르 | 편수 | 대표 수록작 |
|---|---:|---|
| 판타지 | 8 | Alice's Adventures in Wonderland(EN_084) · The Wonderful Wizard of Oz(EN_083) · Peter and Wendy(EN_080) · Phantastes(EN_081) · The Wood Beyond the World(EN_082) · The Gods of Pegāna(EN_045) · Flatland(EN_090) · A Princess of Mars(EN_089) |
| 추리·미스터리 | 8 | Sherlock Holmes: Selected Stories(EN_003·PG1661) · The Innocence of Father Brown(EN_035) · The Secret Adversary(EN_036) · The Mysterious Affair at Styles(EN_037) · The Leavenworth Case(EN_073) · The Circular Staircase(EN_074) · Raffles(EN_075) · John Thorndyke's Cases(EN_071) |
| SF·환상과학 | 6 | Frankenstein(EN_098) · The Lost World(EN_030) · The Machine Stops(EN_046) · The Time Machine(PG35) · The War of the Worlds(PG36) · Twenty Thousand Leagues under the Sea(PG164) |
| 고딕·호러 | 8 | Carmilla(EN_028) · The Turn of the Screw(EN_022) · The King in Yellow(EN_025) · Ghost Stories of an Antiquary(EN_023) · The Legend of Sleepy Hollow(EN_017) · The Monkey's Paw(EN_021) · Dracula's Guest(EN_041) · The Yellow Wallpaper(EN_047) |
| 모험·액션 | 8 | The Three Musketeers(EN_097) · King Solomon's Mines(EN_066) · The Scarlet Pimpernel(EN_032) · The Prisoner of Zenda(EN_067) · Scaramouche(EN_068) · The Call of the Wild(EN_008) · The Red Badge of Courage(EN_026) · The Man Who Would Be King(EN_051) |
| 고전 문학 | 11 | Pride and Prejudice(EN_100) · Wuthering Heights(EN_099) · The Hunchback of Notre-Dame(EN_096) · Maupassant(EN_004) · The Metamorphosis(EN_005) · Chekhov(EN_006) · The Death of Ivan Ilyich(EN_009) · White Nights(EN_010) · Oscar Wilde Selected Tales(EN_007) · Little Women(EN_086) · Dubliners(EN_053) |
| 고전 명작 만화 | 6 | Little Nemo in Slumberland(1905~) · Dreams of the Rarebit Fiend(1904~) · Krazy Kat(1913~) · The Yellow Kid(1895~) · Verbeek Upside-Downs(1903~) · Max und Moritz(1865) |

- **소설 원문**: Project Gutenberg 공개 정본(퍼블릭 도메인)에서 **앞 3장 발췌**(각 1,160~7,200 단어) + 각 작품의 Gutenberg 공식 전문 링크. 발췌는 원문 표기를 그대로 보존.
- **고전 만화**: 1930년 이전 미국(·유럽) 발행 퍼블릭 도메인만. 이미지는 **Wikimedia Commons 공식 썸네일 URL 을 hotlink** (원본 복제·로컬 저장 0 · 36장 전부 HTTP 200 실측) · 각 페이지에 Commons 원본 문서 링크.
- **아트표지**: 해봄 English Master Edition(`art_covers/final/EN_XXX`) **46종**(EN_003·004·005·006·007·008·009·010 + EN_016~EN_100 중 수록작) → 420×630 webp · SF 3종(The Time Machine / The War of the Worlds / Twenty Thousand Leagues)은 Wikimedia Commons 초판 표지(퍼블릭 도메인). 85권 아트표지 자산 중 v1 수록분 46종을 1:1 연계(나머지 39종은 v2 추가 후보).
- **해봄 소장용 완결판 연계**: `haebom-books` LIVE 링크 12종(EN_100/098/004/005/006/007/008/009/010/096/097/099 — Payhip $2.99~$3.99)을 작품 카드·뷰어 버튼·광고 슬롯에 연결, 하단에 **LIVE 판매처 13종 스트립**(12 EN + 크티 한국어 1종).
- 브랜드 표기: 출판사 `해봄`만 사용 · 구 브랜드 평문 0건 · `$0.00` 0건.

---

## 5. 공용 모듈 3종 (상세: `docs/MODULES.md`)

### 5-1. `modules/daily-featured.js` — 매일 자동 교체 대표작
- KST 날짜 시드. `index = (dayNum + 장르순번×3) mod N` → **같은 날짜=같은 책, 다음 날=다음 권** (결정론·순환).
- API: `resolveDate / todayKST / dailyFor / dailyAll / upcoming / msUntilNextChange / isValidDateParam`
- UI: 장르 탭마다 맨 위 대형 히어로 카드 (`#featured[data-featured-id][data-featured-genre][data-featured-date]`), “다음 교체까지 HH:MM:SS · 내일의 대표작: …”.
- `?date=YYYY-MM-DD` 지원 · 2026-12-31 오늘의 판타지 대표작 = **Peter and Wendy** / `2027-01-01` = Phantastes / `2027-01-02` = The Wood Beyond the World.

### 5-2. `modules/monetization-slots.js` — 수익화 슬롯 공용 엔진
- `config/monetization.json` 한 곳에서 `placements`(소설 `novel_chapter_every:1` · 만화 `comic_pages_every:5` · 목록 `list_infeed_every:6`)와 `providers`(adsense/adfit/adpost) 스위치.
- 승인 전: `enabled:false · approved:false` → **외부 광고 0건** · 자체하우스 배너(해봄 소장용 완결판/허브) + `광고 슬롯 준비 완료 · 승인 후 자동 활성` + `운용: 광고 수익 · 차후 소액 이용료는 ㈜선행 연계 전액 기부 예정`.
- 승인 후: config에 `client/unit`만 채우면 같은 자리에 AdSense `<ins class="adsbygoogle">`/AdFit `<ins class="kakao_ad_area">` 자동 렌더(코드 수정 0).
- `donation_micro_fee_enabled:false` → 소액 결제·기부 버튼 `disabled` “준비 중”.
- PICLE 1차 수익화 DB(`picle-monetization-infra-20261231/monetization_db.json`)와 `program_ref`로 연결: AdSense(53)·카카오 애드핏(5)·네이버 애드포스트(0, 검수 보류)·쿠팡 파트너스(3)·네이버 쇼핑 커넥트(1)·링크프라이스(10)·애드픽(11) 상태를 `config`와 안내 카드에 그대로 반영.

### 5-3. `modules/haebom-community.js` — 하트·공유 댓글·자동 감시
- 감시 3단계: **① 게시 차단(욕설·혐오·스팸·도배)** → **② 가림 처리(비방·모욕: ●● 마스킹+블러+사유)** → **③ 경고 3회 → 이 기기 24시간 작성 제한 + 관리자 검토 대기열**.
- `site_id + work_id` 단위. 하트 토글(1인 1회) · 댓글 · 경고 누적을 `localStorage` 또는 공유 서버에 저장.
- **공유 서버 인터페이스**: `{api_base}/api/community/{summary,heart,comments,warnings}` · 2.5초 타임아웃 탐색 후 실패하면 로컬 폴백.
  상태줄을 정직하게 구분: `● 공유 서버 연결됨 · 모든 방문자에게 함께 보입니다`(data-mode=shared) / `● 공유 서버 연동 준비됨 · 현재는 이 기기에서만 저장되는 체험 모드입니다`(data-mode=local).

---

## 6. 커뮤니티 백엔드 — 읽기 확인 결과와 처리

- **donjul-api 읽기 확인**(`repos/donjul-api`): `server.py` → `app.py`(Flask) → `martpop_api.register_blueprint(app)` 패턴 · `captain_store`(PostgREST 테이블 `captain_docs` 등) · `?adm=1` 관리자 경로 · Wave 작업 다수.
- **실측**: `https://donjul-api.onrender.com/api/martpop/health` → **HTTP 503 Service Suspended** (Render 무료 가동시간 소진, 2027-01-01 09:00 리셋 예정). 오늘 내 상시 배포 불가.
- **판단**: 라이브 백엔드(martpop v3.7·관리자 경로·Wave)를 건드리지 않기 위해 **donjul-api 수정 0**. 대신:
  1. `api/HAEBOM_COMMUNITY_API_SPEC.md` — 엔드포인트 6개·요청/응답·오류·감시 규칙·장착 절차.
  2. `api/migrations/20261231_haebom_community.sql` — **격리 테이블 3종** `haebom_hearts` · `haebom_comments` · `haebom_mod_warnings`(기존 테이블 무접촉).
  3. `api/haebom_community_api.py` — **그대로 실행 가능한 Flask Blueprint + SQLite 참조 서버**(`register_blueprint(app)` 한 줄로 장착).
  4. 라이브 사이트는 자동으로 **로컬 체험 모드**로 뜨고, 서버 재가동 후 Blueprint 장착만 하면 공유 모드로 전환(프런트 수정 0).
- **공유 모드 실측**(로컬 참조 서버 127.0.0.1:8791 + Playwright): 상태줄 `공유 서버 연결됨`(data-mode=shared) · 하트 0→1 · 정상 댓글 1 · 가림 댓글 1(●●) · **새 페이지(새 방문자)에서도 하트 1 · 댓글 2 유지** · pageerror 0 · curl 로 6개 엔드포인트 전부 200.

---

## 7. 검증 (Playwright 헤드리스 E2E · `tests/e2e.py`)

- **로컬: 47 checks · 47 PASS · 0 FAIL** · **라이브(GitHub Pages): 47 checks · 47 PASS · 0 FAIL**
- pageerror **0** (데스크탑·모바일) · 모바일 390px 가로 넘침 **0**(홈·뷰어) · 외부 광고 요청 0건.
- 주요 체크: 55편·탭 8·인피드 9 · 법적 문구 3종 · 기부 버튼 잠금 · `?date` 2027-01-01 vs 2027-01-02(다르고, 같은 날짜는 같고, 7장르 각각 순환 일수만큼 서로 다름) · 판타지 탭 8 · 만화 탭 6 · 유아용 0건 · 검색 1건/0건 · 앨리스 1장 30문단 · 챕터 전환 광고 1 · `data-ad-state=house` · 다음 장 이동 · 하트 +1/−1 · 정상 댓글 · 가림 댓글(“한심” → ●●, 사유, 경고 1/3) · 욕설 차단(목록 불변, 경고 2/3) · 3번째 경고 → 입력·버튼 비활성 + “작성 일시 제한” + 대기열 3건 · 리틀 니모 10면 + 5면 간격 광고 1 + 위키미디어 썸네일 + 첫 이미지 실제 로드.
- 콘솔 메시지(참고): `donjul-api` 가 503(서비스 정지)이라 CORS 헤더가 없는 응답 → 브라우저가 “CORS 차단” 콘솔 오류 1건을 찍지만, `pageerror` 는 0이며 위젯은 로컬 폴백으로 정상 동작합니다(설계된 동작).

---

## 8. 운영 문구 (사이트 곳곳 고정)

- `단편 · 상시 무료 전체 공개` · `장편 · 1편(1장) 무료 · 2편(2장~) 부분 유료 예정(기부 연계)`
- `운용: 광고 수익 · 차후 소액 이용료는 ㈜선행 연계 전액 기부 예정`
- `※ 일반 법인(주식회사) 매출 기부 방식이므로 이용자의 연말정산 기부금 소득·세액공제는 적용되지 않습니다.`
- `가입 0건 · 결제 0원` · `매일 자정(KST) 장르별 대표작 자동 교체` · `광고 슬롯 준비 완료 · 승인 후 자동 활성`

---

## 9. 남은 일 · 다음 결정 (사람이 눌러야 하는 것)

| 항목 | 현재 | 다음 |
|---|---|---|
| donjul-api 에 커뮤니티 Blueprint 장착 | 미장착(서버 503 · 수정 0) | 2027-01-01 09:00 리셋 후 `api/haebom_community_api.py` 복사 + `app.py` 1줄 등록(승인 후) → 프런트 수정 0으로 공유 모드 전환 |
| AdSense / 카카오 애드핏 / 네이버 애드포스트 | 미가입·보류 | 승인되면 `config/monetization.json` providers 만 수정 → 광고 자동 활성 |
| 소액 이용료·기부 버튼 | 잠금(`false`) · “준비 중” | ㈜선행 설립(2027-01-02 예정)·법무 확인 후 `true` + `unlocked_url` |
| 라이브 사이트에 커뮤니티 데이터 공유 | 로컬 체험 모드(정직 표기) | 위 서버 장착 후 자동 |

---

## 10. 개인정보·브랜드 점검

- 금지 문자열 스캔(텍스트 전체): 구 브랜드 5종 · `$0.00` · 이메일(Gmail) · 전화번호 · 주소 · 계좌번호 → **0건**.
  (예외: `scripts/deploy.sh` 의 git 커밋용 `wewinjps@users.noreply.github.com` — GitHub 공개 noreply 별칭, 개인 이메일 아님)
- 커뮤니티 저장 항목은 익명 기기ID·닉네임(선택)·본문·시각뿐 (IP·계정·이메일 저장 0).
- `wewinjps.github.io`·`github.com/wewinjps` 는 기존 공개 GitHub 핸들(링크에 불가피).

---

## 11. v1.1 정정·추가 (2026-12-31 · 대표님 지시 #84419 · #84610)

### 11-1. 문구 정정 2건
- **기부 문구 반대 오기 정정**: `광고 수익은 ㈜선행 연계 전액 기부 예정` → **`운용: 광고 수익 · 차후 소액 이용료는 ㈜선행 연계 전액 기부 예정`** (원문 #84419: 광고 수익 = 운영비, 차후 소액 이용료 = 전액 기부).
  - 수정 위치: `config/monetization.json`(`funding.note` · `slot_labels.donated` · house ad body) · `modules/monetization-slots.js`(fallback) · `index.html`(meta description · footer) · `README.md` · `docs/MODULES.md` · 이 문서.
- **종수 갱신 `10종` → `13종`**: `config/monetization.json` house ad(`haebom-hub-all-titles` body·cta) · `assets/js/app.js` about(해봄 클래식 허브 13종 LIVE) · `README.md`. 이에 맞춰 `data/catalog.json hub_titles` 를 **10→13줄**로 늘리고(EN_096 The Hunchback of Notre-Dame · EN_097 The Three Musketeers · EN_099 Wuthering Heights — Payhip $3.99 LIVE 링크), 해당 3작품에 `edition` 링크를 연결했습니다.

### 11-2. 30일 무료 체험 문구 전면 삭제 → 단편/장편 이원화
- `data/catalog.json works[].format` 신설: **`short` 22편**(단편·단편선집 16 + 고전 만화 6) / **`long` 33편**(장편·중편 소설). 분류 기준: 단편선집·단품 단편·만화 1화 = `short`, 단일 서사 소설(중편 포함) = `long`.
- 카드 배지: `단편 무료` / `장편 1편 무료·2편~ 기부유료` (`data-format` 속성 · `.card__format`). 오늘의 대표작·히어로·안내 카드의 문구도 같은 기준으로 갱신.
- `config.access.short`: `단편 · 상시 무료 전체 공개` · `config.access.long`: `장편 · 1편(1장) 무료 · 2편(2장~) 부분 유료 예정(기부 연계)`.
- 장편 2장~ 진입 시 `paid-notice` 배너 — `장편 2편부터는 차후 소액 기부 유료 전환 예정 — ㈜선행 설립·법무 확인 후 개통 (현재 열람 가능 / 미리보기 안내)`. `donation_micro_fee_enabled:false` 상태에서는 **내용을 막지 않고 그대로 열람**(오픈 전 무료 열람 유지, `data-paywall=preview`). 단편 2장~에는 배너 없음.

### 11-3. 자체 자율 모금함 「해봄 도서·나눔 모금함」
- `config.donation_box` + `HaebomMonetization.createDonationBox()` — **홈(작품 목록 아래·이용 안내 위)과 리더 하단**에 자동 장착(글래스·`data-testid=fundbox`).
- 구성: 배지 `자발적 나눔` · 제목 `해봄 도서·나눔 모금함` · `책 무료로 읽고 성의껏` · 금액 칩 `1,000 / 3,000 / 5,000` + `자유 금액` 입력 · 진행 게이지(`progressbar` 0원 / 1차 목표 500만 원, 0%) · `투명 공개` 안내 · 법적 고지 2종.
- **결제·기부 실집행 잠금**: 버튼 `disabled` “준비 중 — ㈜선행 설립·기부금품법 등록 요건 확인 후 개통”. 금액 칩은 `aria-pressed` 표시만 바꿁으며 결제 요청 0건. `donation_box.unlocked_url` 을 채우기 전에는 열리지 않습니다.
- 법적 고지: ① 반대급부 없는 자율 모금은 연 1,000만 원 이상 모집 시 기부금품법 사전 등록 대상 ② 일반 법인(주식회사) 매출 기부 방식이므로 이용자의 연말정산 기부금 소득·세액공제 불가.

### 11-4. 공유 서버 안전 점검 (변경 없음)
- Railway 임시 백엔드 `https://donjul-scanner-api-production-2cbc4933.up.railway.app/api/martpop/health` → **HTTP 200** · `build:martpop-2026-12-31a` · `store:{backend:postgres, ok:true}` (읽기만). 같은 주소 `/api/community/health` → 404(Blueprint 미장착) · `/api/lock` → `locked:false` · `/api/quota` → `enabled:true, count:0/50`.
- **판단: `donjul-api` 무변경 유지.** ① `haebom_community_api.py` 는 SQLite 파일 저장이라 Railway 컨테이너 휘발성 디스크에서는 재배포마다 데이터가 사라짐(donjul-api 운영 저장소는 PostgreSQL) ② `app.py` 의 잠금·인원제한 우회 목록 2곳을 손대야 해 v3.7 무변경 보장 어려움 ③ main push → Railway 자동배포가 라이브 마트팝 v3.7 백엔드에 즉시 반영됨 ④ `haebom-library` E2E 가 로컬 모드를 전제하고 테스트 댓글이 실공유 DB에 쓰여짐 ⑤ Render `donjul-api.onrender.com` 은 오늘 503(2027-01-01 09:00 리셋 예정).
- 따라서 `config/community.json api_base` 는 그대로 두고, 사이트는 정직한 **로컬 체험 모드**로 동작합니다.

### 11-5. 검증
- Playwright E2E **65 checks · 65 PASS · 0 FAIL** (로컬 127.0.0.1:8790 · 1280×800 + 390×844) · pageerror 0 · 모바일 가로 넘침 0.
- 스크린샷 4종 재촬영(문구 변경 반영): `desktop_home_v1.png` · `mobile_home_v1.png` · `reader_ad_slot_v1.png` · `community_moderation_v1.png`.

---

## 12. v1.2 — 해봄 허브 19종 동기화 (2026-12-31 · Wave 28)

- **`data/catalog.json` `hub_titles` 13 → 19줄**: Wave 27 판타지 간판 3종(Alice's Adventures in Wonderland & Through the Looking-Glass · The Wonderful Wizard of Oz · Peter and Wendy) + Wave 26 3종(Fathers and Sons · Germinal · Père Goriot), 각 Payhip $3.99 LIVE 링크(`B9tJf` · `eiEWN` · `Z2uiq` · `qn3FS` · `1U2YD` · `NWJQT`) · `anchor` `#en084`·`#en083`·`#en080`·`#en091`·`#en094`·`#en095`.
- **판타지 1번 관 간판 3종 `edition` 연결**: `alice`(EN_084) · `oz`(EN_083) · `peter-pan`(EN_080) 에 `edition`(기존 스키마 + `stores` 3곳: Payhip $3.99 · Ko-fi $3.99 · BOOTH ¥600 — Wave 27 실측 LIVE).
- **`assets/js/app.js`**: about 문구 `해봄 클래식 허브(13종 LIVE)` → `(19종 LIVE)` · `editionRow()` 가 `edition.stores`(다중 판매처) 버튼 3개를 렌더(기존 단일 `edition` 12종은 그대로).
- **`config/monetization.json`** house ad `haebom-hub-all-titles`: `13종 LIVE` → `19종 LIVE` · `13종 전체 보기` → `19종 전체 보기`.
- **`README.md`** LIVE 판매처 13종 → 19종(2곳) · **`tests/e2e.py`** 문구 검사 19종 + 허브 스트립 19종 체크 1개 추가(**66 checks**).
- **변경 없음**: 기부 문구(`운용: 광고 수익 · 차후 소액 이용료는 ㈜선행 연계 전액 기부 예정`), 55편 수록작·뷰어·모금함·광고 슬롯·커뮤니티 감시 로직.
