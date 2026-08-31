## Adversarial findings — openai/unsloth/Qwen3.8-27B-NVFP4 (chain[0], host: config)

 I need to analyze this spec carefully as an adversarial QA reviewer. Let me work through the key claims and find verifiability gaps.

**Core behaviors:**
- POST /shorten → 201, 7-char base62 code
- GET /{code} → 302, byte-for-byte Location
- GET /healthz → 200
- Postgres persistence, migrations at boot
- docker-compose (api + db)
- Structured errors
- ttl_seconds accepted + stored, NOT enforced (later project)

**Ratified scope:** PRD goals (running service, restart survival, TTL honored later, healthy startup, test suite later) and non-goals (auth, aliases, analytics, UI, dedup).

Let me attack each area:

**1. "stored when present" for ttl_seconds** — DONE says verified by "scenario 9's 201 and by the DONE note that resolve never reads ttl_seconds." But scenario 9's 201 only proves acceptance, not storage. A build could accept ttl_seconds and discard it, still passing scenario 9. The next project depends on it being stored. This is a real gap: no scenario or observation decides "stored." It IS decidable in principle (query the DB via `docker compose exec db psql`), but the spec's own verification claim is circular/insufficient. This is a major verifiability gap — the DONE item's stated verification doesn't actually verify the claim.

**2. "resolve never reads ttl_seconds"** — how is this verified? It's a negative claim about implementation. The spec says "checked at build not by an HTTP exchange" for some items, but for this one it points to a "DONE note." A negative implementation claim isn't born-verifiable via HTTP. But is it needed? The observable consequence would be: a code with ttl_seconds=1 still resolves after 2s (returns 302, not 404). That IS an HTTP-observable behavior! The spec could have a scenario: "Given a code created with ttl_seconds: 1, When GET after 2s, Then 302 (not yet expired in this increment)." But the spec explicitly defers expiry to the next project. However, the ABSENCE of expiry in THIS increment is a positive claim that should be verifiable — otherwise a build could accidentally implement expiry and the spec wouldn't catch it. Actually wait — if a build implements expiry, it would FAIL the next project's expectations? No, the next project WANTS expiry. Hmm. But within THIS increment, the claim "not consulted on read" means a ttl=1 code should still resolve. That's testable. The spec doesn't assert it. This is a minor gap — the negative claim isn't pinned by a scenario.

Actually, let me reconsider. The spec says ttl is "not consulted on read in this increment." If a build DID consult it (implemented expiry early), would any AC fail? The scenarios don't test expiry. So a build that implements expiry early would pass all THIS increment's scenarios. But that's actually fine for the next project — it'd be ahead. So is this a real gap? The verifiability concern: can I tell whether "resolve never reads ttl_seconds" is true? Only by reading code or by a ttl=1 + 2s → 302 test. The spec provides neither a scenario nor a concrete observation. It's a negative implementation claim with no oracle. I'll flag as minor/major.

**3. "the code source is a CSPRNG"** — DONE says "checked at build not by an HTTP exchange: the code source is a CSPRNG." This is explicitly NOT born-verifiable via HTTP. You can't tell from HTTP whether codes come from a CSPRNG vs Math.random(). The spec admits this. Is this a gap? It's an implementation requirement that can't be decided by observation. The spec flags it as "checked at build." This is a taste/implementation concern, not a verifiability defect per se — the spec is honest about it. I'll note as observation.

**4. "error bodies never leak stack traces or SQL text"** — negative claim. How verified? You'd need to induce a DB error and inspect the body. The spec says "Database unavailable mid-request: 500 internal with the structured error shape; the error hook never leaks a stack trace or SQL text into the body." To verify, you'd stop the DB and hit an endpoint, checking the body has no stack/SQL. That's observable but not a named scenario. It's a negative claim with an implied test. Minor.

**5. "the DATABASE_URL/password is never written to logs"** — negative claim about logs. Observable by inspecting logs, but no scenario. Minor/observation.

**6. Byte-for-byte Location with non-ASCII / control chars** — the spec rejects non-printable-ASCII at mint. So stored URLs are printable ASCII. The claim "round-trips a latin-1 Location header unchanged" — for printable ASCII, yes. This is consistent. The scenarios test byte-for-byte with `https://example.com/a/b?c=d`. Fine.

