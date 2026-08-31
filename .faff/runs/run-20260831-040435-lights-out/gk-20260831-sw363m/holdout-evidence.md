# Holdout evidence — code-blind exercise against http://127.0.0.1:8080

Env provisioned via the `env` slot (faffter-noon-env-compose): api + db under docker
compose, project `link-shortener-holdout-sw363m`, health-checked (healthz 200). The
evaluator (faffter-noon-evaluate, code-blind) was handed only the spec and the running
endpoint plus the api container name; it never read the repo, source, tests, Dockerfile,
or diff. It exercised the born-verifiable service scenarios over HTTP (Node fetch,
redirect: manual) and controlled the api container via the Docker CLI for the restart.

Per-criterion (all met):
- C1 healthz: GET /healthz => 200, body {"status":"ok"}.
- C2 mint: POST /shorten {"url":"https://example.com/a/b?c=d"} => 201, code b82VGPN, matches ^[0-9A-Za-z]{7}$.
- C3 redirect: GET /b82VGPN (manual) => 302, Location byte-exact = https://example.com/a/b?c=d.
- C4 percent-encoded: minted https://example.com/percent?q=a%20b&x=%C3%A9 (code b3e3SXh); GET => 302, Location byte-exact = the literal encoded string (no re-encode/decode).
- C5 never-issued: GET /AAAAAAA => 404.
- C6 TTL expiry: POST ttl_seconds:1 (code YQv0saZ), wait 2500ms, GET => 404.
- C7 uniqueness: two POSTs for the same URL => 201/201, codes OSTqUD0 != iC1RDTA.
- C8 restart survival: minted https://example.com/durable/x?y=z (code nCJMPjW, ttl omitted); docker stop then start the api container (db untouched); healthz re-polled to 200 (34ms); GET => 302, Location byte-exact = original URL.
- C9 TTL assertion (narrower instance): ttl_seconds:1 (code kuBOgYE), wait 2500ms, GET => 404.

TOTAL born-verifiable exercise: 9/9 met. aggregate=meets-spec, code_blind=true.

Note on the exit-code gate (spec scenario 8 / "npm run test:acceptance exits non-zero
on any failure"): the spec states this cannot be an in-suite assertion; its oracle is a
one-time build-time check. It is therefore out of the code-blind holdout's surface and
was verified at build time instead (clean run exit 0; a deliberately-failing injection
exit 1). It is excluded from the holdout criteria for that reason.
