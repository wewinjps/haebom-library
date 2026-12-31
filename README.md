# 책을 나누다 · 모두의 도서관 (v2.0)

저작권료 0원 **퍼블릭 도메인 명작 55편**(판타지·추리·SF·고딕·모험·고전문학·고전 명작 만화)을 읽는
정적 서재. **단편·고전 만화 = 상시 무료 전체 공개** · **장편 = 1편(1장) 무료 · 2편(2장~) 부분 유료 예정(기부 연계)** · **운용: 광고 수익 · 차후 소액 이용료는 ㈜선행 연계 전액 기부 예정**.

> ● 브랜드 표기는 `config/site.json` 의 `brand_name` · `tagline` **한 줄**로 바꿉니다(현재 `책을 나누다` / `모두의 도서관`). 다른 9개 언어 표기는 `config/i18n/*.json` 의 `brand.name` · `brand.tagline`.
> ● `data-format` 기준: `short` 22편(단편·단편선집·고전 만화 6편) / `long` 33편(장편·중편 소설).
> ● 자발적 자율 모금 「책을 나누다 도서·나눔 모금함」(홈·뷰어 하단) — 실제 결제는 잠금(`disabled`) 상태 그대로 `0원`.
> ① 반대급부 없는 자율 모금은 연 1,000만 원 이상 모집 시 기부금품법 사전 등록 대상입니다.
> ② 일반 법인(주식회사) 매출 기부 방식이므로 이용자의 연말정산 기부금 소득·세액공제는 적용되지 않습니다.
> ● 소장판 판매처 19종 연결 섹션의 출판사 표기만 `해봄 (Haebom)` 유지.

- 라이브: https://wewinjps.github.io/haebom-library/
- 프런트: 순수 정적 (HTML + CSS + 바닐라 JS · 빌드 도구 0 · 외부 CDN 0)
- 비용 0원 · 회원가입 0 · 결제 0 · 전화 0

## v2.0 새 기능

| 기능 | 내용 | 위치 |
|---|---|---|
| **황금빛 도서관 문 오프닝 (6.5초)** | 닫힌 양여닫이 문이 실측 틈새(49.96%)에서 좌·우 두 짝으로 갈라져 CSS 3D `rotateY`로 천천히 안쪽으로 열림 → 뒤의 황금빛 대도서관 · 볼류메트릭 광선 · Canvas 금가루 · 중앙 금박 타이틀 `책을 나누다 / 모두의 도서관` · 하단 `0→100%` 로딩 바. 0~20% 틈새 황금빛 강조 → 20~85% 양문 열림 → 85~100% 빛이 퍼지며 서재로 페이드 인 | `assets/js/intro.js` · `assets/css/app.css` · `assets/intro/*` |
| 오프닝 제어 | 우측 상단 **건너뛰기**(Esc) · 같은 세션(`sessionStorage hb2.intro.seen`) 자동 스킵 · 헤더 `🚪` **오프닝 다시 보기** · `prefers-reduced-motion: reduce` 존중 · 모바일 390×844 정중앙 정렬 | `intro.js` |
| **브랜드 설정 분리** | `config/site.json` → `brand_name` · `tagline` · `default_lang` · `intro` — UI 제목·인트로 문구·헤더·히어로·푸터·OG·`<title>` 한 줄 교체 | `config/site.json` |
| **한국어 기본 + 10개 언어** | `ko`(기본) · `en` · `ja` · `zh-CN` · `zh-TW` · `es` · `fr` · `de` · `pt` · `hi` — 헤더, 장르 탭, 배지, 검색, 대표작, 모금함, 광고 멘트, 푸터, 이용 안내, 오프닝, 뷰어, 커뮤니티 위젯까지 번역. 한국어는 한글 제목 우선(원제 작게), 그 외 언어는 원제 우선. `<html lang>` 전환 · 미지원 언어는 브라우저 번역 안내 | `assets/js/i18n.js` · `config/i18n/*.json` |
| **솔직한 광고 직전 멘트** | 모든 광고 슬롯·하우스 배너 최상단 고정: `이 공간은 여러분의 짧디짧은 광고 시청으로만 유지됩니다. 감사합니다.` (config `honest_ad_note` · 10개 언어) | `modules/monetization-slots.js` |
| **기부·모금함 고지 정밀화** | `기부금은 전액 작은도서관 책 구입자금으로 쓰입니다 (㈜선행 이익 0원 · 협약 후 가동 예정, 연말정산 소득·세액공제 불가)` + `일반 사이트 이용자 모금액은 협약 도서관 순환·추첨 도서 및 비품 지원` | `config/monetization.json → donation_box.use_of_funds / general_site_note` |