But wait — what about a URL with a space (U+0020 is printable ASCII, allowed)? `new URL("https://example.com/a b")` parses to `https://example.com/a%20b`. The spec stores the RAW bytes `https://example.com/a b` (with literal space). Then Location header = `https://example.com/a b` with a literal space. Is a literal space valid in a Location header? Per RFC 7230, field values can contain SP. So it's technically valid HTTP, but a client following the redirect would send a request with a space in the path, which is invalid. So the redirect is broken for URLs with spaces. But is this a verifiability gap? The spec's scenarios don't include a space URL. The byte-for-byte claim holds (Location == stored raw bytes). The "redirect works" claim is only tested with well-formed URLs. So not a verifiability gap, more a behavioral oddity. Observation at most.

Actually, more importantly: does the spec's validation actually accept a space URL? Step 3: "IF body.url contains any character outside printable ASCII (any code point below U+0020 or above U+007E) -> 400." Space is U+0020, which is NOT below U+0020, so it's allowed. Then "Parse body.url as a URL. IF it does not parse as absolute, OR its scheme is not http/https -> 400." `new URL("https://example.com/a b")` parses fine, scheme https. So accepted. Raw bytes stored. So yes, a space URL is accepted and stored raw, producing a Location with a literal space. This is a real behavioral issue but not a verifiability gap — the spec is explicit about storing raw bytes. I'll note as observation.

**7. The 60-second healthz budget** — "The stack started with docker compose up MUST answer GET /healthz with status 200 within 60 seconds." This is born-verifiable: time from `docker compose up` to first 200. Decidable. Good.

**8. Restart survival** — scenario: "Given a code C minted before the api container is restarted, When the api container is restarted and the client sends GET /{C}, Then 302." Decidable via `docker compose restart api`. Good.

**9. Code uniqueness** — "Given the same URL U is sent to POST /shorten twice, When both responses return 201, Then the two code values are different." Decidable. Good.

**10. Unknown code 404** — "Given a 7-character base62 code that was never issued, When GET /{code}, Then 404." Decidable. Good.

**11. Malformed code 400** — "Given a path segment that is not 7 base62 characters (for example 'abc'), When GET /abc, Then 400 code_malformed." Decidable. Good.

**12. Non-http scheme 400** — "javascript:alert(1)" → 400 url_not_absolute_http. Decidable. Good.

**13. CRLF rejection** — "url contains a raw CRLF" → 400 url_not_absolute_http. Decidable. Good.

**14. ttl_invalid** — "ttl_seconds present but not a positive integer (0, negative, a float, or a string) MUST return 400 ttl_invalid." Decidable. Good.

**15. url_too_long** — "url longer than 2048 characters MUST return 400 url_too_long." Decidable. Good.

Now, the strongest gaps:

**Gap A (major): "ttl_seconds is stored when present" has no deciding observation.** The DONE item explicitly claims it's "verified by scenario 9's 201 and by the DONE note that resolve never reads ttl_seconds." But scenario 9's 201 only proves the field is ACCEPTED, not STORED. A build that accepts ttl_seconds and discards it (never writes it to the DB) passes scenario 9 and every other scenario in this increment. The claim "stored when present" is load-bearing for the next project (TTL enforcement reads `created_at + ttl_seconds`), yet no scenario or named observation decides it. The only way to decide it is to query the DB row (`docker compose exec db psql -c "SELECT ttl_seconds FROM links WHERE code='...'"`), which the spec never names. So the DONE item's stated verification is insufficient/circular. This is a real verifiability gap: done cannot be decided for "stored when present" as the spec writes it.

Actually, is it decidable in principle? Yes — via DB query. But the spec's OWN verification claim points to the wrong thing (scenario 9's 201). The question is whether the spec, as written, lets a reviewer decide done. The DONE item says "verified by scenario 9's 201 and by the DONE note." That's the spec's stated oracle, and it's wrong. A QA following the spec's oracle would mark done when ttl is discarded. So this is a major gap — the oracle is mis-specified. I'll raise as major.

**Gap B (minor): "resolve never reads ttl_seconds" is a negative implementation claim with no HTTP oracle.** The observable consequence (a ttl=1 code still resolves 302 after 2s in THIS increment) is testable but not named as a scenario. Without it, a build that prematurely implements expiry passes all this increment's scenarios, and you can't tell from the named scenarios whether the "not consulted on read" claim holds. Minor because it's a negative claim and the next project would catch over-implementation... actually no, the next project WANTS expiry, so over-implementation isn't caught as a failure. But within this increment, the claim is undecidable via the named scenarios. I'll raise as minor.

