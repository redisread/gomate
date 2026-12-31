#!/usr/bin/env bash
# Tests for native-needed.sh. A stub `gh` on PATH supplies the changed-file
# list, so these run offline in the changes job and locally.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
script="$here/native-needed.sh"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

mkdir -p "$tmp/bin"
cat > "$tmp/bin/gh" <<'STUB'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "$GH_LOG"
if [ -n "${GH_OUT_FILE:-}" ]; then
  cat "$GH_OUT_FILE"
fi
exit "${GH_EXIT:-0}"
STUB
chmod +x "$tmp/bin/gh"

pass=0
fail=0

check() {
  if [ "$2" = "$3" ]; then
    pass=$((pass + 1))
    printf 'ok - %s\n' "$1"
  else
    fail=$((fail + 1))
    printf 'not ok - %s (expected %s, got %s)\n' "$1" "$2" "$3" >&2
    sed 's/^/  stderr: /' "$tmp/err" >&2
  fi
}

run_case() {
  local name="$1" expected="$2" event="$3" pr="$4" before="$5" after="$6" out="$7" exit_code="$8"
  : > "$tmp/log"
  printf '%s' "$out" > "$tmp/out"
  local got
  got="$(
    PATH="$tmp/bin:$PATH" \
    GH_LOG="$tmp/log" GH_OUT_FILE="$tmp/out" GH_EXIT="$exit_code" \
    GITHUB_REPOSITORY="redisread/gomate" \
    EVENT_NAME="$event" \
    PR_NUMBER="$pr" BEFORE="$before" AFTER="$after" \
    bash "$script" 2>"$tmp/err"
  )"
  check "$name" "$expected" "$got"
}

run_case "pull_request: markdown-only skips native and Rust" "false false false" pull_request 7 "" "" \
  $'README.md\napps/mobile/README.md\npackages/app/README.md\n' 0
run_case "pull_request: web-only skips native and Rust" "false false false" pull_request 7 "" "" \
  $'apps/web/App.tsx\n' 0
run_case "pull_request: API and api-client changes run native but skip Rust" "true false false" pull_request 7 "" "" \
  $'apps/api/src/http/app.ts\npackages/api-client/src/client.ts\n' 0
run_case "pull_request: shared tRPC app contract changes run native but skip Rust" "true false false" pull_request 7 "" "" \
  $'packages/app/src/app/api.ts\npackages/api-contract/src/router.ts\n' 0
run_case "pull_request: ordinary shared app TS skips native" "false false false" pull_request 7 "" "" \
  $'packages/app/src/screens/DiscoverScreen.tsx\n' 0
run_case "pull_request: mobile TS runs native but skips Rust" "true false false" pull_request 7 "" "" \
  $'apps/mobile/App.tsx\n' 0
run_case "pull_request: mobile README skips both" "false false false" pull_request 7 "" "" \
  $'apps/mobile/README.md\n' 0
run_case "pull_request: native bridge TS runs native but skips Rust" "true false false" pull_request 7 "" "" \
  $'packages/app/src/poster/poster-export-native.ts\n' 0
run_case "pull_request: shared navigation and profile entries run native" "true false false" pull_request 7 "" "" \
  $'packages/app/src/navigation/tabs.ts\npackages/app/src/profile/index.ts\n' 0
run_case "pull_request: setup workspace action runs native but skips Rust" "true false false" pull_request 7 "" "" \
  $'.github/actions/setup-workspace/action.yml\n' 0
run_case "pull_request: Rust extension runs native and Rust" "true true true" pull_request 7 "" "" \
  $'ext/gomate-native/src/lib.rs\n' 0
run_case "pull_request: mobile NSH config runs native and Rust" "true true false" pull_request 7 "" "" \
  $'apps/mobile/nsh.json\n' 0
run_case "pull_request: root dependency runs native but skips Rust" "true false false" pull_request 7 "" "" \
  $'pnpm-lock.yaml\n' 0
run_case "pull_request: setup action runs native and Rust" "true true false" pull_request 7 "" "" \
  $'.github/actions/setup-native-rust/action.yml\n' 0
run_case "pull_request: CI workflow runs native and Rust" "true true true" pull_request 7 "" "" \
  $'.github/workflows/ci.yml\n' 0
run_case "pull_request: native script runs native and Rust" "true true true" pull_request 7 "" "" \
  $'.github/scripts/native-needed.sh\n' 0
run_case "pull_request: release workflow-only skips native" "false false false" pull_request 7 "" "" \
  $'.github/workflows/release.yml\n.github/scripts/release.mjs\n' 0
run_case "pull_request: empty file list runs both conservatively" "true true true" pull_request 7 "" "" \
  '' 0
run_case "pull_request: API failure runs both conservatively" "true true true" pull_request 7 "" "" \
  '' 1
run_case "pull_request: API failure with partial output runs both" "true true true" pull_request 7 "" "" \
  $'README.md\n' 1

case "$(cat "$tmp/log")" in
  *"pulls/7/files"*) check "pull_request: reads the PR files API" yes yes ;;
  *) check "pull_request: reads the PR files API" yes no ;;
esac

run_case "push: markdown-only skips both" "false false false" push "" abc123 def456 \
  $'docs/design.md\nCHANGELOG.md\n' 0
case "$(cat "$tmp/log")" in
  *"compare/abc123...def456"*) check "push: reads the compare API" yes yes ;;
  *) check "push: reads the compare API" yes no ;;
esac
run_case "push: compare mixed native TS runs native only" "true false false" push "" abc123 def456 \
  $'docs/design.md\napps/mobile/App.tsx\n' 0
run_case "push: compare Rust change runs both" "true true true" push "" abc123 def456 \
  $'docs/design.md\next/gomate-native/Cargo.toml\n' 0
run_case "push: compare API failure runs both" "true true true" push "" abc123 def456 \
  '' 1
run_case "push: all-zero before runs both without API" "true true true" push "" \
  0000000000000000000000000000000000000000 def456 $'docs/design.md\n' 0
if [ -s "$tmp/log" ]; then
  check "push: all-zero before does not call the API" empty log
else
  check "push: all-zero before does not call the API" empty empty
fi

run_case "unknown event runs both conservatively" "true true true" workflow_dispatch "" "" "" '' 0

printf '%d passed, %d failed\n' "$pass" "$fail"
[ "$fail" -eq 0 ]
