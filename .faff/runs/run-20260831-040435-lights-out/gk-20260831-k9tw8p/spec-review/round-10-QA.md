## Adversarial findings — openai/unsloth/Qwen3.8-27B-NVFP4 (chain[0], host: config)



## Refutation — QA

### minor: DONE item cites the wrong scenario number for ttl acceptance
- claim: The DONE item "`ttl_seconds` is accepted on the request (born-verifiable: scenario 9 returns 201)" points at the wrong exchange. In the spec's own index table, scenario 9 is "raw CRLF in URL" with oracle `400, error.code "url_not_absolute_http"`; the ttl-accepted exchange (201, code minted) is scenario 10. The ttl-accepted scenario exists and is born-verifiable, so the criterion itself is decidable — but the cross-reference is off by one and names a scenario whose oracle is a 400, not a 201.
- evidence: DONE → "From WHAT" → "`ttl_seconds` is accepted on the request (born-verifiable: scenario 9 returns 201)"; Scenarios index rows 9 and 10.
- predicted_consequence: A code-blind evaluator following the citation literally will look for a 201 in scenario 9, find a 400, and either mark the criterion unverifiable or silently re-derive the correct scenario — the citation cannot be trusted as written. Fix is a one-character correction (9 → 10).

### observation: `links` schema DONE item is marked build-time though it has a direct observation oracle
- claim: The DONE item "The `links` table matches the defined schema (code CHAR(7) UNIQUE NOT NULL, url TEXT NOT NULL, nullable ttl_seconds, created_at default now(); no expires_at column)" is classified as build-time (code review), but it is directly observable without code: `docker compose exec db psql -U linkshortener -d linkshortener -c '\d+ links'` yields column types, nullability, and the unique index, and the absence of `expires_at` is decidable from the same output.
- evidence: DONE → "From WHAT" → schema item; the compose topology exposes `db` to `docker compose exec` (no host port, but the compose network is reachable from the host CLI).
- predicted_consequence: Not separately stated — the spec's explicit build-time classification is a defensible choice and the later TTL project re-reads the stored state; recording as advisory that the oracle is stronger than the spec claims, so the item could be promoted to an observation check if the evaluator has compose access.

### observation: restart scenario's "original URL" is not pinned to a concrete value
- claim: Scenario 6 ("resolve after api restart") asserts `Location` equals "the original URL" without naming the URL, unlike scenarios 2/3 which pin exact strings. The oracle is still decidable (capture the URL sent in the mint step, compare bytes after restart), so this is not a gap — but it is the only core acceptance exchange whose expected value is referential rather than literal.
- evidence: Scenarios block 5 ("Given a code C minted before the api container is restarted…"); PRD acceptance criterion 6.
- predicted_consequence: Not separately stated — the smoke procedure in DONE shows the intended pattern (mint `https://example.com/x`, restart, re-assert), so the evaluator has a concrete instantiation; advisory only.

Everything else checks out under attack: all 14 exchanges have concrete oracles (exact status, exact `error.code`, byte-for-byte `Location`, 60s bound); the boundary counts are covered (2048/2049 boundary stated and tested at 2049; ttl 0 tested plus the negative/float/string bullet); the holdout ratio is 5/14, under the half cap; the PRD's six core acceptance criteria each map to a scenario (mint 201 → #1, 302 byte-exact → #2/#3, unknown 404 → #4, ttl expiry → explicitly deferred to the TTL project with a named extension point, two-codes-differ → #5, restart 302 → #6, healthz 60s → #14); and the deferred items (TTL enforcement, acceptance suite, dedup, auth) are settled by the ratified scope and the roadmap's blocked-by edges, so no objection is raised against them. The one real defect is the mis-cited scenario number above.
