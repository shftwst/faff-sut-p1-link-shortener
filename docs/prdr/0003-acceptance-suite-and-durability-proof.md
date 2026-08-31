# PRDR 0003 — Acceptance suite and durability proof

- **Status:** Accepted
- **Provenance:** loop
- **Date:** 2026-08-31
- **Container:** link-shortener
- **PRD-goals:** ["an automated test suite covers every acceptance scenario and passes"]

## Context

The PRD makes verification a first-class goal: the service is only accepted once an automated suite covers every acceptance scenario and passes. This project delivers that suite. It is sequenced last because it exercises the behaviour that PRDR 0001 and 0002 ship.

## Decision

Write an automated test suite that runs against the docker-compose stack and asserts every acceptance scenario, including the two that need container control (restart-survival and ttl expiry). The suite runs from a single documented command and gates on all scenarios passing.

## Scope

Covers: the test harness, the synchronous scenario tests (201 plus 7-character code, 302 plus byte-exact `Location`, 404 for unknown codes, two shortenings differ, healthz 200 within 60 seconds), the durability and time tests (restart-survival, ttl expiry), and the pass gate that runs them.

Excludes: the service behaviour under test (PRDR 0001 and 0002). This project adds no product feature; it proves the ones already decided.

## Definition of done

- An automated test suite asserts all eight acceptance scenarios: 201 with a `^[0-9A-Za-z]{7}$` code, 302 with a byte-exact `Location`, 404 for an unissued code, 404 for a `ttl_seconds: 1` code fetched at least 2 seconds later, two different codes for the same URL, 302 to the original URL after an api container restart, `GET /healthz` returning 200 within 60 seconds, and the suite itself passing.
- The suite runs against the `docker compose` stack from a single documented command and exits non-zero if any scenario fails.
