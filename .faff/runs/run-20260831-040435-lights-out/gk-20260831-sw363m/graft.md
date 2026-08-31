# graft — gk-20260831-sw363m (acceptance suite and durability proof), L4 lights-out

## Build (Step 7)

Built in an isolated worktree off `main` (`gk-20260831-sw363m-acceptance-suite`). The spec was
committed to the branch under `docs/specs/`. Implemented the acceptance suite exactly to the spec:

- `test/acceptance/acceptance.test.ts` — one file, all eight PRD scenarios plus the percent-encoded
  byte-exact instantiation, run at `--test-concurrency=1`. Out-of-process over HTTP via the Node
  global fetch with `redirect: "manual"`. One before/after pair owns the compose lifecycle.
- `test/acceptance/harness.ts` — base URL from `ACCEPTANCE_BASE_URL` (default 127.0.0.1:8080), the
  redirect-manual http helper, mint, `pollHealthSince` (swallows only connection-level errors via
  `err.cause?.code`), and the argument-vector `docker compose` control.
- `scripts/acceptance.sh` — the single documented entry point (`npm run test:acceptance`): isolated
  `COMPOSE_PROJECT_NAME`, per-run random `POSTGRES_PASSWORD`, `set -uo pipefail` (no `-e`), captures
  the runner's `rc`, tears down, `exit "$rc"`, plus a crash-safe EXIT trap.
- `package.json` gains `test:acceptance`; the unit `test` glob (`test/*.test.ts`, shallow) does not
  sweep the acceptance file.
- RUNBOOK gains a section documenting the command, the scenario-8 oracle, and teardown hygiene.

Live exercise against a real docker compose stack: `npm run test:acceptance` reported 8/8 tests pass
(includes healthz-within-60s, TTL expiry, and restart survival via `stop api`/`start api`). Scenario
8 oracle run at build time: a deliberately-failing injection exited 1, the clean run exited 0. The
prior run's IPv6/localhost healthcheck fix is already on `main` (docker-compose.yml uses
127.0.0.1); no new service defect surfaced, since P3 is test-only and the service was already sound.

## Gates (Step 7.5)

`faff gates run`: pass — typecheck clean, 33 unit tests pass. `npm test` stays stack-free.

## Review (Step 9) — adversarial, L4

Phase 1 (structural): pass — additive, test-only diff matching the spec HOW section; all ACs
covered; no scope creep. Phase 2 (adversarial, backend openai/unsloth/Qwen3.8-27B-NVFP4, chain[0],
exit 0): 3 major + 3 minor + 1 observation, no critical, so no autonomous escalation. Dispositions,
all non-actionable:

1. pollHealthSince retries any non-200 to the deadline — spec-aligned (pseudocode returns only on
   200); moot for this service, whose healthz answers 200 as soon as it is listening (before that it
   is ECONNREFUSED, which is swallowed). A persistent non-200 still fails the suite loudly.
2. Scenario 6 uses a fresh `Date.now()` origin for the post-restart poll — spec-mandated ("a fresh
   origin at the start call"); it is a boot-race guard, not the scenario-7 budget.
3. `after` hook `down -v` could throw and flip a passing gate — spec's after() is exactly `down -v`;
   the wrapper's step-7 teardown + EXIT trap are the actual cleanup net, and a thrown teardown is the
   loud surfacing the spec's "surfaced, not swallowed" principle intends.
4. `pull db` assumes db has a pullable image — false positive: docker-compose.yml pins
   `postgres:16-alpine`.
5. mint does not type-guard `code` before the regex — spec-aligned mint pseudocode; the service
   always returns a string code.
6. openssl absence yields an empty password — documented host assumption; compose fails loudly on the
   `:?required` password, so no silent weakening.
7. spec contract-block traceability — a doc observation, not a code concern.

review-verdict.json = `{ "signal": "pass", "findings": [] }` (validated by `faff contract
review-verdict`).

## AC verification (Step 9b)

Every DoD criterion verified by the live suite run plus the build-time oracle and the unit-glob
separation check. ac-checklist.json `{ "all_verified": true }`; ac-verification.md written.

## Holdout (Step 10, L4)

Env provisioned via the `env` slot (faffter-noon-env-compose): api + db under compose, project
`link-shortener-holdout-sw363m`, health-checked (env-handle validated `status: ready`). A code-blind
evaluator (faffter-noon-evaluate) was handed only the spec and the running endpoint (plus the api
container name for the restart), never the repo/source/tests/diff. It exercised the nine
born-verifiable service criteria over HTTP (Node fetch, redirect: manual) and via Docker container
control: healthz 200, mint 201+regex, redirect byte-exact, percent-encoded byte-exact, never-issued
404, TTL expiry 404, uniqueness, restart survival 302, and the narrower TTL assertion — 9/9 met.
holdout.json = meets-spec, code_blind: true (validated by `faff contract holdout-verdict`). Env torn
down. The exit-code gate (spec scenario 8) is out of the code-blind holdout's surface by the spec's
own statement (its oracle is a one-time build-time check) and was proven at build time instead.

## Merge floor + merge (Step 8, git-only, L4) — SHIPPED

Four-condition floor green: AC-verified + gates-green + review pass + holdout meets-spec. Custody
stamp (L4 top-level): classification clean, verdict_sha256 b1c5a377…. Per-issue merge-floor anchor
minted (`faff events anchor`, head_sha256 532d049e…) and committed to the branch tip. `faff
merge-gate --local … --level L4 --execute` returned `merge-ok` (integrity custody-trusted, a fresh
`faff gates run` as the CI-equivalent = ci-green). Local merge: `main` ea8cbe8 → 0662efd
(fast-forward base-advance). merge-record.json `merged: true`. Post-merge verification: `unverified`
(ephemeral detached worktree lacks tsx/node_modules — execution-unprovable, not a regression) —
continue. Ledger outcome recorded: gk-20260831-sw363m = shipped.
