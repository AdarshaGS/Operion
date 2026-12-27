#!/bin/bash
# review-scope.sh: what a local /code-review and /security-review must cover.
#
# Only the work this branch owns:
#   - commits made on this branch's own line since it left <base>: the first-parent chain from
#     HEAD, without merge commits. Commits that came in through `git pull` or `git merge` sit on the
#     second-parent side of a merge, so they are left out, whoever wrote them.
#   - conflict resolutions in this branch's merge commits (git show --remerge-diff), because a
#     resolution is code written on this branch.
#   - uncommitted changes.
#
# Never review `git diff <base>...HEAD`: after a merge from another branch it contains that
# branch's changes too.
#
# On a branch shared with teammates, use `git pull --rebase`. A plain pull that creates a merge
# can leave your already-pushed commits on the merged-in side, where this script does not look.
#
# Usage: review-scope.sh [--mine] [<base>]          summary
#        review-scope.sh --shas [--mine] [<base>]   branch-owned commit SHAs, oldest first
#        review-scope.sh --patch [--mine] [<base>]  the exact changes to review
#   --mine     also drop commits by other authors (for a branch shared with teammates)
#   <base>     the branch this one was cut from; default $REVIEW_BASE, else origin/main.
#              For stacked branches pass the parent branch (e.g. feature/a when reviewing feature/b).
#
# The default base is origin/main, where Operion's PRs go. Run 'git fetch' first if it may be old.
set -uo pipefail

# Work from the repo root, so untracked files outside the current directory are listed too.
REPO_ROOT="$(git rev-parse --show-toplevel)" || exit 2
cd "$REPO_ROOT" || exit 2

DEFAULT_BASE="origin/main"

MODE=summary
MINE=0
BASE_ARG=""
for arg in "$@"; do
  case "$arg" in
    --shas) MODE=shas ;;
    --patch) MODE=patch ;;
    --mine) MINE=1 ;;
    -*) echo "error: unknown option $arg" >&2; exit 2 ;;
    *) [ -n "$BASE_ARG" ] && { echo "error: more than one base given" >&2; exit 2; }; BASE_ARG="$arg" ;;
  esac
done
BASE="${BASE_ARG:-${REVIEW_BASE:-$DEFAULT_BASE}}"

if ! git rev-parse --verify --quiet "$BASE^{commit}" >/dev/null; then
  echo "error: base '$BASE' is not in this clone. Run 'git fetch' or pass a base: $0 <base>" >&2
  exit 2
fi

AUTHOR_ARGS=()
if [ "$MINE" = 1 ]; then
  EMAIL="$(git config user.email || true)"
  if [ -z "$EMAIL" ]; then
    echo "error: --mine needs git user.email to be set." >&2
    exit 2
  fi
  # --author takes a pattern: escape the address, and use the angle brackets to match all of it.
  EMAIL_RE="$(printf '%s' "$EMAIL" | sed 's/[][\.*^$]/\\&/g')"
  AUTHOR_ARGS=(--basic-regexp --author="<$EMAIL_RE>")
fi

OWN="$(git log --first-parent --no-merges --reverse ${AUTHOR_ARGS[@]+"${AUTHOR_ARGS[@]}"} --format=%H "$BASE"..HEAD)"

# Merge commits on this branch's line whose result differs from git's automatic merge.
# --remerge-diff needs git 2.36+; without it, say so instead of reporting every merge as clean.
MERGES="$(git log --first-parent --merges --reverse ${AUTHOR_ARGS[@]+"${AUTHOR_ARGS[@]}"} --format=%H "$BASE"..HEAD)"
RESOLVED=""
UNCHECKED=""
for m in $MERGES; do
  if ! out="$(git show --remerge-diff --format= "$m" 2>/dev/null)"; then
    UNCHECKED="$UNCHECKED$m"$'\n'
  elif [ -n "$out" ]; then
    RESOLVED="$RESOLVED$m"$'\n'
  fi
done
RESOLVED="$(printf '%s' "$RESOLVED" | sed '/^$/d')"
UNCHECKED="$(printf '%s' "$UNCHECKED" | sed '/^$/d')"
DIRTY="$(git status --porcelain --untracked-files=no)"
# New files are not in any diff until they are added; list them so they are not missed silently.
UNTRACKED="$(git ls-files --others --exclude-standard)"

case "$MODE" in
  shas)
    printf '%s\n' "$OWN" | sed '/^$/d'
    exit 0
    ;;
  patch)
    [ -n "$UNCHECKED" ] && echo "warning: git $(git --version | awk '{print $3}') cannot show merge conflict resolutions (needs 2.36+); review these merges by hand: $(echo $UNCHECKED)" >&2
    [ -n "$UNTRACKED" ] && echo "warning: $(printf '%s\n' "$UNTRACKED" | wc -l | tr -d ' ') untracked file(s) are not in this patch; 'git add' the ones that belong to the change" >&2
    if [ -z "$MERGES" ] && [ "$MINE" = 0 ]; then
      # No merges on this branch: the net change from where it left the base, working tree
      # included, is exactly the branch's own work, and shows each line once in its final form.
      git --no-pager diff "$(git merge-base "$BASE" HEAD)"
      exit 0
    fi
    # With merges (or --mine), each owned commit separately; later commits may revise earlier ones.
    for c in $OWN; do git --no-pager show --format='commit %H%nAuthor: %an%n%n    %s%n' "$c"; done
    for m in $RESOLVED; do
      echo "conflict resolution in merge $m"
      git --no-pager show --remerge-diff --format= "$m"
    done
    [ -n "$DIRTY" ] && { echo "uncommitted changes"; git --no-pager diff HEAD; }
    exit 0
    ;;
esac

echo "Review scope (base: $BASE$([ "$MINE" = 1 ] && echo ", author: $EMAIL"))"
if [ -n "$OWN" ]; then
  echo "This branch's commits ($(printf '%s\n' "$OWN" | wc -l | tr -d ' ')):"
  git --no-pager log --no-walk=unsorted --oneline $OWN | sed 's/^/    /'
else
  echo "This branch's commits: none on top of $BASE"
fi
if [ -n "$RESOLVED" ]; then
  echo "Merge conflict resolutions to review:"
  git --no-pager log --no-walk=unsorted --oneline $RESOLVED | sed 's/^/    /'
fi
if [ -n "$UNCHECKED" ]; then
  echo "Merges this git version cannot check for conflict resolutions (needs git 2.36+), review by hand:"
  git --no-pager log --no-walk=unsorted --oneline $UNCHECKED | sed 's/^/    /'
fi
if [ -n "$UNTRACKED" ]; then
  echo "Untracked files ($(printf '%s\n' "$UNTRACKED" | wc -l | tr -d ' ')) are not reviewed until you 'git add' them."
fi
skipped="$(git rev-list --count --no-merges "$BASE"..HEAD)"
owned="$(printf '%s\n' "$OWN" | sed '/^$/d' | wc -l | tr -d ' ')"
if [ "$skipped" -gt "$owned" ]; then
  echo "Left out: $((skipped - owned)) commit(s) brought in by pull/merge$([ "$MINE" = 1 ] && echo ' or by other authors')."
fi
if [ -n "$DIRTY" ]; then
  echo "Uncommitted changes (git diff HEAD):"
  git --no-pager diff HEAD --stat | sed 's/^/    /'
else
  echo "Uncommitted changes: none"
fi
echo "Review exactly this: $REPO_ROOT/ai-context/scripts/review-scope.sh --patch$([ "$MINE" = 1 ] && echo ' --mine')${BASE_ARG:+ $BASE_ARG}"
