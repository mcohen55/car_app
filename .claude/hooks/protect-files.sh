#!/usr/bin/env bash
# Before Claude edits a file: refuse hand edits to secrets and the npm lock file.
input=$(cat)
file=$(printf '%s' "$input" | jq -r '.tool_input.file_path // empty')
case "$(basename "$file")" in
  .env|.env.*)
    echo "Don't edit $file: secrets are set in Vercel and Supabase, not in the repo." >&2
    exit 2 ;;
  package-lock.json)
    echo "Don't hand-edit package-lock.json: change dependencies with npm (npm install / npm version) so the lock file stays consistent." >&2
    exit 2 ;;
esac
exit 0
