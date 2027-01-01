# 모듈 · 설정 문서 (v2.1)

## config/site.json
| 키 | 값 | 설명 |
| --- | --- | --- |
| `brand_name` | `책을 나누다` | 히어로 메인 타이틀 · 헤더 · 오프닝 |
| `tagline` | `모두의 도서관` | 서브 타이틀 |
| `slogan` | `책으로 세상을 잇는 사회적 가치 플랫폼` | 슬로건 |
| `default_lang` | `ko` | 기본 언어 |
| `languages` | 10개 | ko·en·ja·zh-CN·zh-TW·es·fr·de·pt·hi |
| `intro` | `{duration_ms: 6500, door_open_deg: 82, session_key: "hb2.intro.seen"}` | 황금빛 문 오프닝 |

다른 언어 표기는 `config/i18n/<lang>.json`의 `brand.name` / `brand.tagline` / `brand.slogan`.

## data/catalog.json (`haebom-library/2.1`)
```jsonc
{
  "genres": [{ "id": "classics", "label": "고전문학", "en": "Classics", "tagline": "..." }],
  "books": [{
    "id": "vol001-o-henry", "n": 1, "type": "classic",        // classic | audiobook
    "title": "오 헨리 베스트 단편선", "title_en": "Selected Short Stories of O. Henry",
    "author": "오 헨리", "author_en": "O. Henry", "year": 1910,
    "genre": "classics", "pages": 132,
    "cover": "assets/covers/vol001-o-henry.webp",
    "pdf": "books/vol001-o-henry.pdf", "size_mb": 2.1, "preview": ["assets/previews/vol001-o-henry-1.webp", "…-2.webp"],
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

## modules/audiobook-player.js — `HaebomAudio`
| 메서드 | 설명 |
| --- | --- |
| `configure({catalog})` | 카탈로그 주입 |
| `open(bookId, {autoplay, startIndex, sheet})` | 오디오북 열기(저장 위치 이어듣기) |
| `playIndex(i, autoplay)` | i번 트랙 재생 |
| `toggle()` · `pause()` · `prev()` · `next()` | 재생 제어 |
| `cycleSpeed()` | 배속 0.8× → 1.0× → 1.25× → 1.5× → 1.75× → 2.0× |
| `cycleTimer()` | 취침 타이머 꺼짐 → 15 → 30 → 60분 → 꺼짐 |
| `toggleSheet()` · `close()` | 트랙 목록 시트 · 플레이어 닫기 |
| `debug()` | 상태 스냅숏(테스트용) |

- 저장 키: `localStorage["hb21.audio.v1"] = {bookId, index, time, speed, at}`. 4초 간격 · 일시정지 · pagehide 시 저장.
- 오디오 URL: `book.audio.base + track.file`.
- DOM: `.abp`(하단 고정 미니 플레이어 · `data-testid="abp"`), `.abp-sheet`(트랙 목록 시트), `<audio id="abp-audio">`.

## TTS (`assets/js/app.js`, Web Speech API)
- 버튼: `#tts-toggle`(시작/일시정지) · `#tts-stop` · `#tts-rate`(0.8~1.8×).
- 낭독 텍스트: `제목. 작가 지음. 소개. 차례. 항목…` → 140자 이하 청크로 분할 후 순차 `SpeechSynthesisUtterance`.
- 보이스: `ko-KR` 우선 → 없으면 UI 언어 → 시스템 기본. 미지원 브라우저는 `#tts-msg`에 안내 표시.

## modules/monetization-slots.js — `HaebomMonetization`
- `createSlot({placement, index, work})`: 솔직 광고 멘트 + 자체하우스 배너(`config.monetization.house_ads`). 외부 광고 0건, `work.edition` 분기 없음(v2.1에서 제거).
- `createDonationBox()`: 자율 모금함. `donation_box.unlocked_url`이 비어 있으면 결제 버튼 잠금(disabled).

## modules/haebom-community.js — `HaebomCommunity`
- `config/community.json` `api_base`가 비어 있으면 로컬 체험 모드(localStorage)로만 동작. 외부 요청 없음.

## 테스트 훅
- `window.__haebom` : `state` · `selectGenre` · `route` · `setLanguage` · `ttsStart` · `ttsStop`
- `window.HaebomAudio.debug()` · `window.HaebomIntro.debug()`
