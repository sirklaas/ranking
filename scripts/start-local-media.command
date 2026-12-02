#!/bin/zsh
cd "$(dirname "$0")/.." || exit 1
echo "Starting RankingNW MacBook Local Media Helper on http://127.0.0.1:4322 ..."
echo "Keep this window open during the show."
exec node scripts/local-media-server.mjs
