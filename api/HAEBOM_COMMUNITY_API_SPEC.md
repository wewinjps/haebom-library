# 해봄 공용 커뮤니티 API 스펙 (`haebom-community` v1 · 2026-12-31)

- 프런트 위젯: `modules/haebom-community.js` (`config/community.json` → `api_base` + `api_prefix`)
- 백엔드 참조 구현(그대로 실행 가능): `api/haebom_community_api.py` (Flask Blueprint + SQLite)
- 격리 테이블 3종: `api/migrations/20261231_haebom_community.sql`
- **기본 `api_base`**: `https://donjul-api.onrender.com` (donjul-api) · `api_prefix` = `/api/community`
- 상태(2026-12-31 실측): Render 무료 가동시간 소진으로 `donjul-api.onrender.com` → **HTTP 503 Service Suspended**.
  → 이 저장소의 라이브 사이트는 자동으로 **로컬 체험 모드**로 표시되고, 서버 재가동 후 `api/` Blueprint를
  donjul-api에 한 줄 장착하면 공유 모드로 전환된다. (donjul-api 코드는 이번 작업에서 **수정하지 않았다**)

---

## 0. 공통 규칙

- 모든 요청/응답: `application/json; charset=utf-8`.
- CORS: `Access-Control-Allow-Origin: *` (운영에서 사이트 도메인으로 좁혀도 됨) · `Access-Control-Allow-Methods: GET, POST, OPTIONS` · `Access-Control-Allow-Headers: Content-Type`.
- 인증 없음(공개 위젯). 계정·비밀번호·토큰·IP 저장 0건. `visitor_id` = 브라우저가 만든 익명 난수(localStorage).
- 공통 인자: `site_id`(사이트 식별자, 예 `haebom-library`), `work_id`(작품 id, 예 `alice`).
- 길이 제한: `author` 16자(비우면 `익명 독자`), `body` 600자(최소 2자), `limit` ≤ 50.
- 시간: ISO-8601 KST(`2026-12-31T21:25:28+09:00`).

## 1. 엔드포인트

### 1-1. `GET /api/community/health`
→ `200 {"ok":true,"service":"haebom-community","backend":"sqlite","comments":0}`
(프런트는 `/summary?work_id=__health__` 로도 생존 확인)

### 1-2. `GET /api/community/summary?site_id=..&work_id=..&visitor_id=..`
→ `200`
```json
{ "ok": true, "site_id": "haebom-library", "work_id": "alice",
  "hearts": { "count": 12 }, "liked": false, "comments": { "count": 3 } }
```
- `liked`: `visitor_id` 를 보낸 경우에만 판단.
- 프런트 `detect()` 는 `work_id=__health__` 로 호출해 `ok:true` 이면 공유 모드.

### 1-3. `POST /api/community/heart`
```json
{ "site_id": "haebom-library", "work_id": "alice", "visitor_id": "vabc1234xy", "action": "like" }
```
→ `200 {"ok":true,"hearts":{"count":13},"liked":true}`
- `action`: `like` | `unlike`. (site_id, work_id, visitor_id) PK — 한 사람당 1회, 중복 like는 무시(INSERT OR IGNORE), unlike는 삭제.

### 1-4. `GET /api/community/comments?site_id=..&work_id=..&limit=50`
→ `200`
```json
{ "ok": true, "count": 2, "comments": [
  { "id": "c1a21908dcc73", "author": "독자A", "body": "이 책 번역은 좀 ●●할 정도로…",
    "status": "hidden", "reason": "비방·모욕 표현", "created_at": "2026-12-31T21:25:28+09:00" },
  { "id": "c5f76b6c19a39", "author": "독자B", "body": "정말 재미있어요",
    "status": "visible", "reason": "", "created_at": "2026-12-31T21:25:27+09:00" }
] }
```
- `status`: `visible` | `hidden`(가림 처리 — `body` 는 이미 `●` 마스킹된 값, `reason` 필수).
- 최신순, 최대 50건.

### 1-5. `POST /api/community/comments`
```json
{ "site_id": "haebom-library", "work_id": "alice", "author": "독자A",
  "body": "번역이 좀 한심하네요", "visitor_id": "vabc1234xy" }
```
→ **허용(allow)** `200`
```json
{ "ok": true,
  "comment": { "id":"c…", "author":"독자A", "body":"정말 재미있어요", "status":"visible", "reason":"", "created_at":"…" },
  "moderation": { "verdict":"allow", "reason":"" } }
```
→ **가림(hide)** `200` — 같은 형태, `comment.status="hidden"`, `comment.body`는 `●` 마스킹, `moderation.verdict="hide"`, `reason` 기록.
→ **차단(block)** `200` (글 저장 안 함 + 대기열 기록)
```json
{ "ok": false, "code": "BLOCKED", "reason": "욕설(한국어)",
  "message": "욕설·비방·스팸 표현이 감지되어 게시할 수 없습니다." }
```
→ **잘못된 요청** `400 {"ok":false,"code":"BAD_REQUEST","message":"…"}`