**Gap C (observation): "the code source is a CSPRNG" is explicitly not born-verifiable via HTTP.** The spec admits "checked at build not by an HTTP exchange." You cannot distinguish CSPRNG from Math.random() via HTTP. This is an implementation requirement with no observation. The spec is honest about it, so it's an observation, not a defect.

**Gap D (observation): negative claims about logs/stack-trace-leakage have no named scenario.** "error bodies never leak stack traces or SQL text" and "DATABASE_URL/password never written to logs" are negative claims. Observable in principle (induce a DB error, inspect body/logs) but no scenario names the induction. Minor/observation.

Let me reconsider severity. The instructions: critical = spec cannot be verified at all; major = real verifiability gap to close before build; minor = smaller coverage gap addable in place; observation = advisory.

Gap A is the strongest. Is it major or critical? The spec IS verifiable end-to-end for the core behaviors (mint, redirect, persistence, healthz, errors). The ttl-storage claim is one DONE item whose oracle is mis-specified. It's a real gap but not "cannot be verified at all." So major.

Actually, let me reconsider whether Gap A is truly a gap or whether I'm being too strict. The DONE item: "ttl_seconds is accepted on the request and stored when present, but not consulted on read in this increment (verified by scenario 9's 201 and by the DONE note that resolve never reads ttl_seconds)." 

The phrase "stored when present" — the verification given is "scenario 9's 201." Scenario 9 is `{url, ttl_seconds: 60}` → 201. That proves acceptance. It does NOT prove storage. So the spec's own oracle for "stored" is insufficient. A reviewer following the spec would not be able to decide "stored" from the named scenarios. The only deciding observation (DB row query) is not named. So yes, this is a genuine verifiability gap in the spec's done-ness. Major.

Let me also double check: is there any scenario that would fail if ttl were discarded? No. Scenario 9 passes either way. So "stored" is undecidable from the scenario set. Confirmed.

Now, is there a scenario that asserts something the DONE never required (scope creep)? Let me check. The scenarios include: malformed code 400, non-http scheme 400, CRLF 400, ttl accepted 201. All of these ARE in the DONE criteria (edge cases section). So no scope creep. Good.

Is there a DONE item with no scenario? 
- "the code source is a CSPRNG" — no scenario (explicitly build-checked). 
- "ttl_seconds stored when present" — no deciding scenario (Gap A).
- "error bodies never leak stack traces" — no scenario.
- "password never written to logs" — no scenario.
- "DATABASE_URL unset → exit non-zero" — no scenario. This is a boot behavior. Decidable by running the api without DATABASE_URL and checking exit code, but no scenario names it. Minor.

Let me think about the strongest framing. I think the top objection is Gap A (ttl storage oracle). Second is the cluster of negative/implementation claims with no oracle (CSPRNG, no-stack-leak, no-log-leak, exit-non-zero, resolve-never-reads-ttl). I'll separate the most load-bearing one (resolve-never-reads-ttl / ttl storage) and group the rest.

Actually, let me reconsider "resolve never reads ttl_seconds" vs "stored when present." These are two sides of the same coin. The DONE item bundles them: "accepted... and stored when present, but not consulted on read... (verified by scenario 9's 201 and by the DONE note that resolve never reads ttl_seconds)." 

- "accepted" → scenario 9's 201. ✓ decidable.
- "stored when present" → NOT decided by scenario 9. ✗
- "not consulted on read" → NOT decided by any scenario. ✗ (negative claim)

So the single DONE item has two undecidable sub-claims. I'll frame the main objection around "stored when present" (the load-bearing one for the next project) and note "not consulted on read" as the negative-claim companion.

Let me also verify the byte-for-byte claim isn't a hidden gap. The spec stores RAW bytes and validates printable-ASCII. For the test URLs (all printable ASCII, no spaces), Location == raw bytes == original URL. Decidable. The space-URL oddity doesn't break the named scenarios. So not a gap. I'll add it as an observation maybe, but it's borderline. Actually, the spec's claim "a conformant URL is already percent-encoded, so this rejects nothing a well-formed client sends" is slightly off (a space URL is non-conformant but accepted), but that's a correctness nuance, not verifiability. I'll leave it out or make it a light observation. Given the instruction to not invent missing tests for out-of-scope behavior, and space-URLs aren't in the scenarios, I'll skip it to avoid noise. Actually it's a real behavioral consequence (broken redirect for space URLs) but it's not a verifiability gap. I'll mention briefly as observation since it's grounded in spec text (U+0020 allowed + raw-byte storage).

