#!/usr/bin/env sh
# CampusFest Sponsor Growth Center - one-command start (macOS / Linux). Needs Node.js 20+ (https://nodejs.org)
set -e
cd "$(dirname "$0")/app"
command -v node >/dev/null 2>&1 || { echo "Node.js is not installed. Install the LTS version from https://nodejs.org"; exit 1; }
major=$(node -p "process.versions.node.split('.')[0]")
[ "$major" -ge 20 ] || { echo "Node.js 20 or newer is required (found $(node -v))."; exit 1; }
[ -d node_modules ] || { echo "Installing packages (first run only)..."; npm ci --no-audit --no-fund; }
[ -f .next/BUILD_ID ] || { echo "Building the app (first run only)..."; npm run build; }
echo "Starting on http://localhost:3000 (Ctrl+C to stop)"
( sleep 3; (command -v open >/dev/null && open http://localhost:3000) || (command -v xdg-open >/dev/null && xdg-open http://localhost:3000) || true ) >/dev/null 2>&1 &
npm start
