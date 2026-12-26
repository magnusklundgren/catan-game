#!/bin/sh
# Sends the latest commit to home1, builds it there and restarts the game. Saved games stay in ~/sheepville/data.
set -eu
cd "$(dirname "$0")/.."
server=${1:-home1tailscale}
git archive HEAD | ssh "$server" '
  set -eu
  mkdir -p ~/sheepville/data ~/sheepville/run ~/sheepville/app.new
  chmod 700 ~/sheepville/data
  # Waits for autoupdate.sh to finish, and keeps it away meanwhile.
  exec 9> ~/sheepville/.update.lock
  flock 9
  tar -x -C ~/sheepville/app.new
  rm -rf ~/sheepville/app
  mv ~/sheepville/app.new ~/sheepville/app
  cp ~/sheepville/app/deploy/compose.yml ~/sheepville/compose.yml
  cp ~/sheepville/app/deploy/nginx.conf ~/sheepville/nginx.conf
  cd ~/sheepville
  docker compose build --quiet game
  docker compose up -d --wait game
  # What is already fetched is older than this, so autoupdate.sh must not install it on top.
  docker image inspect -f "{{.Id}}" ghcr.io/magnusklundgren/catan-game:latest > .update-seen 2>/dev/null || true
  docker compose up -d --wait --force-recreate web
  docker compose ps
'