Hmm, let me reconsider. The instruction says "Only raise objections grounded in the spec text." The space thing IS grounded: spec allows U+0020, stores raw bytes. The consequence: a Location header with a literal space, which most HTTP clients will reject or mangle when following. But the spec's AC only requires byte-for-byte Location, which holds. So it's not a verifiability gap. I'll make it a low observation or skip. I'll include it as a brief observation because it's a genuine "satisfies every AC but breaks an assumed behavior" (the assumption that the redirect is actually followable). Actually the spec never asserts the redirect is followable by a real client — only that Location equals the stored URL. So it's not even an assumed-but-unasserted break in a way the spec cares about. I'll skip it to stay focused. 

Let me finalize the objection list, strongest first:

1. **major**: "ttl_seconds is stored when present" has no deciding observation; the spec's stated oracle (scenario 9's 201) only proves acceptance, not storage. A build that discards ttl passes all scenarios. Load-bearing for the next project.

2. **minor**: "resolve never reads ttl_seconds" is a negative implementation claim with no HTTP oracle; the observable consequence (ttl=1 code still 302 after 2s in this increment) is testable but not named. A build that prematurely implements expiry passes all named scenarios.

3. **minor**: A cluster of negative/boot claims with no named scenario or concrete observation: "code source is a CSPRNG" (explicitly not HTTP-verifiable), "error bodies never leak stack traces or SQL text," "DATABASE_URL/password never written to logs," "process exits non-zero when DATABASE_URL is unset." Each is decidable in principle but the spec names no induction/observation, so done cannot be decided from the spec alone.

Actually, let me split #3. The CSPRNG one is explicitly flagged by the spec as build-checked, so it's more of an observation. The exit-non-zero and no-leak ones are minor. Let me think about how to present cleanly.

Let me reconsider whether #2 and #1 should be merged. They're the same DONE item. I think it's cleaner to have:
- major: ttl "stored when present" oracle gap (the load-bearing, next-project-coupling one).
- minor: ttl "not consulted on read" negative claim (companion, same DONE item).

Then:
- minor: boot/negative claims (exit non-zero, no stack/SQL leak, no password in logs) lack named observations.
- observation: CSPRNG source explicitly not HTTP-verifiable (spec admits it).

Let me make sure I'm not overreaching on the "exit non-zero when DATABASE_URL unset." The DONE item: "DATABASE_URL and PORT are read from the environment; the process exits non-zero when DATABASE_URL is unset." This is decidable: run the api container/process without DATABASE_URL, observe non-zero exit. But no scenario names it. It's a boot behavior. Is it a "real verifiability gap"? It's decidable in principle with a concrete observation (run without env, check exit code). The spec just doesn't name the observation. I'd call this minor — addable in place (name the observation). Same for no-leak claims.

Now, is there anything critical? The spec is largely verifiable end-to-end. The core ACs (mint 201, redirect 302 byte-for-byte, unknown 404, uniqueness, restart 302, healthz 60s, malformed 400, non-http 400, CRLF 400, ttl_invalid 400, url_too_long 400) all have concrete oracles. So no critical. Good — I should not invent a critical.

Let me reconsider Gap A severity once more. The instruction: "major (a real verifiability gap to close before build)." The ttl-storage claim is a DONE item that the spec says is verified by scenario 9, but scenario 9 doesn't verify it. So a reviewer/build following the spec's oracle would mark done incorrectly. That's a real gap to close before build (add a DB-row observation or a scenario). Major is right.

Let me write the evidence citations precisely.

For Gap A:
- DONE item (From WHAT): "ttl_seconds is accepted on the request and stored when present, but not consulted on read in this increment (verified by scenario 9's 201 and by the DONE note that resolve never reads ttl_seconds)."
- Scenario 9: `{ "url": "https://example.com", "ttl_seconds": 60 }` → 201 + code matches regex.
- The next-project coupling: "The later TTL project enforces expiry with a read predicate computed from the columns already present here (created_at + ttl_seconds), so its change is purely additive."

For Gap B:
- Same DONE item, "not consulted on read."
- No scenario asserts a ttl-bearing code still resolves after its ttl elapses in THIS increment.

For the negative/boot cluster:
- DONE (From HOW edge cases): "All SQL uses parameterized queries; error bodies never leak stack traces or SQL text."
- DONE (From HOW edge cases): "the DATABASE_URL/password is never written to logs."
- DONE (From WHAT): "the process exits non-zero when DATABASE_URL is unset."
- DONE (From HOW): "the code source is a CSPRNG" — "checked at build not by an HTTP exchange."

