#!/bin/sh
NOT_INSTALLED=127
NO_REPLY=1
URL=${HERDR_USAGE_NAN_URL:-https://api.nan.builders/v1/usage}
MODELS=${HERDR_USAGE_NAN_MODELS:-$HOME/.omp/agent/models.yml}
HERE=$(dirname "$0")

key=${HERDR_USAGE_NAN_KEY:-}
if [ -z "$key" ] && [ -r "$MODELS" ]; then
  key=$(awk -f "$HERE/awk/omp-key.awk" "$MODELS")
fi
[ -n "$key" ] || exit "$NOT_INSTALLED"
case "$key" in
  *[!A-Za-z0-9._-]*) exit "$NOT_INSTALLED" ;;
esac

response=$(BEARER_KEY=$key sh "$HERE/bearer-get.sh" "$URL") || exit "$NO_REPLY"

code=$(printf '%s\n' "$response" | tail -n 1)
body=$(printf '%s\n' "$response" | sed '$d')

case "$code" in
  200) printf '%s\n' "$body" ;;
  401) printf '%s\n' '{"error":{"message":"NaN rejected the key"}}' ;;
  403) printf '%s\n' '{"error":{"message":"This NaN key cannot read usage"}}' ;;
  429) printf '%s\n' '{"error":{"message":"NaN is rate limiting usage reads"}}' ;;
  *) printf '{"error":{"message":"NaN answered HTTP %s"}}\n' "$code" ;;
esac
