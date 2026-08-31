# Link-shortener MVP: mint-and-redirect service on Postgres, compose-packaged

> Spec: faffter-dark-nlspec · 2026-08-31 · autonomous · claude-code/unknown · confidence: high.

This spec is the design document for the P1 MVP increment of the link-shortener service. It addresses the lead epic of project "Mint-and-redirect service on Postgres, compose-packaged" and covers the whole first-light increment: a runnable HTTP service that mints short codes, redirects them, persists them in Postgres across a restart, and starts healthy under docker-compose. The audience is the build agent that implements it and the human reviewers who gate it. The definition of done here is the set of born-verifiable HTTP exchanges in the Scenarios section, which the code-blind evaluator exercises against the running service.

## 1. WHY — problem and principles

A short code is a random handle whose only job is to point back at one absolute URL, and the mapping from handle to URL lives in a real datastore so it outlives the process that minted it. That is the one mechanism the rest of the spec turns on.

**Problem statement.** This repository has no URL-shortener service. This increment builds a small, production-shaped one: `POST /shorten` mints a 7-character base62 code for an absolute http(s) URL, `GET /{code}` redirects to the stored URL, and the mapping is held in Postgres so a code still resolves after the api process restarts.

**Design principles.**

- **The datastore is the only source of truth for the mapping.** The api process holds no minted state in memory. This is what makes restart-survival hold, and it is a hard constraint: any design that caches the authoritative mapping in the process is rejected.
- **Two codes for one URL is correct, not a bug.** The service never deduplicates identical URLs. A design that returns the same code for a repeated URL fails an acceptance criterion.
- **The redirect target is untrusted user input, so it is validated at mint time, not at read time.** Only absolute `http`/`https` URLs are stored, and a URL is rejected at mint unless every character is printable ASCII (U+0020 to U+007E): this rejects all control characters (including CR and LF) and all non-ASCII bytes. A conformant URL is already percent-encoded, so this rejects nothing a well-formed client sends. Restricting stored URLs to printable ASCII is what lets the read path write the stored URL into the `Location` header byte-for-byte with no header-injection risk and no encoding drift: a stored URL provably contains no CR or LF, and its bytes round-trip through an ASCII/latin-1 header unchanged.

**Increment boundary.** The roadmap (`.faff/intake/2026-08-31-link-shortener-roadmap.md`) groups four first-slice epics under one project, "Mint-and-redirect service on Postgres, compose-packaged (MVP, first)": the Postgres store and migration, the `POST /shorten` mint, the `GET /{code}` redirect, and the docker-compose packaging. This spec is that whole project as one cohesive increment, because the four prove nothing in isolation (a mint with no store cannot prove persistence; a store with no compose packaging cannot prove the architecture-then-env-then-evaluate chain the PRD exists to exercise). Time-to-live enforcement and the automated acceptance suite are two separate, later roadmap projects, each sequenced after this one and each with its own blocked-by edge. So this increment's definition of done is the set of born-verifiable HTTP exchanges in Scenarios: the six core acceptance exchanges (mint 201, resolve 302, unknown 404, two-different-codes, restart 302, healthz within 60s) plus the additional in-scope validation exchanges (malformed code, non-http scheme, control-character rejection, ttl accepted). The TTL-expiry and suite-passes PRD goals are delivered by those later projects, not by this one. This boundary is a settled sequencing decision, not an omission.

**Reference context.** This is greenfield. There is no existing code to mirror.

| System | Language | Relevance |
|---|---|---|
| `docs/prd/link-shortener.md` | Markdown | The PRD this increment delivers against; source of the acceptance criteria |
| `BRIEF.md` | Markdown | Stack preference (Node 20, Postgres, docker-compose) the architecture is fitted to |

**Scope statement.** This is the first of three projects in the roadmap. It ships the runnable mint-and-redirect service on Postgres under compose. Time-to-live enforcement and the full acceptance test suite are the two later projects.

## 2. Out of scope

