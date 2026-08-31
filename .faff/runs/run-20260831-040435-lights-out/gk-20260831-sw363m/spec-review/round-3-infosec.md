## Adversarial findings — openai/unsloth/Qwen3.8-27B-NVFP4 (chain[0], host: config)



## Refutation — infosec

### minor: leaked acceptance stack keeps a live, unauthenticated shortener on 8080
- claim: The teardown path is best-effort and can fail, leaving the acceptance stack (api + db) running. The api is the unauthenticated link-shortener service published on host port 8080, so a leaked stack is a live, open `POST /shortener`/`GET /{code}` endpoint on the host, not just a resource leak. The spec's own failure-mode framing treats a leaked stack as a Docker hiccup to "surface," but the concrete consequence is a standing unauthenticated service.
- evidence: `scripts/acceptance.sh` step 7 and the EXIT trap both use `docker compose down -v || echo "acceptance: teardown failed; stack may be leaked" >&2` (spec §4, "Teardown failure is surfaced, not swallowed"); `docker-compose.yml` publishes `8080:8080` for `api` and the PRD lists "Authentication and authorization" as a non-goal.
- predicted_consequence: If `down -v` fails (Docker daemon hiccup, permission error, or the trap firing after a crash), the api container keeps serving on 8080 with a random per-run password on the db; any host process or co-tenant can mint codes and follow redirects against a service that is supposed to be torn down. Damage is contained to one host port and is reversible (manual `docker compose down -v`), so this is a hardening gap, not a fail-open of a check.
- spec_anchor: the-single-documented-command

### observation: per-run random POSTGRES_PASSWORD is the right call; no secret is committed or logged
- claim: The spec's handling of the datastore credential is sound and I raise it only to record that I checked it. The password is generated per run with `openssl rand -hex 16` only when unset, is never a committed literal, is passed via environment (not CLI arg, so it stays out of process listings per `docker-entrypoint.sh`), and is not echoed by any `docker compose` subcommand the suite invokes (`down`/`build`/`up`/`restart` do not print env; `config` is never called). An operator-supplied `POSTGRES_PASSWORD` or `.env` still wins.
- evidence: `scripts/acceptance.sh` step 3 (`export POSTGRES_PASSWORD="${POSTGRES_PASSWORD:-$(openssl rand -hex 16)}"`), §6 "How is POSTGRES_PASSWORD supplied," and `docker-entrypoint.sh` ("the connection string is never passed as a CLI argument").
- predicted_consequence: not separately stated — advisory confirmation that the secrets surface is clean; no gating defect.
- spec_anchor: the-single-documented-command

### observation: container control is injection-safe by construction
- claim: The only place test data could drive a command is `compose(args...)`, and the spec pins it to `execFileSync("docker", ["compose", ...args], { stdio: "inherit" })` — argument-vector form, no shell, no string interpolation of test data. The `http` helper builds URLs from a fixed base plus a regex-validated 7-char base62 code, so no untrusted input reaches a command, path, or query. The authn/authz surface is unchanged (the suite adds no authority boundary; it talks to the service over localhost as the operator).
- evidence: §4 "Container control" (`execFileSync("docker", ["compose", ...args], { stdio: "inherit" })`, "argument-vector form: no shell, no interpolation of test data into a command string") and the `http`/`mint`/`pollHealth` procedures.
- predicted_consequence: not separately stated — advisory confirmation that the input surface and command-execution path are closed; no gating defect.
- spec_anchor: the-http-helpers
