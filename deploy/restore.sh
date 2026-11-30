#!/usr/bin/env bash
set -euo pipefail
FILE="${1:?Usage: deploy/restore.sh <backup file>}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CONTAINER="${BACKUP_CONTAINER:-fitcheck-postgres}"
USER_NAME="$(grep -E '^POSTGRES_USER=' "$ROOT/.env" | cut -d= -f2-)"
DB_NAME="$(grep -E '^POSTGRES_DB=' "$ROOT/.env" | cut -d= -f2-)"
docker exec -i "$CONTAINER" pg_restore -U "${USER_NAME:-fitcheck}" -d "${DB_NAME:-fitcheck}" --clean --if-exists --no-owner < "$FILE"
echo "Restored $FILE"
