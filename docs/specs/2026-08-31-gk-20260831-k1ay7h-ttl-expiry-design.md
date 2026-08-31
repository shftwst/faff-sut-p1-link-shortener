# Link-shortener TTL expiry: accept and persist ttl_seconds, enforce expiry on GET

> Spec: faffter-dark-nlspec · 2026-08-31 · autonomous · claude-code/unknown · confidence: high.

This spec is the design document for the P2 "time-to-live expiry" increment of the link-shortener service, on top of the shipped MVP. It covers both epics of the project together: accept and persist `ttl_seconds` as an expiry timestamp (lead epic), and enforce that expiry on `GET /{code}`. The two always ship together, because persisting an expiry that nothing reads proves nothing, and enforcing an expiry that was never persisted has nothing to read. The audience is the build agent that implements it and the human reviewers who gate it. The definition of done is the set of born-verifiable HTTP exchanges in the Scenarios section, which the code-blind evaluator exercises against the running service.

## 1. WHY - problem and principles

The MVP already accepts `ttl_seconds` on `POST /shorten`, validates it, and stores the raw value in a nullable `ttl_seconds INTEGER` column. It never consults that value on read, so a code with a one-second lifetime resolves forever. This increment makes the lifetime real: a code with a positive `ttl_seconds` stops resolving once its lifetime has passed, and a code with no `ttl_seconds` keeps resolving as it does today.

**Problem statement.** A minted code must be able to expire. When a caller sends `ttl_seconds: N` for a positive integer `N`, the code resolves (302) up to `N` seconds after it was minted and returns 404 after that. When a caller sends no `ttl_seconds`, the code never expires. The MVP stores the requested lifetime but does not act on it; this increment computes an expiry timestamp at mint against the database clock and checks it on every read.

**Design principles.**

- **Expiry is enforced at read against the database clock.** The redirect and the expiry check both read `now()` from Postgres, so a single clock decides both whether a code was minted and whether it has since expired. The api process never compares timestamps with its own wall clock. This keeps the mint-time computation and the read-time check on one authority, with no drift between an app clock and a database clock.
- **An expired code is indistinguishable from an unknown one.** An expired row returns no row from the resolve query, which lands on the same null path an unknown code lands on: 404 with `error.code "not_found"`, same status, same structured body, byte-for-byte. The service never reveals that a code once existed and has since lapsed.
- **The change is strictly additive over shipped data.** A new nullable `expires_at TIMESTAMPTZ` column is added with no default and no backfill, so every row the MVP already wrote gets `expires_at = NULL`, which means "never expires". No existing row is rewritten and no shipped behaviour changes for a code that carried no TTL.

**Increment boundary.** The roadmap (`.faff/intake/2026-08-31-link-shortener-roadmap.md`) groups the two TTL epics under one project, "Time-to-live expiry", sequenced after the MVP project with a blocked-by edge. The MVP has shipped to main, so that edge is satisfied. This spec is that whole project as one cohesive increment: persist the expiry and enforce it, both proven by the same set of born-verifiable exchanges. It is an additive slice over the shipped schema and the two shipped queries, not a rewrite.

**Reference context.**

| System | Language | Relevance |
|---|---|---|
| `docs/prd/link-shortener.md` | Markdown | The PRD this project delivers against; source of the TTL acceptance goal |
| `.faff/intake/2026-08-31-link-shortener-roadmap.md` | Markdown | The roadmap that sequences TTL expiry after the MVP with a blocked-by edge |
| `.faff/specs/gk-20260831-k9tw8p.md` | Markdown | The shipped MVP spec; defines the schema, the two queries, and the compose topology this increment extends |
| `migrations/1000000000000_create-links-table.js` | JavaScript | The shipped migration that created `links` with the `ttl_seconds` column; the new migration sorts after it |
| `src/validation.ts` | TypeScript | The shipped `validateShortenBody`, which already validates `ttl_seconds`; reused unchanged |
| `src/db.ts` | TypeScript | The shipped `insertLink` and `findUrlByCode`; the two functions this increment changes |

## 2. Out of scope

