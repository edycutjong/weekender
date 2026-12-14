#!/usr/bin/env bash
# Black-box smoke test of a deployed Weekend Desk: each page must return 200 and carry its key text.
# Usage: scripts/smoke.sh [base-url]   (default https://weekender.edycu.dev)
set -uo pipefail
BASE="${1:-https://weekender.edycu.dev}"
fail=0
check() { # path, expected text
  local body code
  body="$(mktemp)"
  code="$(curl -sS -L --retry 3 --retry-delay 5 --retry-all-errors -m 30 -o "$body" -w '%{http_code}' "$BASE$1" || echo 000)"
  if [ "$code" != "200" ]; then echo "FAIL $1 -> HTTP $code"; fail=1
  elif ! grep -qF -- "$2" "$body"; then echo "FAIL $1 -> 200 but missing text: $2"; fail=1
  else echo "ok   $1 -> 200, contains: $2"; fi
  rm -f "$body"
}
check "/" "Weekend Desk"
check "/" "NO CALL"
check "/" "2026-W50"
check "/seal" "Seal mine"
check "/ledger" "desk mainnet"
check "/weekends?w=2026-W47" "Every weekend, read by the same rule"
exit "$fail"
