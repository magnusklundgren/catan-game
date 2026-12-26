#!/bin/sh
# Installs a newly published version once nobody is playing. Runs from cron on home1.
# If the new version doesn't start, the previous one comes back and the bad one isn't tried again.
set -eu

DIR=${SHEEPVILLE_DIR:-$HOME/sheepville}
SOURCE=${SHEEPVILLE_SOURCE:-ghcr.io/magnusklundgren/catan-game:latest}
LOCAL=sheepville-game
cd "$DIR"
exec 9> .update.lock
flock -n 9 || exit 0

say() { echo "$(date '+%F %T') $*" >> update.log; }
# The same problem every five minutes is worth one line, not a full log.
complain() {
  [ "$(cat .update-problem 2>/dev/null || true)" = "$*" ] || say "$*"
  echo "$*" > .update-problem
}

case $SOURCE in ghcr.io/*)
  # Its own login file, so an expired token here never gets in the way of other images.
  if ! problem=$(DOCKER_CONFIG="$DIR/.docker" docker pull -q "$SOURCE" 2>&1 >/dev/null); then
    complain "Could not fetch: $(echo "$problem" | tail -1)"
    exit 1
  fi ;;
esac
rm -f .update-problem

new=$(docker image inspect -f '{{.Id}}' "$SOURCE")
# Only something newly published counts, so a version installed by hand is left alone.
[ "$new" != "$(cat .update-seen 2>/dev/null || true)" ] || exit 0
now=$(docker image inspect -f '{{.Id}}' "$LOCAL:latest")
version=$(docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$SOURCE" | cut -c1-7)

busy=$(docker exec sheepville node -e "require('http').get({socketPath:process.env.SOCKET,path:'/busy'},r=>r.on('data',d=>process.stdout.write(d)))" 2>/dev/null || true)
[ "$busy" != '{"busy":true}' ] || exit 0

start() { docker compose up -d --no-build --wait --wait-timeout 90 game > .update-output 2>&1; }
# If the last run was cut off halfway, the new version is already in place and "previous" is still right.
[ "$now" = "$new" ] || docker tag "$now" "$LOCAL:previous"
docker tag "$new" "$LOCAL:latest"
if start; then
  say "Installed $version"
else
  say "Version $version did not start: $(docker logs --tail 3 sheepville 2>&1 | tr '\n' ' ')"
  docker tag "$LOCAL:previous" "$LOCAL:latest"
  if start; then say "Went back to the previous version"; else say "THE PREVIOUS VERSION DID NOT START EITHER: $(tail -1 .update-output)"; fi
fi
echo "$new" > .update-seen
docker image prune -f --filter label=org.opencontainers.image.source=https://github.com/magnusklundgren/catan-game > /dev/null
