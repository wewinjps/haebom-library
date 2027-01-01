# 책을 나누다 · 모두의 도서관 (v2.1)

> **책으로 세상을 잇는 사회적 가치 플랫폼**
> https://wewinjps.github.io/haebom-library/

한국어 완역 고전 **49권**(PDF)과 실제 성우 MP3 오디오북 완역·해설 **7종(140트랙)**을
회원가입·결제 없이 무료로 읽고 듣는 정적 도서관입니다. (고유 도서 **56권**)

- 첫 화면: 6.5초 황금빛 문 오프닝 → 도서관 내부 사진형 히어로(`책을 나누다` / `모두의 도서관` / 슬로건)
- 도서 카드: 표지 · 제목 · 원제 · 작가 · 장르 · 쪽수 · `📄 PDF 읽기` · `⬇ PDF 저장` · `🎧 오디오북`
- 리더: 한국어 PDF 1·3쪽 미리보기 이미지 + 새 창에서 PDF 열기 + 다운로드 + **TTS 낭독**(Web Speech API)
- 오디오북: 하단 고정 미니 플레이어 + 트랙 목록 시트 · 배속 0.8×~2.0× · 취침 타이머 15/30/60분 · `localStorage` 이어듣기 · 자동 다음 트랙
- UI 10개 언어: `ko`(기본) · `en` · `ja` · `zh-CN` · `zh-TW` · `es` · `fr` · `de` · `pt` · `hi`

## 구조

```
index.html                     단일 페이지 셸(헤더·푸터·스크립트)
assets/css/app.css             전체 스타일(사진형 히어로 · 카드 · 리더 · 플레이어 · 인트로)
assets/js/app.js               라우터(#/, #/g/<genre>, #/book/<id>) · 홈/책 상세 · TTS
assets/js/intro.js             황금빛 문 오프닝(6.5초)
assets/js/i18n.js              번역 팩 로더(config/i18n/*.json)
modules/audiobook-player.js    MP3 오디오북 플레이어(미니 플레이어 + 트랙 시트)
modules/monetization-slots.js  광고 슬롯(자체 배너) · 자율 모금함(결제 잠금)
modules/haebom-community.js    하트·한 줄 서평(로컬 체험 모드 기본)
config/site.json               브랜드 3단 위계 · 언어 · 오프닝
config/i18n/*.json             10개 언어 번역 팩 (192키 × 10, 동일 키세트)
config/monetization.json       운영·광고·모금함 설정 (외부 광고 0건 · 결제 잠금)
config/community.json          커뮤니티 백엔드 설정 (api_base 빈 값 = 로컬 안전 모드)
data/catalog.json              도서 56권 메타(제목·작가·장르·쪽수·차례·소개·오디오 트랙)
books/*.pdf                    한국어 PDF 56권 (세탁·메타데이터 정리 완료)
assets/covers/*.webp           표지 썸네일 56장 (440px)
assets/previews/*.webp         PDF 미리보기 이미지 112장 (1·3쪽, 760px)
assets/hero/library-hero.webp  사진형 히어로 배경(자체 생성 · 1344×756)
assets/intro/*                 오프닝 문·복도·서재 원화
tests/e2e.py                   Playwright E2E (로컬/라이브)
```

## 호스팅

| 자산 | 위치 | 비고 |
| --- | --- | --- |
| HTML·CSS·JS·i18n·catalog·표지·PDF 56권 (~150MB) | GitHub Pages (`main` 루트) | 같은 출처 → PDF iframe·fetch 그대로 동작 |
| 오디오북 MP3 140트랙 (~253MB) | GitHub Releases `audiobooks-v2.1` | `https://github.com/wewinjps/haebom-library/releases/download/audiobooks-v2.1/<slug>-<nn>.mp3` · `<audio>` 스트리밍 |

## 표기 원칙

- 출판 표기: **해봄 (Haebom)** 단독. 저자는 원작 고전 작가만.
- 외부 판매처·유료 결제 링크 0건 (판매처 도메인 13종 정규식 검색 0건).
- 광고: 외부 광고 0건. 슬롯에는 솔직 광고 멘트(`이 공간은 여러분의 짧디짧은 광고 시청으로만 유지됩니다. 감사합니다.`)와 자체 안내 배너만.
- 모금함: 결제 잠금(`unlocked_url: ""`) · 법적 고지 유지(`연말정산 소득·세액공제 불가 · ㈜선행 이익 0원 · 협약 후 가동 예정`).
- 도네이션·커뮤니티 외부 요청 없음 (`api_base` 빈 값 → 로컬 체험 모드, 콘솔 에러 0).

## 개발

```bash
./scripts/serve.sh 8790            # 로컬 정적 서버
python3 tests/e2e.py http://127.0.0.1:8790/   # Playwright E2E
```

배포는 `main` 브랜치 push → GitHub Pages 자동 빌드.
