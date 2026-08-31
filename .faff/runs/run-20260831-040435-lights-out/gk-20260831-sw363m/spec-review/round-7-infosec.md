## Adversarial findings — openai/unsloth/Qwen3.8-27B-NVFP4 (chain[0], host: config)



## Refutation — infosec

### minor: `down -v` blast radius is pinned by a single exported variable, not enforced per call
- claim: The suite's destructive teardown (`docker compose down -v`, which drops the `db` volume) is scoped to the acceptance stack only by the wrapper's `export COMPOSE_PROJECT_NAME=link-shortener-acceptance`, which the suite's `compose()` helper then *inherits*. The spec's own `PROCEDURE before()`/`after()` pseudocode shows the calls as `docker compose -p <project> down -v` (explicit `-p`), but the concrete `compose()` helper it mandates is `execFileSync("docker", ["compose", ...args])` with no `-p` — i.e. it relies entirely on the inherited env var. If the suite is ever run without the wrapper (the spec itself notes "Running `tsx` directly bypasses the password, the project pin, the teardown, and the exit-code hand-off"), the `before` hook's `down -v` runs against whatever `COMPOSE_PROJECT_NAME` the ambient environment supplies — defaulting to the compose file's directory-derived name — and can drop a developer's real `db` volume.
- evidence: `PROCEDURE compose(args...)` ("COMPOSE_PROJECT_NAME (exported by the wrapper) scopes every call…") vs. `PROCEDURE before()` step 1 (`docker compose -p <project> down -v`); and the "single documented command" note that direct `tsx` invocation "bypasses … the project pin".
- predicted_consequence: A direct `tsx --test test/acceptance/acceptance.test.ts` run (or a wrapper that forgets the export) executes `down -v` against the ambient/default compose project, silently deleting a non-acceptance Postgres volume. Contained and reversible only if the operator had a backup; otherwise silent data loss of an unrelated stack.
- spec_anchor: container-control

### observation: unauthenticated service exposure is a ratified non-goal, not a defect
- claim: The acceptance suite drives an unauthenticated `POST /shorten` / `GET /{code}` over the host-published port 8080, and a leaked stack (teardown failure) leaves it serving unauthenticated on that port. This is the service's designed surface, not something the suite introduces.
- evidence: Ratified non-goal "Authentication and authorization." (PRD); spec edge case "Leaked stack after a teardown failure" (exposure is "local, ephemeral, reversible"; "Authentication is a PRD non-goal").
- predicted_consequence: not separately stated — the spec already names the remedy (`docker compose -p link-shortener-acceptance down -v`) and the RUNBOOK note; raising authz here would restate a settled non-goal.

### observation: per-run random `POSTGRES_PASSWORD` is handled without a committed secret or log/command-line leak
- claim: The wrapper generates `POSTGRES_PASSWORD` via `openssl rand -hex 16` when unset and passes it only through the process environment (compose interpolation), never as a CLI argument (argument-vector `execFileSync`) and never into a committed file. No log-line, error-message, or command-line exposure is introduced by the approach.
- evidence: `PROCEDURE acceptance_sh()` step 3; `PROCEDURE compose(args...)` ("argument-vector form: no shell, no interpolation of test data into a command string"); design decision "How is `POSTGRES_PASSWORD` supplied…" (rejects a committed literal).
- predicted_consequence: not separately stated — this is the sound path; recorded so the secrets surface is explicitly cleared rather than rubber-stamped.
