# ADR 0001 — Random base62 code with a unique constraint and bounded retry

- **Status:** Proposed
- **Provenance:** loop
- **Date:** 2026-08-31
- **Issue:** gk-20260831-k9tw8p

## Context

The service mints a short code for each URL. Two properties are required and in tension with the obvious approaches. Issuance volume must not leak, which rules out a sequential id encoded to base62 (it gives guessable neighbours and reveals how many codes have been minted). Identical URLs must get distinct codes, which rules out deriving the code by hashing the URL (a hash deduplicates, and an acceptance criterion forbids deduplication).

## Decision

Mint a 7-character code over the base62 alphabet (`0-9A-Za-z`) drawn from a CSPRNG, with each symbol rejection-sampled so the distribution is uniform (no modulo bias). Enforce uniqueness with a Postgres `UNIQUE` constraint on the `code` column. On the rare insert that hits a unique violation, generate a fresh code and retry, up to a bounded number of attempts (five), then surface an internal error.

## Consequences

The code is never derived from the URL or a sequence, so repeated URLs get independent codes and issuance volume is not observable. At 62^7 (about 3.5 trillion) the collision probability is negligible, and the database constraint plus bounded retry makes a collision correct rather than catastrophic. The database, not the application, is the arbiter of uniqueness, so two concurrent mints cannot both claim one code.
