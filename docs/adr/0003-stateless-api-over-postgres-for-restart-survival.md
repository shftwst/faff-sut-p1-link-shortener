# ADR 0003 — Stateless api over Postgres for restart-survival

- **Status:** Proposed
- **Provenance:** loop
- **Date:** 2026-08-31
- **Issue:** gk-20260831-k9tw8p

## Context

A code minted before an api restart must still resolve afterwards; this is the property the restart-survival acceptance criterion checks. A tempting optimisation is to cache the code-to-URL mapping in process memory, but a cache that holds the authoritative mapping makes restart-survival depend on the cache being warm and passes the test for the wrong reason.

## Decision

Hold no minted state in the api process. The code-to-URL mapping lives only in Postgres, and the resolve path always reads the database. The datastore is the single source of truth.

## Consequences

A code minted before an api restart still resolves, because the mapping is in Postgres, not the process. The api is horizontally stateless, so a restart or a second replica needs no state hand-off. The cost is one database read per resolve, which is acceptable for the MVP and leaves a read-through cache as a later, non-authoritative optimisation if resolve latency ever warrants it.
