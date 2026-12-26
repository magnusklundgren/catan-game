#!/bin/sh
# Nightly backup of the saved games. The game keeps running: it always replaces a file whole, never halfway.
# Restore: docker stop sheepville; tar xzf <archive> -C ~/sheepville/data; docker start sheepville
set -eu
umask 077

BACKUP_DIR="$HOME/backups/sheepville"
RETENTION_DAYS=14
FILE="$BACKUP_DIR/sheepville-games_$(date +%Y-%m-%d_%H%M).tar.gz"

mkdir -p "$BACKUP_DIR"
trap 'rm -f "$FILE.part"' EXIT
# Exit code 1 only means that a game was saved meanwhile. Anything worse stops here.
tar czf "$FILE.part" --exclude='*.tmp' -C "$HOME/sheepville/data" rooms || [ $? -eq 1 ]
gzip -t "$FILE.part"
mv "$FILE.part" "$FILE"
echo "$(date '+%F %T') saved $(tar tzf "$FILE" | grep -c '\.json$' || true) games"

find "$BACKUP_DIR" -name 'sheepville-games_*.tar.gz' -mtime +"$RETENTION_DAYS" -delete
