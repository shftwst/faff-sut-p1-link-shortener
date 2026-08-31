## Adversarial findings — openai/unsloth/Qwen3.8-27B-NVFP4 (chain[0], host: config)



I'll analyze this spec carefully, focusing on verifiability, scenario coverage, and the oracle problem.

Let me work through the key claims:

**The 8 PRD acceptance criteria vs. the spec's scenarios:**
1. 201 + 7-char code → spec scenario 2 ✓
2. 302 + byte-exact Location → spec scenario 3 ✓
3. 404 unknown → spec scenario 5 ✓
4. ttl expiry 404 → spec scenario 6 ✓
5. two different codes → spec scenario 7 ✓
6. restart-survival 302 → spec scenario 8 ✓
7. healthz 200 within 60s → spec scenario 1 ✓
8. suite passes → spec scenario 9 ✓

Plus supplementary percent-encoded (scenario 4). All 8 covered.

**Now the real problems:**

**Problem 1 — Scenario 7 (healthz timing) is not independently born-verifiable.** The `before` hook calls `pollHealthSince(t0, 60000)` which *throws* if it exceeds 60000ms. If it throws, the whole suite fails before scenario 7 runs. If it returns, `healthElapsedMs` is *guaranteed* < 60000 by construction. So scenario 7's assertion `healthElapsedMs < 60000` is tautological — it can never fail independently. The actual gate is the before-hook throw, which is not a scenario. This means the "healthz within 60s" criterion is gated by a hook, not a test. This is a real verifiability gap: the spec claims scenario 7 is "a plain assertion over the healthElapsedMs the before hook already measured," but that assertion is logically incapable of failing on its own.

**Problem 2 — The `docker compose pull` vs `pull db` inconsistency.** HOW says `pull db` (scoped), DoD says `pull` (broad). A broad `pull` on a build-only service (api has `build: .`, no `image:`) can error in some compose versions, which would fail the before hook and the whole suite for a reason unrelated to the service. Minor but a real inconsistency.

**Problem 3 — Scenario 8 (exit code) oracle is explicitly out-of-suite.** The spec admits it "cannot be an in-suite assertion" and defers to a "one-time, build-time" manual check. This is honest, but it means the gate's own correctness (the most important property of a gate) is verified by a manual step that is not part of the automated suite. The DoD lists it as a checkbox but the verification is manual. This is a genuine gap: the single most important property (exit code hand-off) is not machine-verified in the suite.

**Problem 4 — Regression surface: the suite never asserts the db volume actually persists.** The restart scenario stops/starts `api` only. But what if a build's `before` hook or the entrypoint drops/recreates the table? The spec *assumes* migrations are idempotent and never drop the table, but never asserts it. If a build changed the entrypoint to `node-pg-migrate reset` or added a `DROP TABLE`, the restart scenario would 404 and fail — so actually it IS caught. OK, that's fine.

**Problem 5 — The `pollHealth` error-swallowing list.** The spec says swallow `ECONNREFUSED / ECONNRESET / ECONNABORTED / ENOTFOUND / UND_ERR_SOCKET`. But during a real startup, the api might return a 500 (migrations failed, db not ready) rather than a connection error. The spec's `pollHealth` only checks `res.status == 200` to succeed, and re-throws non-connection errors. But a 500 response is *not* a thrown error — it's a resolved response with status 500. So `pollHealth` would loop on a 500 until the deadline, then fail with "healthz did not reach 200." That's actually correct behavior (it fails on deadline). But the spec's edge-case list only mentions connection errors, not the 500-during-startup case. Minor.

Let me reconsider the strongest objections. The healthz-timing tautology (Problem 1) is the strongest — it's a real logical gap where a named scenario cannot independently fail. Let me verify: the spec says `pollHealthSince` "throws if it exceeds 60000ms." And scenario 7 asserts `healthElapsedMs < 60000`. If the hook throws, suite fails (scenario 7 never runs). If the hook returns, healthElapsedMs < 60000 by construction. So scenario 7 is a tautology. The real gate is the hook. This is a major verifiability gap: the spec presents scenario 7 as a born-verifiable test, but it is not independently decidable.