- **Deleting or garbage-collecting expired rows.** Expired rows stay in the table; the read query simply stops returning them. No sweeper, no `DELETE`, no partition drop. Excluded because storage reclamation is a separate operational concern and expiry correctness does not depend on it. Extension point: a scheduled job that deletes rows where `expires_at <= now()`; it can run at any time without changing read behaviour.
- **Updating or extending the TTL of an existing code.** There is no endpoint to change a code's expiry after it is minted; `expires_at` is written once at insert. Excluded by the PRD scope for this project. Extension point: a `PATCH /{code}` route that rewrites `expires_at`.
- **A per-code maximum TTL cap.** Any positive integer `ttl_seconds` is accepted; there is no server-imposed ceiling. Excluded because a cap is a policy decision the PRD does not ask for. Extension point: an additional bound in `validateShortenBody` that rejects `ttl_seconds` above a configured maximum.
- **Timezone display or human-readable expiry in a response.** The service never returns `expires_at` to a caller; expiry is observable only as the 302-to-404 transition. Excluded because no acceptance criterion reads an expiry field. Extension point: an `expires_at` field on a future read-back or metadata endpoint.

## 3. WHAT - vocabulary, types, and interfaces

**Vocabulary.**

| Term | Definition |
|---|---|
| code | A 7-character string over the base62 alphabet `[0-9A-Za-z]`, matching `^[0-9A-Za-z]{7}$`, that identifies one stored link |
| ttl_seconds | The caller's requested lifetime for a code, in seconds, a positive integer when present. Stored verbatim in the `ttl_seconds` column as request provenance; the MVP already validates and persists it |
| expires_at | The absolute instant a code stops resolving, computed at mint as the database `now()` plus `ttl_seconds` seconds. `NULL` when the request carried no `ttl_seconds`, meaning the code never expires. New in this increment |
| expired | A row whose `expires_at` is non-null and not in the future relative to the database clock. An expired row is not returned by the resolve query, so it reads as 404, the same as an unknown code |

**Stored type.** The `Link` record gains one nullable column; every other field is as shipped.

```
RECORD Link:
  id: BigInt                  # surrogate primary key, assigned by the database
  code: String(7)            # base62, UNIQUE, immutable; matches ^[0-9A-Za-z]{7}$
  url: Text                  # the absolute http(s) URL, stored byte-for-byte as received
  ttl_seconds: Int?          # nullable; the raw value from the request if present, else null (provenance)
  created_at: Timestamptz    # assigned at insert, default now()
  expires_at: Timestamptz?   # NEW; nullable. now()+ttl_seconds at mint when ttl present, else null.
                             # null means never expires. A row is expired when expires_at <= now().
```

`ttl_seconds` is kept as the raw request value for provenance; `expires_at` is the materialized instant the read path checks. Both columns are written at insert and neither is rewritten afterwards.

**API surface.** Neither route's request or success shape changes. The only behavioural change is on read.

`POST /shorten`

```
REQUEST body (application/json):
  { "url": <string, required, absolute http(s) URL>,
    "ttl_seconds": <integer, optional, > 0> }

RESPONSE 201 (application/json):
  { "code": <string matching ^[0-9A-Za-z]{7}$> }

RESPONSE 400 (application/json): structured error, unchanged from the MVP.
  When ttl_seconds is present and not a positive integer -> error.code "ttl_invalid".

Persistence: when ttl_seconds is a positive integer, expires_at is set to the
database now() plus ttl_seconds seconds. When ttl_seconds is absent or null,
expires_at is null (never expires).
```

`GET /{code}`

```
RESPONSE 302: empty body, header Location = the stored url byte-for-byte, when a
  row exists for the code AND (expires_at IS NULL OR expires_at > now()).
RESPONSE 404 (application/json): structured error with error.code "not_found" when
  no row matches, which now covers both an unknown code and an expired code. The
  two are byte-for-byte indistinguishable.
RESPONSE 400 (application/json): structured error with error.code "code_malformed"
  when the path segment does not match ^[0-9A-Za-z]{7}$. Unchanged from the MVP.
```

`GET /healthz` is unchanged: 200 `{ "status": "ok" }`.

**No new error codes.** The `ErrorCode` union is unchanged. `ttl_invalid` (400, "ttl_seconds must be a positive integer when present.") already exists and is reused. An expired code reuses `not_found`. This increment adds no code to `src/errors.ts`.

**Design decisions (WHAT).**

