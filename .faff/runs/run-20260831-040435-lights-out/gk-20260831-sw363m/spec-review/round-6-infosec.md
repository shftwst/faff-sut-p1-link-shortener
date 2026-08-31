## Adversarial findings — openai/unsloth/Qwen3.8-27B-NVFP4 (chain[0], host: config)



## Refutation — infosec

### minor: leaked acceptance stack exposes an unauthenticated writer on all host interfaces
- claim: The acceptance stack publishes `8080:8080` (compose default bind, all interfaces) and the service is unauthenticated by design. The spec's own teardown-failure path — `down -v` failing on a Docker daemon hiccup, or the wrapper being `SIGKILL`ed so neither the explicit teardown nor the EXIT trap runs — leaves that unauthenticated shortener serving on every host interface until a human runs the named remedy. On a shared dev host or CI runner, that is a network-reachable, unauthenticated URL-minting endpoint with no expiry bound on minted codes (TTL is optional), and the only mitigation is a stderr warning that is easy to miss in a long test log.
- evidence: spec §4 edge case "Leaked stack after a teardown failure" ("the api keeps serving unauthenticated on host port 8080 … the exposure is a local, ephemeral, reversible one"); `docker-compose.yml` `ports: - "8080:8080"`; PRD non-goal "Authentication and authorization."
- predicted_consequence: A failed or killed acceptance run leaves an unauthenticated, network-bound shortener live on the host until manual cleanup; on a non-laptop host, third parties on the network can mint short links against it.
- spec_anchor: edge-cases-and-error-handling

### observation: unauthenticated service surface is a settled PRD non-goal
- claim: The service under test accepts `POST /shorten` and `GET /{code}` from any caller with no identity. This is not a defect of this increment: the PRD lists "Authentication and authorization" as a non-goal, and the spec's scope statement says P3 "adds no product behaviour and proves the behaviour P1 and P2 already shipped." The suite itself introduces no new authority boundary — it runs as the operator on the operator's host and drives only the pinned `link-shortener-acceptance` project.
- evidence: PRD `## Non-goals` ("Authentication and authorization."); spec §1 scope statement; spec §4 "COMPOSE_PROJECT_NAME is exported once in the wrapper … so every up/restart/down in the run targets link-shortener-acceptance."
- predicted_consequence: not separately stated
- spec_anchor: 1-why-problem-and-principles

### observation: credential handling is fail-safe and leak-checked
- claim: The one credential this increment touches — the ephemeral `POSTGRES_PASSWORD` — is handled without a leak path I can ground in the text: it is generated per-run (`openssl rand -hex 16`) only when unset, exported as an environment variable (never a CLI argument, so absent from host process listings), consumed by compose interpolation into container env only, and destroyed with the volume by `down -v`. If `openssl` is missing, the substitution yields an empty value and compose's `${POSTGRES_PASSWORD:?required}` treats null as unset and fails loudly — fail-safe, not fail-open with an empty password. The suite's `docker compose` calls use `execFileSync` argument-vector form with no shell, and none of the invoked subcommands (`down`, `pull`, `build`, `up`, `stop`, `start`) echo environment values, so the password does not reach logs via `stdio: "inherit"`.
- evidence: spec §4 `PROCEDURE acceptance_sh()` step 3 and `PROCEDURE compose()`; `docker-compose.yml` `POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?required}`; spec §6 "How is POSTGRES_PASSWORD supplied" (rejects a committed literal).
- predicted_consequence: not separately stated
- spec_anchor: 4-how-behaviour
