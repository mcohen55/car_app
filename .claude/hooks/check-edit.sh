#!/usr/bin/env bash
# After Claude edits a file: lint it with oxlint and run the Vitest tests related to it.
# Exit 2 sends the problems back to Claude so it fixes them before moving on.
set -u
input=$(cat)
file=$(printf '%s' "$input" | jq -r '.tool_input.file_path // empty')
root="${CLAUDE_PROJECT_DIR:-$(pwd)}"

case "$file" in
  *.ts|*.tsx) ;;
  *) exit 0 ;;
esac
case "$file" in
  "$root"/src/*|"$root"/api/*|src/*|api/*) ;;
  *) exit 0 ;;
esac
[ -f "$file" ] || exit 0

cd "$root" || exit 0
if [ ! -d node_modules ]; then
  echo "Skipped lint and tests for $file: run 'npm ci' first." >&2
  exit 0
fi

problems=""
if ! out=$(npx --no-install oxlint "$file" 2>&1); then
  problems+=$'oxlint found problems:\n'"$out"$'\n'
fi
if ! out=$(timeout 90 npx --no-install vitest related "$file" --run --passWithNoTests 2>&1); then
  problems+=$'Related tests failed:\n'"$(printf '%s' "$out" | tail -n 60)"$'\n'
fi

if [ -n "$problems" ]; then
  printf '%s' "$problems" >&2
  exit 2
fi
exit 0
