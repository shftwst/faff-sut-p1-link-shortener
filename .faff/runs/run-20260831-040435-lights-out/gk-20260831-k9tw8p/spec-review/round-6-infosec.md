## Adversarial findings — openai/unsloth/Qwen3.8-27B-NVFP4 (chain[0], host: config)



## Refutation — infosec

### minor: `node-pg-migrate` boot step can echo the password-bearing `DATABASE_URL` to the api log
- claim: The spec's only secret-hygiene guarantee on the migration path is a prose requirement — "the migration step never log the `DATABASE_URL` or the password, on any path including boot and connection errors." But the migration step is a third-party CLI (`node-pg-migrate up`) invoked by the entrypoint, and that tool's own logging is not pinned by the spec. `node-pg-migrate` accepts a `--database-url` flag and, depending on version and how the entrypoint passes the connection string (env vs. flag), can surface the full connection string — including the `POSTGRES_PASSWORD` — in its stdout/stderr, which compose captures into the api container log. The spec never specifies the invocation form (env var vs. `--database-url`), the tool's log level, or a redaction filter, so the "never log" invariant rests entirely on an unverified property of an external binary.
- evidence: Architecture proposal — "The container entrypoint is `node-pg-migrate up -m migrations && node dist/server.js`"; "Credentials and exposure" — "The api and the migration step never log the `DATABASE_URL` or the password, on any path including boot and connection errors"; compose `api.environment.DATABASE_URL: postgres://linkshortener:${POSTGRES_PASSWORD}@db:5432/linkshortener`.
- predicted_consequence: On a boot where the migration step logs its connection target (or a connection error that includes the DSN), the Postgres password is written to the api container log, readable via `docker compose logs api` by anyone with host/container access — a committed-to-log secret that outlives the process.

### observation: Open redirect / phishing surface is inherent to the product and already mitigated to the PRD's floor
- claim: Anyone can mint a code that 302-redirects to an arbitrary attacker-chosen `http(s)` URL, which is the classic open-redirect/phishing primitive. I am raising this only to record that it is settled, not to gate: the spec already applies the standard mitigations the PRD permits — absolute-URL-only, `http`/`https`-scheme-only (rejecting `javascript:`, `data:`, `file:`), and a printable-ASCII cap that blocks CRLF response-splitting and non-ASCII header drift. The remaining abuse (short links to phishing pages) is the product's defined behaviour and is explicitly bounded by the PRD's non-goals (no auth, no rate-limit, no analytics).
- evidence: Ratified scope non-goals — "Authentication and authorization", "Analytics or click counting"; spec §2 Out of scope — "The abuse surface is bounded within this increment by the 2048-character URL cap and by `db` publishing no host port"; §3/§5 — scheme and printable-ASCII validation.
- predicted_consequence: not separately stated (settled by ratified scope; the open-redirect behaviour is the ratified goal "redirects the code back to the URL", and the implementation's scheme/CRLF controls are the accepted mitigation).

### observation: No per-caller rate limit or write quota on `POST /shortener`
- claim: An unauthenticated caller can mint codes unboundedly (only bounded by the 2048-char URL cap and Postgres capacity). This is a DoS/storage-exhaustion vector, but it is the direct consequence of the PRD's ratified non-goals (no auth, no identity model) and the spec explicitly defers any global write quota to the auth increment. Recorded as settled, not gating.
- evidence: Ratified scope non-goals — "Authentication and authorization"; spec §2 — "no per-caller rate limit or capacity quota on `POST /shorten` … a global write quota would be added with auth."
- predicted_consequence: not separately stated (settled by ratified scope; the spec names the extension point — a Fastify pre-handler hook — for when auth lands).
