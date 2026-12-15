#!/usr/bin/env bash
# Local smoke test for the Worker. Runs wrangler in local mode only (no Cloudflare
# account, no remote bindings), checks three responses, then stops wrangler.
set -u
cd "$(dirname "$0")/.."

PORT=8799
BASE="http://127.0.0.1:$PORT"
LOG="$(mktemp -t fourfold-wrangler.XXXXXX)"
fail=0

if [ ! -f dist/index.html ]; then
  mkdir -p dist
  echo '<!doctype html><title>fourfold placeholder</title><h1>placeholder</h1>' > dist/index.html
fi

npx wrangler dev --local --port "$PORT" >"$LOG" 2>&1 &
WRANGLER_PID=$!
cleanup() {
  kill "$WRANGLER_PID" 2>/dev/null
  pkill -P "$WRANGLER_PID" 2>/dev/null
  wait "$WRANGLER_PID" 2>/dev/null
}
trap cleanup EXIT

for _ in $(seq 1 60); do
  curl -s -o /dev/null "$BASE/" && break
  sleep 1
done

check() { # name, expected status, actual status
  if [ "$2" = "$3" ]; then echo "ok   $1: $3"; else echo "FAIL $1: expected $2, got $3"; fail=1; fi
}

root_headers="$(curl -s -D - -o /dev/null "$BASE/")"
check "GET /" 200 "$(echo "$root_headers" | head -1 | awk '{print $2}')"
echo "$root_headers" | grep -qi '^content-security-policy:' && echo "ok   GET / has Content-Security-Policy" || { echo "FAIL GET / lacks Content-Security-Policy"; fail=1; }

check "POST /api/fetch bad origin" 403 "$(curl -s -o /dev/null -w '%{http_code}' -X POST \
  -H 'Origin: https://evil.example' -H 'Content-Type: application/json' \
  -d '{"url":"https://example.com/"}' "$BASE/api/fetch")"

check "GET /api/nope" 404 "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/nope")"

if [ "$fail" -ne 0 ]; then echo "--- wrangler log ---"; cat "$LOG"; fi
rm -f "$LOG"
exit "$fail"