- Where does expiry live: a new column or a query-time interval? The MVP spec anticipated a query-only approach computing `created_at + make_interval(secs => ttl_seconds)` in the read predicate. This increment instead adds a materialized `expires_at TIMESTAMPTZ` column. Both are correct. The materialized column computes the expiry instant once at write against the database clock and reads it directly, so the read path needs no interval arithmetic per query, and `ttl_seconds` stays as the raw request provenance rather than doubling as the expiry input. **Chosen:** add a nullable `expires_at` column; compute it at mint.
- Which clock computes and checks expiry? Options: the api process wall clock, or the database clock. **Chosen:** the database clock. `expires_at` is computed as `now() + make_interval(secs => ttl_seconds)` inside the insert, and the read predicate compares against `now()`, so mint and read share one authority with no app-versus-database drift.
- How is `ttl_seconds` validated? The shipped `validateShortenBody` in `src/validation.ts` already rejects a non-positive, non-integer, or non-number `ttl_seconds` with `error.code "ttl_invalid"` (400), and returns `{ ok: true, value: { url, ttlSeconds } }` otherwise. **Chosen:** reuse the existing validation unchanged and add nothing. This increment depends on it but does not re-implement or modify it.

## 4. Architecture proposal

The topology is inherited from the shipped MVP. This increment adds one migration and changes two queries; it introduces no new service, port, image, or health check. The build agent implements the same two-service stack already on main, and the env and holdout steps read this proposal (and the contract block at the end of this section) to stand up the stack and health-check it.

**Chosen architecture.** The MVP's stateless TypeScript/Node 20 HTTP API (Fastify) in front of a Postgres 16 datastore, packaged as a two-service docker-compose stack (`api` + `db`), with schema owned by `node-pg-migrate` migrations run at api boot before the server listens. This increment adds one additive migration to that migration set and changes the SQL of two existing functions. **Chosen:** inherit the shipped topology unchanged.

**Deployment topology.** Same as main.

```
service: db
  image: postgres:16-alpine
  environment:
    POSTGRES_USER: linkshortener
    POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?required}   # supplied by env, no committed default
    POSTGRES_DB: linkshortener
  healthcheck:
    test: ["CMD-SHELL", "pg_isready -U linkshortener -d linkshortener"]
    interval: 2s
    timeout: 2s
    retries: 5
    start_period: 2s
  # no host port published; the api reaches db over the compose network

service: api
  build: .                        # Dockerfile in the repo root, node:20-alpine base
  restart: on-failure
  environment:
    DATABASE_URL: postgres://linkshortener:${POSTGRES_PASSWORD}@db:5432/linkshortener
    PORT: 8080
  ports:
    - "8080:8080"                 # host:container, so the evaluator reaches http://localhost:8080
  depends_on:
    db:
      condition: service_healthy
  healthcheck:
    test: ["CMD-SHELL", "wget -q -O- http://127.0.0.1:8080/healthz || exit 1"]
    interval: 2s
    timeout: 2s
    retries: 20
    start_period: 3s
```

- **Migration mechanism.** The api entrypoint runs `node-pg-migrate up -m migrations` against `DATABASE_URL` before the server listens. The new `expires_at` migration is one more file in `migrations/` with a lexicographically-later timestamp prefix than the create-table migration, so `node-pg-migrate` applies it after the table exists. `node-pg-migrate` records applied migrations in its `pgmigrations` table and takes a Postgres advisory lock while running, so a restarted or second-booting api re-runs `up`, sees both migrations already recorded, and starts serving with no re-application.
- **No new topology.** Service names, ports, images, environment variables, and health checks are exactly those on main. Standing up the holdout stack for this increment is standing up the same stack the MVP shipped, now with one extra migration applied at boot.

**Recommendation:** build (additive migration plus two query changes over a stack that is already locally buildable; no managed-service dependency).

