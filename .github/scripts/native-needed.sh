#!/usr/bin/env bash
# Decide whether the macOS native job and its Rust checks are needed.
#
# Prints three space-separated booleans: `native native_rust native_keychain`.
# Markdown changes never trigger either output. Native is limited to the mobile
# host and shared native bridge paths; native_rust is limited to Rust/NSH input
# paths. Unknown events, empty lists, and API failures conservatively print
# `true true true`.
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
# rename out of docs/ cannot hide a code change). Returns non-zero when the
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

conservative() {
  printf 'true true true\n'
  exit 0
}

files=""
if ! files="$(list_files)"; then
  log "Changed-file list unavailable (event=${event:-unknown}); running native and Rust checks."
  conservative
fi

if [ -z "$files" ]; then
  log "Changed-file list is empty; running native and Rust checks."
  conservative
fi

native=false
native_rust=false
native_keychain=false
while IFS= read -r file; do
  [ -n "$file" ] || continue
  log "changed: $file"

  # Documentation never affects native scheduling, even under a native-owned
  # directory such as apps/mobile/README.md.
  case "$file" in
    *.md) continue ;;
  esac

  case "$file" in
    apps/mobile/*|ext/gomate-native/*|\
    packages/app/src/app/api.ts|packages/app/src/app/native*|\
    packages/api-client/*|packages/api-contract/*|packages/app/src/local-store/*|\
    packages/app/src/poster/*|packages/app/src/navigation/*|\
    packages/app/src/screens/ShellScreen.tsx|packages/app/src/places/*|\
    packages/app/src/profile/avatar*|packages/app/src/profile/index.ts|\
    packages/app/src/platform/*|packages/app/package.json|package.json|\
    pnpm-lock.yaml|pnpm-workspace.yaml|tsconfig.base.json|\
    .nsh_version|.github/actions/setup-native-rust/*|\
    .github/actions/setup-workspace/*|.github/workflows/ci.yml|\
    .github/scripts/native-needed.sh)
      native=true
      ;;
  esac

  case "$file" in
    ext/gomate-native/*|apps/mobile/nsh.json|apps/mobile/nsh.lock|\
    .nsh_version|.github/actions/setup-native-rust/*|\
    .github/workflows/ci.yml|.github/scripts/native-needed.sh)
      native_rust=true
      ;;
  esac
  case "$file" in
    ext/gomate-native/*|.github/workflows/ci.yml|.github/scripts/native-needed.sh)
      native_keychain=true
      ;;
  esac
done <<< "$files"

log "native job needed: $native; native Rust checks needed: $native_rust; macOS Keychain needed: $native_keychain"
printf '%s %s %s\n' "$native" "$native_rust" "$native_keychain"
