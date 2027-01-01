# 모듈 · 설정 문서 (v2.2)

## config/site.json
| 키 | 값 | 설명 |
| --- | --- | --- |
| `brand_name` | `책을 나누다` | 히어로 메인 타이틀 · 헤더 · 오프닝 |
| `tagline` | `모두의 도서관` | 서브 타이틀 |
| `slogan` | `책으로 세상을 잇는 사회적 가치 플랫폼` | 슬로건 |
| `default_lang` | `ko` | 기본 언어 |
| `languages` | 10개 | ko·en·ja·zh-CN·zh-TW·es·fr·de·pt·hi |
| `intro` | `{duration_ms: 10000, door_open_deg: 82, title: "책을 나누다", subtitle: "모두의 도서관"}` | 황금빛 문 오프닝(매 로드 10.0초) |

## data/catalog.json (`haebom-library/2.2`)
```jsonc
{
  "genres": [{ "id": "classics", "label": "고전문학", "en": "Classics", "tagline": "..." }],
  "books": [{
    "id": "vol001-o-henry", "n": 1, "type": "classic",        // classic | audiobook
    "title": "오 헨리 베스트 단편선", "title_en": "Selected Short Stories of O. Henry",
    "author": "오 헨리", "author_en": "O. Henry", "year": 1910,
    "genre": "classics", "pages": 132,
    "cover": "assets/covers/vol001-o-henry.webp",
    "reader": "data/reader-ko/vol001-o-henry.json",          // 페이지형 리더 본문
    "toc": ["동방박사의 선물", "..."],
    "blurb": "…",
    "audio": {                                               // 오디오북 7종만
      "slug": "allen", "tracks": 13, "total_sec": 4349.3, "duration_text": "1시간 12분",
      "base": "https://github.com/wewinjps/haebom-library/releases/download/audiobooks-v2.1/",
      "list": [{ "i": 0, "file": "allen-00.mp3", "title": "오프닝", "sec": 20.4 }]
    }
  }]
}
```
※ 공개 저장소에 `.pdf` 파일·`pdf`/`preview` 필드 없음 (원본 PDF는 `deliverables/` 보존).

## data/reader-ko/<id>.json — 리더 본문 (56권)
```jsonc
{
  "v": "2.2", "id": "vol001-o-henry", "chars": 79927,
  "toc": [{ "i": 0, "t": "오 헨리 베스트 단편선" }],          // blocks 인덱스 → 제목
  "blocks": [["h", "제목"], ["p", "문단"], ["s", "작은 글씨 각주/캡션"]]
}
```
추출: PyMuPDF 줄 단위(글자 간격 기반 공백 복원 · 머리글/쪽번호 제거 · 들여쓰기/줄간격 문단 복원 · 줄바꿈 경계 띄어쓰기는 한국어 RoBERTa 띄어쓰기 ONNX 모델) · 구 브랜드/가격 세탁.

## modules/book-reader.js — `HaebomReader`
| 메서드 | 설명 |
| --- | --- |
| `open(bookId, {title, tts, page})` | 풀스크린 읽기 전용 리더 열기(본문 JSON 로드 · 페이지네이션 · 이어읽기) |
| `close()` | 리더 닫기(TTS 정지) |
| `next()` · `prev()` · `go(page)` | 장 넘기기 |
| `isOpen()` · `debug()` | 상태(open·page·pages·pageW·pageH·fontSize·theme·ttsOn·blocks·toc) |

- 레이아웃: CSS 다단(`column-width = 페이지 폭`, `column-fill: auto`) → `flow.scrollWidth`로 총 장수 계산, `translateX(-page*(pageW+gap))`로 장 이동.
- 조작: 좌/우 탭 · 이전/다음 버튼 · 터치 스와이프 · 키보드(←/→/PageUp/PageDown/Home/End/Esc) · 슬라이더 · 목차 시트.
- 글자: 모바일 19px · 데스크톱 20px 기본, A-/A+ 16~26px. 테마: paper/dark/white.
- 저장: `localStorage["hb22.reader.pos.<id>"] = {p, ts}`, `localStorage["hb22.reader.prefs"] = {fs, theme}`.
- 워터마크: `.reader__wm` 대각선 반복 텍스트(투명도 0.055). TTS: 현재 장에 보이는 블록만 모아 150자 청크로 낭독.

## modules/content-guard.js — `HaebomGuard`
| 메서드 | 설명 |
| --- | --- |
| `toast(text)` | 하단 토스트 안내 |
| `veil(on)` | 포커스 이탈 가림막(`body.guard-veiled`) |
| `isVeiled()` · `debug()` | 상태 |

- 차단: `contextmenu` · `copy` · `cut` · `dragstart` · `selectstart`(입력칸 예외), `Ctrl/Cmd+S·P·U·C·X·A`, `Ctrl+Shift+I/J/C`, `F12`, `PrintScreen`.
- `blur` / `visibilitychange(hidden)` → 즉시 가림막, `focus` / 복귀 시 해제.
- 인쇄 차단: `assets/css/app.css`의 `@media print`.

## assets/js/intro.js — `HaebomIntro` (v2.2 · 10.0초)
| 메서드 | 설명 |
| --- | --- |
| `autoPlay({brand, tagline, duration_ms, door_open_deg})` | 페이지 로드마다 항상 재생(reduced-motion이면 정지 화면) |
| `play(opts)` · `dismiss()` | 다시 보기(🚪) · 건너뛰기 |
| `debug()` | `{state, ms, p, open, burst, fade, duration, active}` |

- 타임라인: `0~7.0s` 문 열림 + 버퍼링 0→100% · `7.0~9.2s` 황금빛 클라이맥스(`--burst`) · `9.2~10.0s` 페이드 → `scrollTo(0,0)` 후 홈.
- `data-start` / `data-end`(performance.now) 로 실측 시간 확인.

## modules/audiobook-player.js — `HaebomAudio`
| 메서드 | 설명 |
| --- | --- |
| `configure({catalog})` | 카탈로그 주입 |
| `open(bookId, {autoplay, startIndex, sheet})` | 오디오북 열기(저장 위치 이어듣기) |
| `playIndex(i, autoplay)` · `toggle()` · `pause()` · `prev()` · `next()` | 재생 제어 |
| `cycleSpeed()` · `cycleTimer()` · `toggleSheet()` · `close()` · `debug()` | 배속·타이머·트랙 시트·닫기·상태 |

- 저장 키: `localStorage["hb21.audio.v1"]`. 오디오 URL: `book.audio.base + track.file`.

## modules/monetization-slots.js — `HaebomMonetization`
- `createSlot({placement, index})`: 솔직 광고 멘트 + 자체하우스 배너. 외부 광고 0건.
- `createDonationBox()`: 자율 모금함(결제 잠금).
- `renderDonation(el)` · `providerSummary()` · `shouldInsert(placement, i)` · `configure(cfg)`.

## config/i18n/<lang>.json
- 10개 언어 **210키 동일 키세트**. v2.2 추가: `card.read_only`, `card.listen_only`, `book.read_only`, `book.listen_only`, `book.keep_note`, `audio.read`, `reader.*`(18키), `protect.toast`, `protect.print`.
- 제거: `card.read_pdf`, `card.save_pdf`, `card.audio`, `book.read_pdf`, `book.save_pdf`, `book.open_new`, `book.pdf_label`, `book.pdf_title`, `audio.pdf`.