```faff-contract:architecture-proposal
{ "chosen_architecture": "Inherited from the shipped MVP: a stateless TypeScript/Node 20 Fastify API in front of Postgres 16, packaged as a two-service docker-compose stack (api + db), schema owned by node-pg-migrate migrations run at api boot. This increment adds one additive migration (nullable expires_at column) and changes two existing queries (insertLink writes expires_at; findUrlByCode filters on it). No new service, port, image, or health check.",
  "rationale": "The MVP topology already stands up and health-checks the exact stack the holdout needs, so re-provisioning nothing is correct; a materialized expires_at column computed at write with the DB clock and read via one WHERE clause is the smallest additive change that makes expiry real without touching the compose surface or any shipped row.",
  "adr_candidates": [
    { "title": "Materialized expires_at column enforced by a read-time WHERE clause", "decision": "Add a nullable expires_at TIMESTAMPTZ column, set it at mint to the database now() plus ttl_seconds seconds when a TTL is present (NULL otherwise), and enforce expiry by adding AND (expires_at IS NULL OR expires_at > now()) to the resolve SELECT", "rationale": "Computes the expiry instant once at write against the database clock and reads it directly, so mint and read share one clock, existing rows get NULL (never expires) with no backfill, and an expired row returns no row so it is indistinguishable from an unknown code" }
  ],
  "assumptions": [ "The shipped ttl_seconds column and its validation exist unchanged on main and continue to accept a positive integer ttl_seconds and reject non-positive/non-integer values with ttl_invalid.", "Single api replica in v1, so the additive migration needs no cross-replica coordination beyond node-pg-migrate's advisory lock.", "The evaluator reaches the api at http://localhost:8080 via the published host port." ],
  "recommendation": "build" }
```

## ADR promotion intent

- **Materialized expires_at column enforced by a read-time WHERE clause** (from the WHAT and HOW expiry decision). The expiry instant is computed once at write against the database clock, stored in a nullable column with `NULL` meaning never-expires, and enforced by one added clause on the resolve query, so an expired code reads as 404 exactly like an unknown one.

## 5. HOW - behaviour

**Schema migration.** A new additive migration adds the nullable column. It does not rewrite the shipped create-table migration.

```
-- migrations/1000000000001_add-expires-at-to-links.js
-- up:
ALTER TABLE links ADD COLUMN expires_at TIMESTAMPTZ;
-- down:
ALTER TABLE links DROP COLUMN expires_at;
```

The column is nullable with no default and no backfill, so every row the MVP already wrote keeps `expires_at = NULL` (never expires). The filename prefix `1000000000001` sorts after the create-table migration's `1000000000000`, so `node-pg-migrate` applies it second. Because `node-pg-migrate` records applied migrations and holds an advisory lock while running, the migration is idempotent across restarts and safe under the single-writer Postgres: a re-run `up` sees it already applied and does nothing.

**Persistence change (`insertLink`).** The insert now writes `expires_at` alongside the existing columns, computing the instant in SQL from the bound `ttl_seconds` parameter so the database clock is the one that sets it.

```
INSERT INTO links (code, url, ttl_seconds, expires_at)
VALUES ($1, $2, $3,
        CASE WHEN $3::int IS NULL THEN NULL
             ELSE now() + make_interval(secs => $3::int) END)
```

Parameters stay `[code, url, ttlSeconds]`; `$3` is bound once and referenced twice. When `ttlSeconds` is null (no TTL on the request), `expires_at` is `NULL`. When it is a positive integer, `expires_at` is the database `now()` plus that many seconds. `ttl_seconds` continues to store the raw request value. Every value is a bound parameter; nothing is concatenated into the SQL. The `UNIQUE_VIOLATION` ('23505') collision retry in `POST /shorten` is unchanged.

**Enforcement change (`findUrlByCode`).** The resolve lookup gains one clause consistent with the existing query.

```
SELECT url FROM links
WHERE code = $1 AND (expires_at IS NULL OR expires_at > now())
```

`code` stays the bound `$1`. A row with `expires_at IS NULL` always matches (never expires). A row with `expires_at > now()` matches (not yet expired). A row with `expires_at <= now()` does not match, so the query returns no row. The function returns `null` on `rowCount 0` exactly as it does today, which the route turns into 404 `not_found`. `now()` is the database clock, evaluated per query.

**Request flows.**

```
PROCEDURE shorten(body):   # unchanged except the insert
  1. validateShortenBody(body).
     IF not ok -> 400 with the returned error.code (ttl_invalid for a bad ttl_seconds).
  2. LOOP up to MAX_MINT_ATTEMPTS (5): generate a 7-char base62 code; insertLink(...).
     ON UNIQUE_VIOLATION -> retry. ON success -> 201 { "code": code }.
     # insertLink now also writes expires_at = now()+ttl_seconds (or NULL) as above.
```

