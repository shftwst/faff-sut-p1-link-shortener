# Holdout evidence — code-blind exercise against http://localhost:8080
## Scenario 1 — mint ttl_seconds:1 -> 201 + code regex
  MET  S1 status => 201
  MET  S1 code regex ^[0-9A-Za-z]{7}$ => ok
  (code=0LzdRFI)
## Scenario 2 — resolve immediately -> 302 Location byte-for-byte
  MET  S2 status => 302
  MET  S2 Location => https://example.com/a
## Scenario 3 (HOLDOUT) — after >=2s -> 404 not_found (expired)
  MET  S3 status => 404
  MET  S3 error.code not_found => ok
## Scenario 6 (HOLDOUT) — unknown code -> 404 not_found; byte-identical to expired
  MET  S6 status => 404
  MET  S6 error.code not_found => ok
  MET  S3==S6 byte-identical body (expired indistinguishable from unknown) => {"error":{"code":"not_found","message":"No link exists for that code."}}
## Scenario 4 — mint no ttl, resolve after wait -> 302 (never expires)
  MET  S4 status after wait => 302
  MET  S4 Location => https://example.com/keep
## Scenario 5 — invalid ttl (0, -5, "abc") -> 400 ttl_invalid
  MET  S5 ttl=0 status => 400
  MET  S5 ttl=0 ttl_invalid => ok
  MET  S5 ttl=-5 status => 400
  MET  S5 ttl=-5 ttl_invalid => ok
  MET  S5 ttl="abc" status => 400
  MET  S5 ttl="abc" ttl_invalid => ok
## Scenario 7 — same URL twice -> different codes
  MET  S7 two different codes (diMipo9 != 9NRTc7M) => ok
## Scenario 10 — healthz 200 within 60s
  MET  S10 healthz => 200
SUBTOTAL(before restart) pass=19 fail=0
## Scenario 8 & 9 (HOLDOUT) — restart survival
  (long=G6liXAI ttl=3600, short=MCvegTn ttl=1)
  MET  healthz after restart => 200
  MET  S8 not-lapsed 302 after restart => 302
  MET  S8 Location after restart => https://example.com/long
  MET  S9 lapsed 404 after restart => 404
  MET  S9 not_found after restart => ok

## TOTAL born-verifiable exercise: pass=24 fail=0
