## Adversarial findings — openai/unsloth/Qwen3.8-27B-NVFP4 (chain[0], host: config)



## Refutation — QA

### major: `url_too_long` rejection has a DONE criterion but no scenario
- claim: The DONE section requires "A url longer than 2048 characters is rejected with 400 `url_too_long`", but no scenario in Section 6 exercises this boundary. A build that silently accepts a 5000-character URL (storing it in the `TEXT` column with no length guard) would pass every named scenario and every assertion line, yet fail this DONE item. The evaluator has no born-verifiable exchange to run against the running service to decide whether the 2048-character boundary is enforced.
- evidence: DONE item "A url longer than 2048 characters is rejected with 400 `url_too_long`, bounding the stored-value size" (Section 9, From HOW edge cases). The nine scenarios and two assertion lines in Section 6 cover valid mint, resolve, unknown 404, uniqueness, restart, malformed code, non-http scheme, CRLF rejection, and ttl acceptance/invalidity — but none sends a URL exceeding 2048 characters.
- predicted_consequence: The `url_too_long` DONE item cannot be decided by any test or observation against the running service. A build that omits the length check entirely passes every scenario; the evaluator must fall back to reading source code to confirm the check exists, which defeats the born-verifiable design of the acceptance suite.

### minor: "CSPRNG" in the code-generation DONE item is not externally observable
- claim: The DONE item "Codes are generated from a CSPRNG over base62 and made unique by the database constraint with bounded retry on collision" bundles an implementation detail (the entropy source) with observable properties (7 base62 chars, uniqueness, bounded retry). No test or observation against the running service can distinguish a CSPRNG from a deterministic PRNG seeded at boot; both produce codes matching `^[0-9A-Za-z]{7}$` with the same collision behaviour. The observable half is covered by Scenario 1 (pattern) and Scenario 4 (uniqueness), but the "CSPRNG" qualifier has no pass/fail line.
- evidence: DONE item "Codes are generated from a CSPRNG over base62 and made unique by the database constraint with bounded retry on collision" (Section 9, From HOW). Scenario 1 asserts the pattern; Scenario 4 asserts two different codes for the same URL. Neither can confirm the entropy source.
- predicted_consequence: Not separately stated. The observable properties (pattern, uniqueness, bounded retry) are fully covered; the CSPRNG qualifier is a source-code inspection concern that does not affect the born-verifiable acceptance surface.

### observation: "All SQL uses parameterized queries" is an implementation invariant, not a born-verifiable criterion
- claim: The DONE item "All SQL uses parameterized queries; error bodies never leak stack traces or SQL text" mixes a code-review invariant with an observable property. The second half (no stack traces or SQL text in error bodies) is observable: send a malformed request, inspect the JSON body for SQL fragments. The first half (parameterized queries) is not decidable from the outside without a SQL-injection fuzz campaign, which is out of scope for this increment's acceptance surface.
- evidence: DONE item "All SQL uses parameterized queries; error bodies never leak stack traces or SQL text" (Section 9, From HOW edge cases). The structured-error-shape scenarios (3, 6, 7, 8) verify the shape but not the absence of SQL text specifically.
- predicted_consequence: Not separately stated. The observable half (no SQL/stack-trace leakage in error bodies) is checkable by inspecting any 400/500 response body; the parameterized-query half is a code-review concern that does not change the acceptance surface.

### observation: `ttl_seconds` "stored when present" is asserted in DONE but only the 201 is scenario-covered
- claim: The DONE item "`ttl_seconds` is accepted on the request and stored when present, but not consulted on read in this increment" has two halves. The "accepted" half is covered by Scenario 9 (201 with `ttl_seconds: 60`). The "stored when present" half requires inspecting the `links` table row to confirm the `ttl_seconds` column holds `60` rather than `NULL`. No scenario performs that inspection. This is deferred to the later TTL project, which will read the column back, so the gap is bridged by the next increment's scenarios.
- evidence: DONE item "`ttl_seconds` is accepted on the request and stored when present, but not consulted on read in this increment" (Section 9, From WHAT). Scenario 9 asserts 201 and code pattern only.
- predicted_consequence: Not separately stated. The TTL project's expiry scenario (expired code returns 404) implicitly requires the column to have been populated; if it were not, that scenario would fail. The gap is closed by the next increment's born-verifiable exchange.
