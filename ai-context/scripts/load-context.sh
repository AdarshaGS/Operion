#!/bin/bash
# load-context.sh — one deterministic call that prints everything the AI needs at session start.
# Invoked by ai-context/load-context.md. Runs from the repo root or any subdirectory.
#
# Prints: git-hooks status, the last session's handoff, this branch's PR, the review checkpoint,
# the CodeGraph index age (auto-syncs), the graphify graph status, and the mandatory reads.
# Degrades gracefully when tools aren't installed.
set -uo pipefail

REPO_ROOT="$(git rev-parse --show-toplevel)"
AC="$REPO_ROOT/ai-context"

echo "==================== load-context ===================="

# --- git hooks --------------------------------------------------------------
if [ -d "$REPO_ROOT/.githooks" ]; then
  current_hooks_path="$(git -C "$REPO_ROOT" config --local --get core.hooksPath || true)"
  if [ "$current_hooks_path" != ".githooks" ]; then
    git -C "$REPO_ROOT" config core.hooksPath .githooks
    echo "git hooks activated (core.hooksPath = .githooks)"
    if [ -n "$current_hooks_path" ]; then
      echo "⚠ core.hooksPath was '$current_hooks_path'; hooks there no longer run. Call them from .githooks if you need them."
    fi
  fi
else
  echo "(no .githooks in this repo — skipped)"
fi

# --- session handoff --------------------------------------------------------
echo
echo "── Last session (ai-context/flush-context.md) ──"
if [ -s "$AC/flush-context.md" ]; then
  cat "$AC/flush-context.md"
else
  echo "(no session handoff yet)"
fi

# --- handoff from the branch's PR -------------------------------------------
echo
echo "── This branch's PR (the handoff) ──"
GH="$(command -v gh || ls /opt/homebrew/bin/gh /usr/local/bin/gh 2>/dev/null | head -n1 || true)"
branch="$(git -C "$REPO_ROOT" branch --show-current 2>/dev/null || true)"
if [ -z "$GH" ]; then
  echo "(gh not installed — open the PR in the browser to read the handoff)"
elif [ -z "$branch" ]; then
  echo "(detached HEAD — no branch PR)"
elif ! pr_json="$(cd "$REPO_ROOT" && "$GH" pr view "$branch" --json number,title,url,reviewDecision,body 2>/dev/null)"; then
  echo "(no open PR for $branch yet — the handoff starts when the PR is opened)"
else
  printf '%s' "$pr_json" | python3 -c '
import json, sys
p = json.load(sys.stdin)
print("#%s %s\n%s  review: %s\n" % (p["number"], p["title"], p["url"], p.get("reviewDecision") or "none yet"))
body = (p.get("body") or "").strip().splitlines()
print("\n".join(body[:40]) + ("\n… (description truncated)" if len(body) > 40 else ""))'
  # Unresolved review threads: the open questions the next session must answer.
  owner_repo="$(cd "$REPO_ROOT" && "$GH" repo view --json nameWithOwner --jq .nameWithOwner 2>/dev/null || true)"
  pr_number="$(printf '%s' "$pr_json" | python3 -c 'import json,sys;print(json.load(sys.stdin)["number"])')"
  if [ -n "$owner_repo" ]; then
    "$GH" api graphql -F owner="${owner_repo%/*}" -F repo="${owner_repo#*/}" -F n="$pr_number" -f query='
      query($owner:String!,$repo:String!,$n:Int!){repository(owner:$owner,name:$repo){pullRequest(number:$n){
        reviewThreads(first:50){nodes{isResolved path comments(first:1){nodes{author{login} body}}}}}}}' \
      --jq '[.data.repository.pullRequest.reviewThreads.nodes[] | select(.isResolved|not)]
            | if length == 0 then "No unresolved review threads." else
              "Unresolved review threads (\(length)):", (.[] | "  - \(.path // "PR"): \(.comments.nodes[0].body | split("\n")[0] | .[0:120])") end' \
      2>/dev/null || echo "(could not read review threads)"
  fi
fi

# --- review checkpoint ------------------------------------------------------
echo
echo "── Review checkpoint (ai-context/checkpoint.md) ──"
if [ -s "$AC/checkpoint.md" ]; then
  cat "$AC/checkpoint.md"
else
  echo "(no checkpoint yet)"
fi

# --- CodeGraph --------------------------------------------------------------
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
echo
echo "── CodeGraph index ──"
CG_DB="$REPO_ROOT/.codegraph/codegraph.db"
if ! command -v codegraph >/dev/null 2>&1; then
  echo "⚠ codegraph is not installed. Ask the developer before falling back to grep."
elif [ ! -f "$CG_DB" ]; then
  echo "⚠ No index yet. Build it with 'codegraph init $REPO_ROOT', or ask the developer before using grep."
else
  # Every sync rewrites the database file, so its modification time is the index age.
  # GNU stat (Linux) first; BSD stat (macOS) rejects -c and falls through to -f %m.
  cg_age_h=$(( ($(date +%s) - $(stat -c %Y "$CG_DB" 2>/dev/null || stat -f %m "$CG_DB")) / 3600 ))
  echo "Index last updated ${cg_age_h}h ago (codegraph $(codegraph --version 2>/dev/null))."
  codegraph sync "$REPO_ROOT" >/dev/null 2>&1 && echo "(synced now)" || echo "⚠ sync failed — the index may be stale."
fi

# --- graphify graph ---------------------------------------------------------
echo
echo "── Graphify graph ──"
bash "$AC/scripts/graph-status.sh" || true

# --- mandatory reads --------------------------------------------------------
echo
echo "── Mandatory reads (ai-context/mandatory-reads.txt) — read these in full ──"
bash "$AC/scripts/check-mandatory-reads.sh" || echo "⚠ The mandatory-reads list needs fixing (see above)."

echo
echo "  Standing rules: CodeGraph first (grep last); reuse before writing; organisationId-scoped queries; new Flyway migrations only."
echo "======================================================"
