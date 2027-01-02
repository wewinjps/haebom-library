# 책을 나누다 · 모두의 도서관 (v3.0)

> **책으로 세상을 잇는 사회적 가치 플랫폼**
> https://wewinjps.github.io/haebom-library/

한국어 완역 고전 **49권**(페이지형 읽기 전용 리더)과 실제 성우 MP3 오디오북 완역·해설 **7종(140트랙)**을
회원가입·결제 없이 무료로 읽고 듣는 정적 도서관입니다. (고유 도서 **56권**)

- 첫 화면: **매 접속(페이지 로드/새로고침)마다 10.0초 황금빛 문 오프닝** — 0~7.0s 문이 열리며 중앙 버퍼링 바 0→100% · 7.0~9.2s 황금빛 광선·금가루 클라이맥스 · 9.2~10.0s 황금빛이 걷히며 홈 최상단으로 전환 → 도서관 내부 사진형 히어로(`책을 나누다` / `모두의 도서관` / 슬로건). **v2.3.1: OS/브라우저의 '애니메이션 줄이기'(prefers-reduced-motion: reduce) 설정과 무관하게 홈 진입이면 항상 재생**(우측 × · Esc 건너뛰기 유지 · `#/book/<id>` 직접 진입과 `내 책갈피` 카드 클릭만 오프닝 없이 직행)
- **v2.3.2 (첫 페인트 딥그린 0%)**: `<head>` 인라인 스타일로 `html/body` 배경 `#140d07`(월넛) + `#intro-boot-curtain`(닫힌 문 `doors.jpg` 커튼, `z-index:9998`)이 CSS/JS 로드 전 첫 프레임부터 헤더·메인·푸터 전체를 덮고, `html.intro-booting`으로 헤더/푸터/본문 텍스트를 숨긴다. 오프닝은 6건의 fetchJSON 대기 없이 **DOM 준비 즉시 시작**하고 데이터·홈 렌더링은 문 연출 10초 동안 병렬로 끝난다. 인트로 첫 프레임 후 커튼·`intro-booting` 해제(실패 시 3초 안전장치). `#/book/<id>` 직접 진입은 커튼 미표시.
- **v3.0 Phase 2 (선택형 계정 · 내 서재 · 작은도서관 시연 · 관리자 CMS)** — 로그인 없이도 56권 무료 열람·오디오북·로컬 책갈피 100% 그대로. 회원가입은 선택(0원·이름/전화 수집 0):
  - `#/account` 클래식 서재(월넛+골드+양피지) 회원가입·로그인·0원 셀프 비번찾기(1회용 복구코드 `XXXXX-XXXXX` 1회 표시 · 이메일 재설정은 provider none이면 정직 안내 · `?hb3_reset=` 링크) · 회원 탈퇴
  - 로그인 성공 시 `POST /api/haebom/v3/me/library/merge` 로 비로그인 `hb23.bookmarks.v1` 책갈피·이어읽기를 서버 **내 서재**로 무손실 병합, 이후 즐겨찾기·책갈피·이어읽기 자동 동기화
  - 도서 카드/상세 `☆/★ 즐겨찾기` 토글(비로그인 `hb3.favorites.v1`, 로그인 서버) · `#/my-library` `즐겨찾기 · 책갈피 · 이어읽기 · 내 소속/QR 연결` 탭에서 1탭 해제
  - `#/lib/dg-dalbit` **대구 달빛 작은도서관 (가상 예시 · LIB-DG-001)** — 최상단 `[가상 예시 · 실제 제휴 도서관 아님]` 배지 · 7종 섹션(공지·대출 안내·신간 안내·종이책 소개·사서 추천·독서 모임·행사 안내) · QR 2종 SVG · `공익 적립금 · 도서지원 원장` 요약(지원 예정액 170,300원 / 지원 배정액 100,000원 / 도서 구입 지원 집행 100,000원) · `#/lib/dg-dalbit/ledger` 공개 원장
  - `#/lib/dg-dalbit/admin` 관리자 CMS(LIBRARY_ADMIN/SUPER_ADMIN 만 편집 · 일반 회원은 읽기 전용 안내 · 테마·인사말 PATCH · 7종 CMS CRUD · QR 발급/비활성 · SUPER QA 큐) · `GET /meta/legal-notice` 법적 고지 모달
  - 금액·원장 문구에는 `공익 적립금 · 도서지원 원장 · 지원 예정액 · 지원 배정액 · 도서 구입 지원 집행` 용어만 사용(서비스 문구에 '기부' 단어 0건 — 법령 인용은 법적 고지 모달 원문에만)
