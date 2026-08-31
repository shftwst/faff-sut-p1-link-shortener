# ADR 0004 — Materialized expires_at column enforced by a read-time WHERE clause

- **Status:** Proposed
- **Provenance:** loop
- **Date:** 2026-08-31
- **Issue:** gk-20260831-k1ay7h

## Context

The MVP stores the requested `ttl_seconds` on `POST /shorten` but never reads it
back, so a code with a one-second lifetime resolves forever. The TTL-expiry
increment must make the lifetime real: a code with a positive `ttl_seconds` stops
resolving once its lifetime has passed, and a code with no `ttl_seconds` keeps
resolving. Two options were on the table. The MVP spec sketched a query-only
predicate that recomputes the expiry each read as `created_at + make_interval(secs
=> ttl_seconds) > now()`. The alternative is to materialize the expiry instant in a
new column at mint. Both are correct against the acceptance criteria. The choice
also has to keep the change strictly additive over shipped data: rows the MVP
already wrote must keep resolving with no backfill and no behaviour change.

## Decision

Add a nullable `expires_at TIMESTAMPTZ` column via an additive migration with no
default and no backfill. Compute it once at mint against the database clock:
`insertLink` writes `expires_at = now() + make_interval(secs => ttl_seconds)` when
`ttl_seconds` is present and `NULL` when it is absent, with `ttl_seconds` kept as
the raw request provenance. Enforce expiry by adding one clause to the resolve
query: `findUrlByCode` selects `WHERE code = $1 AND (expires_at IS NULL OR
expires_at > now())`. An expired row returns no row, which lands on the same
null-to-404 path an unknown code lands on, so an expired code is byte-for-byte
indistinguishable from an unknown one. Both `now()` calls are the database's, so
one clock decides mint time and expiry.

## Consequences

Mint and read share a single authority with no drift between an app clock and the
database clock. The read path reads a stored timestamp instead of recomputing an
interval per query, and `ttl_seconds` is not overloaded as the live expiry input.
Every pre-existing row reads as `expires_at = NULL` (never expires), so no shipped
behaviour changes and no shipped row is rewritten. Expiry survives an api restart
because it is stored, not held in process memory. `now()` is transaction time; this
is correct while each query runs autocommit in its own transaction. If the mint is
ever wrapped in an explicit multi-statement transaction, `expires_at` would be
computed from the transaction start rather than the insert moment, and
`stmt_timestamp()` would be the drop-in replacement. Expired rows are not
garbage-collected; the read query simply stops returning them, leaving reclamation
to a future sweeper.
