# ADR 0002 — Run schema migrations at api boot via node-pg-migrate

- **Status:** Proposed
- **Provenance:** loop
- **Date:** 2026-08-31
- **Issue:** gk-20260831-k9tw8p

## Context

The `links` table must exist before the service serves its first request, and the packaged stack should stay as small as possible. The options were a separate one-shot `migrate` compose service (an extra service and extra ordering), an ORM's auto-sync (a hidden schema, not production-shaped), or running a migration tool from the api container itself.

## Decision

The api container entrypoint runs `node-pg-migrate up` against `DATABASE_URL` before it execs the server. `node-pg-migrate` tracks applied migrations in its own `pgmigrations` table and takes a Postgres advisory lock while running.

## Consequences

The compose topology stays two services, `api` and `db`, with no orchestration glue. The table is guaranteed to exist before the first request. Re-running `up` on an already-migrated database is a safe no-op, so `restart: on-failure` and repeated boots never double-apply or leave a partial schema, and the advisory lock serialises any concurrent boots. The connection string is read from the environment, never passed as a CLI argument, so it cannot appear in a process listing.