Actually, wait. Let me reconsider. Is it truly a tautology? The before hook throws on timeout. So if startup takes >60s, the before hook throws, the suite fails, and scenario 7 never runs. The suite's exit code is non-zero. So the *gate* (exit code) correctly reflects the failure. But the *scenario* (the named test "healthz within 60s") never executes its assertion. So the spec's claim that "scenario 7 is a plain assertion" is misleading — the assertion is vacuous. The criterion IS enforced (via the hook throw → non-zero exit), but not via the named scenario. This is a real but subtle gap. I'll call it major because the spec's DoD explicitly lists "Scenario 7: healthz reaches 200 within 60s of docker compose up, asserted over the healthElapsedMs the before hook measured" as a done item, and that assertion is tautological.

Let me also reconsider Problem 3 (exit code oracle). The spec is honest about it. The DoD lists it as a checkbox with a "one-time, build-time, documented in the RUNBOOK" oracle. This is a real gap: the gate's exit-code correctness is not machine-verified. But the spec explicitly names it and provides a manual oracle. I'll call it major because it's the most important property of a gate and it's not in the automated suite.

Let me finalize my objections, strongest first.

1. **Major**: Scenario 7 (healthz timing) is tautological — the before hook throws on timeout, so the named assertion can never independently fail. The criterion is enforced by the hook, not the scenario.
2. **Major**: Scenario 8 (exit-code hand-off) — the gate's own correctness is verified only by a manual one-time build-time check, not by the automated suite. The most important property of a gate is not machine-verified.
3. **Minor**: `docker compose pull` (DoD) vs `pull db` (HOW) inconsistency — a broad pull on a build-only service can error and fail the before hook for a non-service reason.
4. **Minor**: `pollHealth` edge-case list omits the 500-during-startup case (migrations failed / db not ready returns 500, not a connection error); the spec only names connection-level errors.

Let me double check the spec anchors.

For objection 1: the relevant section is "5. Scenarios — born-verifiable main objectives" → slug `5-scenarios-born-verifiable-main-objectives`. Actually the heading is `## 5. Scenarios — born-verifiable main objectives`. Let me slug it: lowercase, replace non-alnum runs with hyphen, trim. "5. Scenarios — born-verifiable main objectives" → "5-scenarios-born-verifiable-main-objectives". Wait, the period after 5 and the space... "5. scenarios — born-verifiable main objectives" → the "." and " " and "—" all become hyphens. "5." → "5-" then " scenarios" → "-scenarios". So "5--scenarios"? No — "every run of characters outside a-z0-9 with a single hyphen". So "5. " is a run of non-alnum (".", " ") → single hyphen. Then "scenarios" then " — " (space, em-dash, space) → single hyphen. So: "5-scenarios-born-verifiable-main-objectives". Good.

For objection 2: same section, or the "The wrapper's exit status equals the runner's" part which is under "4. HOW — behaviour". The scenario 8 is in section 5. I'll anchor to `5-scenarios-born-verifiable-main-objectives` for the scenario, but the oracle discussion is in section 4. Let me use the section where the oracle is named: "4. how-behaviour". Actually the heading is `## 4. HOW — behaviour` → "4-how-behaviour". The oracle paragraph is under that. I'll anchor objection 2 to `4-how-behaviour`.

For objection 3: the DoD is section 8 "8. Done — definition of done" → "8-done-definition-of-done". The pull inconsistency is between section 4 (HOW) and section 8 (DoD). I'll anchor to `8-done-definition-of-done` since that's where the broad `pull` is stated.

For objection 4: the pollHealth edge cases are in section 4 "Edge cases and error handling" → but that's a bold paragraph, not a heading. The heading is `## 4. HOW — behaviour` → "4-how-behaviour". I'll anchor to that.