```
PROCEDURE resolve(code):   # unchanged except the SELECT
  1. IF code does not match ^[0-9A-Za-z]{7}$ -> 400 { error.code: "code_malformed" }.
  2. url := findUrlByCode(code)     # now filters out expired rows
     IF null -> 404 { error.code: "not_found" }.    # unknown OR expired, same path
  3. Respond 302 with header Location = url (byte-for-byte), empty body.
```

**Edge cases and error handling.**

- `ttl_seconds` absent or null on the request: `expires_at` is `NULL`; the code never expires and always resolves (subject to existing rules).
- A code whose `expires_at` has passed: the resolve query returns no row, so the response is 404 `not_found`, identical in status and body to an unknown code. The service does not distinguish the two.
- The clock is the database `now()`, evaluated inside the insert and inside every resolve query. The api process wall clock is never used for expiry.
- Restart preserves expiry. `expires_at` is stored, so after an api restart an already-expired code stays 404 and a not-yet-expired code still resolves 302 until its instant passes. Nothing about expiry lives in process memory.
- Rows written by the MVP before this migration have `expires_at = NULL` and keep resolving, so the increment does not change behaviour for any pre-existing code.

**Anti-pattern:** computing `expires_at` or comparing it against the api process clock. Why: the mint-time value and the read-time check must share one clock; using the app clock reintroduces drift between the process and the database and can expire or resolve a code at the wrong instant.

**Anti-pattern:** returning a distinct status or body for an expired code (for example 410 Gone). Why: an expired code must be indistinguishable from an unknown one, so it reuses the existing null-to-404 `not_found` path.

**Anti-pattern:** concatenating `ttl_seconds` into the insert SQL instead of binding it. Why: all values stay bound parameters; `$3` is bound once and referenced in the `CASE`.

## 6. Scenarios - born-verifiable main objectives

> 4 holdout scenario(s) withheld from this view — evaluated code-blind against the running feature; full spec on the tracker.

Each item is a real HTTP exchange against the running compose stack. The evaluator must not follow redirects: it inspects the 302 status and the `Location` header directly. Expiry scenarios include a wait of at least two seconds so a one-second TTL has provably lapsed against the database clock. A minority are marked `holdout` for the code-blind evaluator; the rest are visible to the builder.

Index of the exchanges, each with the concrete oracle that decides it:

| # | Exchange | Oracle | Holdout |
|---|---|---|---|
| 1 | mint with ttl_seconds 1 | 201, body.code matches `^[0-9A-Za-z]{7}$` | no |
| 2 | resolve that code immediately | 302, `Location` == original URL byte-for-byte | no |
| 3 | resolve that code after >= 2s | 404, `error.code "not_found"` (expired) | yes |
| 4 | mint without ttl_seconds, resolve after a short wait | 302, `Location` == original URL | no |
| 5 | mint with invalid ttl_seconds (0, -5, or "abc") | 400, `error.code "ttl_invalid"` | no |
| 6 | resolve unknown code | 404, `error.code "not_found"` | yes |
| 7 | same URL twice | two different `code` values | no |
| 8 | resolve after api restart, ttl not yet lapsed | 302, `Location` == original URL | yes |
| 9 | resolve after api restart, ttl already lapsed | 404, `error.code "not_found"` | yes |
| 10 | healthz after compose up | 200 within 60s | no |

```
Given the compose stack is up
When the client sends POST /shorten with body { "url": "https://example.com/a", "ttl_seconds": 1 }
Then the response status is 201
And the response body field code matches ^[0-9A-Za-z]{7}$
```

```
Given a code C minted with ttl_seconds 1 for URL U
When the client sends GET /{C} immediately, without following redirects
Then the response status is 302
And the Location header equals U byte-for-byte
```

```
Given a code C minted for URL U with no ttl_seconds field in the body
When the client waits a short time and sends GET /{C} without following redirects
Then the response status is 302
And the Location header equals U byte-for-byte
```

```
Given a request body { "url": "https://example.com", "ttl_seconds": 0 }
When the client sends POST /shorten
Then the response status is 400
And the body is the structured error shape with error.code "ttl_invalid"
```

- The same 400 `ttl_invalid` result holds for every non-positive-integer `ttl_seconds` shape: a negative number such as -5, a float, or a non-numeric string such as "abc". This reuses the shipped validation unchanged.

