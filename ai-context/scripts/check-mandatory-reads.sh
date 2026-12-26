#!/bin/bash
# check-mandatory-reads.sh — list the mandatory reads with their sizes and check the budget.
# Used by load-context.sh at session start.
#
# Exit 1 when a listed file is missing or the total is over budget.
# Budget: $MANDATORY_READS_BUDGET bytes, default 81920 (80 KB, recorded in ai-context/load-context.md).
set -uo pipefail

REPO_ROOT="$(git rev-parse --show-toplevel)"
LIST="$REPO_ROOT/ai-context/mandatory-reads.txt"
BUDGET="${MANDATORY_READS_BUDGET:-81920}"

if [ ! -f "$LIST" ]; then
  echo "error: ai-context/mandatory-reads.txt is missing" >&2
  exit 1
fi

total=0
rc=0
while IFS= read -r path || [ -n "$path" ]; do
  path="${path%%#*}"                              # drop comments
  path="$(printf '%s' "$path" | tr -d '[:space:]')"
  [ -n "$path" ] || continue
  if [ ! -f "$REPO_ROOT/$path" ]; then
    echo "  MISSING  $path"
    rc=1
    continue
  fi
  size=$(wc -c <"$REPO_ROOT/$path" | tr -d ' ')
  total=$((total + size))
  printf '  %6d B  %s\n' "$size" "$path"
done <"$LIST"

printf 'Total: %d B of %d B budget (%d KB of %d KB)\n' "$total" "$BUDGET" $((total / 1024)) $((BUDGET / 1024))
if [ "$total" -gt "$BUDGET" ]; then
  echo "error: mandatory reads are over budget by $((total - BUDGET)) B. Trim a file or move it to on-demand reads." >&2
  rc=1
fi
[ "$rc" -eq 0 ] || echo "error: fix ai-context/mandatory-reads.txt (see above)" >&2
exit "$rc"
