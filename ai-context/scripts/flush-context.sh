#!/bin/bash
# flush-context.sh — the mechanical part of the session-flush playbook (ai-context/flush-context.md).
#
# Default mode: report what needs reviewing or refreshing before closing a session.
#   - syncs the CodeGraph index
#   - reports whether migrations or Java sources are newer than the graphify graph (does not rebuild it)
#   - prints the review scope from review-scope.sh: this branch's own commits and uncommitted changes
#   - does NOT advance the checkpoint
#
# --commit-checkpoint: write the current HEAD and time to checkpoint.md. Run it only after the
#   reviewed work is committed.
set -uo pipefail

REPO_ROOT="$(git rev-parse --show-toplevel)" || exit 1
AC="$REPO_ROOT/ai-context"
CHECKPOINT="$AC/checkpoint.md"
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"

case "${1:-}" in
  "") ;;
  --commit-checkpoint)
    HEAD_SHA="$(git rev-parse --verify HEAD)" || exit 1
    BRANCH="$(git branch --show-current)"
    TS="$(date -u '+%Y-%m-%dT%H:%M:%SZ')"
    if ! cat > "$CHECKPOINT" <<CP
# Review checkpoint

Last-reviewed commit: $HEAD_SHA
Branch: ${BRANCH:-(detached HEAD)}
Updated (UTC): $TS

Written by \`ai-context/scripts/flush-context.sh --commit-checkpoint\`, only after reviewed work is committed.
CP
    then
      echo "error: could not write $CHECKPOINT; the checkpoint was not advanced." >&2
      exit 1
    fi
    dirty="$(git status --porcelain | wc -l | tr -d ' ')"
    [ "$dirty" = 0 ] || echo "⚠ $dirty uncommitted file(s) are not covered by this checkpoint. If any belong to the reviewed work, commit them and run this again."
    echo "✓ Checkpoint advanced to $HEAD_SHA ($TS)"
    exit 0
    ;;
  *) echo "usage: $0 [--commit-checkpoint]" >&2; exit 2 ;;
esac

echo "==================== flush-context ===================="
echo
echo "── CodeGraph sync ──"
if command -v codegraph >/dev/null 2>&1; then
  codegraph sync "$REPO_ROOT" >/dev/null 2>&1 && echo "✓ index synced" || echo "⚠ sync failed — the index may be stale."
else
  echo "codegraph is not installed — skipped."
fi

echo
echo "── Migrations and sources vs graphify graph ──"
bash "$AC/scripts/graph-status.sh"

echo
echo "── Review scope ──"
bash "$AC/scripts/review-scope.sh" || echo "(pass the base branch: ai-context/scripts/review-scope.sh <base>)"

echo
if [ -n "$(git status --porcelain)" ]; then
  echo "⚠ There are uncommitted changes. After the reviewed work is committed, run:"
else
  echo "Working tree clean. Once the review findings are addressed, run:"
fi
echo "    ai-context/scripts/flush-context.sh --commit-checkpoint"
echo
echo "Reminder: overwrite ai-context/session-state.md with this session's handoff (one screen)."
echo "======================================================="