- **Time-to-live enforcement** — `ttl_seconds` is accepted and stored in this increment, but an expired code is not yet expired on read. Excluded because expiry is the next roadmap project and keeping the field in the contract now makes that work additive. Extension point: the resolve SELECT gains one WHERE clause, `AND (ttl_seconds IS NULL OR created_at + make_interval(secs => ttl_seconds) > now())`; it is a query-only change over the columns already stored here, with no `ALTER TABLE`, new column, backfill, or row rewrite.
- **Deduplication of identical URLs** — two shortenings of one URL return two different codes. Excluded by the PRD non-goals and by an acceptance criterion. Extension point: none planned; deduplication is explicitly unwanted.
- **Authentication and authorization, and the rate-limiting or quota that rides with it** — no caller identity model, and so no per-caller rate limit or capacity quota on `POST /shorten`. Excluded by the PRD non-goal; rate-limiting an anonymous public endpoint belongs with the identity model, not ahead of it. The abuse surface is bounded within this increment by the 16 KB request body limit, the 2048-character URL cap, and `db` publishing no host port; a per-caller write quota would be added with auth. Extension point: a Fastify pre-handler hook on the route tree.
- **Custom aliases (caller-chosen codes)** — codes are always server-minted. Excluded by the PRD. Extension point: an optional `alias` field on the `POST /shorten` body.
- **Analytics or click counting** — no per-resolve bookkeeping. Excluded by the PRD. Extension point: a resolve-event write on the `GET /{code}` path.
- **A user interface** — HTTP/JSON only. Excluded by the PRD.
- **The acceptance test suite** — this increment ships the service and its born-verifiable scenarios, not the automated harness that runs them. This is the PRD's ratified goal 5 ("an automated test suite covers every acceptance scenario and passes"), delivered by the roadmap's third project, "Acceptance suite and durability proof", which carries a blocked-by edge on this project. It is out of this increment's definition of done by that committed sequencing, not by omission: verification of this increment is the code-blind evaluator exercising the Scenarios exchanges against the running stack, and the automated suite that re-runs them is the later project. Extension point: a test project that drives the compose stack.

## 3. WHAT — vocabulary, types, and interfaces

**Vocabulary.**

| Term | Definition |
|---|---|
| code | A 7-character string over the base62 alphabet `[0-9A-Za-z]`, matching `^[0-9A-Za-z]{7}$`, that identifies one stored link |
| link | The stored mapping of one code to one absolute URL, plus optional expiry metadata |
| base62 | The 62-symbol alphabet `0-9`, `A-Z`, `a-z`, used to render a code |
| ttl_seconds | The caller's requested lifetime for a code, in seconds from `created_at`, after which a later increment will stop the code resolving. This increment stores the value verbatim and does not act on it; the meaning is fixed here so the later TTL project reads, not redefines, it |

**Stored type.**

```
RECORD Link:
  id: BigInt                  # surrogate primary key, assigned by the database
  code: String(7)            # base62, UNIQUE, immutable; matches ^[0-9A-Za-z]{7}$
  url: Text                  # the absolute http(s) URL, stored byte-for-byte as received;
                             # guaranteed free of ASCII control characters by mint-time validation
  ttl_seconds: Int?          # nullable; the value from the request if present, else null
  created_at: Timestamptz    # assigned at insert, default now()

  CONSTRAINT code MATCHES ^[0-9A-Za-z]{7}$
  CONSTRAINT code IS UNIQUE
```

Only `ttl_seconds` is stored in this increment; there is no `expires_at` column. The later TTL project enforces expiry by adding one WHERE clause to the resolve SELECT and nothing else: `WHERE code = $1 AND (ttl_seconds IS NULL OR created_at + make_interval(secs => ttl_seconds) > now())`. That is a query-only change: no `ALTER TABLE`, no new column, no backfill, and no rewrite of any row this increment stored. Rows written here already carry the two columns the predicate reads (`created_at`, `ttl_seconds`), so the change is additive in the strict sense that the schema and the stored data are untouched.

**API surface.**

`POST /shorten`

```
REQUEST body (application/json):
  { "url": <string, required, absolute http(s) URL>,
    "ttl_seconds": <integer, optional, > 0> }

RESPONSE 201 (application/json):
  { "code": <string matching ^[0-9A-Za-z]{7}$> }

RESPONSE 400 (application/json): structured error (see error shape) when
  the body is not valid JSON, url is missing, url is not an absolute
  http(s) URL, or ttl_seconds is present and not a positive integer.
```

`GET /{code}`

```
RESPONSE 302: empty body, header Location = the stored url, byte-for-byte.
RESPONSE 404 (application/json): structured error when no link has that code.
RESPONSE 400 (application/json): structured error when the path segment does
  not match ^[0-9A-Za-z]{7}$ (a well-formed-but-unknown code is 404, a
  malformed code shape is 400).
```

`GET /healthz`

```
RESPONSE 200 (application/json): { "status": "ok" } when the process is live.
```

Liveness reports that the process is up and serving. It does not gate on the database connection, so a healthy liveness check never blocks compose startup on a transient database blip; readiness against the database is out of scope for this increment.

**Structured error shape.** Every non-2xx/3xx response body is:

```
{ "error": { "code": <machine-readable string>, "message": <human-readable string> } }
```

with these `error.code` values: `invalid_json`, `url_required`, `url_too_long`, `url_not_absolute_http`, `ttl_invalid`, `code_malformed`, `not_found`, `internal`.

**Configuration (from the environment).**

| Variable | Meaning | Default |
|---|---|---|
| `DATABASE_URL` | Postgres connection string the api and the migration step both read | none; required, the process exits non-zero at boot if unset |
| `PORT` | TCP port the api listens on | `8080` |

