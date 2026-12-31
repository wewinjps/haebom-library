# 해봄 명작 만화·소설방 v1

저작권료 0원 **퍼블릭 도메인 명작 55편**(판타지·추리·SF·고딕·모험·고전문학·고전 명작 만화)을 읽는
정적 서재. **단편·고전 만화 = 상시 무료 전체 공개** · **장편 = 1편(1장) 무료 · 2편(2장~) 부분 유료 예정(기부 연계)** · **운용: 광고 수익 · 차후 소액 이용료는 ㈜선행 연계 전액 기부 예정**.

> ● `data-format` 기준: `short` 22편(단편·단편선집·고전 만화 6편) / `long` 33편(장편·중편 소설).
> ● 자발적 자율 모금 「해봄 도서·나눔 모금함」(홈·뷰어 하단) — 실제 결제는 잠금(`disabled`) 상태그대로 `0원`.
> ① 반대급부 없는 자율 모금은 연 1,000만 원 이상 모집 시 기부금품법 사전 등록 대상입니다.
> ② 일반 법인(주식회사) 매출 기부 방식이므로 이용자의 연말정산 기부금 소득·세액공제는 적용되지 않습니다.

- 라이브: https://wewinjps.github.io/haebom-library/
- 프런트: 순수 정적 (HTML + CSS + 바닐라 JS · 빌드 도구 0 · 외부 CDN 0)
- 비용 0원 · 회원가입 0 · 결제 0 · 전화 0

## 폴더 구조

```
index.html                     단일 페이지 (해시 라우팅: #/ · #/g/<genre> · #/read/<id>/<ch>)
assets/css/app.css             딥그린+골드 '해봄' 테마 · 반응형(390~1440+)
assets/js/app.js               라우터·홈·뷰어(소설/만화)·모듈 연결
assets/covers/*.webp (49)      해봄 English Master Edition 아트표지(EN_001~100) 축소본 + SF 3종 초판 표지
assets/brand/                  해봄 엠블럼·파비콘·OG 커버
modules/
  daily-featured.js            [공용] KST 날짜 시드 매일 대표작 로테이션 엔진
  monetization-slots.js        [공용] config/monetization.json 한 곳으로 광고·후원 슬롯 일괄 ON
  haebom-community.js          [공용] 하트 + 공유 댓글 + 욕설·비방 자동 감시(차단/가림/경고 3→제한)
config/
  monetization.json            광고·제휴·후원·기부 스위치 (donation_micro_fee_enabled: false)
  community.json               커뮤니티 API 주소·감시 한도
data/
  catalog.json                 수록 55편 메타(genre·format short/long) + 장르 7 + 해봄 LIVE 판매처 19종
  reader/<id>.json (49)        소설 발췌(Project Gutenberg 정본, 3장≈4.4~7천 단어)
  comics/<id>.json (6)         만화 6편 페이지(Wikimedia Commons 공식 썸네일 URL · 로컬 저장 없음)
api/
  HAEBOM_COMMUNITY_API_SPEC.md 공용 커뮤니티 API 스펙
  haebom_community_api.py      Flask Blueprint + SQLite 로컬 참조 서버(그대로 실행 가능)
  migrations/20261231_haebom_community.sql   격리 테이블 3종(haebom_hearts/comments/mod_warnings)
docs/MODULES.md                공용 모듈 3종 설명서(재사용법)
CATALOG.md                     수록작 55편 표(자동 생성)
tests/e2e.py                   Playwright 헤드리스 E2E (65개 체크)
scripts/serve.sh · deploy.sh   로컬 서버 · GitHub Pages 배포
desktop_home_v1.png · mobile_home_v1.png · reader_ad_slot_v1.png · community_moderation_v1.png
SUMMARY.md                     작업 결과 보고서
```

## 로컬 실행

```bash
./scripts/serve.sh 8790          # http://127.0.0.1:8790/
# 또는
python3 -m http.server 8790 --directory .
```

커뮤니티 공유 서버(로컬 참조)까지 볼 때:

```bash
python3 api/haebom_community_api.py            # 127.0.0.1:8791 · /api/community/*
# config/community.json 의 api_base 를 http://127.0.0.1:8791 로 바꾸면 위젯이 '공유 서버 연결됨'으로 전환
```

## 테스트

```bash
python3 -m http.server 8790 --bind 127.0.0.1 --directory . &
python3 tests/e2e.py                       # 65 checks (데스크탑 1280×800 + 모바일 390×844)
# 필요: pip playwright + chromium (LD_LIBRARY_PATH 로 NSS 라이브러리가 필요할 수 있음)
```

## 배포

```bash
./scripts/deploy.sh "메시지"
# 저장소: wewinjps/haebom-library (public) · GitHub Pages main 루트
```

## 데이터 출처·권리

- **소설 49편**: Project Gutenberg 공개 정본(퍼블릭 도메인)에서 앞부분 발췌. 전문 링크는 각 작품의 Gutenberg 공식 페이지.
- **고전 만화 6편**: 1930년 이전 미국(및 유럽) 발행 퍼블릭 도메인(Little Nemo 1905~ · Dreams of the Rarebit Fiend 1904~ ·
  Krazy Kat 1913~ · The Yellow Kid 1895~ · Verbeek Upside-Downs 1903~ · Max und Moritz 1865). 이미지는
  Wikimedia Commons **공식 썸네일 URL 을 그대로 불러오기**만 하며 원본을 복제 저장하지 않는다. 각 페이지에 원본 문서 링크 표시.
- **아트표지 46종 + SF 초판표지 3종**: 해봄 English Master Edition(`EN_001~EN_100`) 아트표지 축소본 46종, SF 3종은 Wikimedia Commons 초판 표지(퍼블릭 도메인).
- **해봄 소장용 완결판** 구매 링크 19종은 `https://wewinjps.github.io/haebom-books/` 의 LIVE 판매처 그대로 사용.

## 설정 한 곳으로 켜는 것들

| 하고 싶은 것 | 고칠 곳 |
|---|---|
| 광고 네트워크 켜기(AdSense/AdFit/애드포스트) | `config/monetization.json → providers.<name>.enabled/approved/client` |
| 광고 간격(챕터/만화 면/목록 카드) | `config/monetization.json → placements` |
| 자체하우스 배너 교체 | `config/monetization.json → house_ads` |
| 소액 이용료·기부 버튼 열기 | `config/monetization.json → donation_micro_fee_enabled: true` + `unlocked_url` |
| 모금함 문구·금액 칩·목표·법적 고지 | `config/monetization.json → donation_box` (실제 결제는 `unlocked_url` 을 채워야 열림) |
| 단편/장편 무료 구분 문구 | `config/monetization.json → access.short / access.long` · 작품별 `data/catalog.json → works[].format` |
| 감시 경고 한도·제한 시간 | `config/community.json → moderation.warn_limit / restrict_hours` |
| 공유 커뮤니티 서버 주소 | `config/community.json → api_base` |
