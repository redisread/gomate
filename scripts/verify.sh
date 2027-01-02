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

changed_files=""
if git rev-parse --verify --quiet origin/main >/dev/null; then
  changed_files="$(git diff --name-only origin/main...HEAD || true)"
fi
if [[ -z "$changed_files" ]]; then
  changed_files="$(git status --short | awk '{print $NF}' || true)"
else
  uncommitted_files="$(git status --short | awk '{print $NF}' || true)"
  if [[ -n "$uncommitted_files" ]]; then
    changed_files="$(printf '%s\n%s\n' "$changed_files" "$uncommitted_files")"
  fi
fi

ui_hits="$(printf '%s\n' "$changed_files" | grep -E '^packages/app/src/(screens|motion|guest-home|appearance|poster)/' | sort -u || true)"
if [[ -n "$ui_hits" ]]; then
  echo ""
  echo "=================================================================="
  echo "[UI VISUAL GATE] 检测到受控 UI 路径改动："
  printf '%s\n' "$ui_hits" | sed 's/^/  - /'
  echo ""
  echo "提审前硬门禁（详见 AGENTS.md 与 .agents/skills/gomate-visual-testing/SKILL.md）："
  echo "  1. 拍摄真实 Chrome 浅色 + 深色截图（含受影响的手机/桌面视口，改前/改后对比）；"
  echo "  2. 使用 gh pr edit <N> --attach <png> 内联进 PR 描述，确认存在 user-attachments/assets/；"
  echo "  3. 未挂图禁止分配审查，审查方发现缺图直接退回。"
  echo "=================================================================="
  echo ""
fi

echo "==> Local verification passed."
