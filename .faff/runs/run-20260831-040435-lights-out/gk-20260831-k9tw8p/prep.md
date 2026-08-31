# Prep log — gk-20260831-k9tw8p (autonomous, L4, git-only)

- Issue: gk-20260831-k9tw8p (lead gitkey of project "Mint-and-redirect service on Postgres, compose-packaged (MVP, first)").
- Mode: git-only (tracking.tracker = none). Spec written to `.faff/specs/gk-20260831-k9tw8p.md`.
- Path: Scenario A / autonomous Path 2 (fresh-spec, no existing spec).
- Producer: faffter-dark-nlspec (in-context, single-level nesting).
- Outcome: promoted (fresh high-confidence spec, spec-review accept via judge).

## What it is about

The whole P1 MVP increment of the link-shortener: a production-shaped TypeScript/Node 20 HTTP service (Fastify) over Postgres 16, packaged under docker-compose (api + db), with POST /shorten minting a 7-char base62 code, GET /{code} redirecting 302 byte-for-byte, GET /healthz liveness, a node-pg-migrate schema migration, env-driven config, and structured JSON errors. ttl_seconds is accepted and stored but expiry is not enforced this increment (a later roadmap project).

## Architecture proposal (fired: new runnable surface, no inherited architecture)

- faff-contract:architecture-proposal validated (exit 0). recommendation: build.
- Chosen: stateless Node/Fastify api over Postgres, two-service compose, schema owned by node-pg-migrate run at api boot.
- No mined infra profile (faff profile show reports none); fitted from BRIEF.md's stated Node/Postgres/compose preference.

## Gates

- spec-readiness (marker/provenance): pass (markers_valid, provenance present). confidence: high.
- build-tier: complex (deterministic classification).
- spec-review (faffter-dark-spec-review, L4 adversarial, all four lenses, roadmap + ratified-scope in context): ran 10 rounds. The qwen refuter panel did not converge to unanimous approve (totals 9,7,4,6,6,7,5,4,6,4), oscillating and re-litigating settled positions (TTL query-only change, the auth/rate-limit ratified non-goal) and at times misreading born-verifiable scenarios. Substantive findings were fixed along the way: an infosec response-splitting gap (raw URL echoed into Location) closed by a mint-time printable-ASCII restriction; committed db credentials replaced with env interpolation; a missing restart policy added; expires_at dropped so the TTL project is a WHERE-only change; missing in-scope validation scenarios and a scenario index table added.
- Round 9 tripped the churn detector (infosec re-appeared as an objecting lens). At the round-10 cap with convergence false, blocker-free and infosec-major-free latest round, the L4 would-be-park routed to the spec-review judge.
- Judge (GLM-5.3-flash, distinct from the qwen refuters): verdict accept, upheld [], all four standing objections downweighted with reasons (architectural TTL-major a misreading of the spec's WHERE-only mechanics; restart concern handled; infosec minor a ratified non-goal; QA minor trivial). Contract conformant (exit 0).
- Deterministic accept-bar: no coercion (blocker_free_latest true, infosec_major_free_latest true). L4 authority gate: accept -> promote-final.
- Retained on the spec: confidence: high, spec-review: accept (judge, L4-final), build-tier: complex.

## Methodology critique (faffter-dark-methodology-agile-delivery)

Written into the spec. Right-sized as one roadmap project (the four first-slice epics ship together); outcome-named; deps surfaced; de-risking targets (persistence, compose) addressed head-on. Does not block confidence-high promotion.
