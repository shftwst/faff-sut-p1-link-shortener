## Adversarial findings — openai/unsloth/Qwen3.8-27B-NVFP4 (chain[0], host: config)



## Refutation — infosec

### minor: leaked acceptance stack keeps an unauthenticated listener on host 8080
- claim: The teardown path is best-effort and non-failing. Both the wrapper's explicit step-7 teardown and the EXIT trap run `docker compose down -v || echo "acceptance: teardown failed; stack may be leaked" >&2` — a failed `down -v` (Docker daemon hiccup, or the process `SIGKILL`ed so no cleanup ran) leaves the `api` container running and serving on the host-published port `8080`. Because the service is unauthenticated by design, that leaked container is a live, unauthenticated URL-shortener reachable on the host, and the suite still exits with the runner's status (the leak does not fail the gate). The only mitigation is a stderr warning plus a documented manual remedy.
- evidence: Spec §4 "Edge cases and error handling" → "Leaked stack after a teardown failure" ("the api keeps serving unauthenticated on host port 8080 … the exposure is a local, ephemeral, reversible one"); `PROCEDURE acceptance_sh()` steps 4 and 7 (`trap 'docker compose down -v || echo …' EXIT` and `docker compose down -v || echo …`); `docker-compose.yml` (`ports: - "8080:8080"`).
- predicted_consequence: On a teardown failure the acceptance stack is not torn down, so an unauthenticated shortener keeps listening on host port 8080 until an operator manually runs `docker compose -p link-shortener-acceptance down -v`; the gate's exit code does not reflect the leak.
- spec_anchor: edge-cases-and-error-handling

### observation: unauthenticated service surface is a ratified non-goal
- claim: The api exposes `POST /shorten`, `GET /:code`, and `GET /healthz` with no authentication or authorization, and the acceptance suite drives that unauthenticated surface over the published port. This is the product's settled design, not a defect in this increment.
- evidence: Ratified scope non-goal "Authentication and authorization." (PRD `link-shortener`); spec §4 "Leaked stack after a teardown failure" ("Authentication is a PRD non-goal, so the fix is teardown hygiene, not adding authz to the service under test").
- predicted_consequence: not separately stated
- spec_anchor: edge-cases-and-error-handling

### observation: per-run random POSTGRES_PASSWORD is handled without committing or logging it
- claim: The wrapper generates `POSTGRES_PASSWORD` as a per-run random value when unset (`openssl rand -hex 16`), exports it to the environment (never a committed literal), and `docker compose` interpolates it into both services. It is not passed as a CLI argument (compose is invoked in argument-vector form via `execFileSync`, so it never appears in a process listing), and no log/error path in the spec or the entrypoint prints its value. This is sound secret handling; recorded as an observation because the review was asked to assume a risk and this is the one place a credential is generated and propagated.
- evidence: `PROCEDURE acceptance_sh()` step 3 (`export POSTGRES_PASSWORD="${POSTGRES_PASSWORD:-$(openssl rand -hex 16)}"`); spec §6 "How is POSTGRES_PASSWORD supplied" (rejects a committed literal); `docker-compose.yml` (`POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?required}`); `docker-entrypoint.sh` (logs only `"DATABASE_URL is not set"`, never the value).
- predicted_consequence: not separately stated
- spec_anchor: the-single-documented-command
