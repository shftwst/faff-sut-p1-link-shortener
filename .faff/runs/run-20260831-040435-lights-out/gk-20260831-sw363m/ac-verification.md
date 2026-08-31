# AC verification — gk-20260831-sw363m (acceptance suite and durability proof)

Every criterion below was verified by running the suite against a real docker
compose stack (`npm run test:acceptance`), plus a build-time exit-code oracle and
the unit-glob separation check. The suite reported 8/8 tests pass, the clean run
exited 0, and a deliberately-failing injection exited 1.

## From WHY
- [x] Suite runs against the live compose stack over HTTP and imports nothing from `src/`. (harness/test import only node:test, node:assert, node:child_process, global fetch)
- [x] Location header and code body compared byte-exact; no redirects followed (`redirect: "manual"` pinned in the one http helper).

## From WHAT
- [x] Base URL read once from `ACCEPTANCE_BASE_URL`, default `http://127.0.0.1:8080`.
- [x] No runtime dependency added to package.json (only node:test, global fetch, node:child_process).
- [x] Single file `test/acceptance/acceptance.test.ts` run at `--test-concurrency=1` via a new `test:acceptance` script.
- [x] Unit glob `test/*.test.ts` (shallow) does not match `test/acceptance/...`; `npm test` ran 33 unit tests with no stack started.

## From HOW (behaviour)
- [x] `scripts.test:acceptance` is exactly `bash scripts/acceptance.sh`, the only sanctioned entry point.
- [x] Wrapper exports `COMPOSE_PROJECT_NAME=link-shortener-acceptance` and a per-run random `POSTGRES_PASSWORD` when unset, runs the suite, captures `rc`, tears down, `exit "$rc"`.
- [x] Every docker compose call scoped to the `link-shortener-acceptance` project.
- [x] `before` hook: `down -v`, `pull db`, `build` untimed, then `t0`, `up -d`, `pollHealthSince(t0, 60000)`.
- [x] Teardown failures print a stderr warning naming the remedy; not swallowed.
- [x] `pollHealthSince` swallows only connection-level errors (inspecting `err.cause?.code`), re-throws anything else.
- [x] The shared `http` helper pins `redirect: "manual"`; every request goes through it.
- [x] Container control uses docker compose in argument-vector form via child_process, never a shell string.

## From HOW (scenarios) — all executed by the gate, all passing
- [x] Scenario 1: POST /shorten valid URL → 201 + code matches `^[0-9A-Za-z]{7}$`.
- [x] Scenario 2: GET /{code} (no follow) → 302, Location byte-exact.
- [x] Scenario 2 (supplementary): percent-encoded URL round-trips byte-exact.
- [x] Scenario 3: never-issued code → 404.
- [x] Scenario 4: ttl_seconds:1, wait 2.5s → 404.
- [x] Scenario 5: same URL twice → both 201, codes differ.
- [x] Scenario 6: restart survival via `stop api`/`start api`, db untouched → 302 with original Location.
- [x] Scenario 7: healthz reached 200 within 60s of `docker compose up` (asserted over the before-hook measurement).
- [x] Scenario 8: single command `npm run test:acceptance`; exit status equals the runner's.
- [x] Scenario 8 oracle (build-time): failing injection exits 1, clean run exits 0.

## From HOW (edge cases)
- [x] `pollHealthSince` retries through connection-level errors during startup, fails only on the deadline.
- [x] Durability scenario uses `stop`+`start` (not `restart`), db and volume intact.
- [x] Teardown idempotent across after hook, wrapper step-7, and EXIT trap.
- [x] All scenarios in one file at `--test-concurrency=1`, single before/after pair.

all_verified: true