```
Given the same URL U is sent to POST /shorten twice
When both responses return 201
Then the two code values are different
```

```
Given the stack started with docker compose up
When the client polls GET /healthz
Then it returns status 200 within 60 seconds
```

Regression exchanges retained from the MVP that must still hold: a mint returns 201 with a code matching `^[0-9A-Za-z]{7}$`; a known non-expired code returns 302 with a byte-exact `Location`; an unknown code returns 404 `not_found`; two shortenings of one URL return different codes; `GET /healthz` returns 200 within 60s; a code minted before an api restart still resolves 302 after the restart when its TTL has not lapsed. These are covered by exchanges 1, 2, 6, 7, 8, and 10 above.

## 7. Design decision rationale

**Additive column versus interval-in-query.** The MVP spec sketched a query-only predicate, `created_at + make_interval(secs => ttl_seconds) > now()`. This increment adds a materialized `expires_at` column instead. The materialized column fixes the expiry instant once, at write, against the database clock, so the read path reads a stored timestamp rather than recomputing an interval on every query, and `ttl_seconds` is left as the raw request provenance rather than being overloaded as the live expiry input. Both approaches are correct against the acceptance criteria; the column is chosen for this increment.

**Database clock.** `expires_at` is computed in the insert with `now() + make_interval(secs => ttl_seconds)`, and the resolve predicate compares against `now()`. Both `now()` calls are the database's, so one clock decides mint time and expiry. Using the api process clock for either would reintroduce drift between the process and the database and could expire a code early or late relative to when it was stored.

**Reuse of validation.** `src/validation.ts` already rejects a non-positive, non-integer, or non-number `ttl_seconds` with `ttl_invalid` (400) and passes a valid positive integer through as `ttlSeconds`. This increment reuses that unchanged. Re-implementing the check would duplicate logic and risk divergence; the born-verifiable `ttl_invalid` scenario is a regression over shipped behaviour, not new code.

**Nullable, no-default, no-backfill migration.** The column is added nullable with no default, so the `ALTER TABLE` is a metadata-only change that does not rewrite existing rows, and every pre-existing row reads as `expires_at = NULL` (never expires). A default or a backfill would touch shipped data and could change the behaviour of codes that were minted without a TTL. Nullable-no-default keeps the increment strictly additive.

**404 indistinguishable from unknown.** An expired row is filtered out by the resolve query, so it lands on the same `rowCount 0` path an unknown code lands on, and the route returns the same 404 `not_found` structured body. Returning a distinct status such as 410 would leak that a code once existed and has lapsed; reusing `not_found` keeps an expired code and an unknown code byte-for-byte identical.

## 8. Open questions and assumptions

**Open questions.** None. Every decision in this increment is closed with a `**Chosen:**` marker.

**Assumptions.**

- **Assumes:** the shipped `ttl_seconds` column and its validation exist unchanged on main. `POST /shorten` accepts a positive integer `ttl_seconds`, stores the raw value in the `ttl_seconds INTEGER` column, and `validateShortenBody` rejects a non-positive, non-integer, or non-number value with `ttl_invalid`. Validation: read `src/validation.ts` and `migrations/1000000000000_create-links-table.js` on main and confirm the `ttl_seconds` handling and column are present.
- **Assumes:** a single api replica in v1, so the additive migration needs no coordination beyond `node-pg-migrate`'s advisory lock. Validation: confirm the compose file declares one `api` service with no `deploy.replicas > 1`.
- **Assumes:** the evaluator reaches the api at `http://localhost:8080` via the published host port. Validation: confirm `ports: ["8080:8080"]` on the `api` service in the generated compose file.

## 9. DONE - definition of done

Items are one of two kinds. Born-verifiable acceptance criteria are each backed by an HTTP exchange in Scenarios that the code-blind evaluator runs against the running service. Build-time requirements, marked "(build-time)", are implementation invariants checked at build by code review, not by an HTTP exchange.

### Schema and persistence
- [ ] A new additive migration (a new file in `migrations/`, sorting after `1000000000000`) adds a nullable `expires_at TIMESTAMPTZ` column with no default and no backfill; `down()` drops it (build-time: checked by code review and by migration apply at boot).
- [ ] `insertLink` writes `expires_at = now() + ttl_seconds seconds` computed with the database clock when `ttl_seconds` is present, and `NULL` when it is absent; `ttl_seconds` continues to store the raw request value; all values stay bound parameters (build-time: checked by code review; its read-side effect is born-verifiable via the expiry scenarios).

