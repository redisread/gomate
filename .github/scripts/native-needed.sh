#!/usr/bin/env bash
# Decide whether the macOS `native` CI job is needed for this event.
#
# Prints "true" or "false" on stdout and explains the decision on stderr.
# Only mobile/shared-native inputs need the mobile native job. API, Web,
# release/deploy workflow and documentation changes skip it.
# An empty file list, an unknown event, a push range that cannot be compared, or
# a GitHub API failure conservatively prints "true" so native checks still run.
#
# Environment (set from the workflow event):
#   GITHUB_REPOSITORY  owner/repo
#   EVENT_NAME         github.event_name (pull_request or push)
#   PR_NUMBER          github.event.pull_request.number
#   BEFORE / AFTER     github.event.before / github.sha (push)
#
# Requires `gh` with a token that can read pull requests (GH_TOKEN in Actions).
set -euo pipefail

repo="${GITHUB_REPOSITORY:-}"
event="${EVENT_NAME:-}"
pr_number="${PR_NUMBER:-}"
before="${BEFORE:-}"
after="${AFTER:-}"

log() { printf '%s\n' "$*" >&2; }

# Print one changed path per line (renames include the old path too, so a
# rename out of `docs/` cannot hide a code change). Returns non-zero when the
# list cannot be obtained.
list_files() {
  case "$event" in
    pull_request)
      [ -n "$repo" ] && [ -n "$pr_number" ] || return 1
      gh api --paginate "repos/${repo}/pulls/${pr_number}/files?per_page=100" \
        --jq '.[] | .filename, (.previous_filename // empty)'
      ;;
    push)
      [ -n "$repo" ] && [ -n "$before" ] && [ -n "$after" ] || return 1
      case "$before" in
        *[!0]*) ;;
        *) return 1 ;; # all zeros: new branch, nothing to compare against
      esac
      gh api --paginate "repos/${repo}/compare/${before}...${after}" \
        --jq '.files[] | .filename, (.previous_filename // empty)'
      ;;
    *)
      return 1
      ;;
  esac
}

files=""
if ! files="$(list_files)"; then
  log "Changed-file list unavailable (event=${event:-unknown}); running the native job."
  echo true
  exit 0
fi

if [ -z "$files" ]; then
  log "Changed-file list is empty; running the native job."
  echo true
  exit 0
fi

native=false
while IFS= read -r file; do
  [ -n "$file" ] || continue
  log "changed: $file"
  case "$file" in
    apps/mobile/* | ext/gomate-native/* | packages/app/* | packages/api-client/* \
    | package.json | pnpm-lock.yaml | pnpm-workspace.yaml | tsconfig.base.json \
    | .nsh_version | .github/actions/* | .github/workflows/ci.yml \
    | .github/scripts/native-needed.sh)
      native=true
      ;;
    *) ;;
  esac
done <<< "$files"

log "native job needed: $native"
echo "$native"
