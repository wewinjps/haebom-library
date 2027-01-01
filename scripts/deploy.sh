#!/usr/bin/env bash
# 책을 나누다 · 모두의 도서관 v2.3 — GitHub Pages 배포 스크립트
#   저장소: wewinjps/haebom-library  ·  Pages: main 브랜치 루트(/) · https://wewinjps.github.io/haebom-library/
#
# 준비: gh 가 wewinjps 로그인되어 있어야 한다 (gh auth status).
# 사용: ./scripts/deploy.sh [커밋 메시지]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REPO="wewinjps/haebom-library"
MSG="${1:-책을 나누다 v2.3 — 책갈피 기능 추가(리더 🔖 저장·해제, 목차|책갈피(N) 탭 시트, 홈 내 책갈피 코너·카드 배지, 10개국어 i18n) · v2.2 기능 100% 유지}"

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
