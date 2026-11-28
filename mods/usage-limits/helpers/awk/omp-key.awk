function flush() {
  if (nan && key != "") { print key; found = 1; exit }
  nan = 0
  key = ""
}
/^[^ ]/ || /^  [^ ]/ { flush() }
/^    baseUrl:/ && /api\.nan\.builders/ { nan = 1 }
/^    apiKey:/ {
  value = $0
  sub(/^    apiKey:[[:space:]]*/, "", value)
  gsub(/["']/, "", value)
  key = value
}
END { if (!found) flush() }
