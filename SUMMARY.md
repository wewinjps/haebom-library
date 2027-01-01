# 책을 나누다 v2.2 — 개편 요약 (2027-01-01)

## 한 줄 요약
「책을 나누다 · 모두의 도서관」을 **긴급 개선(v2.2)** 했다 — ① 링크 공유 미리보기(OG) 구 배너 잔재 제거 + 새 배너 ② 매 접속 10초 황금빛 문 오프닝 + 클라이맥스 ③ 카드·상세 버튼을 `읽기 전용`/`듣기 전용`만으로 단순화(PDF 저장 제거) ④ 화면 가득 1장씩 넘기는 큰 글자 e북 리더 ⑤ 웹 수준 복사·저장·인쇄 방지 + 가림막·워터마크 ⑥ 표지 잔재(`꿀팁노트`·`웹툴마켓`·`$0.00`) 전수 패치, 공개 저장소 `.pdf` 0건.

## 1. 링크 공유 미리보기(OG) · 구 배너 잔재 제거
- 새 OG 배너 **`assets/og-books-shared-v22.jpg`**(1200×630 · 182KB) — `assets/hero/library-hero.webp` 기반, 텍스트 `책을 나누다` / `모두의 도서관` / `책으로 세상을 잇는 사회적 가치 플랫폼` / `한국어 완역 고전 56권 · 성우 오디오북 7종 · 무료 열람`.
- 파일명을 새로 바꿔(`og-books-shared-v22.jpg?v=22`) 채팅 앱·CDN 캐시를 즉시 무효화. 구 `assets/brand/og-cover.jpg` 삭제.
- `index.html`의 `<title>`·`description`·`og:*`·`twitter:card/title/description/image` 모두 새 이름·새 URL·PDF 문구 없는 설명으로 갱신.

## 2. 황금빛 도서관 문 오프닝 — 매 접속 10.0초
- `sessionStorage` 스킵 제거: **페이지 로드/새로고침마다 항상** 재생(`HaebomIntro.autoPlay`). 앱 내 해시 이동이나 `건너뛰기 ×`로는 즉시 홈.
- 타임라인(정확히 10000ms): `0~7.0s` 문이 천천히 열리며 중앙 버퍼링 바 **서재의 문을 여는 중 · 0%→100%** + `책을 나누다`/`모두의 도서관` · `7.0~9.2s` **황금빛 광선·금가루 클라이맥스**(`--burst` 레이어) · `9.2~10.0s` 황금빛이 걷히며 홈 최상단으로 전환(`scrollTo(0,0)`).
- `prefers-reduced-motion`은 모션 없는 정지 화면으로 존중.

## 3. 카드·상세 버튼 단순화
- 카드: **`📖 읽기 전용`(크고 금빛 주 버튼)** + **`🎧 듣기 전용`** 두 개만. `⬇ PDF 저장` 완전 삭제.
  - `읽기 전용` → 리더 바로 열기 · `듣기 전용` → MP3 오디오북 7종은 플레이어, 나머지 49권은 리더 TTS 낭독.
- 상세: PDF 직접 다운로드·원본 링크·미리보기 섹션 전부 제거, `📖 읽기 전용`(큰 버튼) + `🎧 듣기 전용` + 안내 1줄 **"평생소장 파일 구매 기능은 추후 오픈 예정입니다."**(결제 버튼·외부 링크 0건).
- 공개 저장소에서 `books/*.pdf` 56개·`assets/previews/*` 112장을 제거(작업 백업 `work/v2.2/pdf-archive/`). `data/catalog.json`에서 `pdf`·`preview`·`size_mb` 제거 → public PDF URL 경로 0건. 원본은 `deliverables/`에 보존.

## 4. 화면 가득 1장씩 넘기는 큰 글자 e북 리더 (`modules/book-reader.js`)
- 본문: 원본 PDF 56권에서 PyMuPDF로 추출 + 머리글/페이지번호 제거 + 들여쓰기·문단 복원 + 줄바꿈 경계 띄어쓰기를 한국어 RoBERTa 띄어쓰기 모델(ONNX)로 판정 → `data/reader-ko/<id>.json` (56권 · 약 4.09M자 · 9.9MB). 구 브랜드·`$0.00` 세탁 완료.
- 리더: `position: fixed; inset: 0; height: 100dvh` 풀스크린, CSS 다단(column) 자동 페이지네이션으로 **1화면=1장**(글자 잘림 0), 세로 스크롤 없음.
- 이동: 좌/우 탭 · 이전/다음 버튼 · 모바일 스와이프 · 키보드 ←/→/PageUp/PageDown/Home/End · 하단 슬라이더(`1 / N쪽`).
- 글자: 모바일 19px·데스크톱 20px 기본, `A-`/`A+` 16~26px, 행간 1.85, 최대 본문 폭 680px 중앙 정렬.
- 상단: `← 닫기` · 도서명 · A-/A+ · 테마(따뜻한 종이/다크/화이트) · 목차 시트. 하단: 현재 장 TTS(`🔊 이 장 듣기`) + `1 / N쪽` + 진행률 슬라이더.
- 이어읽기 `localStorage` 자동 저장(`hb22.reader.pos.<id>`), 글자 크기·테마(`hb22.reader.prefs`).

## 5. 웹 수준 화면 보호 (`modules/content-guard.js` + CSS)
- `user-select: none` · `-webkit-touch-callout: none`(입력칸 제외), `contextmenu`/`copy`/`cut`/`dragstart`/`selectstart` 차단.
- 단축키 가로채기: `Ctrl/Cmd+S·P·U·C·X·A`, `Ctrl+Shift+I/J/C`, `F12`, `PrintScreen` → 가벼운 토스트 `"콘텐츠 보호를 위해 복사·저장이 제한됩니다."`
- `blur`/`visibilitychange` 즉시 가림막(privacy veil) — `focus`/복귀 시 해제.
- 은은한 대각선 워터마크(`책을 나누다 · 열람 전용 · 무단 복제 금지`, 투명도 0.055, `pointer-events: none`).
- `@media print { body > * { display: none } body::after … }` 인쇄/PDF 내보내기 차단.
- 한계: OS 하드웨어 스크린샷 자체는 네이티브 앱(`FLAG_SECURE`) 영역이라 웹에서는 원천 차단 불가.

## 6. 표지 이미지 잔재 전수 패치
- 오디오북 7종: `하루 24시간을 쓰는 법`·`내 발밑의 다이아몬드`·`부자가 되는 과학` 표지의 `꿀팁노트 옮기고 해설` → `해봄 옮기고 해설`로 패치(나머지 4종은 기존 패치 확인).
- 고전 49권: 표지에 인쇄돼 있던 `웹툴마켓`/`WEBTOOLMARKET` 9건 → `해봄`/`HAEBOM`, `$0.00`·`₩0` 가격 문구 8건 제거 (vol003·015·021·024·025·027·031·034·035·036·038·042·043·045·049·050).
- 원본 백업: `work/v2.2/covers_classic_orig/`, `work/v2.1/build/covers_fixed/`.

## 7. 검증
- `tests/e2e.py` (Playwright, 로컬+라이브): 오프닝 실측 9.8~10.5초·재접속 시 재생·OG 메타·카드 버튼·리더 페이지 넘김·워터마크·복사/우클릭 차단·공개 PDF 0건·외부 링크 0건 등.
- 스크린샷 6장: `work/v2.2/screenshots/` (v22_intro_8s_goldburst · v22_home_mobile_cards · v22_reader_page1_mobile · v22_reader_page2_mobile · v22_reader_desktop · v22_og_banner.jpg).
