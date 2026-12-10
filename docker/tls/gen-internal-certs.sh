#!/bin/sh
# Creates a private CA and one TLS certificate per internal service (db,
# express, python), for encrypted traffic inside the Docker network. Run once
# on the host; it keeps existing files (delete docker/tls/certs to renew).
#   sh docker/tls/gen-internal-certs.sh
# Certificates are valid 825 days; the CA 10 years. Never commit certs/.
set -e
DIR="$(cd "$(dirname "$0")" && pwd)/certs"
mkdir -p "$DIR"
cd "$DIR"
if [ ! -f ca.key ]; then
  openssl genrsa -out ca.key 4096 2>/dev/null
  openssl req -x509 -new -key ca.key -sha256 -days 3650 -subj "/CN=AgenticSOC internal CA" -out ca.crt
  echo "[tls] CA created."
fi
for svc in db express python; do
  [ -f "$svc.crt" ] && continue
  openssl genrsa -out "$svc.key" 2048 2>/dev/null
  openssl req -new -key "$svc.key" -subj "/CN=$svc" -out "$svc.csr"
  printf 'subjectAltName=DNS:%s,DNS:localhost\nextendedKeyUsage=serverAuth\n' "$svc" > "$svc.ext"
  openssl x509 -req -in "$svc.csr" -CA ca.crt -CAkey ca.key -CAcreateserial -days 825 -sha256 -extfile "$svc.ext" -out "$svc.crt" 2>/dev/null
  rm -f "$svc.csr" "$svc.ext"
  echo "[tls] Certificate for $svc created."
done
chmod 644 ca.crt db.crt express.crt python.crt
chmod 600 ca.key express.key python.key
# The database server process runs as uid 999 inside its container.
chown 999:999 db.key 2>/dev/null || true
chmod 600 db.key
echo "[tls] Done: $DIR"