- 도서 카드: 표지 · 제목 · 원제 · 작가 · 장르 · 쪽수 · **`📖 읽기 전용`(큰 주 버튼) · `🎧 듣기 전용`** — `PDF 저장` 없음
- 리더(`modules/book-reader.js`): 화면 가득 **1장씩 넘기는 페이지형 e북 리더** — 큰 글자(모바일 19px·데스크톱 20px, A-/A+ 16~26px) · 좌/우 탭·버튼·스와이프·키보드 ←/→ · 하단 `1 / N쪽` 슬라이더 · 목차 시트 · 테마(따뜻한 종이/다크/화이트) · 이어읽기 · 현재 장 TTS
- **책갈피(v2.3)**: 리더 상단 `🔖` 1탭으로 보던 쪽 저장/해제(금빛 활성 + 토스트) · 리더 `목차 | 책갈피 (N)` 탭 시트에서 `장 제목 · N쪽 · 첫 줄 미리보기` 목록·점프·`×` 삭제 · 홈 히어로 아래 **`🔖 내 책갈피 — 보던 페이지 바로 열기`** 코너(책갈피 1개 이상일 때만) · 도서 카드 금빛 `🔖 N` 배지 · `localStorage["hb23.bookmarks.v1"]`에 `pageIndex · paraIndex · snippet(40자) · chapter · ts` 저장(글자 크기·화면이 바뀌어도 문단 앵커로 위치 복원)
- 듣기: MP3 오디오북 7종(하단 고정 미니 플레이어 · 트랙 시트 · 배속 · 취침 타이머) + 나머지 49권은 브라우저 TTS 낭독(리더 안 `🔊 이 장 듣기`)
- 보호(`modules/content-guard.js`): 우클릭·복사·드래그·단축키(Ctrl/Cmd+S·P·U·C·Shift+I 등)·PrintScreen 가로채기 · 포커스 이탈/백그라운드 가림막(privacy veil) · 대각선 워터마크 · `@media print` 인쇄 차단 · 공개 저장소에 `.pdf` 원본 0건
- UI 10개 언어: `ko`(기본) · `en` · `ja` · `zh-CN` · `zh-TW` · `es` · `fr` · `de` · `pt` · `hi`

> 한계(정직 고지): 모바일 브라우저에서 OS 하드웨어 스크린샷 자체를 원천 차단하는 것은 네이티브 앱(`FLAG_SECURE` 등) 영역이라 불가능합니다. 웹에서 가능한 보호장치(선택·복사·인쇄 차단, 이탈 시 가림막, 워터마크, 원본 파일 비공개)를 모두 적용한 것입니다.

## 구조

```
index.html                     단일 페이지 셸(헤더·푸터·OG·스크립트)
assets/css/app.css             전체 스타일(사진형 히어로 · 카드 · 읽기 전용 리더 · 플레이어 · 인트로 · 보호)
assets/js/app.js               라우터(#/, #/g/<genre>, #/book/<id>) · 홈/책 상세 · 카드 액션
assets/js/intro.js             황금빛 문 오프닝(10.0초 · 매 로드 재생)
assets/js/i18n.js              번역 팩 로더(config/i18n/*.json)
modules/book-reader.js         페이지형 읽기 전용 e북 리더(HaebomReader)
modules/content-guard.js       복사·저장·인쇄 방지 + 가림막(HaebomGuard)
modules/audiobook-player.js    MP3 오디오북 플레이어(미니 플레이어 + 트랙 시트)
modules/monetization-slots.js  광고 슬롯(자체 배너) · 자율 모금함(결제 잠금)
modules/haebom-community.js    하트·한 줄 서평(로컬 체험 모드 기본)
modules/hb3-core.js            v3.0 API 클라이언트 · 세션 · 내 서재 동기화(merge/동기화 루프) · 페이지 라우터 · 공용 UI
modules/hb3-auth.js            #/account 회원가입·로그인·복구코드 재설정·이메일 재설정 안내·?hb3_reset · 회원 탈퇴
modules/hb3-my.js              #/my-library 즐겨찾기·책갈피·이어읽기·내 소속/QR 연결
modules/hb3-library.js         #/lib/<slug> 작은도서관(가상 예시)·공개 원장·관리자 CMS·법적 고지 모달
config/v3.json                 v3.0 API 베이스(donjul-api.onrender.com/api/haebom/v3) · 도서관 slug · QR SVG 자산
assets/qr/*.svg                도서관 QR 2종(QR-DG001-LOBBY · QR-DG001-DESK) 가입 링크 SVG
config/site.json               브랜드 3단 위계 · 언어 · 오프닝(10000ms)
config/i18n/*.json             10개 언어 번역 팩 (221키 × 10, 동일 키세트 · v2.3 bm.* 11키 포함)
config/monetization.json       운영·광고·모금함 설정 (외부 광고 0건 · 결제 잠금)
config/community.json          커뮤니티 백엔드 설정 (api_base 빈 값 = 로컬 안전 모드)
data/catalog.json              도서 56권 메타(제목·작가·장르·쪽수·차례·소개·오디오 트랙 · reader 경로)
data/reader-ko/<id>.json       한국어 본문 텍스트 56권(문단+제목 블록 · 목차) — 리더가 불러옴
assets/covers/*.webp           표지 썸네일 56장 (440px · 구 브랜드/가격 문구 패치 완료)
assets/og-books-shared-v22.jpg OG 공유 배너(1200×630 · library-hero.webp 기반)
assets/hero/library-hero.webp  사진형 히어로 배경(1600×900)
assets/intro/*                 오프닝 문·복도·서재 원화
tests/e2e.py                   Playwright E2E — v2.2 회귀(63체크)
tests/e2e_v23_bookmarks.py     Playwright E2E — v2.3 책갈피(50체크) + 스크린샷 2장
tests/e2e_v231_intro.py        Playwright E2E — v2.3.1 오프닝 무조건 기본 재생(reduced-motion 포함 20체크) + 스크린샷 2장
tests/e2e_v232_boot.py         Playwright E2E — v2.3.2 첫 페인트 딥그린 0%·헤더/푸터 0% 노출(느린 네트워크 1,200ms 지연) + 스크린샷
```

