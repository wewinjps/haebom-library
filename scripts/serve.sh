#!/usr/bin/env bash
# 로컬 정적 서버 — 책을 나누다 · 모두의 도서관 v2.2
#   ./scripts/serve.sh [port]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PORT="${1:-8790}"
echo "http://127.0.0.1:${PORT}/  (Ctrl+C 로 종료)"
cd "$ROOT" && python3 -m http.server "$PORT" --bind 127.0.0.1