Let me reconsider severity. The instructions say critical = "the spec cannot be verified at all as written." Major = "a real verifiability gap to close before build." 

Objection 1: Is it critical or major? The criterion IS enforced (via hook throw → non-zero exit). So the spec CAN be verified — the gate works. But the named scenario is tautological. So it's a real gap but not "cannot be verified at all." Major.

Objection 2: The exit-code hand-off is the gate's core property. It's verified manually, not in-suite. The spec is honest about it. Is this critical? The spec says "the gate is the documented command's exit code." If the exit-code hand-off is broken, the whole gate is broken. But the spec provides a manual oracle. The automated suite does NOT verify its own exit code. This is a real gap. I'll call it major — it's a real verifiability gap (the most important property isn't machine-verified) but the spec names it and provides a manual oracle, so it's not "cannot be verified at all."

Actually, let me reconsider whether objection 2 is strong enough to be major. The spec explicitly says scenario 8's oracle is "a one-time negative check at build time" and "cannot be an in-suite assertion." This is a legitimate design decision (a suite can't assert its own exit code without circularity). The spec handles it honestly. But the DoD lists it as a checkbox that must be satisfied, and the only way to satisfy it is the manual check. So the "done" criterion for scenario 8 is not machine-decidable. That's a real gap. Major.

Let me make sure I'm not overreaching. The ratified scope includes the goal "An automated test suite covers every acceptance scenario and passes." The spec's scenario 8 is "the suite runs from npm run test:acceptance; the wrapper's exit status equals the runner's." This is a meta-property. The spec defers its verification to a manual check. I think major is right.

Let me also reconsider: is there a scenario that asserts something the DONE criteria never required (scope creep)? The percent-encoded scenario (scenario 4) is supplementary. The DoD lists it as "Scenario 2 (supplementary)." It's a second instance of the byte-exact rule. Is it scope creep? The PRD says "Location header equals U byte for byte." The percent-encoded case is a specific instantiation of that. It's not scope creep — it's a stronger test of the same criterion. Fine.

Is there a DONE item with no scenario? Let me check the DoD items:
- "Base URL is read once from ACCEPTANCE_BASE_URL, defaulting to http://127.0.0.1:8080" — no scenario asserts the override. The spec says "the override is a convenience knob, not a separately gated scenario." So this is a DoD item with no scenario, but the spec explicitly says it's not gated. That's fine — it's a config knob, not a behavior.
- "The suite adds no runtime dependency" — this is a static check (inspect package.json), not a scenario. Fine.
- "Container control uses docker compose in argument-vector form" — static check. Fine.

These are all static/structural checks, not behavioral scenarios. That's acceptable.

Let me finalize. I'll raise 4 objections: 2 major, 2 minor.

Actually, let me reconsider objection 4 (pollHealth 500 case). Is it a real gap? The spec's pollHealth: "try: res := http("GET", "/healthz"); IF res.status == 200 → return now() - t0; catch err: ... swallow connection errors ...; IF now() - t0 >= deadlineMs → FAIL." So if healthz returns 500, the `IF res.status == 200` is false, no throw, so it falls through to the deadline check, sleeps 500ms, loops. It keeps looping on 500 until deadline, then fails. That's correct — it fails on deadline. The edge-case list just doesn't *name* the 500 case. So the behavior is correct, the documentation is incomplete. That's a minor documentation gap, not a verifiability gap. I'll keep it as minor but frame it as: the edge-case list is incomplete (omits the 500-during-startup case), which could mislead a builder into thinking only connection errors occur during startup. Actually, this is quite minor. Let me consider whether to include it.

Hmm, the instructions say "do not invent missing tests for behaviour that is out of scope." The 500 case is in scope (startup behavior). But the behavior is correct. The gap is documentation completeness. I'll include it as a minor observation-level... no, the severities are critical/major/minor/observation. I'll make it minor since it's a real (if small) documentation gap that could mislead.

