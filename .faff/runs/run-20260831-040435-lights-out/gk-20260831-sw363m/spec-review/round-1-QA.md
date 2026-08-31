## Adversarial findings — openai/unsloth/Qwen3.8-27B-NVFP4 (chain[0], host: config)



## Refutation — QA

### major: The "single documented command" is not the thing that runs the suite, so the gate's exit code is not verifiable
- claim: The spec's own design principle and scenario 8 define the gate as "the suite's process exit status: zero when every scenario passed, non-zero otherwise," and the DoD requires the suite to "run from a single documented command." But the documented command `npm run test:acceptance` does not run the suite — it runs `scripts/acceptance.sh`, which runs `tsx --test` as an ordinary (non-`exec`) command and then falls through to an EXIT trap. The command's exit code is therefore the shell's, not the suite's, and the spec never states the shell's exit code equals the suite's. A build that satisfies every named AC (all scenarios pass, the trap fires, teardown is idempotent) can still have `npm run test:acceptance` exit 0 on a failed run if the trap or a later line clobbers the runner's status — and no scenario or observation in the spec can distinguish that, because the spec never asserts the wrapper's exit code is the runner's.
- evidence: Scenario 8 ("the process exits zero only if every scenario passed and non-zero if any failed"); DoD "From HOW (scenarios) — Scenario 8"; the `acceptance_sh` procedure (step 4 "exit code propagates unchanged") and the anti-pattern note that forbids `exec` precisely because `exec` would skip the EXIT trap.
- predicted_consequence: done cannot be decided for scenario 8 / the gate: there is no stated oracle for "the documented command's exit code is the suite's exit code," so a wrapper that swallows a non-zero runner status passes every named AC while the pass/fail gate is silently broken.
- spec_anchor: the-single-documented-command

### minor: The percent-encoded byte-exact scenario is a holdout that no DONE item or PRD criterion requires
- claim: The spec adds a fourth redirect scenario — "Given a URL 'https://example.com/percent?q=a%20b&x=%C3%A9' … Then the status is 302 and the Location header equals that percent-encoded URL byte for byte" — marked `holdout`. It is not one of the eight PRD acceptance criteria, and no DoD scenario bullet (scenarios 1–8) corresponds to it. It is scope creep into the test suite: an assertion the DONE criteria never required.
- evidence: Section 5 holdout scenario (percent-encoded URL); DoD "From HOW (scenarios — one test each)" lists exactly scenarios 1–8 with no percent-encoding case.
- predicted_consequence: not separately stated — the suite would assert a behaviour the ratified acceptance set does not ask for; if the service ever re-encoded a percent-escape on read, this extra test would fail a build that still meets every ratified AC.
- spec_anchor: scenarios-born-verifiable-main-objectives

### observation: "No URL normalisation" is asserted as a property but has no concrete oracle
- claim: The DoD (From WHY) requires the suite to assert values "exactly as the PRD states them (no URL normalisation, no redirect following)." "No redirect following" is concretely checkable (the `redirect: "manual"` pin, which has its own DoD bullet), but "no URL normalisation" has no stated observation — there is no scenario that would fail if the suite normalised the submitted URL before comparing, and no grep-able marker for "normalisation." The byte-exact `Location` comparison is the real control, and it is covered; this clause is the redundant, non-decidable half.
- evidence: DoD "From WHY — The suite asserts status codes and header/body values exactly as the PRD states them (no URL normalisation, no redirect following)."
- predicted_consequence: not separately stated — the byte-exact `Location` assertion already decides the meaningful property; the "no normalisation" wording is advisory and cannot independently fail.
- spec_anchor: done-definition-of-done

### observation: The restart-survival proof depends on an unstated assumption that the api re-runs migrations on boot
- claim: Scenario 6 / DoD scenario 6 proves durability by minting a code, restarting only `api` (db and its volume untouched), and asserting the code still resolves. This is only a valid persistence proof if the api container, on restart, re-applies its schema migration against the surviving Postgres and does not wipe or recreate the `links` table. The spec never asserts or even names that the api runs migrations at boot; it is an unstated assumption about the service under test (P1) that the whole durability oracle rests on. If a build's api dropped/recreated the table on start, the scenario would fail for the wrong reason (or, if it silently re-seeded, pass for the wrong reason).
- evidence: DoD "From HOW (scenarios) — Scenario 6"; the failure-mode entry "Restart-survival passes without proving persistence, because the db was also reset"; the `**Assumes:**` list (which names Docker, P1/P2 merged, and port 8080 free, but not boot-time migration).
- predicted_consequence: not separately stated — the durability oracle is sound only under an assumption the spec does not record; a reviewer cannot confirm the proof is valid from the spec text alone.
- spec_anchor: failure-modes-how-the-approach-could-be-wrong-and-how-you-would-notice
