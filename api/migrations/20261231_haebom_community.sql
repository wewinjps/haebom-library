-- ============================================================================
-- 해봄 공용 커뮤니티(하트·댓글·감시 경고) 격리 테이블 3종
--   2026-12-31 · haebom-library v1 · site_id = 'haebom-library'
--
-- · 기존 테이블(martpop_* · captain_* · captain_docs 등)은 한 줄도 건드리지 않는다.
-- · 새 테이블 이름은 모두 haebom_ 접두사로 격리한다:
--     haebom_hearts        — (site_id, work_id, visitor_id) PK. 하트 1인 1회.
--     haebom_comments      — 댓글(가림 처리 상태·사유 포함).
--     haebom_mod_warnings  — 욕설·비방 자동 감지 경고 기록 = 관리자 검토 대기열.
-- · SQLite(로컬 검증)와 PostgreSQL(donjul-api 운영) 양쪽에서 아래 그대로 동작한다.
--   (PostgreSQL 로 올릴 때는 주석의 BIGSERIAL 로 INTEGER PRIMARY KEY 를 바꾸면 된다)
-- · 개인정보 컬럼 없음: 이메일·전화·계정·IP 저장 안 함. visitor_id 는 브라우저가 만든
--   무작위 익명 ID 이며, 닉네임(author)은 선택 입력값이다.
-- ============================================================================

CREATE TABLE IF NOT EXISTS haebom_hearts (
  site_id     TEXT NOT NULL,
  work_id     TEXT NOT NULL,
  visitor_id  TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  PRIMARY KEY (site_id, work_id, visitor_id)
);
CREATE INDEX IF NOT EXISTS ix_haebom_hearts_work ON haebom_hearts (site_id, work_id);

CREATE TABLE IF NOT EXISTS haebom_comments (
  id          TEXT PRIMARY KEY,
  site_id     TEXT NOT NULL,
  work_id     TEXT NOT NULL,
  author      TEXT NOT NULL,
  body        TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'visible',   -- visible | hidden
  reason      TEXT,
  visitor_id  TEXT NOT NULL,
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_haebom_comments_work ON haebom_comments (site_id, work_id, created_at);

-- PostgreSQL 운영판 예시 (donjul-api 가 붙여 쓸 때)
-- CREATE TABLE IF NOT EXISTS haebom_mod_warnings (
--   id         BIGSERIAL PRIMARY KEY, ...
-- );
CREATE TABLE IF NOT EXISTS haebom_mod_warnings (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  site_id     TEXT NOT NULL,
  work_id     TEXT NOT NULL,
  visitor_id  TEXT NOT NULL,
  kind        TEXT NOT NULL,          -- block | hide
  reason      TEXT,
  excerpt     TEXT,
  warn_count  INTEGER,
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_haebom_mod_warnings_visitor ON haebom_mod_warnings (site_id, visitor_id, created_at);
CREATE INDEX IF NOT EXISTS ix_haebom_mod_warnings_work ON haebom_mod_warnings (site_id, work_id, created_at);
