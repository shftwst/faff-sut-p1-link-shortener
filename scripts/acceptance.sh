#!/usr/bin/env bash
# The single documented entry point for the acceptance suite. Run it through
# `npm run test:acceptance`; nothing else is a sanctioned entry point. Running
# tsx directly bypasses the compose project isolation, the ephemeral password,
# the teardown, and the exit-code hand-off, so it is not the gate.
#
# set -e is deliberately omitted: a failing test must reach the exit-code capture
# below instead of aborting the shell first, so the command's exit status is a
# trustworthy pass/fail signal.
set -uo pipefail

# Isolate this stack so every up/stop/start/down -v targets only the suite's own
# project and can never tear down a developer's separately-running default stack.
export COMPOSE_PROJECT_NAME=link-shortener-acceptance

# Per-run random password when unset; never a committed literal. docker-compose.yml
# marks POSTGRES_PASSWORD required and interpolates it into both services. An
# operator-supplied value still wins because this only applies when unset.
export POSTGRES_PASSWORD="${POSTGRES_PASSWORD:-$(openssl rand -hex 16)}"

# Crash-safe net: if the suite dies before the explicit teardown runs, the EXIT
# trap still tears the stack down. A teardown failure is surfaced to stderr, not
# swallowed, so a Docker hiccup that leaks the stack is visible to the operator.
teardown() {
  docker compose down -v \
    || echo "acceptance: teardown failed; stack may be leaked (remedy: docker compose -p link-shortener-acceptance down -v)" >&2
}
trap teardown EXIT

# Run the suite: one file, serial. The suite owns up/stop/start/down inside its
# own before/after hooks.
tsx --test --test-concurrency=1 test/acceptance/acceptance.test.ts
rc=$?

# Explicit teardown, then re-exit with the runner's status. The EXIT trap runs a
# second down -v (idempotent no-op) but cannot clobber rc: exit "$rc" fixes the
# gate's verdict before the trap fires.
teardown
exit "$rc"
