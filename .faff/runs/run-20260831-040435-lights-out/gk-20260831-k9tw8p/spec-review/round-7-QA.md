## Adversarial findings — openai/unsloth/Qwen3.8-27B-NVFP4 (chain[0], host: config)



## Refutation — QA

### major: The byte-for-byte `Location` oracle is undefined for the non-ASCII scenario
- claim: Scenario 6 asserts `Location` equals `"https://example.com/p?q=a%20b&x=%C3%A9"` "byte-for-byte", but the spec never states the encoding in which the `Location` header is emitted, and the two encodings a Node/Fastify build could plausibly use produce different bytes for this exact URL. The oracle cannot be stated concretely.
- evidence: Scenario 6 (percent-encoded URL, `x=%C3%A9`); the design decision "How is the stored URL kept safe to echo into the `Location` header byte-for-byte?" which argues the stored bytes "round-trip an ASCII/latin-1 `Location` header unchanged" and rejects normalisation.
- predicted_consequence: A build that emits the header as latin-1 (the spec's stated model) sends `...x=%C3%A9` (13 bytes, `%` `C` `3` `%` `A` `9`); a build that emits UTF-8 sends `...x=é` (the percent-escape decoded to a 2-byte `é`). Both are "byte-for-byte" under their own encoding, so the evaluator cannot decide pass/fail without a pinned encoding. The spec's own printable-ASCII argument only guarantees round-trip for ASCII bytes — `%C3%A9` is ASCII, so it round-trips *as the literal percent-escape* only if the emitter does not decode it, which the spec never asserts. The acceptance line is undecidable as written.

### major: The 2048/2049 length boundary is asserted but has no born-verifiable scenario
- claim: The spec asserts a hard boundary — "a url of 2049 or more returns 400 `url_too_long`" and "a url 2048 characters or fewer … returns 201" — but the only scenario that touches it is the 2049-char holdout (400). The 2048-returns-201 half of the boundary has no scenario, so the boundary itself (the off-by-one the spec is trying to pin) is not born-verifiable.
- evidence: Scenario 12 (2049 chars → 400 `url_too_long`); the assertion line "the boundary is at 2048"; DONE item "A url longer than 2048 characters is rejected with 400 `url_too_long`".
- predicted_consequence: A build that rejects at `length > 2047` (i.e., rejects 2048) passes every named scenario — the 2049 holdout still 400s, and no scenario ever sends a 2048-char URL expecting 201. The spec's stated boundary ("2048 or fewer → 201") is therefore not decidable from the scenario set; the off-by-one it exists to prevent is exactly the one that slips through.

### minor: `ttl_invalid` rejection is asserted for four shapes but has no scenario
- claim: The spec asserts `ttl_seconds` present-but-not-a-positive-integer (0, negative, a float, or a string) MUST return 400 `ttl_invalid`, but no scenario exercises any of those four shapes. The only TTL scenario (10) sends a valid `ttl_seconds: 60` and expects 201.
- evidence: The assertion line "A request body with `ttl_seconds` present but not a positive integer (0, negative, a float, or a string) MUST return 400 with `error.code "ttl_invalid"`"; DONE item "`ttl_seconds` present but not a positive integer is rejected with 400 `ttl_invalid`"; scenario 10 (valid ttl → 201).
- predicted_consequence: A build that accepts `ttl_seconds: 0`, a float, or a string (storing it verbatim, which this increment does not act on) passes every named scenario, so the `ttl_invalid` rejection path — a named edge case and a DONE item — is not born-verifiable in this increment.

### observation: TTL-expiry and the acceptance suite are ratified goals this increment does not deliver
- claim: The ratified goals include "An optional time-to-live is honoured: an expired code stops resolving" and "An automated test suite covers every acceptance scenario below and passes." This increment ships neither (TTL is accepted/stored but not enforced; the suite is deferred).
- evidence: Ratified goals (PRD `link-shortener`); the spec's Increment boundary and Out-of-scope, which name both as later roadmap projects with blocked-by edges.
- predicted_consequence: Not separately stated — this is the settled sequencing of the committed roadmap (`.faff/intake/2026-08-31-link-shortener-roadmap.md`), not a defect in this increment. Recorded per the ratified-scope deferral; the implementation of those goals is critiqued in their own increments.

### observation: "Stored verbatim" for `ttl_seconds` has no oracle in this increment
- claim: The DONE item "`ttl_seconds` is stored verbatim when present" has no HTTP oracle here; the spec defers the read-back to the later TTL project.
- evidence: DONE item (From WHAT) marked build-time; the Out-of-scope extension point for the TTL project.
- predicted_consequence: Not separately stated — the spec explicitly marks this as by-design deferral to the TTL project, which is the scope of a settled precedent. A mis-stored `ttl_seconds` (e.g., coerced type) is caught by the later project's expiry scenario, not this increment.
