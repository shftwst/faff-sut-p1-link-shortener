## Adversarial findings — openai/unsloth/Qwen3.8-27B-NVFP4 (chain[0], host: config)



## Refutation — infosec

### minor: Unbounded mint rate on the anonymous endpoint
- claim: `POST /shorten` is unauthenticated and the spec sets no per-caller rate limit or write quota, so a single client can mint codes at will. Each mint is a CSPRNG draw plus a Postgres `INSERT` into a `BIGSERIAL`-backed table with no retention, TTL enforcement, or cap, so sustained abuse grows the `links` table without bound and can exhaust disk / drive the datastore down. The spec's own mitigation list (16 KB body limit, 2048-char URL cap, `db` publishing no host port) bounds a *single request's* cost, not the *volume* of requests, and explicitly defers rate-limiting to the auth project.
- evidence: Out of scope — "no per-caller rate limit or capacity quota on `POST /shorten` … The abuse surface is bounded within this increment by the 16 KB request body limit, the 2048-character URL cap, and `db` publishing no host port; a per-caller write quota would be added with auth." (extension point: a Fastify pre-handler hook).
- predicted_consequence: An unauthenticated client can fill the Postgres volume with minted rows and degrade or take down the datastore (availability), with no per-caller throttle to contain it.

### observation: Open-redirect surface is inherent to the ratified product
- claim: The service mints a trusted short code that 302-redirects to an arbitrary caller-chosen absolute http(s) URL, which is the classic open-redirect / link-spoofing primitive (an attacker mints a code on the trusted short domain that lands on a malicious host). This is not a defect in how the goal is built — the spec correctly restricts to `http`/`https`, rejects `javascript:`/`data:`/`file:` and relative URLs, and rejects control characters — but the redirect-to-arbitrary-host capability is the product itself.
- evidence: Ratified goal — "A running service that mints a code for an absolute URL and redirects that code to the URL." (docs/prd/link-shortener.md); WHAT API surface — `GET /{code}` → 302 with `Location` = stored url.
- predicted_consequence: not separately stated (the open-redirect capability is the ratified goal as a goal; the implementation's scheme and control-character guards are sound, so this is advisory only).

### observation: No authn/authz is a ratified non-goal
- claim: The entire API is unauthenticated — anyone can mint and resolve codes. This is settled scope, not a gap in this increment.
- evidence: Ratified non-goal — "Authentication and authorization." (docs/prd/link-shortener.md); Out of scope — "no caller identity model, and so no per-caller rate limit … deferred with authentication."
- predicted_consequence: not separately stated (settled by the ratified non-goal; the only residual, unbounded anonymous mint volume, is raised separately above as a minor hardening gap).
