## Adversarial findings — openai/unsloth/Qwen3.8-27B-NVFP4 (chain[0], host: config)


## Refutation — infosec

### minor: `down -v` targets the default compose project, not an isolated one
- claim: The lifecycle owner runs `docker compose down -v` (clean slate in the `before` hook, teardown in the `after` hook, the wrapper's step 6, and the EXIT trap) but the `compose(args...)` helper is `execFileSync("docker", ["compose", ...args], { stdio: "inherit" })` with no `--project-name`. Compose therefore targets the *default* project, which is derived from the working directory name. The `SuiteConfig` record declares a `composeProject` field ("the compose project name so up/restart/down target one stack") but no procedure ever passes it, so the isolation it is meant to provide is not actually wired. If the operator has a real/long-lived stack running under the same default project name in the same directory (e.g. a manually started dev stack, or a prior run that leaked because teardown failed), the suite's `down -v` silently destroys that stack and drops its `db` volume — a destructive, data-losing side effect on state the suite does not own.
- evidence: `PROCEDURE compose(args...): execFileSync("docker", ["compose", ...args], { stdio: "inherit" })` (section 4, Container control); `SuiteConfig.composeProject` (section 3); the four `docker compose down -v` sites in `PROCEDURE suite_lifecycle()` and `PROCEDURE acceptance_sh()` (section 4).
- predicted_consequence: A pre-existing or leaked stack under the default project name is torn down and its Postgres volume dropped by the suite's clean-slate/teardown, destroying data the suite was never meant to touch; the operator sees only a passing (or failing) gate with no indication their other stack was removed.
- spec_anchor: how-behaviour

### observation: per-run random `POSTGRES_PASSWORD` is sound; no secret reaches a log, command line, or committed file
- claim: The wrapper generates `POSTGRES_PASSWORD` via `openssl rand -hex 16` only when unset, exports it to the environment, and compose interpolates it into both services. It is never placed on a command line (compose is invoked in argument-vector form with no password argument), never echoed (command substitution captures it into the variable without printing), and never committed (the spec explicitly rejects a committed literal and `.env.example` carries only the `change-me` placeholder). `stdio: "inherit"` on the compose calls does not leak it because `docker compose up/down/build/restart` do not print service environment. This is a correctly handled secret; recorded as an observation confirming the secrets surface is clean, not a defect.
- evidence: `PROCEDURE acceptance_sh()` step 2 (`export POSTGRES_PASSWORD="${POSTGRES_PASSWORD:-$(openssl rand -hex 16)}"`); the design decision "How is `POSTGRES_PASSWORD` supplied for the ephemeral test stack?" (section 6); `.env.example` (`POSTGRES_PASSWORD=change-me`).
- predicted_consequence: not separately stated
- spec_anchor: how-behaviour
