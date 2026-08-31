# Prep log — gk-20260831-sw363m (P3 acceptance suite)

- Mode: autonomous L4 lights-out, git-only.
- Run: run-20260831-040435-lights-out.
- Spec: `.faff/specs/gk-20260831-sw363m.md` (nlspec format, faffter-dark-nlspec, produced in-context as a single-level-nested subagent).
- Scope: one project-level increment delivering the complete P3 acceptance suite, absorbing sibling epic `gk-20260831-7ve8hi` (durability/TTL tests + pass gate).

## Outcome

- disposition: promoted
- confidence: high (retained)
- spec-review: accept (judge, L4-final) — retained on the spec.

## Spec-readiness

`faff contract spec-readiness` exit 0: markers_valid true, no violations. 8 chosen + 4 assumes, provenance present, confidence high.

## Spec-review gate (armed adversarial, faffter-dark-spec-review, all four lenses)

Lens selection: L4 pinned to adversarial all-four (architectural, infosec, methodology, QA). Backend chain: local Qwen3.8 primary (chain[0]) with deepseek + gemma fallbacks; pinned after round 1.

Seven verified rounds, each aggregated by `aggregate.mjs` and piped through `faff contract spec-review-verdict` (conformant, exit 0). Every round returned `reject-approach` (the occupant is an adversarial refuter prompted to break the spec). Objection totals by round: 6, 7, 5, 6, 5, 8, 6. Blocker present rounds 1, 2, 4; blocker-free from round 3 on except a transient round-4 re-raise; blocker-free and infosec-major-free at round 7.

Objections resolved in place across rounds:
- Round 1 (critical): parallel `node:test` files each owning the compose lifecycle would corrupt the durability and healthz proofs. Fixed: single file `test/acceptance/acceptance.test.ts` at `--test-concurrency=1`, one before/after hook. Plus: clean-slate `down -v` before the timed `up`, explicit exit-code hand-off in the wrapper, per-run random `POSTGRES_PASSWORD`, boot-migration assumption, holdout misuse removed.
- Round 2: readiness gated in the `before` hook (no scenario races cold start); pinned `COMPOSE_PROJECT_NAME`; pinned exact `package.json` script value; removed both holdouts so every criterion is executed by the gate.
- Round 3: `pull`/`build` untimed so `up` timing is pure startup; budget measured from `t0`; durability switched to `stop`+`start` (not `restart`); undici `err.cause?.code` classification; leaked-stack remediation; boot-migration assumption.
- Round 4: `pull db` scoped (build-only api can't be pulled); ECONNABORTED added; scenario-8 external oracle named; restart-policy reasoning corrected.
- Round 5: merged the two `before` blocks into one hook; airtight stop/start process-replacement.
- Round 6: corrected the false SIGTERM-exit-status claim (explicit `stop` is not subject to `restart: on-failure`); reconciled `pull` vs `pull db` between HOW and DoD.
- Round 7: EAI_AGAIN added; single-password-source clarified; glob-isolation DoD item.

By round 7 the refuter had plateaued: churn detector reported `churn: true` (a brand-new methodology objecting lens appeared only at round 7), the objection set had collapsed to inherent limitations (a self-gating suite cannot verify its own exit code from inside; a readiness measurement shares its value with the assertion that reads it), misreads (two password sources), and diminishing nitpicks. Reviewer calibration: block_rate 1.0, overturn_rate 0.5 — a candidate-degenerate blocker.

## Spec-review judge (L4 would-be-park interceptor)

The round-7 `churn: true` at L4 routed the would-be-park through the spec-review judge. Evidence assembled by `faff spec-judge-evidence`. Judge dispatched via `review-call.mjs --expect contract` against the GLM chain (`z-ai/glm-5.3-flash`, `z-ai/glm-5.2:free`) — structurally different from the Qwen/deepseek refuters. Judge ruled `accept` with `upheld: []`, validated conformant by `faff contract spec-judge-verdict` (exit 0). Deterministic accept-bar held (blocker_free_latest and infosec_major_free_latest both true), L4 authority gate mapped accept -> promote-final.

## Evidence locations (under the run dir)

- `gk-20260831-sw363m/spec-review/round-<1..7>.json` — per-round `{verdict, objections}` records.
- `gk-20260831-sw363m/spec-review/verdict-round-<n>.json` + `refutations-round-<n>.json` + `round-<n>-<lens>.md` — per-round contract verdicts, aggregation inputs, and raw lens transcripts.
- `gk-20260831-sw363m/spec-review/judge-out.txt`, `judge-verdict.json`, `judge-evidence.json`, `judge-context.md`, `judge-system.md` — the judge round.