The HTTP server sets a request body-size limit (Fastify `bodyLimit`, guideline 16 KB): an oversized body is rejected before parsing, which bounds a single request's cost independently of the 2048-character url cap. Per-caller rate-limiting and write quotas are not set here; they require the caller-identity model, which is a ratified non-goal (see Out of scope), so they are deferred with authentication rather than bolted on ahead of it.

**Design decisions (WHAT).**

- HTTP framework. Fastify gives first-class JSON body parsing, JSON-schema request validation, and a structured error hook, which matches the structured-error requirement without hand-rolled plumbing; Express would need those bolted on. **Chosen:** Fastify.
- Postgres client. The `pg` (node-postgres) driver with a connection pool and parameterized queries is the well-understood baseline; an ORM (Prisma, TypeORM) adds a schema-generation layer this small two-table service does not need. **Chosen:** `pg` with a `Pool` and parameterized queries.

## 4. Architecture proposal

The build agent implements the topology below; the env and holdout steps read this proposal (and the contract block at the end of this section) to stand up the stack and health-check it.

**Chosen architecture.** A stateless TypeScript/Node 20 HTTP API (Fastify) in front of a Postgres 16 datastore, packaged as a two-service docker-compose stack (`api` + `db`). The schema is owned by `node-pg-migrate` migrations run by the api container's entrypoint before the server starts listening. **Chosen:** this topology.

**Deployment topology.**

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
    start_period: 2s          # Postgres-alpine on a cached image is ready in a few seconds
  # no host port needs publishing; the api reaches db over the compose network

service: api
  build: .                        # Dockerfile in the repo root, node:20-alpine base
  restart: on-failure             # a boot-time non-zero exit is retried, not left exited
  environment:
    DATABASE_URL: postgres://linkshortener:${POSTGRES_PASSWORD}@db:5432/linkshortener
    PORT: 8080
  ports:
    - "8080:8080"                 # host:container, so the evaluator reaches http://localhost:8080
  depends_on:
    db:
      condition: service_healthy  # api starts only after db passes pg_isready
  healthcheck:
    test: ["CMD-SHELL", "wget -q -O- http://localhost:8080/healthz || exit 1"]
    interval: 2s
    timeout: 2s
    retries: 20
    start_period: 3s              # migrations + first listen; failing probes here don't count
```

- **Service names:** `api` and `db`. **Ports:** the api publishes container `8080` to host `8080`; `db` publishes nothing. **Healthcheck:** `db` uses `pg_isready`; `api` GETs `/healthz`. **Env vars:** `DATABASE_URL` and `PORT` on `api`; the standard `POSTGRES_*` trio on `db`. **Migration mechanism:** the api entrypoint runs `node-pg-migrate up` against `DATABASE_URL`, then execs the server.
- The `api` image is built from a repo-root `Dockerfile` on a `node:20-alpine` base, installing dependencies and compiling TypeScript to `dist/`. The container entrypoint is `node-pg-migrate up -m migrations && node dist/server.js`.
- `depends_on: db: condition: service_healthy` orders api boot after the database is accepting connections. The entrypoint additionally retries its first connection a bounded number of times (see the boot procedure) so a database still warming up does not crash the api on the first attempt.
- Db that never becomes healthy. If the db exhausts its healthcheck retries and never reports healthy, `depends_on: service_healthy` holds the api back and `docker compose up` surfaces the db as `unhealthy` (a visible infrastructure failure), rather than a silent deadlock: the failure is observable at the compose layer, and it is a broken-datastore condition, not a shortener defect. The db retry count (5 x 2s plus a 2s start_period) is sized so a working Postgres-alpine always passes well inside that window; a db that cannot pass `pg_isready` in ~12s is genuinely failing to start.
- 60-second budget. The PRD metric is time-to-first-200 on `/healthz` from `docker compose up`, which is db warm-up plus api boot plus one successful probe, not the healthcheck's unhealthy ceiling (retries times interval is the time before Docker gives up, a different quantity). On a cached image Postgres-alpine passes `pg_isready` within a few seconds, and migrations against an empty schema plus first-listen are sub-second, so the typical time-to-first-200 is well under 10 seconds. The worst-case bound is also inside 60s: db release is capped at `start_period 2s + retries 5 x interval 2s = 12s`; the api's own boot connection-retry to the db is capped at 10 attempts x 1s = 10s; add a few seconds for migrations and first-listen and the sum is roughly 25 seconds even on a slow host, with the api's 20-probe healthcheck window (40s) as headroom, not as the expected path. If the api ever exits non-zero at boot (its named failure mode), `restart: on-failure` brings the container back so a transient boot race self-heals within the budget rather than leaving `/healthz` permanently down. Image-fetch time from a cold `docker pull` is outside the compose health budget.

**Credentials and exposure.** The datastore password is not a committed literal: both services interpolate `POSTGRES_PASSWORD` from the environment (`${POSTGRES_PASSWORD:?required}`), and env-compose supplies a per-stack value at stand-up time, so the repo carries no guessable secret. The `db` service publishes no host port, so the datastore is reachable only over the compose network. The api and the migration step never log the `DATABASE_URL` or the password, on any path including boot and connection errors; the structured-error hook already keeps SQL and stack traces out of response bodies, and the same rule covers the connection string in logs.

**Recommendation:** build (the whole stack is locally buildable; there is no managed-service dependency).

```faff-contract:architecture-proposal
{ "chosen_architecture": "Stateless TypeScript/Node 20 HTTP API (Fastify) in front of a Postgres 16 datastore, packaged as a two-service docker-compose stack (api + db); schema owned by node-pg-migrate migrations run at api boot.",
  "rationale": "The brief pins Node/Postgres/compose and there is no mined infra profile; a stateless api over Postgres is the smallest production-shaped shape that proves restart-survival, and running migrations at boot keeps the packaged stack to two services with no orchestration glue.",
  "adr_candidates": [
    { "title": "Random base62 code with a unique constraint and bounded retry", "decision": "Mint a 7-char base62 code from a CSPRNG, enforce uniqueness with a Postgres UNIQUE constraint, and retry a bounded number of times on collision", "rationale": "Avoids leaking issuance volume (sequential ids) and avoids deduplicating identical URLs (hashing), which the acceptance criteria forbid" },
    { "title": "Run schema migrations at api boot via node-pg-migrate", "decision": "The api entrypoint runs node-pg-migrate up against DATABASE_URL before the server starts listening", "rationale": "Keeps the compose topology to two services, guarantees the table exists before the first request, and is idempotent across restarts" },
    { "title": "Stateless api over Postgres for restart-survival", "decision": "Hold no minted state in the api process; the code-to-URL mapping lives only in Postgres", "rationale": "A code minted before an api restart still resolves because the datastore, not the process, is the source of truth" }
  ],
  "assumptions": [ "No mined infra profile exists (faff profile show reports none); the architecture is fitted from the brief's stated Node/Postgres/compose preference.", "Single api replica in v1, so boot-time migrations need no cross-replica coordination beyond node-pg-migrate's own advisory lock.", "Traffic is single-region and low-volume for the MVP increment." ],
  "recommendation": "build" }
