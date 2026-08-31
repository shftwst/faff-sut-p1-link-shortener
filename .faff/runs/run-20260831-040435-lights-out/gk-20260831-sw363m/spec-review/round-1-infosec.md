## Adversarial findings — openai/unsloth/Qwen3.8-27B-NVFP4 (chain[0], host: config)



## Refutation — infosec

### minor: fixed test credential committed to the repo and echoed into container env
- claim: The wrapper hard-codes a default Postgres credential and exports it into the environment of both containers. `export POSTGRES_PASSWORD="${POSTGRES_PASSWORD:-acceptance-test-pw}"` (spec §4, `acceptance_sh` step 2) bakes the literal `acceptance-test-pw` into `scripts/acceptance.sh` (a committed file) and, via compose interpolation, into the `db` `POSTGRES_PASSWORD` and the `api` `DATABASE_URL` (`postgres://linkshortener:acceptance-test-pw@db:5432/linkshortener`). That is a credential sitting in a committed file and in a container's environment, which is exactly the "secret in a committed file / command line / env" surface the checklist probes.
- evidence: spec §4 `PROCEDURE acceptance_sh()` step 2 and the §6 decision "How is `POSTGRES_PASSWORD` supplied for the ephemeral test stack?" (chosen: default when unset); `docker-compose.yml` `api.environment.DATABASE_URL` and `db.environment.POSTGRES_PASSWORD`.
- predicted_consequence: A real, checkable impact is not separately stated for the local/ephemeral case — the spec's own mitigation (stack torn down with `-v`, no published db port, single-host) holds. The residual is that the committed literal is a reusable credential if the same compose file is ever pointed at a non-ephemeral or shared Postgres, and the plaintext `DATABASE_URL` is a leak vector if the api container ever logs its environment. Fixable in place (generate a per-run random password, or read from a non-committed secret).
- spec_anchor: how-behaviour

### observation: suite drives the host Docker daemon with the operator's privileges
- claim: The suite shells out to `docker compose build/up/restart/down -v` via `execFileSync` (§4 `compose(args...)`), so it exercises the host Docker daemon with whatever privilege the operator holds. A bug or a hostile `ACCEPTANCE_BASE_URL`/compose file could make the suite run destructive daemon commands (e.g. `down -v`) against the wrong project.
- evidence: spec §4 "Container control" and the §6 decision "Who owns the compose lifecycle?" (chosen: the suite's own hooks drive `compose`).
- predicted_consequence: Not separately stated — this is inherent to the ratified goal of proving restart-survival and healthz-within-60s by controlling the container mid-run, and the project name is pinned (`composeProject`) so `down -v` targets one stack. Advisory only: keep the compose project pinned and run the suite only where Docker access is intended.
- spec_anchor: how-behaviour

### observation: no authn/authz surface introduced by this increment
- claim: The increment is test-only and adds no route, no identity, and no authority boundary; the service's lack of authentication is a PRD non-goal, not something this spec changes.
- evidence: `## Ratified scope` → Non-goals: "Authentication and authorization."; spec §2 "Any change to the service under test" (excluded).
- predicted_consequence: Not separately stated — the unauthenticated `POST /shorten` / `GET /{code}` surface is a settled PRD non-goal; this spec neither widens nor bypasses it.
- spec_anchor: out-of-scope