## 폴더 구조

```
index.html                     단일 페이지 (해시 라우팅: #/ · #/g/<genre> · #/read/<id>/<ch>) · 정적 한국어 기본값
assets/css/app.css             딥그린+골드 테마 · 반응형(390~1440+) · v2 오프닝/헤더 컨트롤/솔직 멘트 CSS
assets/js/app.js               라우터·홈·뷰어(소설/만화)·i18n·모듈 연결
assets/js/i18n.js              [v2] 번역 팩 로더 · t() / tcfg() / setLang() · <html lang> 전환
assets/js/intro.js             [v2] 황금빛 문 오프닝(6.5초) · Canvas 금가루 · 건너뛰기/다시 보기/세션 스킵
assets/intro/                  [v2] doors.jpg · hall.jpg (1600×900 JPEG q86) · doors-wall.webp (문 영역 투명 컷아웃)
assets/covers/*.webp (49)      해봄 English Master Edition 아트표지(EN_001~100) 축소본 + SF 3종 초판 표지
assets/brand/                  logo-share.svg · favicon.svg · og-cover.jpg (v2 브랜드) · 해봄 엠블럼(logo-*.png)
modules/
  daily-featured.js            [공용] KST 날짜 시드 매일 대표작 로테이션 엔진
  monetization-slots.js        [공용 v2] config 한 곳으로 광고·후원 슬롯 일괄 ON · 솔직 멘트 · 모금함 · 다국어
  haebom-community.js          [공용 v2] 하트 + 공유 댓글 + 욕설·비방 자동 감시(차단/가림/경고 3→제한) · 다국어
config/
  site.json                    [v2] 브랜드(brand_name · tagline) · default_lang · intro 설정
  i18n/{ko,en,ja,zh-CN,zh-TW,es,fr,de,pt,hi}.json   [v2] 10개 언어 UI 번역 팩(각 200키)
  monetization.json            광고·제휴·후원·기부 스위치 (donation_micro_fee_enabled: false · honest_ad_note)
  community.json               커뮤니티 API 주소·감시 한도 (api_base 비어 있으면 이 기기 체험 모드)
data/
  catalog.json                 수록 55편 메타(genre·format short/long) + 장르 7 + 해봄 LIVE 판매처 19종
  reader/<id>.json (49)        소설 발췌(Project Gutenberg 정본, 3장≈4.4~7천 단어)
  comics/<id>.json (6)         만화 6편 페이지(Wikimedia Commons 공식 썸네일 URL · 로컬 저장 없음)
api/                           커뮤니티 API 스펙 · 로컬 참조 서버(SQLite)
docs/MODULES.md                공용 모듈 설명서(재사용법)
CATALOG.md                     수록작 55편 표(자동 생성)
tests/e2e.py                   Playwright 헤드리스 E2E (v2 · 99+ 체크)
scripts/serve.sh · deploy.sh   로컬 서버 · GitHub Pages 배포
intro_*.png · home_*.png · reader_ad_slot_v2.png · community_moderation_v2.png   v2 대표 스크린샷
SUMMARY.md                     v2.0 작업 결과 보고서 (뒤에 v1 이력)
```

## 로컬 실행

```bash
./scripts/serve.sh 8790          # http://127.0.0.1:8790/
# 또는
python3 -m http.server 8790 --directory .
```

