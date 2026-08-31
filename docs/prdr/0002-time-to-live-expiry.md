# PRDR 0002 — Time-to-live expiry

- **Status:** Accepted
- **Provenance:** loop
- **Date:** 2026-08-31
- **Container:** link-shortener
- **PRD-goals:** ["an optional ttl is honoured and an expired code stops resolving"]

## Context

The MVP in PRDR 0001 mints and resolves codes that never expire. This project adds the one declared PRD goal it leaves out: an optional time-to-live, so a caller can mint a code that stops resolving after a set number of seconds. It builds directly on 0001's store and resolve path.

## Decision

`POST /shorten` accepts an optional `ttl_seconds` integer. When present, the api persists an expiry timestamp alongside the code. `GET /{code}` checks expiry on read: an expired code is treated as not found. A code minted without `ttl_seconds` does not expire.

## Scope

Covers: accepting and validating optional `ttl_seconds` on `POST /shorten`, persisting an expiry timestamp, and enforcing expiry on `GET /{code}`.

Excludes: the base mint-and-redirect service and its store (PRDR 0001), the automated acceptance suite (PRDR 0003), and any background sweep or deletion of expired rows (expiry is enforced on read).

## Definition of done

- `POST /shorten` accepts an optional `ttl_seconds` integer and persists an expiry timestamp for the minted code.
- A code created with `ttl_seconds: 1`, fetched with `GET /{code}` at least 2 seconds later, returns status 404.
- A code created without `ttl_seconds` continues to resolve with a 302 (no expiry applied).
