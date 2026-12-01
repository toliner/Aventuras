#!/usr/bin/env bash
set -u

REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
overall_status=0

record_gate() {
  local gate_number="$1"
  local gate_label="$2"
  shift 2

  local output
  output="$("$@" 2>&1)"
  local gate_status=$?

  printf '%s\n' "$output"
  printf 'GATE %s %s: exit %s\n' "$gate_number" "$gate_label" "$gate_status"

  if [[ "$gate_status" -ne 0 ]]; then
    overall_status=1
  fi
}

run_mcp_tsc() {
  cd "$REPO_ROOT/mcp" || return 1
  npx tsc --noEmit
}

run_mcp_lint() {
  cd "$REPO_ROOT/mcp" || return 1
  npm run lint
}

run_mcp_unit_tests() {
  cd "$REPO_ROOT/mcp" || return 1
  npm test -- --exclude '**/e2e.test.ts' --exclude '**/hygiene.test.ts'
}

run_root_lint() {
  local output
  output="$(cd "$REPO_ROOT" && npm run lint:ts 2>&1)"
  local status=$?
  printf '%s\n' "$output"

  if [[ "$output" == *'mcp/src'* ]]; then
    printf 'root lint output unexpectedly included mcp/src\n'
    return 1
  fi

  return "$status"
}

run_root_check() {
  cd "$REPO_ROOT" || return 1
  npm run check
}

run_root_vitest() {
  local output
  output="$(cd "$REPO_ROOT" && npx vitest run --reporter=verbose 2>&1)"
  local status=$?
  if [[ "$status" -ne 0 ]]; then
    printf '%s\n' "$output"
    return "$status"
  fi

  if [[ "$output" != *'vaultSyncPoller'* ]]; then
    printf 'root vitest output did not include vaultSyncPoller\n'
    return 1
  fi
  if [[ "$output" == *'mcp/src'* ]]; then
    printf 'root vitest output unexpectedly included mcp/src\n'
    return 1
  fi

  printf '%s\n' "$output" | tail -n 12
}

run_prettier_dist_check() {
  cd "$REPO_ROOT" || return 1
  npx prettier --check 'mcp/dist/**/*.js'
}

record_gate 1 mcp-tsc run_mcp_tsc
record_gate 2 mcp-lint run_mcp_lint
record_gate 3 mcp-unit-tests run_mcp_unit_tests
record_gate 4 root-lint-mcp-boundary run_root_lint
record_gate 5 root-check run_root_check
record_gate 6 root-vitest-boundary run_root_vitest
record_gate 7 prettier-mcp-dist-ignore run_prettier_dist_check

exit "$overall_status"
