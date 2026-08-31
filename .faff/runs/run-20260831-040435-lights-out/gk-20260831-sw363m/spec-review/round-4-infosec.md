## Adversarial findings — openai/unsloth/Qwen3.8-27B-NVFP4 (chain[0], host: config)



## Refutation — infosec

### minor: leaked acceptance stack is an unauthenticated, host-reachable service
- claim: The spec's own failure-mode analysis names the worst case: if `down -v` fails (Docker daemon hiccup, or the process is `SIGKILL`ed so no cleanup runs), the api container keeps serving on host port 8080. The service under test has no authentication or authorization (a PRD non-goal), so a leaked stack is an unauthenticated, host-reachable HTTP service that mints and resolves arbitrary URL redirects. The spec's mitigation is a stderr warning naming the remedy, which is advisory only — it does not contain the exposure.
- evidence: Spec section 4, "Edge cases and error handling," bullet "Leaked stack after a teardown failure": "the api keeps serving unauthenticated on host port 8080 … the exposure is a local, ephemeral, reversible one, and the RUNBOOK notes it. Authentication is a PRD non-goal, so the fix is teardown hygiene, not adding authz to the service under test."
- predicted_consequence: A `SIGKILL` of the wrapper (e.g. `kill -9` during a CI timeout) leaves an unauthenticated redirect service bound to `0.0.0.0:8080` on the host for the lifetime of the container; any local process or network peer can mint codes and follow redirects to arbitrary URLs. The exposure is contained to the host's network segment and is reversible (`docker compose -p link-shortener-acceptance down -v`), but it is not automatically closed.
- spec_anchor: edge-cases-and-error-handling

### observation: per-run random password is generated with `openssl rand -hex 16`
- claim: The wrapper generates the ephemeral `POSTGRES_PASSWORD` via `openssl rand -hex 16` when the variable is unset. This is cryptographically sound (32 bytes of entropy from the OS CSPRNG) and the spec correctly rejects a committed literal. No defect; recorded as an observation because the mechanism is a security-relevant choice that was examined and found sound.
- evidence: Spec section 4, `PROCEDURE acceptance_sh()` step 3: `export POSTGRES_PASSWORD="${POSTGRES_PASSWORD:-$(openssl rand -hex 16)}"  # per-run random; never a committed literal`.
- predicted_consequence: not separately stated
- spec_anchor: the-single-documented-command
