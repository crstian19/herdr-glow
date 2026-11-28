#!/bin/sh
DEADLINE_S=20
URL=$1

{
  printf 'header = "Authorization: Bearer %s"\n' "$BEARER_KEY"
  printf 'header = "Accept: application/json"\n'
  if [ -n "${BEARER_EXTRA_HEADER:-}" ]; then
    printf 'header = "%s"\n' "$BEARER_EXTRA_HEADER"
  fi
} | curl -sS --max-time "$DEADLINE_S" --config - -w '\n%{http_code}' "$URL" 2>/dev/null
