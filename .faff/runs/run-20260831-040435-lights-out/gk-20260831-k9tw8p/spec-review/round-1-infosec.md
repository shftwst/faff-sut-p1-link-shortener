## Adversarial findings — openai/unsloth/Qwen3.8-27B-NVFP4 (chain[0], host: config)



## Refutation — infosec

### major: Validation is on the parsed URL, but the raw input is stored and echoed into `Location` — response-splitting gap
- claim: The mint path validates `body.url` by *parsing* it ("Parse body.url as a URL. IF it does not parse as absolute, OR its scheme is not http/https → 400"), but the stored type and resolve path both pin the *raw* input as the output: `url: Text # the absolute http(s) URL, stored byte-for-byte as received` and "Respond 302 with header Location = row.url (byte-for-byte)". A WHATWG-style parser accepts strings whose raw form contains C0 control characters (e.g. a literal CRLF in the path) and percent-encodes them in the parsed form — so `{"url": "https://example.com/\r\nX-Injected: 1"}` passes the parse-and-scheme check, is stored raw, and is later written verbatim into the `Location` header of a 302. The check and the output operate on two different representations of the same input; the spec never requires re-serializing from the parsed URL or rejecting control characters in the raw string.
- evidence: §3 Stored type (`url: Text … stored byte-for-byte as received`); §3 API surface `GET /{code}` ("header Location = the stored url, byte-for-byte"); §5 Mint procedure step 3 (parse-based validation only); §5 edge cases ("Only `http`/`https` absolute URLs are accepted" — stated as a property of the parsed scheme, not of the raw bytes).
- predicted_consequence: An unauthenticated caller can mint a code whose 302 response carries attacker-controlled header bytes (HTTP response splitting): the `Location` header is truncated/overwritten and arbitrary headers (e.g. `Set-Cookie` on the shortener origin, cache-poisoning headers if a proxy is ever placed in front) are injected into responses served to whoever follows the link. Even if the chosen HTTP layer happens to throw on CRLF header values today, the spec's byte-for-byte contract makes the service's safety depend on an unpinned framework behavior rather than on its own validation. Fix is in place: store the re-serialized parsed URL (or reject raw strings containing C0 controls / non-printables) so validation and output share one representation.

### observation: Unauthenticated mint/resolve and open-redirect-to-any-https-URL are settled non-goals
- claim: The service exposes `POST /shorten` and `GET /{code}` with no caller identity, so any network peer can mint codes and can mint a redirect to any absolute http(s) URL (including attacker-controlled hosts), which is the classic open-redirect shape.
- evidence: Ratified scope non-goals: "Authentication and authorization." and "Deduplication of identical URLs"; PRD Users: "There is no end-user identity model in v1."
- predicted_consequence: not separately stated — raised only to record that the authn/authz and open-redirect surface is settled by the ratified non-goals; the scheme allowlist (`http`/`https` only, rejecting `javascript:`/`data:`/`file:`/relative) is the spec's mitigation and is implemented in the mint path, so no gating objection.

### observation: Committed credentials in the compose topology are dev-grade, not a defect of this increment
- claim: The deployment topology hardcodes `POSTGRES_PASSWORD: linkshortener` and `DATABASE_URL: postgres://linkshortener:linkshortener@db:5432/linkshortener` in the compose file, and the api healthcheck runs `wget -q -O- http://localhost:8080/healthz` inside the container.
- evidence: §4 Deployment topology (db `environment` block; api `healthcheck` block); §3 Configuration table (env-config is the P1 mechanism).
- predicted_consequence: not separately stated — the credentials are low-entropy, single-tenant, network-internal (db publishes no host port), and env-config from the environment is itself a ratified P1 requirement; flagging only so the build does not promote these literals into a production deployment path.

### observation: `/healthz` is process-only by explicit decision; DB outage degrades to 500s, not fail-open
- claim: Liveness does not gate on the database, so a healthy-looking api can serve 500 `internal` on every mint/resolve while the datastore is down.
- evidence: §3 API surface `GET /healthz` ("It does not gate on the database connection… readiness against the database is out of scope"); §7 "How is liveness defined? … **Chosen:** process-only liveness."
- predicted_consequence: not separately stated — this is a deliberate, documented availability decision (fail-closed on the data path: errors return 500, no check is skipped), recorded as advisory only.
