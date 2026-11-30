#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CONTAINER="${BACKUP_CONTAINER:-fitcheck-postgres}"
DIR="$ROOT/backups"
KEEP_DAYS="${BACKUP_KEEP_DAYS:-7}"
USER_NAME="$(grep -E '^POSTGRES_USER=' "$ROOT/.env" | cut -d= -f2-)"
DB_NAME="$(grep -E '^POSTGRES_DB=' "$ROOT/.env" | cut -d= -f2-)"
mkdir -p "$DIR"
FILE="$DIR/backup-$(date +%Y-%m-%d_%H%M%S).dump"
docker exec "$CONTAINER" pg_dump -U "${USER_NAME:-fitcheck}" -d "${DB_NAME:-fitcheck}" -Fc > "$FILE"
chmod 600 "$FILE"
find "$DIR" -maxdepth 1 -name 'backup-*.dump' -mtime +"$KEEP_DAYS" -delete
echo "Backup written to $FILE"