Let me write these up. I'll keep the CSPRNG as an observation since the spec explicitly and honestly flags it as build-checked (it's a taste/implementation concern, not a hidden gap). The exit-non-zero and no-leak ones as minor.

Actually, I want to reconsider whether the no-leak / exit-non-zero cluster is "minor" or "observation." The instruction: minor = "a smaller coverage gap, addable in place." These are decidable in principle with a concrete observation that the spec simply doesn't name. Adding the observation in place closes it. So minor fits. But they're also somewhat negative/defensive. I'll group them as one minor objection to avoid noise, and note the CSPRNG separately as observation.

Let me also double-check: is "parameterized queries" verifiable? "All SQL uses parameterized queries" — this is an implementation claim. Observable only by code review or by attempting SQL injection (which wouldn't be observable via HTTP in a meaningful pass/fail way for a shortener — you can't easily inject into a code lookup that's already regex-gated). So "parameterized queries" is essentially a code-review claim, like CSPRNG. I'll fold it into the observation cluster or the minor cluster. Since it's not HTTP-decidable, it's more observation-like. I'll mention it in the minor cluster but note it's code-review-only.

Hmm, I'm creating a lot of minor/observation noise. Let me be disciplined. The instruction says don't invent missing tests for out-of-scope behavior, and to be honest about taste-level objections. Let me prioritize:

1. major — ttl "stored when present" oracle gap. (Strongest, load-bearing.)
2. minor — ttl "not consulted on read" negative claim, no oracle. (Companion.)
3. minor — boot/negative claims (exit non-zero, no stack/SQL leak, no password in logs, parameterized queries) lack named observations; decidable in principle but not from the spec alone.
4. observation — CSPRNG source explicitly not HTTP-verifiable (spec admits build-check).

That's a clean, defensible set. Let me make sure each has a concrete predicted_consequence.

For #1: "done cannot be decided for 'stored when present': a build that accepts ttl_seconds and discards it (never writes the column) passes scenario 9 and every other scenario in this increment, yet the DONE item's stated oracle (scenario 9's 201) would mark it done; the next project's read predicate (created_at + ttl_seconds) then has no data to enforce."

For #2: "a build that prematurely implements expiry (consults ttl_seconds on read) passes every named scenario in this increment, so 'not consulted on read' cannot be confirmed from the scenario set; the only deciding observation (a ttl=1 code still returning 302 two seconds later in THIS increment) is not named."

For #3: "done cannot be decided from the spec alone for: non-zero exit when DATABASE_URL is unset, no stack/SQL in error bodies, no password in logs, parameterized SQL — each needs a named induction/observation (run without env and check exit code; stop db and inspect a 500 body; grep logs; code review) that the spec does not provide."

For #4: "not separately stated" — actually I can name one: "codes could be sourced from Math.random() and every HTTP-observable AC would still pass; the CSPRNG requirement is decidable only by code inspection, which the spec concedes." That's a concrete consequence. But it's taste-level (the spec is honest). I'll keep predicted_consequence concrete but mark severity observation.

Let me reconsider #4's predicted consequence wording to be honest: it's an observation, so the consequence is "the CSPRNG property is unverifiable by any test the spec names; a Math.random() implementation is indistinguishable via HTTP." That's fine.

Now let me make sure I'm deferring to ratified scope where needed. The ratified non-goals include dedup, auth, etc. None of my objections rest on those. The ratified goals include "An optional time-to-live is honoured: an expired code stops resolving" — but that's a LATER project per the roadmap, and the spec explicitly defers it. My objection #1/#2 is NOT contesting the TTL goal as a goal; it's about whether THIS increment's "stored when present" / "not consulted on read" claims are verifiable. So it's not deferred. Good.

Also the ratified goal "An automated test suite covers every acceptance scenario below and passes" — that's the third project, deferred. Not my concern here.

One more: is there a scenario that asserts something the DONE never required (scope creep into tests)? Let me scan scenarios vs DONE. Scenarios: mint 201 (DONE ✓), redirect 302 byte-for-byte (DONE ✓), unknown 404 (DONE ✓), two-different-codes (DONE ✓), restart 302 (DONE ✓), malformed 400 (DONE ✓), non-http 400 (DONE ✓), CRLF 400 (DONE ✓), ttl accepted 201 (DONE ✓). Assertion lines: ttl_invalid 400 (DONE ✓), url_too_long 400 (DONE ✓), healthz 60s (DONE ✓). No scope creep. Good — I won't raise a false one.

Let me also verify the "byte-for-byte" oracle is concrete: "Given a code C returned by POST /shorten for URL U, When GET /{C} without following redirects, Then 302 and Location equals U byte-for-byte." Oracle: send POST with known U, capture code, send GET with redirect:manual, compare Location header bytes to U. Concrete. Good.

I'm confident in my four objections. Let me write them strongest-first: major, minor, minor, observation.

Let me tighten the titles and keep evidence citations exact.

Final check on severity of #1: Could it be critical? "critical (the spec cannot be verified at all as written — needs revision before build)." The spec CAN be verified for its core; only one DONE sub-claim's oracle is mis-specified. So not critical. Major is correct.

Writing the output now.


## Refutation — QA

### major: "ttl_seconds is stored when present" has no deciding observation — the spec's own oracle only proves acceptance
- claim: The DONE item asserts `ttl_seconds` is "stored when present," but the verification it names (scenario 9's 201) cannot decide storage. A build that accepts the field and discards it — never writing the column — passes scenario 9 and every other scenario in this increment, yet the spec's stated oracle would mark the item done.
- evidence: DONE (From WHAT): "`ttl_seconds` is accepted on the request and stored when present, but not consulted on read in this increment (verified by scenario 9's 201 and by the DONE note that resolve never reads ttl_seconds)." Scenario 9 is `{ "url": "https://example.com", "ttl_seconds": 60 }` → 201 + `code` matching `^[0-9A-Za-z]{7}$`. That exchange is identical whether or not the value reaches Postgres. The only deciding observation — reading the row back, e.g. `docker compose exec db psql -c "SELECT ttl_seconds FROM links WHERE code='…'"` — is never named.
- predicted_consequence: done cannot be decided for "stored when present" as written; a discard-ttl build clears the whole scenario set and is signed off. The coupling is load-bearing: the spec states the next project "enforces expiry with a read predicate computed from the columns already present here (`created_at + ttl_seconds)`," so a build that stored nothing hands the TTL project an empty column and a predicate that can never fire.

### minor: "not consulted on read" is a negative implementation claim with no HTTP oracle
- claim: The companion sub-claim in the same DONE item — that resolve "never reads ttl_seconds" in this increment — is undecidable from the named scenarios. The observable consequence (a `ttl_seconds: 1` code still returning 302 two seconds later *within this increment*) is testable but is not named as a scenario, so a build that prematurely implements expiry passes every exchange the spec lists.
- evidence: Same DONE item ("…but not consulted on read in this increment"). No scenario asserts a ttl-bearing code still resolves after its ttl elapses in this increment; the expiry 404 is explicitly deferred to the next project, so over-implementation is not caught as a failure here either.
- predicted_consequence: "not consulted on read" cannot be confirmed from the scenario set; the one deciding observation (ttl=1 → 302 after 2s in this increment) is absent, so the claim rests on code inspection the spec does not direct.

### minor: boot and negative-safety claims name no induction or observation
- claim: Several DONE items are decidable in principle but provide no concrete run/observe line, so done cannot be decided from the spec alone.
- evidence: DONE (From WHAT): "the process exits non-zero when `DATABASE_URL` is unset." DONE (From HOW edge cases): "error bodies never leak stack traces or SQL text" and "the `DATABASE_URL`/password is never written to logs." DONE (From HOW edge cases): "All SQL uses parameterized queries." None is paired with a scenario or a named observation (run the api without `DATABASE_URL` and check the exit code; stop `db` and inspect a 500 body; grep container logs; code-review the query construction).
- predicted_consequence: a reviewer has no spec-supplied line to pass/fail these four items; each needs an added-in-place observation (the first three) or an explicit code-review gate (parameterized SQL, which is not HTTP-decidable) before done can be claimed.

### observation: the CSPRNG source is explicitly not verifiable by any named test
- claim: "the code source is a CSPRNG" is an implementation property no HTTP exchange can distinguish from `Math.random()`; the spec concedes this rather than hiding it.
- evidence: DONE (From HOW): "Minted codes match `^[0-9A-Za-z]{7}$` … (Implementation requirement, checked at build not by an HTTP exchange: the code source is a CSPRNG.)"
- predicted_consequence: not separately stated — a `Math.random()`-sourced implementation is indistinguishable via every HTTP-observable AC, so the property is decidable only by code inspection; recorded as advisory since the spec is honest about the build-check rather than asserting a false oracle.
