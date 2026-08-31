## Adversarial findings — openai/unsloth/Qwen3.8-27B-NVFP4 (chain[0], host: config)



## Refutation — QA

### critical: Ratified goal "TTL is honoured" has no scenario or DONE item in this spec
- claim: The ratified goals include "An optional time-to-live is honoured: an expired code stops resolving," and the PRD acceptance criterion requires that a code created with `ttl_seconds: 1` returns 404 when read ≥ 2 s later. The spec explicitly defers this to a later project ("Time-to-live enforcement … is the next roadmap project"), states that `expires_at` "is not read by this increment," and omits both the expiry scenario and any DONE checkbox for it. A build that satisfies every scenario and DONE item in this spec will still return 302 for an expired code, so the ratified goal cannot be verified from this spec's artifacts.
- evidence: Section 2 (Out of scope, "Time-to-live enforcement"); Section 5 resolve procedure step 3 comment ("expires_at is NOT consulted in this increment"); Section 6 Scenarios (no TTL scenario); Section 9 DONE (no TTL checkbox). Ratified goal line: "An optional time-to-live is honoured: an expired code stops resolving."
- predicted_consequence: The evaluator runs the PRD's TTL acceptance criterion (POST with `ttl_seconds: 1`, wait 2 s, GET → expect 404) and observes 302. Done cannot be decided for the ratified goal; the spec ships a build that is verifiably non-compliant with the PRD's own acceptance criteria.

### major: Ratified goal "automated test suite … passes" has no scenario or DONE item
- claim: The ratified goals include "An automated test suite covers every acceptance scenario below and passes." The spec lists "The acceptance test suite" as out of scope (Section 2), deferring it to the third roadmap project. No scenario, DONE item, or smoke-test step in this spec asserts that any automated test exists or passes. A build can satisfy every named scenario and DONE item while shipping zero tests, and nothing in the spec's verifiability surface would catch that.
- evidence: Section 2 (Out of scope, "The acceptance test suite"); Section 6 (no test-suite scenario); Section 9 DONE (no test-suite checkbox). Ratified goal line: "An automated test suite covers every acceptance scenario below and passes."
- predicted_consequence: The evaluator looks for a test suite covering the PRD acceptance scenarios and finds none. The ratified goal is unmet, but every scenario and DONE item in the spec passes, so the gap is invisible to the spec's own verification.

### minor: No scenario or DONE item for the 400 `code_malformed` path
- claim: The spec defines `GET /{code}` returning 400 with `error.code "code_malformed"` when the path segment does not match `^[0-9A-Za-z]{7}$` (Section 3 API surface; Section 5 resolve procedure step 1; Section 9 DONE "From HOW (edge cases)"). No scenario exercises this path, and the DONE item is a checklist assertion with no corresponding born-verifiable HTTP exchange. A build that returns 404 instead of 400 for a 6-character code, or that returns a non-structured error body, would satisfy every scenario and still violate the spec's own contract.
- evidence: Section 3 (`GET /{code}` 400 response); Section 5 resolve procedure step 1; Section 9 DONE "A malformed code path segment is 400 `code_malformed`."
- predicted_consequence: A build that treats all unknown codes as 404 (including malformed ones) passes every scenario; the 400/404 distinction the spec draws is unverified.

### minor: No scenario or DONE item for the 400 `url_not_absolute_http` path
- claim: The spec defines `POST /shorten` returning 400 with `error.code "url_not_absolute_http"` for non-absolute or non-http(s) URLs (Section 3; Section 5 mint procedure step 3; Section 9 DONE "From HOW (edge cases)"). No scenario exercises this rejection path. A build that accepts `javascript:alert(1)` or a relative URL and stores it as a redirect target would pass every scenario while violating the spec's stated security boundary ("the redirect target is untrusted user input, so its scheme is validated at mint time").
- evidence: Section 3 (`POST /shorten` 400 response); Section 5 mint procedure step 3; Section 9 DONE "A non-absolute or non-http(s) URL is rejected with 400 `url_not_absolute_http`."
- predicted_consequence: A build that skips URL scheme validation passes every scenario; the stored redirect target can be a non-http(s) scheme, contradicting the spec's design principle.

### observation: `ttl_seconds` validation (400 `ttl_invalid`) has no scenario
- claim: The spec defines 400 `ttl_invalid` for `ttl_seconds` that is present but not a positive integer (Section 3; Section 5 mint procedure step 4; Section 9 DONE). No scenario exercises this. This is a smaller gap than the two above because the TTL enforcement path itself is deferred, but the validation path is in-scope for this increment and untested.
- evidence: Section 3 (`POST /shorten` 400 response); Section 5 mint procedure step 4; Section 9 DONE (no explicit `ttl_invalid` checkbox, but covered under "Every non-success response uses the structured error shape").
- predicted_consequence: A build that accepts `ttl_seconds: 0` or `ttl_seconds: "5"` and stores it without error passes every scenario; the validation contract is unverified.

### observation: `DATABASE_URL` unset → non-zero exit has no scenario
- claim: The spec requires the process to exit non-zero at boot when `DATABASE_URL` is unset (Section 3 configuration table; Section 5 boot procedure step 1; Section 9 DONE "From WHAT"). No scenario or smoke-test step exercises this. It is a boot-time behaviour that is hard to test in a compose context (the compose file always sets `DATABASE_URL`), so the gap is small, but the DONE item is undecidable from the spec's scenarios.
- evidence: Section 3 configuration table; Section 5 boot procedure step 1; Section 9 DONE "From WHAT."
- predicted_consequence: A build that silently defaults `DATABASE_URL` to a local socket or crashes with an unstructured stack trace passes every scenario; the structured-fatal-exit contract is unverified.
