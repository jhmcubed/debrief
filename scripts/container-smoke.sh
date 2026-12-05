#!/usr/bin/env bash
# Starts the debrief image as compose.yaml runs it (read-only, no capabilities) and checks it answers as the live
# site does: the page, the health check, a real 404, a bundled demo fight, and the cache headers.
#   bash scripts/container-smoke.sh [image]   (default debrief:local; build it first: docker build -t debrief:local .)
set -euo pipefail
image="${1:-debrief:local}"
name="debrief-smoke-$$"
port="${PORT:-18080}"
base="http://127.0.0.1:$port"
cleanup() { docker rm -f "$name" >/dev/null 2>&1 || true; }
trap cleanup EXIT

docker run -d --name "$name" -p "127.0.0.1:$port:8080" --read-only --tmpfs /tmp --cap-drop ALL \
  --security-opt no-new-privileges:true "$image" >/dev/null

for _ in $(seq 1 30); do
  [ "$(docker inspect -f '{{.State.Health.Status}}' "$name")" = healthy ] && break
  sleep 1
done
health="$(docker inspect -f '{{.State.Health.Status}}' "$name")"

fail=0
check() { # what, got, want
  if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1: got '$2', want '$3'"; fail=1; fi
}
code() { curl -s --noproxy '*' -o /dev/null -w '%{http_code}' "$base$1"; }
header() { curl -sI --noproxy '*' "$base$1" | tr -d '\r' | awk -v h="$2" 'tolower($1) == tolower(h) ":" { $1 = ""; sub(/^ /, ""); print }'; }

check "health check" "$health" healthy
check "/ answers" "$(code /)" 200
check "/ is the app" "$(curl -s --noproxy '*' "$base/" | grep -c '<div id="root">')" 1
check "/healthz" "$(code /healthz)" 200
check "an unknown path is a 404" "$(code /no-such-page)" 404
check "the 404 is public/404.html" "$(curl -s --noproxy '*' "$base/no-such-page" | grep -c 'not here')" 1
demo="$(ls public/demo/*.jsonl.gz | head -n 1)"
check "a bundled demo fight" "$(code "/demo/$(basename "$demo")")" 200
bundle="$(curl -s --noproxy '*' "$base/" | grep -o 'assets/index-[^"]*\.js' | head -n 1)"
check "the hashed bundle is cached for a year" "$(header "/$bundle" Cache-Control)" "public, max-age=31536000, immutable"
check "index.html is checked every time" "$(header / Cache-Control)" "no-cache"
check "nosniff" "$(header / X-Content-Type-Options)" "nosniff"
check "runs as a user, not root" "$(docker exec "$name" id -u)" 101

if [ "$fail" != 0 ]; then docker logs "$name"; exit 1; fi
echo "the container answers as the site does"
