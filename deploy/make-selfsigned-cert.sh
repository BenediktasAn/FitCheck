#!/usr/bin/env bash
set -euo pipefail
NAME="${1:?Usage: deploy/make-selfsigned-cert.sh <server name or IP>}"
DIR="$(cd "$(dirname "$0")" && pwd)/certs"
mkdir -p "$DIR"
if [[ "$NAME" =~ ^[0-9.]+$ ]]; then SAN="IP:$NAME,DNS:localhost"; else SAN="DNS:$NAME,DNS:localhost"; fi
openssl req -x509 -nodes -newkey rsa:2048 -days 825 \
  -keyout "$DIR/privkey.pem" -out "$DIR/fullchain.pem" \
  -subj "/CN=$NAME" -addext "subjectAltName=$SAN"
chmod 600 "$DIR/privkey.pem"
echo "Certificate written to $DIR for $NAME"
