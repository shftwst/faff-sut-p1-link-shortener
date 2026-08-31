# PRDR 0001 — Mint-and-redirect service on Postgres, compose-packaged

- **Status:** Accepted
- **Provenance:** loop
- **Date:** 2026-08-31
- **Container:** link-shortener
- **PRD-goals:** ["mint a short code for an absolute URL and redirect the code to it","codes survive an api container restart on a real persistent datastore","the packaged stack starts healthy and answers a liveness check quickly"]

## Context

The PRD asks for a production-shaped URL shortener, not an in-memory toy. This first project is the MVP slice: it ships the core mint-and-redirect value while de-risking the two hard parts, real persistence and docker-compose packaging, before any further increment builds on them. It serves three declared PRD goals: minting a short code and redirecting it, codes surviving an api restart on a real datastore, and the packaged stack answering a liveness check quickly.

## Decision

Build the shortener as an HTTP api backed by Postgres and packaged under docker-compose. `POST /shorten` mints a random 7-character base62 code for an absolute http(s) URL and stores the code-to-URL mapping in Postgres. `GET /{code}` looks the code up and issues a 302 redirect. `GET /healthz` reports liveness. A schema migration creates the storage table, and configuration is read from the environment. Time-to-live and the automated acceptance suite are deliberately deferred to PRDR 0002 and 0003.

## Scope

Covers: the api skeleton, `POST /shorten` minting a 7-character base62 code, the Postgres store plus schema migration, `GET /{code}` 302 redirect with a byte-exact `Location`, 404 for unknown codes, structured JSON error responses, `GET /healthz`, docker-compose packaging of api plus Postgres with a healthcheck, and environment-driven configuration.

Excludes: optional ttl expiry (PRDR 0002), the automated acceptance suite (PRDR 0003), authentication, custom aliases, analytics, a user interface, and URL deduplication.

## Definition of done

- `POST /shorten` with a valid absolute http(s) URL returns status 201 and a body field `code` matching `^[0-9A-Za-z]{7}$`.
- `GET /{code}` without following redirects returns status 302 with a `Location` header equal to the stored URL byte for byte.
- `GET /{code}` for a code that was never issued returns status 404.
- The same URL submitted to `POST /shorten` twice yields two different `code` values.
- The code-to-URL mapping is stored in Postgres via a schema migration; a code minted before an api container restart still returns 302 to the original URL after the api container is restarted.
- With the stack started by `docker compose up`, `GET /healthz` returns status 200 within 60 seconds.
- Database connection and listen port are read from the environment; error responses are structured JSON.
