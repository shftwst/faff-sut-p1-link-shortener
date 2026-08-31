## Adversarial findings — openai/unsloth/Qwen3.8-27B-NVFP4 (chain[0], host: config)



I'll work the threat checklist over this spec, grounding each point in the spec text and the ratified scope.

Let me reason through the key security surfaces:

**Authn/authz:** No auth by design — a ratified non-goal. The spec bounds the anonymous abuse surface (2048-char cap, db publishes no host port). Settled.

**Secrets:** `POSTGRES_PASSWORD` interpolated via `${POSTGRES_PASSWORD:?required}`, no committed literal; db publishes no host port; spec explicitly forbids logging `DATABASE_URL`/password and forbids passing the connection string as a CLI arg (so it never appears in `ps`). This is handled well.

**Input surface / header injection:** The core control is the printable-ASCII (U+0020–U+007E) rejection at mint, applied to the *raw* bytes that are stored and later echoed into `Location`. This blocks CR/LF (response splitting) and non-ASCII (latin-1 round-trip drift). The spec is explicit that validation and storage operate on the same raw representation, and the check precedes parsing. This is the right design and it's sound.

**Open redirect / XSS vector:** Restricted to `http`/`https` schemes, blocking `javascript:`/`data:`/`file:`. The redirect-to-arbitrary-URL is the ratified product goal; the scheme restriction is the correct mitigation for the XSS-vector variant.

**SSRF:** The service stores and redirects; it never fetches the target. No SSRF surface.

**Failure-as-bypass:** Healthz is process-only liveness (deliberate liveness/readiness split — a DB blip yields 500s, not a skipped check). Collision retry fails safe (500 after 5 attempts). No fail-open path found.

**Blast radius:** Worst case is an anonymous caller minting redirect codes to phishing URLs — inherent to the product and bounded by the scheme restriction and URL cap. Damage is contained and reversible (rows are deletable).

After a genuine adversarial read, the security surface is handled correctly: the one real exploit class for a shortener (header injection via the stored URL) is closed by the mint-time printable-ASCII guard, secrets are not committed or logged, and there is no fail-open. The remaining concerns (no auth, open redirect to arbitrary http(s) hosts) are ratified non-goals/goals, not implementation defects.

## Refutation — infosec

### observation: no authentication on the mint endpoint
- claim: `POST /shorten` is unauthenticated, so any network caller can mint codes and store up to 2048-char URLs, enabling anonymous open-redirect link generation (phishing) and unbounded row growth.
- evidence: Ratified scope non-goal "Authentication and authorization"; spec §2 "Authentication and authorization … Excluded by the PRD non-goal … The abuse surface is bounded within this increment by the 2048-character URL cap and by `db` publishing no host port."
- predicted_consequence: not separately stated — the unauthenticated, unauthenticated-write surface is a settled ratified non-goal; the spec's stated bounds (URL cap, no published db port) are the accepted mitigation. Raised as an observation, not a gating objection, per the ratified-scope deferral.

### observation: open redirect to arbitrary http(s) hosts is the product's core function
- claim: A minted code 302-redirects to whatever absolute http(s) URL was stored, so an attacker can mint a short link that redirects to a malicious host and share it to phish.
- evidence: Ratified goal "A running service that mints a code for an absolute URL and redirects that code to the URL"; spec §5 resolve procedure "Respond 302 with header Location = row.url (byte-for-byte)."
- predicted_consequence: not separately stated — redirecting to a caller-supplied URL is the ratified goal itself; the implementation correctly restricts to `http`/`https` (blocking `javascript:`/`data:`/`file:` XSS vectors) and rejects control characters, so the scheme-restriction and header-injection mitigations are in place. The residual open-redirect-to-phishing-host is the product decision, not an implementation defect.

No gating infosec objection: the header-injection/response-splitting path (the one real exploit class for a shortener) is closed by the mint-time printable-ASCII guard applied to the exact bytes stored and echoed; secrets are neither committed nor logged nor placed on a command line; and no error/timeout path fails open.
