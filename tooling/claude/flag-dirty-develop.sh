#!/usr/bin/env bash
# Claude Code Stop hook: develop is PR-only, so tracked edits left on a develop
# checkout are stranded work. develop-modules is PR-only too during the modules
# effort (#1534); the landing PR drops it here. Stops the agent once to commit them on a branch
# (or hand them to the owner); `stop_hook_active` lets the second stop through.
set -euo pipefail

input=$(cat)
[ "$(jq -r '.stop_hook_active // false' <<<"$input")" = true ] && exit 0

dir=${CLAUDE_PROJECT_DIR:-.}
branch=$(git -C "$dir" branch --show-current 2>/dev/null || true)
case $branch in develop | develop-modules) ;; *) exit 0 ;; esac
changed=$(git -C "$dir" status --porcelain --untracked-files=no)
[ -n "$changed" ] || exit 0

jq -n --arg branch "$branch" --arg files "$changed" '{decision: "block", reason: ("Uncommitted tracked changes on " + $branch + ", which only takes pull requests:\n" + $files + "\nIf this session made them, move them to a branch off " + $branch + " and open a PR (docs-only: push with --no-verify). If not, tell the owner they are there and where they came from; do not discard them.")}'
