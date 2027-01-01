#!/usr/bin/env bash
# 책을 나누다 · 모두의 도서관 v2.2 — GitHub Pages 배포 스크립트
#   저장소: wewinjps/haebom-library  ·  Pages: main 브랜치 루트(/) · https://wewinjps.github.io/haebom-library/
#
# 준비: gh 가 wewinjps 로그인되어 있어야 한다 (gh auth status).
# 사용: ./scripts/deploy.sh [커밋 메시지]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REPO="wewinjps/haebom-library"
MSG="${1:-책을 나누다 v2.2 — 매 접속 10초 황금빛 문 오프닝, 페이지형 읽기 전용 리더, 듣기 전용, OG 새 배너, 웹 보호, 공개 PDF 0건}"

cd "$ROOT"

if [ ! -d .git ]; then
  git init -b main
  git remote add origin "https://github.com/${REPO}.git"
fi

git add -A
git -c user.name="wewinjps" -c user.email="wewinjps@users.noreply.github.com" commit -m "$MSG" || true

# 1) 저장소가 없으면 만든다 (public)
if ! gh repo view "$REPO" >/dev/null 2>&1; then
  gh repo create "$REPO" --public --source=. --remote=origin --push \
    --description "책을 나누다 · 모두의 도서관 — 한국어 완역 고전 56권 무료 열람 · 오디오북 (정적 사이트)"
else
  git push -u origin main
fi

# 2) Pages 활성화 (main 루트). 이미 켜져 있으면 그대로 둔다.
if ! gh api "repos/${REPO}/pages" >/dev/null 2>&1; then
  gh api -X POST "repos/${REPO}/pages" -f "source[branch]=main" -f "source[path]=/" >/dev/null
fi

echo "배포 요청 완료 → https://wewinjps.github.io/haebom-library/  (Pages 반영 1~3분)"
gh api "repos/${REPO}/pages" --jq '.html_url' 2>/dev/null || true
