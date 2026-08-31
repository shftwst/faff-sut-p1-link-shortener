## Adversarial findings — openai/unsloth/Qwen3.8-27B-NVFP4 (chain[0], host: config)



## Refutation — methodology

### major: the slice is a four-epic merge, not one coherent increment
- claim: The increment bundles four separable deliverables — schema migration + store, the mint endpoint, the resolve endpoint, and compose packaging — into a single slice. The spec's own methodology critique concedes it is "not a single 1-to-3-day leaf" and defends the bundle only as "the merge case of the right-sizing rule (an always-ships-together sibling set)." That is a contested justification, not a finding: the four are independently shippable (a mint endpoint against a seeded Postgres proves minting; a resolve endpoint proves redirect; compose packaging is orthogonal to the HTTP behaviour), so the "always ships together" premise is asserted, not established.
- evidence: Spec §Methodology critique, "Right-sized?" — "This spec is deliberately the whole MVP increment (one runnable service: mint, redirect, healthz, Postgres persistence, compose packaging), not a single 1-to-3-day leaf. … Treating the four as one cohesive increment is the merge case of the right-sizing rule (an always-ships-together sibling set), not a scope violation."
- predicted_consequence: The slice cannot ship in one increment on the stated build tier. The spec self-declares `build-tier: complex` and `spec-review: pending`; a four-epic merge on a complex tier is the shape that fails review or ships with a defect in one of the four legs (e.g. compose packaging correct but the resolve path wrong), forcing a re-slice back to prep/plot rather than a clean build.

### minor: the acceptance suite is deferred, so the increment's own success metric is unverifiable at ship
- claim: The PRD's success metric is "An automated test suite covers every acceptance scenario below and passes," and the PRD's P0 requires the stack to be "packaged to run under docker-compose … health-checked at /healthz." The spec carves the acceptance suite out as a later project and leaves only a manual `smoke()` procedure as the definition-of-done gate. So the increment ships without the mechanism that proves it met the PRD's stated success metric — the "passes" half of the metric is unmet by construction at this increment's boundary.
- evidence: Spec §2 Out of scope — "The acceptance test suite — this increment ships the service and its born-verifiable scenarios, not the automated harness that runs them. Excluded because it is the third roadmap project"; spec §9 "Integration smoke test" (manual `PROCEDURE smoke()`); PRD Goals — "An automated test suite covers every acceptance scenario below and passes."
- predicted_consequence: The increment is not independently verifiable at its own boundary: "the suite passes" cannot be checked until the third project lands, so this increment's done-state rests on a manual smoke run and the evaluator's holdout exchanges rather than on the PRD's named success metric.

### observation: the critique's "deps surfaced" claim rests on a dependency the pipeline cannot see
- claim: The critique asserts "No implicit dependency is left unstated," but the slice's verifiability depends on the compose stack being stood up and health-checked by the env/holdout step — a dependency that lives in prose (the §4 contract block and the §8 assumption "the evaluator reaches the api at http://localhost:8080"), not as a drawn prerequisite. This is advisory: the critique itself treats deps as surfaced, so I am not re-deriving scope, only flagging that the surfaced-deps claim is load-bearing on an assumption the pipeline cannot mechanically confirm.
- evidence: Spec §8 Assumptions — "Assumes: the evaluator reaches the api at http://localhost:8080 via the published host port. Validation: confirm `ports: ["8080:8080"]` …"; spec §Methodology critique, "Deps surfaced?" — "No implicit dependency is left unstated."
- predicted_consequence: not separately stated