Actually, let me reconsider. Is the 500 case even reachable? During startup, the api waits for db healthcheck (depends_on: service_healthy). So the api container doesn't start serving until db is healthy. Then the entrypoint runs migrations, then `node dist/server.js`. So during the window between container start and server listen, connections are refused (ECONNREFUSED). Once the server is up, it serves /healthz with 200 (it doesn't gate on db). So a 500 from /healthz would only happen if the server is up but something is wrong. The spec says healthz is "Process liveness only; it does not gate on the database connection." So /healthz returns 200 as soon as the server listens. So the 500 case is actually not reachable in the normal startup path. The only startup errors are connection-refused (before listen) and then 200 (after listen). So the edge-case list is actually complete for the real startup path. 

So objection 4 is weak — the 500 case isn't really reachable given the healthz design. Let me drop it or make it an observation. Actually, I'll drop it to avoid inventing a non-issue. The spec's edge-case list is fine.

Let me reconsider whether there's a stronger objection I'm missing.

**Re-examining the restart scenario (scenario 8 / PRD criterion 6):**

The spec uses `docker compose stop api` then `docker compose start api`. The claim: "stop sends SIGTERM to PID 1 (node dist/server.js) and blocks until the container has actually exited." 

But wait — the entrypoint is `docker-entrypoint.sh` which does `exec node dist/server.js`. So PID 1 is the shell script, which `exec`s node, so PID 1 becomes node. SIGTERM to PID 1 = SIGTERM to node. Node's default SIGTERM behavior: node does NOT install a SIGTERM handler by default, so SIGTERM terminates the process. The exit code: when a process is terminated by SIGTERM, the exit status is 143 (128+15) or the process is "killed." 

Now, the compose `restart: on-failure` policy. The spec claims "Because the exit is a clean SIGTERM (status 0), the compose restart: on-failure policy never fires." But is the exit status 0? When node receives SIGTERM and doesn't handle it, it's terminated by the signal. The exit status is NOT 0 — it's 143 (or the container is marked as "killed"). So `restart: on-failure` WOULD fire!

Wait, let me think carefully. `restart: on-failure` restarts the container if it exits with a non-zero exit code. If node is killed by SIGTERM, the exit code is non-zero (143). So `restart: on-failure` would try to restart the container. But we're in the middle of `docker compose stop api` — the stop is in progress. Does `restart: on-failure` interfere with an explicit `stop`?

Actually, when you explicitly `docker compose stop`, Docker stops the container. The `restart` policy is about *unplanned* exits. An explicit `stop` is a planned stop. Docker's behavior: when you explicitly stop a container, the restart policy does NOT restart it. The restart policy only applies to containers that exit on their own (crash). So an explicit `docker compose stop api` will stop the container and NOT trigger `restart: on-failure`, regardless of the exit code.

Hmm, but the spec's rationale is wrong then. The spec says "Because the exit is a clean SIGTERM (status 0), the compose restart: on-failure policy never fires a competing second start." The real reason `restart: on-failure` doesn't fire is that an explicit `stop` is a planned stop, not because the exit status is 0. The spec's stated rationale (exit status 0) is factually incorrect — SIGTERM to node does not produce exit status 0.

