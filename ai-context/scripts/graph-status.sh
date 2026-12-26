#!/bin/bash
# graph-status.sh — report whether the graphify knowledge graph exists and whether it is stale.
set -uo pipefail

REPO_ROOT="$(git rev-parse --show-toplevel)"
GRAPH="$REPO_ROOT/graphify-out/graph.json"

if [ ! -f "$GRAPH" ]; then
  echo "⚠ No graphify graph (graphify-out/graph.json missing)."
  echo "  Regenerate it with /graphify in Claude Code. Use CodeGraph until then."
  exit 0
fi

mtime() { stat -c %Y "$1" 2>/dev/null || stat -f %m "$1"; }
built=$(mtime "$GRAPH")
built_date="$(date -r "$built" '+%Y-%m-%d %H:%M' 2>/dev/null || date -d "@$built" '+%Y-%m-%d %H:%M')"
echo "Graph built $built_date."

newer="$(find "$REPO_ROOT/src/main/resources/db/migration" "$REPO_ROOT/src/main/java" -type f -newer "$GRAPH" 2>/dev/null | head -n 1)"
if [ -n "$newer" ]; then
  echo "⚠ Stale: files under src/main/java or db/migration are newer (e.g. ${newer#"$REPO_ROOT"/}). Re-run /graphify."
else
  echo "Up to date with src/main/java and db/migration."
fi
