## Adversarial findings — openai/unsloth/Qwen3.8-27B-NVFP4 (chain[0], host: config)



## Refutation — QA

### major: The 60-second healthz budget is measured from the wrong origin
- claim: The spec's readiness measurement does not match the PRD's acceptance criterion. The PRD says "Given the stack started with `docker compose up`, When `GET /healthz` is polled, Then it returns status 200 within 60 seconds." The spec's `pollHealthSince(t0, 60000)` measures from `t0`, which is recorded *before* `docker compose up -d` is invoked. This means the 60-second budget includes the time spent in `docker compose up -d` itself (container creation, network attachment, waiting for the db healthcheck), not just the time from when the stack is "started" to when healthz responds. A slow `docker compose up -d` (e.g., due to a slow Docker daemon or a slow db healthcheck) could consume a significant portion of the 60-second budget, causing the suite to fail even though the api container itself started and responded to healthz well within 60 seconds of being created.
- evidence: The `PROCEDURE suite_lifecycle()` in section 4 (HOW — behaviour) records `t0` at step 4, immediately before `docker compose up -d` at step 5, and then calls `pollHealthSince(t0, 60000)` at step 6. The spec explicitly states: "the measurement includes the whole `up -d` container-create and db-healthcheck-wait time. This is the faithful reading of the PRD's 'within 60 seconds of `docker compose up`' — the clock starts at the `up` invocation, not at its return."
- predicted_consequence: On a host where `docker compose up -d` takes 30 seconds (e.g., due to a slow Docker daemon, a slow db healthcheck, or a large image pull that wasn't fully cached), the api container has only 30 seconds left to start, apply migrations, and respond to healthz. The suite will fail with "healthz did not reach 200 within 60000ms of docker compose up" even though the api container itself started and responded in, say, 10 seconds. This makes the healthz scenario flaky and dependent on host performance rather than the service's actual startup time.
- spec_anchor: how-behaviour

### minor: The `pollHealthSince` error-swallowing logic may re-throw on legitimate startup errors
- claim: The spec's `pollHealthSince` procedure swallows only errors where `err.cause?.code` is in the set `{ECONNREFUSED, ECONNRESET, ECONNABORTED, ENOTFOUND, UND_ERR_SOCKET}`. However, during the startup window, the api container may be in a state where the port is bound but the server is not yet ready to accept connections (e.g., migrations are still running). In this case, `fetch` may throw an error with a different `code` (e.g., `EPIPE` or `UND_ERR_HEADERS_TIMEOUT`), which would cause `pollHealthSince` to re-throw and fail the suite prematurely, even though the api is still starting up.
- evidence: The `PROCEDURE pollHealthSince(t0, deadlineMs)` in section 4 (HOW — behaviour) specifies: "Swallow when `err.cause?.code` is one of `ECONNREFUSED / ECONNRESET / ECONNABORTED / ENOTFOUND / UND_ERR_SOCKET` (the connection-phase errors a still-booting container throws); re-throw anything else so a genuinely broken api surfaces instead of looking like 'still starting'."
- predicted_consequence: If the api container binds its port before migrations complete (which is possible if the server starts listening before the migration retry loop finishes), a `fetch` to `/healthz` during the migration window may throw an error with a code not in the swallow set (e.g., `EPIPE` if the connection is reset mid-handshake). The suite would re-throw this error and fail, even though the api is still starting up and would have responded to healthz within 60 seconds if given more time.
- spec_anchor: how-behaviour

### observation: The spec's `before` hook procedure shows two separate `before` blocks, which is not valid `node:test` syntax
- claim: The `PROCEDURE suite_lifecycle()` in section 4 shows two separate `before` blocks: one "untimed" (steps 1-3) and one "timed" (steps 4-6). However, `node:test` only supports one `before` hook per test file. The implementation would need to combine steps 1-6 into a single `before` hook. This is a spec-level description issue, not a verifiability gap, because the intent is clear: first do the untimed steps, then the timed steps, all in one `before` hook.
- evidence: The `PROCEDURE suite_lifecycle()` in section 4 (HOW — behaviour) shows:
  ```
  before (once, untimed — acquire ALL images so the timed window is pure startup):
    1. docker compose -p <project> down -v
    2. docker compose -p <project> pull db
    3. docker compose -p <project> build
  before (once, timed — the readiness gate for ALL scenarios):
    4. record t0 := now()
    5. docker compose -p <project> up -d
    6. healthElapsedMs := pollHealthSince(t0, 60000)
  ```
- predicted_consequence: not separately stated
- spec_anchor: how-behaviour
