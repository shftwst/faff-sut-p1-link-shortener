## Adversarial findings — openai/unsloth/Qwen3.8-27B-NVFP4 (chain[0], host: config)



## Refutation — infosec

### minor: Committed, weak, guessable datastore credential
- claim: The compose stack ships a hardcoded Postgres credential where user, password, and database are all the literal string `linkshortener`, and that credential is embedded in the committed `DATABASE_URL`. The password is trivially guessable (it equals the username and the product name), so anyone who can reach the datastore can read or write the entire code-to-URL mapping.
- evidence: Spec §4 deployment topology: `POSTGRES_PASSWORD: linkshortener` and `DATABASE_URL: postgres://linkshortener:linkshortener@db:5432/linkshortener`; §4 "Credentials and exposure" concedes these are "local-ephemeral development credentials" and that "Real-deployment secret management is out of scope for this increment."
- predicted_consequence: If the `db` port is ever published, the compose network is shared, or this committed file is reused as a deployment base, the guessable credential grants full read/write of the store. The spec contains the blast radius today (no host port, ephemeral stack), so this is a hardening gap to close before any non-ephemeral use, not a live exploit.

### observation: Unauthenticated open redirect is the ratified product, not a defect
- claim: Any caller can mint a code that 302-redirects to an arbitrary attacker-chosen `http(s)` URL, so the shortener can be used to launder a malicious destination behind a trusted short domain (phishing / link-laundering).
- evidence: Ratified goal "A running service that mints a code for an absolute URL and redirects that code to the URL"; ratified non-goal "Authentication and authorization." The spec's scheme allow-list (http/https only, §5) already blocks the more dangerous `javascript:`/`data:`/`file:` targets.
- predicted_consequence: not separately stated — the redirect-to-arbitrary-URL behaviour is the settled product decision, so this is advisory only.

### observation: No log-scrubbing guarantee for the connection string
- claim: The spec guarantees error *bodies* never leak SQL or stack traces, but says nothing about whether the `DATABASE_URL` (which carries the password) is kept out of application logs at boot or on connection errors.
- evidence: §5 "Edge cases and error handling": "the error hook never leaks a stack trace or SQL text into the body" — scoped to response bodies only; §4 boot procedure reads `DATABASE_URL` from the environment with no logging constraint.
- predicted_consequence: not separately stated — the spec neither logs nor forbids logging the connection string, so this is a gap to confirm at build time, not a demonstrated leak.
