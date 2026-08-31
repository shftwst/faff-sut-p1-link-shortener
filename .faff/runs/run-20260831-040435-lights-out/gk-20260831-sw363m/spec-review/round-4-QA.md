## Adversarial findings — openai/unsloth/Qwen3.8-27B-NVFP4 (chain[0], host: config)



## Refutation — QA

### major: Scenario 8's oracle is circular — the wrapper's exit-code hand-off is asserted by the very suite it gates
- claim: Scenario 8 ("the process exits zero only if every scenario passed and non-zero if any failed") has no independent oracle. The only way to observe the wrapper's exit status is to run `npm run test:acceptance`, which runs the suite, which is what scenario 8 is supposed to verify. A build that satisfies every other scenario but whose wrapper swallows the runner's exit code (e.g., the `exit "$rc"` line is missing, or the EXIT trap's `docker compose down -v` returns non-zero and clobbers `$?` before the explicit `exit`) would pass every in-suite assertion yet fail the gate. No test inside the suite can detect this, because the suite's own pass/fail is the input to the wrapper's exit code, not an independent observation of it.
- evidence: Scenario 8 in the Scenarios section; DONE item "the wrapper's exit status equals the runner's (captured `rc`, re-exited after teardown)"; the `PROCEDURE acceptance_sh()` steps 5–7.
- predicted_consequence: A build whose `scripts/acceptance.sh` omits `exit "$rc"` (or whose EXIT trap's `down -v` failure overwrites the captured status) passes all seven in-suite scenarios and the suite reports green, but `npm run test:acceptance` exits 0 even when a scenario failed. The gate is silently broken and no automated check catches it. The only detection path is a human manually injecting a failing scenario and observing the exit code — which is a manual step, not an automated assertion.
- spec_anchor: scenarios-born-verifiable-main-objectives

### minor: The `pollHealthSince` connection-error allow-list omits `ECONNABORTED`, a plausible startup-phase error that would fail the suite on a healthy stack
- claim: The spec's `pollHealthSince` swallows only `{ECONNREFUSED, ECONNRESET, ENOTFOUND, UND_ERR_SOCKET}` and re-throws everything else. `ECONNABORTED` is a connection-level error that Node's `fetch` (undici) can surface when the TCP connection is aborted during the container's startup window (e.g., the db healthcheck is still passing and the api's port is not yet bound, or the kernel resets a half-open connection). A build that implements the allow-list exactly as specified would re-throw `ECONNABORTED`, causing the `before` hook to fail the entire suite on a stack that is genuinely still starting — a false negative that is indistinguishable from a real startup failure.
- evidence: `PROCEDURE pollHealthSince` in the HOW section; DONE item "pollHealth swallows only connection-level errors and re-throws any other error"; the edge-case entry "Connection refused during startup."
- predicted_consequence: On a host where the api container's port bind lags behind the db healthcheck by more than one poll interval (500 ms), the suite intermittently fails in the `before` hook with an unhandled `ECONNABORTED` throw, even though the stack would have become healthy within the 60-second budget. The failure is non-deterministic and host-dependent, making the gate flaky without any service defect.
- spec_anchor: how-behaviour

### observation: The supplementary percent-encoded scenario is not a PRD acceptance criterion
- claim: The scenario "a percent-encoded URL round-trips into the Location header byte for byte" is not one of the eight PRD acceptance criteria. It is a second concrete instantiation of the byte-exact rule already asserted by scenario 2. The spec justifies it as "a second concrete instance of the byte-exact rule, executed by the suite like every other scenario," and the ratified scope's goal "an automated test suite covers every acceptance scenario and passes" is satisfied by the eight PRD criteria alone.
- evidence: The supplementary scenario in the Scenarios section; the ratified goal "an automated test suite covers every acceptance scenario and passes."
- predicted_consequence: Not separately stated. The scenario is additive and does not weaken any other assertion; it is a reasonable defensive test but is not required by the PRD or the PRDR definition of done.
- spec_anchor: scenarios-born-verifiable-main-objectives