## 테스트

```bash
python3 -m http.server 8790 --bind 127.0.0.1 --directory . &
python3 tests/e2e.py                       # v2 checks (데스크탑 1280×800 + 모바일 390×844 + 다국어 10개 언어)
SHOTS_DIR=/tmp/shots python3 tests/e2e.py  # 스크린샷 저장 위치 지정
# 필요: pip playwright + chromium (LD_LIBRARY_PATH 로 NSS 라이브러리가 필요할 수 있음)
```

## 설정 한 곳으로 바꾸는 것들

| 하고 싶은 것 | 고칠 곳 |
|---|---|
| **사이트 이름·슬로건 (한국어)** | `config/site.json → brand_name` · `tagline` (오프닝·헤더·히어로·푸터·OG·`<title>` 동시 반영) |
| 다른 언어 사이트 이름·슬로건 | `config/i18n/<lang>.json → brand.name` · `brand.tagline` |
| 기본 언어 | `config/site.json → default_lang` (기본 `ko`) |
| 오프닝 길이·문 열림 각도 | `config/site.json → intro.duration_ms` (6500) · `intro.door_open_deg` (82) |
| 오프닝 이미지 교체 | `assets/intro/doors.jpg` · `hall.jpg` · `doors-wall.webp` + `assets/css/app.css` 의 `.intro-door` 좌표(%) |
| 광고 네트워크 켜기(AdSense/AdFit/애드포스트) | `config/monetization.json → providers.<name>.enabled/approved/client` |
| 광고 간격(챕터/만화 면/목록 카드) | `config/monetization.json → placements` |
| 솔직한 광고 멘트 | `config/monetization.json → honest_ad_note` (+ `config/i18n/*.json → ad.honest`) |
| 자체하우스 배너 교체 | `config/monetization.json → house_ads` |
| 소액 이용료·기부 버튼 열기 | `config/monetization.json → donation_micro_fee_enabled: true` + `unlocked_url` |
| 모금함 문구·금액 칩·목표·기부금 사용처·법적 고지 | `config/monetization.json → donation_box` (실제 결제는 `unlocked_url` 을 채워야 열림) |
| 단편/장편 무료 구분 문구 | `config/monetization.json → access.short / access.long` · 작품별 `data/catalog.json → works[].format` |
| 감시 경고 한도·제한 시간 | `config/community.json → moderation.warn_limit / restrict_hours` |
| 공유 커뮤니티 서버 주소 | `config/community.json → api_base` (비우면 이 기기 체험 모드) |

## 데이터 출처·권리

- **소설 49편**: Project Gutenberg 공개 정본(퍼블릭 도메인)에서 앞부분 발췌. 전문 링크는 각 작품의 Gutenberg 공식 페이지.
- **고전 만화 6편**: 1930년 이전 미국(및 유럽) 발행 퍼블릭 도메인(Little Nemo 1905~ · Dreams of the Rarebit Fiend 1904~ ·
  Krazy Kat 1913~ · The Yellow Kid 1895~ · Verbeek Upside-Downs 1903~ · Max und Moritz 1865). 이미지는
  Wikimedia Commons **공식 썸네일 URL 을 그대로 불러오기**만 하며 원본을 복제 저장하지 않는다. 각 페이지에 원본 문서 링크 표시.
- **아트표지 46종 + SF 초판표지 3종**: 해봄 English Master Edition(`EN_001~EN_100`) 아트표지 축소본 46종, SF 3종은 Wikimedia Commons 초판 표지(퍼블릭 도메인).
- **해봄 소장용 완결판** 구매 링크 19종은 `https://wewinjps.github.io/haebom-books/` 의 LIVE 판매처 그대로 사용.
- **오프닝 이미지(문·대도서관)**: 이 프로젝트를 위해 생성한 자체 이미지(해봄 보유). 웹용 1600×900 JPEG/WebP 로 최적화해 배포.
