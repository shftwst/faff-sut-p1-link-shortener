
## Review (Step 9) — adversarial, L4

Phase 1 (structural): pass. Additive diff matches the spec HOW section exactly
(migration, insertLink CASE/make_interval, findUrlByCode expiry filter). AC coverage
verified live against the compose stack (all 10 scenarios). No scope creep.

Phase 2 (adversarial, winning backend openai/unsloth/Qwen3.8-27B-NVFP4, chain[0]):
3 findings, all severity observation (2 auto-refuted). Dispositions:
1. insertLink non-integer contract (auto-refuted) — FALSE POSITIVE for this diff:
   validateShortenBody rejects non-integer/non-positive ttl_seconds with ttl_invalid
   before insertLink is reached; app.ts setErrorHandler maps any unexpected throw to a
   structured 500. Spec mandates reuse of the shipped validation unchanged. No action.
2. tests assert query text not behaviour — SPEC-ALIGNED by design: DoD marks the query
   changes build-time invariants, live holdout is the behavioural oracle; null-ttl
   never-expires path verified live (Scenario 4). Reviewer concludes no action required.
3. now() transaction vs statement time (auto-refuted) — NOT A BUG: pool.query is
   autocommit so transaction time == statement time; forward-looking note only. No action.

Terminal verdict: pass. Resolved 0 blocking findings across 1 pass (3 advisory
observations, none actionable). review-verdict.json written { signal: pass, findings: [] }.

## Step 10 merge (git-only, L4) — SHIPPED

- Holdout gate: pass (meets-spec). Env stood up api+db via docker-compose (project faff-holdout-k1ay7h), health-checked; evaluator exercised all 10 born-verifiable scenarios code-blind over HTTP at localhost:8080 (incl. holdout scenarios 3/6/8/9 and restart survival). 15/15 born-verifiable criteria met, code_blind:true. Env torn down.
- Custody stamp (L4 top-level, --local): classification clean, verdict_sha256 670d5aa7...
- ADR 0004 materialised (Proposed -> Accepted) and committed on the branch.
- Merge-floor anchor committed to the branch tip; merge-gate --local --execute: merge-ok, CI ci-green (fresh faff gates run), integrity custody-trusted.
- Local merge: main 56b5b97 -> 8744c07 (fast-forward base-advance). merge-record.json merged:true.
- Post-merge verification: unverified (ephemeral detached worktree lacks node_modules/tsx; execution-unprovable, not a regression) — continue.
- Ledger outcome recorded: gk-20260831-k1ay7h = shipped.