But does this matter for verifiability? The *behavior* (stop then start works, no competing restart) is correct. The *rationale* is wrong. A wrong rationale doesn't break verifiability per se, but it could mislead a builder. If a builder reads "the exit is a clean SIGTERM (status 0)" and tries to verify that, they'd find the exit status is 143, not 0, and might think the mechanism is broken. But the actual mechanism (explicit stop doesn't trigger restart policy) works.

Actually, this is a real issue. Let me think about whether `restart: on-failure` could actually interfere. 

Scenario: `docker compose stop api`. Docker sends SIGTERM to the container. The container's PID 1 (node) receives SIGTERM. Node terminates (exit 143). Docker marks the container as stopped. Because this was an explicit stop, `restart: on-failure` does NOT restart it. Then `docker compose start api` starts it fresh.

But what if there's a race? What if `restart: on-failure` sees the non-zero exit and tries to restart *during* the stop? Docker's stop is synchronous — it waits for the container to exit. The restart policy is evaluated after the container exits. For an explicit stop, Docker knows it was a planned stop and doesn't apply the restart policy. So no race.

OK so the behavior is correct, but the spec's rationale ("exit is a clean SIGTERM (status 0)") is factually wrong. This is a documentation/rationale error, not a verifiability gap. The scenario is still verifiable: stop, start, re-poll healthz, GET /{code} → 302. 

Hmm, but the spec makes a strong claim: "the api is definitively down between the two commands." Is that true? `docker compose stop api` blocks until the container exits. So yes, when stop returns, the container is down. Then `start` brings it up. So the api is definitively down between the two commands. That's correct.

The wrong rationale (exit status 0) is a minor issue. I'll note it as a minor observation: the spec's stated reason for `restart: on-failure` not firing (exit status 0) is incorrect — SIGTERM to node yields a non-zero exit — but the actual mechanism (explicit stop is a planned stop) is sound, so the scenario remains verifiable.

Actually, this is worth raising because the spec's failure-mode analysis hinges on this. The spec says: "keep the cycle scoped to api and use stop+start (not restart, whose interaction with restart: on-failure leaves the single-clean-reboot property unproven)." The concern is that `restart` (the compose command) might interact badly with `restart: on-failure`. But the real issue with `docker compose restart` is different: `restart` = stop + start, and it's a single atomic-ish operation. The spec's concern is that `restart` doesn't guarantee the container is fully down before starting. But `stop` + `start` does guarantee it (stop blocks until exit). So the spec's *conclusion* (use stop+start) is correct, but the *rationale* (exit status 0 prevents restart: on-failure) is wrong.

I'll raise this as a minor objection: the rationale for the restart mechanism is factually incorrect (SIGTERM to node does not yield exit status 0), which could mislead a builder or reviewer into thinking the mechanism is unsound when it's actually sound for a different reason.

Let me reconsider the severity. The scenario IS verifiable (stop, start, re-poll, GET → 302). The rationale is wrong but the behavior is correct. So this is a minor documentation/rationale gap. I'll call it minor.

Now let me also reconsider: does the spec's claim that "stop blocks until the container has actually exited" hold? Yes, `docker compose stop` (and `docker stop`) blocks until the container is stopped. So that's correct.

OK let me finalize my objections:

1. **Major**: Scenario 7 (healthz timing) is tautological — the before hook throws on timeout, so the named assertion `healthElapsedMs < 60000` can never independently fail. The criterion is enforced by the hook, not the scenario. The DoD lists it as a born-verifiable scenario, but it is not independently decidable.

2. **Major**: Scenario 8 (exit-code hand-off) — the gate's own correctness (the most important property of a gate) is verified only by a manual one-time build-time check, not by the automated suite. The DoD lists it as a done item, but its verification is not machine-decidable within the suite.

3. **Minor**: The restart mechanism's rationale is factually incorrect — the spec claims `restart: on-failure` doesn't fire because "the exit is a clean SIGTERM (status 0)," but SIGTERM to node yields a non-zero exit (143). The actual reason (explicit stop is a planned stop) is sound, so the scenario remains verifiable, but the stated rationale could mislead.

4. **Minor**: `docker compose pull` (DoD, section 8) vs `docker compose pull db` (HOW, section 4) inconsistency — a broad `pull` on a build-only service (api has `build: .`, no `image:`) can error in some compose versions, failing the before hook for a non-service reason.

Let me reconsider whether objection 1 is truly major or if I'm being too harsh. The spec says: "Scenario 7 is not the readiness gate; it is a plain assertion over the healthElapsedMs the before hook already measured, so timing and readiness are one measurement rather than a fragile 'healthz test must be defined first' ordering."

The spec *acknowledges* that scenario 7 is "a plain assertion over the healthElapsedMs the before hook already measured." And it says the before hook "throws when the poll exceeds 60000ms." So the spec is aware that the hook throws on timeout. Given that, scenario 7's assertion is indeed tautological. The spec presents it as a scenario, but it's actually a no-op assertion. The real gate is the hook throw.

Is this a verifiability gap? The criterion "healthz 200 within 60s" IS enforced (via hook throw → non-zero exit). So the spec CAN be verified. But the named scenario is not independently decidable. The DoD says "Scenario 7: healthz reaches 200 within 60s of docker compose up, asserted over the healthElapsedMs the before hook measured." This is a done item, and the assertion is tautological. So the done item is satisfied trivially, not by a real check.

I think this is a real gap worth major. The spec's framing ("born-verifiable main objectives") is undermined by scenario 7 being a tautology. A reviewer checking "did scenario 7 pass?" would always see "yes" even if the timing logic were subtly wrong (e.g., if t0 were recorded after up -d instead of before, the measurement would be wrong but scenario 7 would still pass because the hook would still throw on a true >60s).

Wait, actually, if t0 were recorded after up -d (a bug), then healthElapsedMs would be smaller (not including the up -d time). The hook would still throw if the *measured* time exceeds 60s. But the *actual* time from up invocation to healthz could be >60s while the measured time (from t0 after up) is <60s. In that case, the hook would NOT throw (measured < 60s), and scenario 7 would pass (measured < 60s), but the actual criterion (within 60s of up) would be violated. So a t0-placement bug would NOT be caught by scenario 7 or the hook!

Hmm, but the spec is very explicit about t0 placement: "t0 is recorded immediately before docker compose up -d (step 4)." And the DoD says "records t0, runs docker compose up -d." So the spec pins t0 placement. But the *test* (scenario 7) cannot catch a t0-placement bug, because it only asserts on the measured value, which is consistent with whatever t0 was. So the born-verifiability of the t0-placement requirement is weak: no scenario asserts that t0 is before up -d. It's a structural requirement (check the code), not a behavioral one.

This strengthens objection 1: the healthz-timing criterion's correctness depends on t0 placement, which is not behaviorally verified by any scenario. Scenario 7 is tautological and cannot catch a t0-placement bug. So the "within 60s of up" criterion is only as good as the (unverified) t0 placement.

OK I'm confident objection 1 is major.

Let me also double-check: is there a scenario that asserts t0 is before up -d? No. The scenarios are all behavioral (HTTP assertions). t0 placement is a code-structure detail. So it's not behaviorally verified. The spec relies on the builder placing t0 correctly, which is a code-review check, not a test. This is a real gap in born-verifiability.

Alright, let me write up the objections.

Let me reconsider the spec anchors one more time:

- Objection 1 (healthz tautology): The scenario is in section 5. The t0 discussion is in section 4. The DoD item is in section 8. I'll anchor to `5-scenarios-born-verifiable-main-objectives` since that's where the scenario is claimed to be born-verifiable. Actually, the t0-placement issue is more about section 4 (HOW). Let me anchor to `4-how-behaviour` for the t0-placement aspect, or `5-scenarios-born-verifiable-main-objectives` for the tautology. I'll use `5-scenarios-born-verifiable-main-objectives` since the core claim is that scenario 7 is a born-verifiable objective but it's tautological.

- Objection 2 (exit code oracle): The oracle is discussed in section 4 ("Scenario 8's oracle is a one-time negative check at build time"). The scenario is in section 5. I'll anchor to `4-how-behaviour`.

- Objection 3 (restart rationale): The restart mechanism is in section 4 ("Restart readiness and the restart mechanism"). I'll anchor to `4-how-behaviour`.

- Objection 4 (pull inconsistency): The DoD item is in section 8. I'll anchor to `8-done-definition-of-done`.

Let me write the final output.

Actually, let me reconsider objection 3's severity and whether it's worth raising. The spec's rationale is wrong, but the behavior is correct and the scenario is verifiable. The wrong rationale could mislead a reviewer into thinking the mechanism is unsound. But a careful reviewer would test it (stop, start, check it works) and find it works. So the verifiability is intact. I'll keep it as minor.

Let me also reconsider whether I should raise the "healthz doesn't gate on db" point. The spec says healthz is "Process liveness only; it does not gate on the database connection." This means healthz returns 200 as soon as the server listens, even if the db is down. So the "stack starts healthy" criterion (healthz 200 within 60s) does NOT prove the db is up. But the PRD criterion is just "GET /healthz returns 200 within 60s," so not gating on db is fine for that criterion. The db health is proven by the other scenarios (mint, redirect, restart-survival all require the db). So this is fine. Not an objection.

Let me finalize.

One more consideration: the spec says "The suite never imports src/, never constructs a Pool, and never inspects the database directly." This is a good design principle. The DoD has "An automated suite runs against the live docker compose stack over HTTP and imports nothing from src/." This is a structural check (inspect the test file). Fine.

OK, writing the final output now.

Let me make sure the slugs are correct:

- `## 5. Scenarios — born-verifiable main objectives` → lowercase: "5. scenarios — born-verifiable main objectives" → replace non-alnum runs with hyphen: "5" then ". " (run) → "-", "scenarios" then " — " (run) → "-", "born-verifiable" (the hyphen is non-alnum, so "born" then "-" then "verifiable" — wait, the existing hyphen in "born-verifiable" is a non-alnum char, so it's part of a run? No — "born-verifiable" has letters, a hyphen, letters. The hyphen is a single non-alnum char between alnum runs. So "born" (alnum), "-" (non-alnum run of 1) → "-", "verifiable" (alnum). So "born-verifiable" stays "born-verifiable". Good. Then " main objectives" → " main" → "-main", " objectives" → "-objectives". So full: "5-scenarios-born-verifiable-main-objectives". 

- `## 4. HOW — behaviour` → "4. how — behaviour" → "4" + ". " → "-" + "how" + " — " → "-" + "behaviour" → "4-how-behaviour". 

- `## 8. Done — definition of done` → "8. done — definition of done" → "8" + ". " → "-" + "done" + " — " → "-" + "definition" + " of " → "-of-" + "done" → "8-done-definition-of-done". 

Good.

Final output:## Refutation — QA

### major: Scenario 7 (healthz-within-60s) is a tautology and cannot catch a t0-placement bug
- claim: The named scenario "healthz reaches 200 within 60s of `docker compose up`" is not independently born-verifiable. The `before` hook calls `pollHealthSince(t0, 60000)`, which *throws* if the measured elapsed time exceeds 60000ms. If it throws, the whole suite fails before scenario 7 runs; if it returns, `healthElapsedMs` is guaranteed `< 60000` by construction. So scenario 7's assertion `healthElapsedMs < 60000` is tautological — it can never fail on its own. Worse, the criterion's correctness hinges on `t0` being recorded *before* `up -d`, but no scenario asserts that placement: if a build placed `t0` *after* `up -d`, the measured window would silently exclude the container-create/healthcheck-wait time, the hook would not throw on a true >60s cold start, and scenario 7 would still pass. The "within 60s of up" criterion is therefore only as sound as an unverified code-structure detail.
- evidence: Scenario 1 in section 5 ("a 200 is observed within 60000ms of the up call"); the `before` hook steps 4–6 and the `pollHealthSince` contract in section 4; DoD item "Scenario 7: healthz reaches 200 within 60s of `docker compose up`, asserted over the `healthElapsedMs` the `before` hook measured."
- predicted_consequence: A build that records `t0` after `docker compose up -d` (or otherwise narrows the timed window) passes scenario 7 and the gate while genuinely breaching the PRD's "within 60 seconds of `docker compose up`" criterion; done cannot be decided for the timing criterion by any executed assertion.
- spec_anchor: 5-scenarios-born-verifiable-main-objectives

### major: Scenario 8 (the gate's own exit code) is verified only by a manual, out-of-suite check
- claim: The single most important property of this increment — that `npm run test:acceptance` exits non-zero iff any scenario fails — is not machine-verified by the suite. The spec concedes the oracle "cannot be an in-suite assertion" (it would be circular) and defers to a "one-time negative check at build time" (inject a failing assertion, confirm non-zero exit, remove it). The DoD still lists this as a done item, but its only verification is a manual step outside the automated gate, so the gate's correctness is not decided by any test the suite runs.
- evidence: Scenario 9 in section 5 ("the process exits zero only if every scenario passed and non-zero if any failed"); the "Scenario 8's oracle is a one-time negative check at build time" paragraph in section 4; DoD items "Scenario 8: … the wrapper's exit status equals the runner's" and "Scenario 8 oracle (one-time, build-time, documented in the RUNBOOK)."
- predicted_consequence: A build whose wrapper clobbers the runner's exit status (e.g. an `exec` of the runner, or an EXIT trap that calls `exit`) passes every in-suite scenario yet exits zero on failure; the defect is caught only if the one-time manual oracle is actually performed, which the automated gate does not enforce.
- spec_anchor: 4-how-behaviour

### minor: The restart mechanism's stated rationale is factually wrong (SIGTERM to node is not exit status 0)
- claim: The spec justifies using `stop api` + `start api` (rather than `restart`) by claiming "the exit is a clean SIGTERM (status 0), so the compose `restart: on-failure` policy never fires." That is incorrect: the entrypoint `exec`s `node dist/server.js`, and node has no default SIGTERM handler, so SIGTERM terminates it with a non-zero status (143), not 0. The mechanism is actually sound for a different reason — an explicit `docker compose stop` is a planned stop, so `restart: on-failure` does not apply regardless of exit code — but the spec's stated reason is false and could mislead a reviewer into thinking the single-clean-reboot property is unproven when it is in fact proven.
- evidence: The "Restart readiness and the restart mechanism" paragraph in section 4; the failure-mode entry "Restart-survival passes without proving persistence … use stop+start (not `restart`, whose interaction with `restart: on-failure` leaves the single-clean-reboot property unproven)."
- predicted_consequence: A reviewer who checks the claimed invariant (exit status 0) observes 143 and may wrongly conclude the durability proof is invalid, or a builder may "fix" the mechanism based on the false premise; the scenario itself (stop, start, re-poll, GET → 302) remains verifiable and correct.
- spec_anchor: 4-how-behaviour

### minor: `docker compose pull` (DoD) vs `docker compose pull db` (HOW) inconsistency
- claim: Section 4's `before` hook scopes the pull to the db service (`docker compose pull db`) explicitly because `api` is build-only (`build: .`, no `image:`) and a broad pull "could error on it." But the DoD in section 8 states the hook runs "`docker compose pull` (remote db image)" without the `db` scope. A broad `docker compose pull` on a build-only service errors in some Compose versions, which would fail the `before` hook — and thus the entire gate — for a reason unrelated to the service under test.
- evidence: `before` hook step 2 in section 4 ("`docker compose -p <project> pull db` … scoped to `db` so it never errors on the build-only api service"); DoD item in section 8 ("The `before` hook runs `docker compose down -v` (clean slate), `docker compose pull` (remote db image), and `docker compose build` (api image) untimed").
- predicted_consequence: A build following the DoD's broad `pull` fails the `before` hook on hosts/Compose versions where pulling a build-only service errors, producing a non-zero gate that does not reflect any service defect; the two sections give contradictory instructions for the same step.
- spec_anchor: 8-done-definition-of-done
