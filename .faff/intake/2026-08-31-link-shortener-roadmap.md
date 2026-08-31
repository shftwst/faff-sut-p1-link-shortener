# Roadmap skeleton — link-shortener

- Planned by /faff-plot (autonomous L4 pass)
- Date: 2026-08-31
- Container: link-shortener
- Source PRD: docs/prd/link-shortener.md
- Mode: git-only (tracking.tracker = none) — no tracker containers created; this file is the skeleton of record
- Methodology lens: faffter-dark-methodology-agile-delivery
- Appetite: full

## Outcome

A running, verifiable URL shortener that mints a short code for an absolute URL, redirects the code back to that URL, honours an optional time-to-live, survives an api restart on a real datastore, ships packaged under docker-compose, and proves all of it with a passing acceptance suite.

## Sequencing

Projects are shippable increments, ordered by value against risk. The first project de-risks the two hard parts (real persistence and compose packaging) while shipping the core mint-and-redirect value. TTL is a thin increment on top. The acceptance suite is the last increment because it exercises everything the first two ship.

## Skeleton

- [ ] Initiative: Verifiable URL shortener service
  - [ ] Project: Mint-and-redirect service on Postgres, compose-packaged (MVP, first)
    - [ ] Postgres store and schema migration for the code-to-URL mapping <!-- gitkey:gk-20260831-k9tw8p -->
    - [ ] API skeleton and POST /shorten minting a 7-char base62 code (201) <!-- gitkey:gk-20260831-u0dpfe --> (blocked-by: Postgres store and schema migration)
    - [ ] GET /{code} 302 redirect with byte-exact Location, 404 for unknown codes, structured JSON errors <!-- gitkey:gk-20260831-l32adm --> (blocked-by: API skeleton and POST /shorten; Postgres store and schema migration)
    - [ ] docker-compose packaging (api + postgres) with GET /healthz liveness, env-driven config <!-- gitkey:gk-20260831-haij07 --> (blocked-by: API skeleton and POST /shorten; GET /{code} redirect)
  - [ ] Project: Time-to-live expiry (blocked-by: Mint-and-redirect service on Postgres, compose-packaged)
    - [ ] Accept optional ttl_seconds and persist an expiry timestamp <!-- gitkey:gk-20260831-k1ay7h --> (blocked-by: Postgres store and schema migration; API skeleton and POST /shorten)
    - [ ] Enforce expiry on GET /{code} (expired code returns 404) <!-- gitkey:gk-20260831-h7u0vm --> (blocked-by: Accept optional ttl_seconds; GET /{code} redirect)
  - [ ] Project: Acceptance suite and durability proof (blocked-by: Mint-and-redirect service on Postgres, compose-packaged; Time-to-live expiry)
    - [ ] Test harness and synchronous acceptance tests: shorten 201, redirect 302, unknown 404, code uniqueness, healthz within 60s <!-- gitkey:gk-20260831-sw363m --> (blocked-by: docker-compose packaging)
    - [ ] Durability and TTL acceptance tests: restart-survival, ttl expiry, plus the pass gate wiring <!-- gitkey:gk-20260831-7ve8hi --> (blocked-by: Test harness and synchronous acceptance tests; Enforce expiry on GET /{code})

## Notes

- Tracker container creation was skipped: this repo is git-only. Each first-slice epic carries a stable gitkey so `faff queue-state derive` can diff it against the run ledger.
- The stop rule was applied: this skeleton stops at first-slice epics. Leaf tasks grow later from specs (/faff-prep).
- Language, runtime, and the specific Postgres image are left to the architecture step, per the PRD's open question. They do not change the acceptance criteria.

## Open questions (carried from the PRD)

- Language and runtime (for example TypeScript on Node 20 or Go 1.22) and the specific datastore image are implementation choices resolved at the architecture step.