## 호스팅

| 자산 | 위치 | 비고 |
| --- | --- | --- |
| HTML·CSS·JS·i18n·catalog·표지·본문 텍스트 56권(~10MB) | GitHub Pages (`main` 루트) | 정적 JSON/이미지만 공개 · `.pdf` 원본 0건 |
| 오디오북 MP3 140트랙 (~253MB) | GitHub Releases `audiobooks-v2.1` | `https://github.com/wewinjps/haebom-library/releases/download/audiobooks-v2.1/<slug>-<nn>.mp3` · `<audio>` 스트리밍 |

원본 PDF는 공개 저장소에서 제거했고 `deliverables/`(비공개 작업 원본)에 보존합니다.

## 표기 원칙

- 출판 표기: **해봄 (Haebom)** 단독. 저자는 원작 고전 작가만.
- 외부 판매처·유료 결제 링크 0건.
- 광고: 외부 광고 0건. 슬롯에는 솔직 광고 멘트와 자체 안내 배너만.
- 모금함: 결제 잠금(`unlocked_url: ""`) · 법적 고지 유지.
- 커뮤니티 외부 요청 없음 (`api_base` 빈 값 → 로컬 체험 모드, 콘솔 에러 0).

## 개발

```bash
./scripts/serve.sh 8790            # 로컬 정적 서버
python3 tests/e2e.py http://127.0.0.1:8790/ /workspace/work/v2.2/screenshots_local         # v2.2 회귀 E2E
python3 tests/e2e_v23_bookmarks.py http://127.0.0.1:8790/ /workspace/work/v2.3/screenshots_local   # v2.3 책갈피 E2E
python3 tests/e2e_v231_intro.py http://127.0.0.1:8790/ /workspace/work/v2.3.1/local   # v2.3.1 오프닝 기본 재생 E2E
python3 tests/e2e_v232_boot.py http://127.0.0.1:8790/ /workspace/work/v2.3.2/local   # v2.3.2 첫 페인트 딥그린 0% E2E
```

## 📜 구텐베르크 원문 학습관 (2027-01-02 추가 · 441권)

- **정체성(정직 표기)**: 퍼블릭 도메인 **영문 원문 전체 + 한국어 안내 학습판**입니다. 한국어 완역 본문은 아직 수록되지 않았습니다(카탈로그 `ko_full:false`, `type:"gutenberg_guide"`, `wing:"glib"`).
- **데이터**: `data/catalog.json`의 `wing:"glib"` 441권 · 본문 `data/reader-glib/glib-<번호>.json` · 표지 `assets/covers/glib-<번호>.webp`(440×624) · 장르 탭 `구텐베르크 원문 학습관`.
- **리더**: 기존 페이지형 리더(`modules/book-reader.js`)를 그대로 사용합니다. 한국어 안내 → ENGLISH ORIGINAL 순서이며, 긴 문단은 `r-m` 블록(줄바꿈 보존)으로 묶어 대용량 도서도 한 장씩 넘길 수 있습니다. 도서별 `reader` 경로를 사용합니다.
- **노출 규칙**: 홈 기본 `전체` 탭은 기존 56권만 유지(회귀 0). 검색어를 입력하면 구텐베르크 학습관까지 함께 검색되고, `구텐베르크 원문 학습관` 탭에서 441권 전체를 봅니다.
- **검증 게이트(2027-01-02)**: 67개 배치 zip(670권) 중 441권만 반영 — 권리 보류 191(멕시코 사후 100년 보류 149 + 역자·비미국 보류 42), 중복 차단 26(LIVE 97·기존 서고·내부 PG·뮤즈 CSV), 수록작 겹침 의심 보류 10, 수화 실패 2. `HYDRATION_REQUIRED`·`$0.00`·`TODO`·금지 브랜드 0건.
- **이어받기**: `scripts/batch_ko_hydrate.py` + `work/gemini-hydration-ko/state.json`(670권 상태 원장) · `work/gemini-hydration-ko/dedup_audit_ko.csv`.
- **Tier 2(설계만)**: 구텐베르크 전권(~75,000권)은 GitHub Pages 1GB 한도를 넘으므로 `Gutendex` 검색 + 실시간 스트리밍 리더로 확장하는 설계 메모는 `docs/GUTENBERG_TIER2_ARCHITECTURE.md` 참조(이번 배포에는 미적용).
