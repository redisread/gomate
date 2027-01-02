#!/usr/bin/env bash
set -euo pipefail

# Local verification entrypoint before opening a PR (since PR-triggered CI has
# been removed in favor of local verification + daily nightly.yml).
#
# Usage:
#   ./scripts/verify.sh            # workspace typecheck/lint/test/build/fmt/knip/openapi
#   ./scripts/verify.sh --native   # also run Rust fmt/test + @gomate/mobile nsh check/test
#   ./scripts/verify.sh --skip-lock # skip /tmp/gomate-mac.lock when caller already holds it

run_native=false
skip_lock=false
for arg in "$@"; do
  case "$arg" in
    --native) run_native=true ;;
    --skip-lock) skip_lock=true ;;
    -h|--help)
      sed -n '3,10p' "$0"
      exit 0
      ;;
    *)
      echo "Unknown option: $arg" >&2
      echo "Usage: ./scripts/verify.sh [--native] [--skip-lock]" >&2
      exit 1
      ;;
  esac
done

repo_root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$repo_root"

lock_dir="/tmp/gomate-mac.lock"
acquired_lock=false
cleanup() {
  if [[ "$acquired_lock" == true ]]; then
    rm -rf "$lock_dir"
  fi
}
trap cleanup EXIT

if [[ "$skip_lock" != true && "$(uname -s)" == "Darwin" ]]; then
  if ! mkdir "$lock_dir" 2>/dev/null; then
    echo "Shared macOS verification lock is held ($lock_dir):" >&2
    if [[ -f "$lock_dir/owner" ]]; then
      cat "$lock_dir/owner" >&2
    fi
    exit 1
  fi
  acquired_lock=true
  printf 'pid=%s\npwd=%s\nstarted=%s\ncmd=%s\n' \
    "$$" "$repo_root" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$0 $*" \
    > "$lock_dir/owner"
fi

echo "==> pnpm exec turbo run typecheck lint test build knip --filter='!@gomate/mobile'"
pnpm exec turbo run typecheck lint test build knip --filter='!@gomate/mobile'

echo "==> pnpm fmt:check"
pnpm fmt:check

echo "==> pnpm exec turbo run openapi:check --filter='@gomate/api' --filter='@gomate/api-client'"
pnpm exec turbo run openapi:check --filter='@gomate/api' --filter='@gomate/api-client'

if [[ "$run_native" == true ]]; then
  export CARGO_BUILD_JOBS="${CARGO_BUILD_JOBS:-4}"

  echo "==> cargo fmt --manifest-path ext/gomate-native/Cargo.toml -- --check"
  cargo fmt --manifest-path ext/gomate-native/Cargo.toml -- --check

  echo "==> cargo test --manifest-path ext/gomate-native/Cargo.toml"
  cargo test --manifest-path ext/gomate-native/Cargo.toml

  echo "==> pnpm --filter @gomate/mobile run check"
  pnpm --filter @gomate/mobile run check

  echo "==> pnpm --filter @gomate/mobile run test"
  pnpm --filter @gomate/mobile run test
fi

status="$(git status --short || true)"
if [[ -n "$status" ]]; then
  echo "==> Notice: working tree has uncommitted changes:"
  echo "$status"
else
  echo "==> Working tree clean."
fi

echo "==> Local verification passed."