### Enforcement
- [ ] `findUrlByCode` filters on `AND (expires_at IS NULL OR expires_at > now())`, so an expired row returns no row (build-time on the query text; born-verifiable via the expiry-to-404 scenarios).
- [ ] A code minted with `ttl_seconds: 1` returns 201 with a code matching `^[0-9A-Za-z]{7}$` (Scenario 1).
- [ ] That code resolves 302 with a byte-exact `Location` immediately (Scenario 2).
- [ ] That code returns 404 `not_found` at least 2 seconds later, byte-for-byte identical to an unknown code (Scenario 3).
- [ ] A code minted with no `ttl_seconds` never expires: it resolves 302 after a short wait (Scenario 4).
- [ ] An invalid `ttl_seconds` (0, -5, or "abc") returns 400 `ttl_invalid` (Scenario 5), reusing the shipped validation.

### Regressions (must still hold from the MVP)
- [ ] A mint returns 201 with a code matching `^[0-9A-Za-z]{7}$` (Scenario 1).
- [ ] A known non-expired code returns 302 with a byte-exact `Location` (Scenario 2).
- [ ] An unknown code returns 404 `not_found` (Scenario 6).
- [ ] Two shortenings of one URL return different codes (Scenario 7).
- [ ] `GET /healthz` returns 200 within 60 seconds (Scenario 10).
- [ ] A code minted before an api restart still resolves 302 after the restart when its TTL has not lapsed (Scenario 8); an already-expired code stays 404 after a restart (Scenario 9). Expiry survives restart because `expires_at` is stored, not held in process memory.

**Integration smoke test.**

```
PROCEDURE smoke():
  1. docker compose up -d
  2. Poll GET /healthz until 200 (bounded to 60s).
  3. code := POST /shorten { "url": "https://example.com/x", "ttl_seconds": 1 } -> expect 201, capture code.
  4. GET /{code} (no redirect follow) -> expect 302, Location == "https://example.com/x".
  5. Wait at least 2 seconds.
  6. GET /{code} -> expect 404, error.code "not_found" (expired).
  7. keep := POST /shorten { "url": "https://example.com/y" } (no ttl_seconds) -> expect 201, capture keep.
  8. docker compose restart api; re-poll /healthz to 200.
  9. GET /{keep} -> expect 302, Location == "https://example.com/y" (never-expires survives restart).
```

## Methodology critique

Right-sized? The unit is one roadmap project, "Time-to-live expiry", carrying its two epics (persist `ttl_seconds` as an expiry timestamp, and enforce expiry on read). The two always ship together: a persisted expiry that nothing reads and an enforced expiry with nothing persisted each prove nothing alone, so they share one deployable and one definition of done (the born-verifiable exchanges in Scenarios). The change is an additive slice over the shipped schema and the two shipped queries: one migration, two query edits, no new endpoint, error code, service, or topology. That is a one-to-three-day increment, not a multi-week effort.

Workstream fit? The increment is outcome-named (codes that expire) and cohesive; nothing here belongs to a different outcome.

Deps surfaced? The project's blocked-by edge on the MVP is satisfied, since the MVP shipped to main. The increment depends on the shipped `ttl_seconds` column and its validation, and on the shipped compose topology; both are named in the reference context, the assumptions, and the architecture proposal, each with a validation note. The env/holdout dependency (the same compose stack must be stood up and health-checked) is the MVP topology inherited unchanged, stated in the architecture proposal.

Risk profile? The de-risking targets are the read-time clock and restart-survival of expiry, both addressed head-on: mint and read share the database clock, and `expires_at` is stored so expiry survives a restart, each with a named scenario. There is no novel external integration warranting a spike.

confidence: high
spec-review: approve (adversarial, L4)
build-tier: complex

```faff-contract:spec-readiness
{ "confidence": "high",
  "decisions": [
    { "marker": "chosen" },
    { "marker": "chosen" },
    { "marker": "chosen" },
    { "marker": "chosen" },
    { "marker": "assumes" },
    { "marker": "assumes" },
    { "marker": "assumes" }
  ] }
```
