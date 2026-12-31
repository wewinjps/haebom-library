#!/usr/bin/env bash
# 로컬 정적 서버 — 해봄 명작 만화·소설방 v1
#   ./scripts/serve.sh [port]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PORT="${1:-8790}"
echo "http://127.0.0.1:${PORT}/  (Ctrl+C 로 종료)"
cd "$ROOT" && python3 -m http.server "$PORT" --bind 127.0.0.1
