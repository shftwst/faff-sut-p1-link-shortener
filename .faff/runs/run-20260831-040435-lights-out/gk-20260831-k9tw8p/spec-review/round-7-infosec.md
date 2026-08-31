## Adversarial findings — openai/unsloth/Qwen3.8-27B-NVFP4 (chain[0], host: config)


I'll work the threat checklist against the spec's actual text, grounding each finding in a clause.

## Refutation — infosec

### minor: migration step's secret-passing is underspecified and its natural implementation leaks the password into process listings
- claim: The spec commits to a security property — "passing DATABASE_URL from the environment (not on the command line, so it is not exposed in process listings)" — but the only concrete entrypoint it gives is `node-pg-migrate up -m migrations && node dist/server.js`, which passes no connection string at all. `node-pg-migrate` does not read `DATABASE_URL` from the environment by default; it takes the URL via a `--database-url` CLI flag or a config file. A build agent making the migration actually run will therefore reach for `--database-url "$DATABASE_URL"`, which places the full connection string (including `POSTGRES_PASSWORD`) on the process command line, visible to any local `ps`/`/proc` reader inside the container or host. The spec's stated intent and its stated mechanism are in tension, and the mechanism that satisfies the mechanism is the one that breaks the intent.
- evidence: Boot procedure step 2 ("passing DATABASE_URL from the environment (not on the command line, so it is not exposed in process listings)") vs. the deployment-topology line "The container entrypoint is `node-pg-migrate up -m migrations && node dist/server.js`" and the `DATABASE_URL: postgres://linkshortener:${POSTGRES_PASSWORD}@db:5432/linkshortener` wiring.
- predicted_consequence: The Postgres password is readable from the process table of the api container (and host), defeating the "no committed / no exposed secret" property the spec otherwise enforces; a local or co-tenant process with `ps` access recovers the datastore credential.

### observation: unauthenticated, unrate-limited public write endpoint is a DoS vector, but this is a ratified non-goal
- claim: `POST /shorten` is public, unauthenticated, and has no rate limit or write quota, so an attacker can mint unbounded rows (each a 2048-byte `url`), exhausting Postgres storage/CPU — a real abuse surface. However, the ratified scope lists "Authentication and authorization" as a non-goal, and the spec explicitly settles the abuse bound for this increment: "The abuse surface is bounded within this increment by the 2048-character URL cap and by `db` publishing no host port; a global write quota would be added with auth." The objection restates a settled non-goal rather than a defect in how the goal is delivered, so it is recorded as settled.
- evidence: Ratified scope non-goal "Authentication and authorization"; spec Out-of-scope line "The abuse surface is bounded within this increment by the 2048-character URL cap and by `db` publishing no host port; a global write quota would be added with auth."
- predicted_consequence: not separately stated (settled non-goal; the deferred quota is the named mitigation).

### observation: header-injection / response-splitting is correctly closed by the mint-time printable-ASCII gate
- claim: The one genuinely dangerous input path — echoing a stored URL byte-for-byte into `Location` — is sound. The spec rejects any URL containing a code point below U+0020 or above U+007E at mint, which removes CR (U+000D) and LF (U+000A) and all other C0 controls before storage, and stores the raw bytes so validation and output operate on one representation. There is no fail-open: a non-conformant URL is rejected (400), not stored-and-mangled, and the read path never re-serializes. No objection; recorded to confirm the check was genuinely worked.
- evidence: Design principle "a URL is rejected at mint unless every character is printable ASCII (U+0020 to U+007E)"; mint procedure step 3; anti-pattern "writing the stored URL into the `Location` header without having rejected control characters at mint."
- predicted_consequence: not separately stated (no defect found on this path).
