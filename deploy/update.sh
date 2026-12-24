#!/bin/sh
# Sends the latest commit to home1, builds it there and restarts the game. Saved games stay in ~/holm/data.
set -eu
cd "$(dirname "$0")/.."
server=${1:-home1tailscale}
git archive HEAD | ssh "$server" '
  set -eu
  mkdir -p ~/holm/data ~/holm/run ~/holm/app.new
  chmod 700 ~/holm/data
  tar -x -C ~/holm/app.new
  rm -rf ~/holm/app
  mv ~/holm/app.new ~/holm/app
  cp ~/holm/app/deploy/compose.yml ~/holm/compose.yml
  cp ~/holm/app/deploy/nginx.conf ~/holm/nginx.conf
  cd ~/holm
  docker compose build --quiet game
  docker compose up -d --wait game
  docker compose up -d --wait --force-recreate web
  docker compose ps
'
