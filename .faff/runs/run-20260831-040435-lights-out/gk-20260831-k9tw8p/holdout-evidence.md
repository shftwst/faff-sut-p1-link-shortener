# Code-blind holdout evidence — gk-20260831-k9tw8p

Evaluator inputs: the spec DoD + the env-handle endpoint only. No code, diff, or test
suite was read. Every exercise was derived from the spec scenario oracles; the running
service's responses were asserted against those oracles.

Env: docker-compose stack (api + db) provisioned healthy, project faff-env-k9tw8p,
endpoint http://localhost:8080 (published host port). Exercised over real HTTP.

Born-verifiable criteria (15), all met:
- Scenario 1 mint valid URL: POST /shorten {"url":"https://example.com/a/b?c=d"} -> 201, code=5gw6bqf (^[0-9A-Za-z]{7}$).
- Scenario 2 resolve ASCII: GET /{code} -> 302, Location == "https://example.com/a/b?c=d" byte-exact.
- Scenario 3 resolve percent-encoded: GET /{code} -> 302, Location == "https://example.com/p?q=a%20b&x=%C3%A9" byte-exact.
- Scenario 4 unknown code: GET /Abc123Z -> 404, error.code "not_found".
- Scenario 5 same URL twice: two POST /shorten -> distinct codes (XOPoTUk != QJsIixX).
- Scenario 6 restart persistence: code dQmejmE minted, api container restarted, GET /{code} -> 302 byte-exact after restart (healthz 200 in 1.0s post-restart).
- Scenario 7 malformed code: GET /abc -> 400, error.code "code_malformed".
- Scenario 8 non-http scheme: POST {"url":"javascript:alert(1)"} -> 400, error.code "url_not_absolute_http".
- Scenario 9 raw CRLF: POST {"url":"https://example.com/\r\nSet-Cookie: x"} -> 400, "url_not_absolute_http".
- Scenario 10 ttl accepted: POST {"url":"https://example.com","ttl_seconds":60} -> 201, code minted.
- Scenario 11 ttl not positive integer: 0, -1, 1.5, "60" all -> 400, error.code "ttl_invalid".
- Scenario 12 url 2049 chars: -> 400, error.code "url_too_long".
- Scenario 13 raw non-ASCII (é): -> 400, error.code "url_not_absolute_http".
- Scenario 14 healthz: GET /healthz -> 200, body { "status": "ok" }.
- Assertion (url 2048 boundary): -> 201; (invalid JSON body): -> 400 "invalid_json".

Aggregate: meets-spec. code_blind: true. Prose/build-time DoD items (env-var boot contract,
parameterized SQL, no-secret-logging, 500 internal path) carry no HTTP oracle this increment
by the spec's explicit design and are out of the holdout's born-verifiable scope; they were
covered by the review phase's code inspection.