서버는 클라이언트(`HaebomCommunity.moderate`)와 **같은 규칙**으로 2차 검사한다(우회 방지):
BLOCK = 한국어/영어 욕설·혐오, 스팸(URL·연락처·카톡/텔레그램), 도배(같은 문자 20회+) ·
HIDE = 비방·모욕(한심·멍청·무식·쓰레기·ㅉㅉ·수준 떨어·사기꾼·표절·바보·호구 등).

### 1-6. `POST /api/community/warnings` (관리자 검토 대기열)
```json
{ "site_id":"haebom-library", "work_id":"alice", "visitor_id":"vabc1234xy",
  "kind":"block", "reason":"욕설(한국어)", "excerpt":"시발 …", "warn_count":2 }
```
→ `200 {"ok":true}` · `haebom_mod_warnings` 에 1행 추가. (프런트는 공유 모드에서 경고 발생 시 fire-and-forget)

---

## 2. 데이터베이스 — 격리 테이블 3종

`api/migrations/20261231_haebom_community.sql` 그대로 실행. 기존 테이블 무접촉(새 테이블만).

| 테이블 | 키 | 컬럼 |
|---|---|---|
| `haebom_hearts` | PK(site_id, work_id, visitor_id) | created_at |
| `haebom_comments` | PK(id) | site_id, work_id, author, body, status(visible\|hidden), reason, visitor_id, created_at |
| `haebom_mod_warnings` | PK(id AUTOINCREMENT) | site_id, work_id, visitor_id, kind(block\|hide), reason, excerpt, warn_count, created_at |

인덱스: `(site_id, work_id)` · `(site_id, work_id, created_at)` · `(site_id, visitor_id, created_at)`.
PostgreSQL 전환 시 `INTEGER PRIMARY KEY AUTOINCREMENT` → `BIGSERIAL PRIMARY KEY` 한 곳만 바꾸면 된다.

## 3. donjul-api 장착 절차 (승인 후, 1줄)

> 2026-12-31 현재 donjul-api는 **수정하지 않았다** (martpop v3.7·`?adm=1`·Wave 작업 보호).
> 서버 재가동(2027-01-01 09:00 예정) 뒤, 주인의 승인 하에 아래만 추가하면 된다.

1. `repos/donjul-api/haebom_community_api.py` 로 `api/haebom_community_api.py` 복사.
2. `app.py` 의 blueprint 등록 블록(약 5742~5752행, `MARTPOP_PATHS = martpop_api.register_blueprint(app)` 다음 줄)에:
   ```python
   import haebom_community_api
   HAEBOM_COMMUNITY_PATHS = haebom_community_api.register_blueprint(app)   # /api/community/*
   ```
3. `HAEBOM_COMMUNITY_DB` 환경변수로 SQLite 경로 지정(또는 Postgres 테이블로 교체 + `psycopg` 어댑터).
4. `curl https://donjul-api.onrender.com/api/community/health` → `{"ok":true,...}` 확인.
5. 프런트 `config/community.json` 은 그대로 (`api_base` 이미 donjul-api) → 새로고침하면 위젯이 자동으로
   `공유 서버 연결됨`(`data-mode="shared"`)으로 바뀐다. 클라이언트 코드 수정 0.

## 4. 프런트 연동 흐름 (참고)

```
mount(el, {workId})
  ├─ detect(): GET /summary?...&work_id=__health__ (2.5s timeout)
  │     ok → shared / 실패·타임아웃·CORS 차단 → local (localStorage)
  ├─ load(): summary + comments (shared) | localStorage (local)
  ├─ 하트 클릭 → POST /heart | local toggle
  └─ 댓글 등록 → moderate(text)
        block → 게시 안 함 · 경고+1 · (shared) POST /warnings
        hide  → POST /comments(원문) → 서버가 마스킹 저장 · 경고+1
        allow → POST /comments
        경고 3회 → until=now+24h · 입력 비활성 · 대기열 기록
```

## 5. 실측 검증 (2026-12-31)

- 로컬 참조 서버 `python3 api/haebom_community_api.py` → 127.0.0.1:8791 기동 ·
  curl 로 health/summary/heart/comments(allow·hide·block)/comments 목록 전부 정상.
- Playwright(1280×900) 공유 모드: 상태줄 `공유 서버 연결됨 · 모든 방문자에게 함께 보입니다`(`data-mode="shared"`) ·
  하트 0→1 · 정상 댓글 1건 · 가림 댓글 1건(마스킹 `●●`) · 새 페이지(새 방문자)에서도 하트 1·댓글 2 유지 확인.
- 라이브 `https://donjul-api.onrender.com/api/martpop/health` → **503 Service Suspended** (Render 시간 소진).
  → 라이브 사이트는 `data-mode="local"`, 상태줄 `공유 서버 연동 준비됨 · 현재는 이 기기에서만 저장되는 체험 모드입니다`.
