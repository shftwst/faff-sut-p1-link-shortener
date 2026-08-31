## Adversarial findings — openai/unsloth/Qwen3.8-27B-NVFP4 (chain[0], host: config)



## Refutation — QA

### major: Scenario 7's oracle is a tautology — the 60-second budget is never independently verified
- claim: The healthz-within-60s scenario (PRD criterion 7) cannot fail as a *measurement* because the assertion and the measurement share the same deadline constant. `pollHealthSince(t0, 60000)` throws at 60000 ms; the test then asserts `healthElapsedMs < 60000`. If the poll ever returns a value, it is by construction < 60000. The only way scenario 7 fails is if the poll throws (stack never healthy in 60 s), which is a liveness failure, not a timing-budget breach. A build that measures the elapsed time incorrectly — e.g. recording `t0` after `up -d` returns instead of before it, or using `Date.now()` at the wrong point — would still pass scenario 7 because the assertion is a tautology over the poll's own return value.
- evidence: DONE item "Scenario 7: healthz reaches 200 within 60s of `docker compose up`, asserted over the `healthElapsedMs` the `before` hook measured." The scenario text: "Then a 200 is observed within 60000ms of the up call." The `pollHealthSince` procedure: "IF now() - t0 >= deadlineMs → FAIL." The test assertion is `assert(healthElapsedMs < 60000)`.
- predicted_consequence: A build that records `t0` after `docker compose up -d` returns (measuring only the poll window, not the `up` invocation) satisfies every named AC. The PRD criterion "returns status 200 within 60 seconds" of `docker compose up` is not independently verified — the 60-second budget is enforced only by the poll's internal deadline, and the test's assertion adds no independent check. The spec's own failure-mode entry ("The stack is reused instead of freshly started, hiding a startup regression") describes exactly this class of measurement error, but the scenario cannot catch it.
- spec_anchor: scenarios-born-verifiable-main-objectives

### minor: No scenario or DONE item verifies that the `test:acceptance` script is isolated from the unit-test glob
- claim: The DONE criterion "leaving the existing `test` (`test/*.test.ts`) run stack-free" is a structural property of the file layout and the npm glob, but no scenario, oracle, or DONE item states how to verify it. The spec's rationale is that `test/*.test.ts` is a shallow glob that does not descend into `test/acceptance/`, but this is an assumption about npm/tsx glob behaviour that is never asserted. A build that places the acceptance test at `test/acceptance.test.ts` (satisfying the "single file" criterion by moving it) or that changes the `test` script's glob would break the isolation without failing any named AC.
- evidence: DONE item: "The acceptance suite is a single file `test/acceptance/acceptance.test.ts` run at `--test-concurrency=1` via a new `test:acceptance` script, leaving the existing `test` (`test/*.test.ts`) run stack-free." The spec's design-decision rationale: "The existing `test` script globs `test/*.test.ts`, a shallow glob that does not descend into `test/acceptance/`."
- predicted_consequence: A build that satisfies every named AC but whose `npm test` (unit run) accidentally picks up the acceptance test file — e.g. because the file is at `test/acceptance.test.ts` instead of `test/acceptance/acceptance.test.ts`, or because the glob is widened — would require Docker for every unit-test run. No scenario or oracle catches this. The "stack-free" property is asserted in the DONE text but has no corresponding check.
- spec_anchor: done-definition-of-done

### observation: The "imports nothing from src/" criterion is verifiable only by code inspection, not by a runtime scenario
- claim: The DONE item "imports nothing from `src/`" is a structural constraint on the test file's import statements. It is verifiable by grepping the test file for `from '../src/` or `from '../../src/`, but no scenario or oracle performs this check. This is acceptable for a test-only increment (the constraint is about the test's architecture, not the service's behaviour), but it means the criterion is decided by a human reviewer reading the diff, not by an automated check.
- evidence: DONE item: "An automated suite runs against the live `docker compose` stack over HTTP and imports nothing from `src/`."
- predicted_consequence: not separately stated
- spec_anchor: done-definition-of-done