```

## ADR promotion intent

- **Random base62 code with a unique constraint and bounded retry** (from the WHAT and HOW code-minting decision). One deployable, uniqueness enforced in the database, collisions retried.
- **Run schema migrations at api boot via node-pg-migrate** (from the Architecture proposal). The migration mechanism the compose topology depends on.
- **Stateless api over Postgres for restart-survival** (from the WHY principles). The property acceptance criterion 5 verifies.

## 5. HOW — behaviour

**Schema migration.** One migration creates the `links` table:

```
CREATE TABLE links (
  id          BIGSERIAL PRIMARY KEY,
  code        CHAR(7) NOT NULL UNIQUE,
  url         TEXT NOT NULL,
  ttl_seconds INTEGER,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

The `UNIQUE` constraint on `code` is the collision guard the mint path relies on. `node-pg-migrate` tracks applied migrations in its own `pgmigrations` table and takes a Postgres advisory lock while running, so re-running `up` on an already-migrated database is a safe no-op, not a re-application. This is what makes `restart: on-failure` safe: a restarted api re-runs `up`, sees the migration is already recorded, and starts serving; there is no double-migration, partial-schema, or fail-open window, and the single-writer Postgres never sees two concurrent migration runs.

**Boot procedure.** Summary: prove the database is reachable, apply migrations, then serve.

```
PROCEDURE boot():
  1. Read DATABASE_URL and PORT from the environment.
     IF DATABASE_URL is unset -> log a structured fatal and exit non-zero.
  2. Run `node-pg-migrate up`. It reads DATABASE_URL from the environment; never pass
     the connection string as a `--connection-string`/`-d` CLI argument, so it never
     appears in a process listing (`ps`) or shell history. Do not print the connection
     string or password to the log on success or on error.
     a. On a transient connection error (database still warming up), retry with
        backoff up to a bounded number of attempts (guideline: 10 attempts,
        1s apart), then exit non-zero if still failing.
     b. node-pg-migrate takes an advisory lock, so concurrent boots serialise.
  3. Create the pg Pool against DATABASE_URL.
  4. Register routes and the structured-error hook, then listen on PORT and 0.0.0.0.
```

**Mint procedure (`POST /shorten`).** Summary: validate the URL, generate a code, insert it, and retry on the rare collision.

```
PROCEDURE shorten(body):
  1. IF body is not valid JSON -> 400 { error.code: "invalid_json" }.
  2. IF body.url is missing or not a string -> 400 { error.code: "url_required" }.
     IF body.url is longer than 2048 characters -> 400 { error.code: "url_too_long" }.
  3. IF body.url contains any character outside printable ASCII (any code point
        below U+0020 or above U+007E) -> 400 { error.code: "url_not_absolute_http" }.
        # rejects CR/LF and other controls (header-injection guard) and non-ASCII
        # bytes (so the stored bytes round-trip a latin-1 header unchanged)
     Parse body.url as a URL.
     IF it does not parse as absolute, OR its scheme is not http/https
        -> 400 { error.code: "url_not_absolute_http" }.
     # The RAW body.url bytes are what get stored, so validation and the later
     # Location output operate on one representation; the printable-ASCII
     # restriction above is what makes the byte-for-byte store safe to echo.
  4. IF body.ttl_seconds is present AND (not an integer OR <= 0)
        -> 400 { error.code: "ttl_invalid" }.
  5. attempts := 0
     LOOP:
       code := generate_code()                  # 7 base62 chars from a CSPRNG
       TRY INSERT (code, url, ttl_seconds) INTO links
         ON SUCCESS -> 201 { "code": code }
       CATCH unique_violation on code:
         attempts += 1
         IF attempts >= 5 -> 500 { error.code: "internal" }   # astronomically unlikely
         CONTINUE LOOP
       CATCH any other database error -> 500 { error.code: "internal" }.
```

```
PROCEDURE generate_code() -> String(7):
  # base62 alphabet: "0-9A-Za-z", 62 symbols.
  # Draw cryptographically random bytes and rejection-sample each into [0,62)
  # so the distribution over the alphabet is uniform (no modulo bias).
  RETURN 7 uniformly-random symbols from the base62 alphabet, CSPRNG-sourced.
```

The generated code is never derived from the URL or from a sequence, so repeated URLs get independent codes and issuance volume is not leaked.

**Resolve procedure (`GET /{code}`).** Summary: look the code up and redirect, or 404.

```
PROCEDURE resolve(code):
  1. IF code does not match ^[0-9A-Za-z]{7}$ -> 400 { error.code: "code_malformed" }.
  2. row := SELECT url FROM links WHERE code = $1     # parameterized
     IF no row -> 404 { error.code: "not_found" }.
  3. Respond 302 with header Location = row.url (byte-for-byte), empty body.
     # ttl_seconds is NOT consulted in this increment; expiry is a later project.
```

**Edge cases and error handling.**

- Non-JSON or empty `POST /shorten` body: 400 `invalid_json`, never a 500.
- `url` that parses but is scheme `javascript:`, `data:`, `file:`, or is relative: 400 `url_not_absolute_http`. Only `http`/`https` absolute URLs are accepted, which keeps stored redirect targets to fetchable web schemes.
- `url` whose raw bytes contain a control character (a literal CR, LF, tab, or other C0 control, for example `https://example.com/\r\nSet-Cookie: x`) or any non-ASCII byte: 400 `url_not_absolute_http`, rejected before it can reach storage. This is both the response-splitting guard (no stored URL can contain CR or LF) and the byte-for-byte guard (a printable-ASCII stored URL round-trips a latin-1 `Location` header unchanged). A client that needs non-ASCII characters percent-encodes them, which is printable ASCII and accepted.
- `ttl_seconds` of `0`, negative, a float, or a string: 400 `ttl_invalid`.
- `GET /{code}` where the segment is not 7 base62 chars: 400 `code_malformed`. A well-formed 7-char code with no row: 404 `not_found`.
- Database unavailable mid-request: 500 `internal` with the structured error shape; the error hook never leaks a stack trace or SQL text into the body.
- All queries are parameterized; user input is never concatenated into SQL.

**Failure modes.**

- **The failure:** boot-time migration races the database and the api exits before Postgres is ready, so the stack never reaches a healthy `/healthz`. **How you would know:** `docker compose up` shows the api restarting and `/healthz` never returns 200 within 60s; the api log shows connection-refused on the migration step. **What it means:** proceed; the `depends_on: service_healthy` gate, the bounded connection retry in the boot procedure, and `restart: on-failure` on the api together are the mitigation. The gate orders boot, the retry rides out a briefly-slow db, and the restart recovers a container that did exit, so the failure self-heals within the 60s budget rather than leaving `/healthz` down.
- **The failure:** the api caches the code-to-URL mapping in process memory as an optimisation, so a code minted before a restart resolves from cache and the test passes for the wrong reason (or fails after the cache is cold). **How you would know:** acceptance criterion 5 (restart-survival) passes only when the cache happens to be warm, and flakes after a cold restart. **What it means:** abandon any in-process authoritative cache; the datastore is the only source of truth (a design principle), and the resolve path always reads Postgres.

**Anti-pattern:** deriving the code by hashing the URL. Why: identical URLs would collide to one code, which fails the uniqueness acceptance criterion; codes must be random.

**Anti-pattern:** returning a bare string or HTML error body. Why: every error must be the structured JSON shape so the evaluator and callers can parse `error.code`.

**Anti-pattern:** writing the stored URL into the `Location` header without having rejected control characters at mint. Why: a stored CR or LF would let a minted code split or inject response headers; the mint-time control-character rejection is what makes the byte-for-byte echo safe.

## 6. Scenarios — born-verifiable main objectives

> 5 holdout scenario(s) withheld from this view — evaluated code-blind against the running feature; full spec on the tracker.

Each item below is a real HTTP exchange against the running compose stack: a Given/When/Then block, or an assertion line for a constraint. A minority are marked `holdout` for the code-blind evaluator (never more than half); the rest are visible to the builder. The six core acceptance exchanges are mint 201, resolve 302, unknown 404, two-different-codes, restart 302, and healthz-within-60s; the remainder exercise the in-scope validation paths.

Index of the exchanges in this section, each with the concrete oracle that decides it:

| # | Exchange | Oracle | Holdout |
|---|---|---|---|
| 1 | mint valid URL | 201, body.code matches `^[0-9A-Za-z]{7}$` | no |
| 2 | resolve known code (ASCII URL) | 302, `Location` == the ASCII URL byte-for-byte | no |
| 3 | resolve known code (percent-encoded ASCII URL) | 302, `Location` == the percent-encoded URL byte-for-byte | no |
| 4 | resolve unknown code | 404, `error.code "not_found"` | yes |
| 5 | same URL twice | two different `code` values | yes |
| 6 | resolve after api restart | 302, `Location` == original URL | no |
| 7 | malformed code segment | 400, `error.code "code_malformed"` | no |
| 8 | non-http(s) scheme | 400, `error.code "url_not_absolute_http"` | yes |
| 9 | raw CRLF in URL | 400, `error.code "url_not_absolute_http"` | yes |
| 10 | ttl accepted | 201, code minted (ttl stored, not enforced) | no |
| 11 | ttl_seconds not a positive integer | 400, `error.code "ttl_invalid"` | no |
| 12 | url 2049 chars (one over limit) | 400, `error.code "url_too_long"` | yes |
| 13 | url with a raw non-ASCII byte | 400, `error.code "url_not_absolute_http"` | no |
| 14 | healthz after compose up | 200 within 60s | no |

There is no non-ASCII resolve exchange, because a raw non-ASCII URL is rejected at mint (row 13); the byte-for-byte guarantee is therefore exercised only on ASCII and percent-encoded URLs (rows 2 and 3), which is exactly the class the service accepts.

```
Given the compose stack is up
When the client sends POST /shorten with body { "url": "https://example.com/a/b?c=d" }
Then the response status is 201
And the response body field code matches ^[0-9A-Za-z]{7}$
```

```
Given a code C returned by POST /shorten for URL U
When the client sends GET /{C} without following redirects
Then the response status is 302
And the Location header equals U byte-for-byte
```

```
Given a code C minted before the api container is restarted
When the api container is restarted and the client sends GET /{C}
Then the response status is 302
And the Location header equals the original URL
```

```
Given a code C minted for the percent-encoded url "https://example.com/p?q=a%20b&x=%C3%A9"
When the client sends GET /{C} without following redirects
Then the response status is 302
And the Location header equals "https://example.com/p?q=a%20b&x=%C3%A9" byte-for-byte
```

```
Given a path segment that is not 7 base62 characters (for example "abc")
When the client sends GET /abc
Then the response status is 400
And the body is the structured error shape with error.code "code_malformed"
```

```
Given a request body { "url": "https://example.com", "ttl_seconds": 60 }
When the client sends POST /shorten
Then the response status is 201
And the response body field code matches ^[0-9A-Za-z]{7}$
```

```
Given the stack started with docker compose up
When the client polls GET /healthz
Then it returns status 200 within 60 seconds
```

- A `POST /shorten` whose url is 2048 characters or fewer (and otherwise valid) returns 201; a url of 2049 or more returns 400 `url_too_long` (the boundary is at 2048).
- A `POST /shorten` whose url contains a raw non-ASCII byte (for example an unescaped `é`) returns 400 `url_not_absolute_http`; the byte-for-byte guarantee therefore applies only to the printable-ASCII URLs the service stores, which is why the byte-for-byte scenarios use ASCII and percent-encoded URLs.

```
Given a request body { "url": "https://example.com", "ttl_seconds": 0 }
When the client sends POST /shorten
Then the response status is 400
And the body is the structured error shape with error.code "ttl_invalid"
```

- The same 400 `ttl_invalid` result holds for every non-positive-integer `ttl_seconds` shape: a negative number, a float, or a string.

## 7. Design decision rationale

**Which language and runtime?** Options: TypeScript on Node 20 (the brief's first suggestion, strong HTTP/JSON ecosystem) versus Go 1.22 (single static binary). **Chosen:** TypeScript on Node 20+ — it matches the brief's stated preference and the Fastify/pg ecosystem is the shortest path to a production-shaped service here.

**How are codes generated?** Options: random base62 with a unique constraint and retry; sequential id encoded to base62 (leaks volume, gives guessable neighbours); hash of the URL (deduplicates, which is forbidden). **Chosen:** random base62 from a CSPRNG with a database `UNIQUE` constraint and bounded retry on collision. At 62^7 (about 3.5 trillion) the collision probability is negligible, and the constraint plus retry makes a collision correct rather than catastrophic.

**How is the schema created and where do migrations run?** Options: `node-pg-migrate` run at api boot (two-service compose, no glue); a separate one-shot `migrate` compose service (extra service, extra ordering); an ORM's auto-sync (hidden schema, not production-shaped). **Chosen:** `node-pg-migrate` run by the api entrypoint before the server listens. It keeps the topology to `api` + `db`, guarantees the table exists before the first request, and is idempotent across restarts.

**How is liveness defined?** Options: a process-only `/healthz`; a `/healthz` that also pings the database. **Chosen:** process-only liveness. Compose orders api boot after the database is healthy already, and a liveness probe that fails on a transient database blip would restart a process that is fine. Database readiness is a separate concern out of scope here.

**What image tags?** **Chosen:** `postgres:16-alpine` for the datastore and a `node:20-alpine` base for the api build. Pinned major tags give a current, small, reproducible-enough base for the MVP.

**What is the structured error shape?** **Chosen:** `{ "error": { "code": <machine>, "message": <human> } }` for every non-success response, with a fixed set of `error.code` values, so callers branch on a stable machine code.

**How is the stored URL kept safe to echo into the `Location` header byte-for-byte?** Options: normalise/re-serialize the parsed URL before storing (changes bytes, so acceptance criterion 2's byte-for-byte equality with the original URL would break); or store the raw bytes but constrain what may be stored. **Chosen:** store the raw bytes and reject at mint any URL containing a character outside printable ASCII (below U+0020 or above U+007E). This preserves byte-for-byte equality for every conformant (percent-encoded, ASCII) URL, guarantees no stored URL can carry the CR or LF a response-splitting attack needs, and guarantees the stored bytes round-trip an ASCII/latin-1 `Location` header without encoding drift. The byte-for-byte guarantee is therefore exact for the printable-ASCII URLs the service accepts, which includes every URL in the acceptance criteria; a non-ASCII raw URL is rejected rather than stored and mangled.

## 8. Open questions and assumptions

**Open questions.** None. Every decision in this increment is closed with a `**Chosen:**` marker.

**Assumptions.**

- **Assumes:** no mined infra profile exists (`faff profile show` reports none), so the architecture is fitted from `BRIEF.md`'s stated Node/Postgres/compose preference. Validation: run `faff profile show --json`; a non-empty profile would let the build agent reconcile against it before starting.
- **Assumes:** a single api replica in v1, so boot-time migrations need no coordination beyond `node-pg-migrate`'s advisory lock. Validation: confirm the compose file declares one `api` service with no `deploy.replicas > 1`.
- **Assumes:** the evaluator reaches the api at `http://localhost:8080` via the published host port. Validation: confirm `ports: ["8080:8080"]` on the `api` service in the generated compose file.

## 9. DONE — definition of done

Items are one of two kinds. Born-verifiable acceptance criteria are each backed by an HTTP exchange in Scenarios that the code-blind evaluator runs against the running service. Build-time requirements, marked "(build-time)", are implementation invariants or internal state this increment does not surface over HTTP; they are checked at build by code review, or by the later TTL project that reads the stored state back, not by an HTTP exchange here. This split is deliberate: a build-time item having no HTTP oracle this increment is by design, not a verification gap.

### From WHY
- [ ] A code minted before an api container restart still resolves (302) after the restart, proving Postgres, not process memory, holds the mapping.
- [ ] The same URL shortened twice yields two different codes (no deduplication).

### From WHAT (types and interfaces)
- [ ] The `links` table matches the defined schema (code CHAR(7) UNIQUE NOT NULL, url TEXT NOT NULL, nullable ttl_seconds, created_at default now(); no expires_at column).
- [ ] `ttl_seconds` is accepted on the request (born-verifiable: scenario 9 returns 201).
- [ ] `ttl_seconds` is stored verbatim when present and not consulted on read this increment (build-time: no HTTP oracle here by design, since enforcing or exposing expiry is exactly the deferred TTL project; the later project's expiry scenario reads the stored value back, which is where both storage and non-enforcement-until-then are proven).
- [ ] `POST /shorten` returns 201 with body `{ "code": <7 base62 chars> }` for a valid absolute http(s) URL.
- [ ] Every non-success response uses the structured error shape `{ "error": { "code", "message" } }` (born-verifiable for the 400 and 404 paths via the malformed, non-http, CRLF, and unknown-code scenarios; the 500 `internal` path is build-time, since it cannot be provoked deterministically over HTTP without faulting the datastore, and is checked by code review of the error hook).
- [ ] `DATABASE_URL` and `PORT` are read from the environment; the process exits non-zero when `DATABASE_URL` is unset (build-time: a boot-time contract with no HTTP oracle, since the compose file always sets `DATABASE_URL`; checked by code review).

### From HOW (behaviour)
- [ ] A schema migration creates the `links` table and runs before the server accepts requests.
- [ ] `GET /{code}` returns 302 with `Location` equal to the stored URL byte-for-byte for a known code.
- [ ] `GET /{code}` returns 404 with `error.code "not_found"` for a well-formed but never-issued code.
- [ ] Minted codes match `^[0-9A-Za-z]{7}$`, are unique across mints (two mints of one URL differ), and a collision is retried rather than surfaced. (Implementation requirement, checked at build not by an HTTP exchange: the code source is a CSPRNG.)
- [ ] `GET /healthz` returns 200 `{ "status": "ok" }`.

### From HOW (edge cases)
- [ ] A non-absolute or non-http(s) URL is rejected with 400 `url_not_absolute_http`.
- [ ] A url longer than 2048 characters is rejected with 400 `url_too_long`, bounding the stored-value size.
- [ ] A url whose raw bytes contain an ASCII control character (CR/LF) is rejected with 400 `url_not_absolute_http`, so no stored URL can inject or split the `Location` header.
- [ ] `ttl_seconds` present but not a positive integer is rejected with 400 `ttl_invalid`.
- [ ] A malformed code path segment is 400 `code_malformed`; a well-formed unknown code is 404 `not_found`.
- [ ] Error bodies never leak stack traces or SQL text (born-verifiable: send a malformed request and inspect the 400/500 body).
- [ ] All SQL uses parameterized queries (build-time: a code-review invariant, not decidable from outside without a fuzz campaign).
- [ ] The datastore password is interpolated from the environment (no committed literal), and the `DATABASE_URL`/password is never written to logs (build-time: checked in the compose file and by code review).

### From the compose topology
- [ ] `docker compose up` brings `api` + `db` healthy and `GET /healthz` returns 200 within 60 seconds.
- [ ] The generated compose file names services `api` and `db`, publishes api port 8080, wires `DATABASE_URL` to the `db` service, and health-checks `/healthz`.

**Integration smoke test.**

```
PROCEDURE smoke():
  1. docker compose up -d
  2. Poll GET /healthz until 200 (bounded to 60s).
  3. code := POST /shorten { "url": "https://example.com/x" } -> expect 201, capture code.
  4. GET /{code} (no redirect follow) -> expect 302, Location == "https://example.com/x".
  5. docker compose restart api; re-poll /healthz to 200.
  6. GET /{code} -> expect 302 again (persistence proof).
```

## Methodology critique

Right-sized? The unit here is one roadmap project, not four loose epics. The roadmap (`.faff/intake/2026-08-31-link-shortener-roadmap.md`) already groups the four first-slice epics (Postgres store and migration, `POST /shorten` mint, `GET /{code}` redirect, docker-compose packaging) under a single named project, "Mint-and-redirect service on Postgres, compose-packaged (MVP, first)", and sequences the other two projects (time-to-live expiry, acceptance suite) after it with explicit blocked-by edges. So the always-ships-together grouping is established by the committed plan, not asserted here: the four epics share one deployable and one definition of done (the six born-verifiable exchanges), and none of them ships a usable, verifiable service alone. The internal build order matches the roadmap's leaf ordering: migration and store, then mint, then resolve, then compose packaging.

Workstream fit? The increment is outcome-named (a runnable, verifiable shortener) and cohesive; nothing here belongs to a different outcome.

Deps surfaced? The two later roadmap projects (time-to-live enforcement, acceptance suite) are named in Out of scope and the Increment boundary with explicit extension points, and both carry blocked-by edges on this project in the roadmap. `ttl_seconds` is kept in the API contract now so the TTL project is additive rather than a breaking change. The env/holdout dependency (the compose stack must be stood up and health-checked to verify the scenarios) is surfaced in the architecture proposal block and the assumptions. No implicit dependency is left unstated.

Risk profile? The two de-risking targets are real persistence and compose packaging, and both are addressed head-on: restart-survival is a named scenario and a design principle, and the boot-order race is called out as a failure mode with its mitigation and a stated 60s budget. There is no novel external integration that would warrant a separate spike.

confidence: high
spec-review: accept (judge, L4-final)
build-tier: complex

```faff-contract:spec-readiness
{ "confidence": "high",
  "decisions": [
    { "marker": "chosen" },
    { "marker": "chosen" },
    { "marker": "chosen" },
    { "marker": "chosen" },
    { "marker": "chosen" },
    { "marker": "chosen" },
    { "marker": "chosen" },
    { "marker": "chosen" },
    { "marker": "chosen" },
    { "marker": "assumes" },
    { "marker": "assumes" },
    { "marker": "assumes" }
  ] }
```
