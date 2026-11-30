#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

MODE="local"
[ "${1:-}" = "--lan" ] && MODE="lan"

say() { printf '\033[1;32m[fitcheck]\033[0m %s\n' "$*"; }
fail() { printf '\033[1;31m[fitcheck]\033[0m %s\n' "$*" >&2; exit 1; }
env_value() { grep -E "^$1=" .env | head -1 | cut -d= -f2-; }

[ -f .env ] || fail "Missing .env. Run: cp .env.example .env and fill in the secrets (see README)."
[ -e api/.env ] || ln -s ../.env api/.env
[ -d node_modules ] || fail "Dependencies missing. Run: npm install"
[ -x ml/.venv/bin/python ] || fail "Python environment missing. Run: python -m venv ml/.venv && ml/.venv/bin/pip install -r ml/requirements.txt"
command -v docker >/dev/null || fail "Docker is not installed."
docker info >/dev/null 2>&1 || fail "Docker is not running. Run: sudo systemctl start docker"

for port in 4000 5173 8000; do
  if ss -ltn "sport = :$port" | grep -q LISTEN; then
    fail "Port $port is already in use. FitCheck may already be running; stop it first."
  fi
done

WEB_URL="http://localhost:5173"
if [ "$MODE" = "lan" ]; then
  LAN_IP="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for (i = 1; i <= NF; i++) if ($i == "src") print $(i + 1)}')"
  [ -n "$LAN_IP" ] || fail "Could not find this computer's Wi-Fi address. Are you connected to a network?"
  CERT_DIR="$ROOT/deploy/certs"
  mkdir -p "$CERT_DIR"
  openssl req -x509 -nodes -newkey rsa:2048 -days 365 \
    -keyout "$CERT_DIR/lan-key.pem" -out "$CERT_DIR/lan-cert.pem" \
    -subj "/CN=$LAN_IP" -addext "subjectAltName=IP:$LAN_IP,DNS:localhost,IP:127.0.0.1" >/dev/null 2>&1
  chmod 600 "$CERT_DIR/lan-key.pem"
  export FITCHECK_HOST="0.0.0.0"
  export FITCHECK_HTTPS_KEY="$CERT_DIR/lan-key.pem"
  export FITCHECK_HTTPS_CERT="$CERT_DIR/lan-cert.pem"
  WEB_URL="https://$LAN_IP:5173"
fi

PG_USER="$(env_value POSTGRES_USER)"
PG_PASSWORD="$(env_value POSTGRES_PASSWORD)"
PG_DB="$(env_value POSTGRES_DB)"

pg_container_ok() {
  docker port fitcheck-postgres 5432/tcp 2>/dev/null | grep -q "127.0.0.1:5432"
}

create_postgres() {
  docker run -d --name fitcheck-postgres -p 127.0.0.1:5432:5432 \
    -e POSTGRES_USER="$PG_USER" -e POSTGRES_PASSWORD="$PG_PASSWORD" -e POSTGRES_DB="$PG_DB" \
    -v fitcheck-pgdata:/var/lib/postgresql/data postgres:16-alpine >/dev/null
}

if ss -ltn "sport = :5432" | grep -q LISTEN && ! pg_container_ok; then
  fail "Port 5432 is used by another PostgreSQL. Run: sudo systemctl disable --now postgresql"
fi

say "Starting PostgreSQL and Redis"
if docker container inspect fitcheck-postgres >/dev/null 2>&1; then
  docker start fitcheck-postgres >/dev/null || true
  if ! pg_container_ok; then
    say "Database container lost its port, recreating it (data is kept)"
    docker rm -f fitcheck-postgres >/dev/null
    create_postgres
  fi
else
  create_postgres
fi
if docker container inspect fitcheck-redis >/dev/null 2>&1; then
  docker start fitcheck-redis >/dev/null
else
  docker run -d --name fitcheck-redis -p 127.0.0.1:6379:6379 redis:7-alpine >/dev/null
fi

for _ in $(seq 1 30); do
  docker exec fitcheck-postgres pg_isready -q -U "$PG_USER" && break
  sleep 1
done
docker exec fitcheck-postgres pg_isready -q -U "$PG_USER" || fail "PostgreSQL did not start in time."

say "Preparing database"
npm run build -w shared --silent >/dev/null
npm run db:migrate --silent 2>&1 | grep -E "Applying|Error" || true

GROUPS_STARTED=()
STOPPING=0

stop_all() {
  [ "$STOPPING" = 1 ] && return
  STOPPING=1
  trap - INT TERM EXIT
  echo
  say "Stopping FitCheck"
  for group in "${GROUPS_STARTED[@]}"; do
    kill -TERM -- "-$group" 2>/dev/null || true
  done
  for _ in $(seq 1 10); do
    alive=0
    for group in "${GROUPS_STARTED[@]}"; do
      if kill -0 -- "-$group" 2>/dev/null; then alive=1; fi
    done
    [ "$alive" = 0 ] && break
    sleep 0.5
  done
  for group in "${GROUPS_STARTED[@]}"; do
    kill -KILL -- "-$group" 2>/dev/null || true
  done
  docker stop fitcheck-postgres fitcheck-redis >/dev/null 2>&1 || true
  say "Stopped"
  exit 0
}
trap stop_all INT TERM EXIT

run() {
  local name="$1" color="$2" command="$3"
  local prefix
  prefix="$(printf '\033[%sm[%-6s]\033[0m ' "$color" "$name")"
  setsid bash -c "$command 2>&1 | sed -u 's/^/$prefix/'" &
  local pid=$!
  sleep 0.2
  GROUPS_STARTED+=("$(ps -o pgid= -p "$pid" | tr -d ' ')")
}

say "Starting services"
run api "34" "npm run dev:api --silent"
run ml "35" "npm run dev:ml --silent"
run worker "33" "npm run dev:worker --silent"
run web "36" "npm run dev:client --silent"

for _ in $(seq 1 60); do
  if curl -s 127.0.0.1:4000/api/health 2>/dev/null | grep -q '"database":"ok"' \
    && curl -s 127.0.0.1:8000/health >/dev/null 2>&1 \
    && curl -sk -o /dev/null "$WEB_URL/" 2>/dev/null; then
    break
  fi
  sleep 1
done

if [ "$MODE" = "lan" ]; then
  say "FitCheck is running at $WEB_URL"
  say "Open that address on any device on the same Wi-Fi. The browser warns about the certificate once: choose Advanced, then Proceed."
  say "On this computer you can also use https://localhost:5173"
else
  say "FitCheck is running at $WEB_URL (only on this computer)"
fi
say "Press Ctrl+C to stop everything"

while true; do
  sleep 1
done
