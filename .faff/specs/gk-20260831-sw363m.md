# Link-shortener acceptance suite: prove all eight scenarios against the running compose stack

> Spec: faffter-dark-nlspec · 2026-08-31 · autonomous · claude-code/unknown · confidence: high.

This spec is the design document for the P3 "Acceptance suite and durability proof" increment of the link-shortener service. It covers the whole project as one runnable increment, absorbing both epics of PRDR 0003: the synchronous acceptance tests plus the healthz-readiness check (lead epic `gk-20260831-sw363m`), and the durability and TTL tests plus the pass gate (sibling epic `gk-20260831-7ve8hi`). The two always ship together, because the pass gate is meaningless without the durability and TTL scenarios wired into it, and those scenarios have nowhere to run without the harness the lead epic builds. The audience is the build agent that implements the suite and the human reviewers who gate it. The definition of done is the set of born-verifiable scenarios in the Scenarios section, run by the suite itself against the running `docker compose` stack.

## 1. WHY: problem and principles

The PRD makes verification a first-class goal: the service is accepted only once an automated suite covers every acceptance scenario and passes. The service itself (P1 mint-and-redirect on Postgres, P2 TTL expiry) is built and merged on `main`. What is missing is the proof. This increment writes an automated suite that stands up the packaged stack, exercises all eight acceptance scenarios against it over real HTTP, and gates on every one passing from a single documented command.

**Problem statement.** There is no automated end-to-end proof that the running service meets its acceptance criteria. Existing tests under `test/*.test.ts` are unit tests that drive the Fastify app in-process against an in-memory fake Pool, so they never touch Postgres, the container, the redirect over a real socket, or restart-survival. This increment adds a suite that runs against the live `docker compose` stack and asserts the acceptance criteria exactly as the PRD states them.

**Design principles.**

- **Test the running stack, not the code.** Every scenario is asserted over HTTP against the api container reached at its published port, with data in the real Postgres container. The suite never imports `src/`, never constructs a Pool, and never inspects the database directly. This is what makes the restart-survival and healthz scenarios meaningful: they can only pass if persistence and packaging genuinely work. The unit tests already cover in-process logic; duplicating them here would prove nothing new.
- **Assert byte-exact, not merely equivalent.** The redirect scenario compares the `Location` header to the submitted URL byte for byte, and the code scenario matches the exact regex `^[0-9A-Za-z]{7}$`. The suite follows no redirects and normalises no URLs, so a service that re-encoded or trailing-slashed the URL would fail. The acceptance criteria are exact; the assertions are exact.
- **The suite owns the stack lifecycle so the hard scenarios are real.** Two criteria need container control: healthz-within-60s needs the suite to start the stack from a clean slate and time the poll, and restart-survival needs the suite to restart the api container mid-run. The suite therefore drives `docker compose` itself rather than assuming a stack someone else started. Owning the lifecycle is what lets those two scenarios be genuine automated assertions rather than manual steps.
- **Exactly one lifecycle owner, running serially.** All scenarios live in a single test file executed with `--test-concurrency=1`, so one `before` hook owns bring-up and one `after` hook owns teardown, and no sibling file can drop the db volume or re-create the stack mid-run. This is what keeps the durability and healthz proofs valid: a parallel runner with several lifecycle-owning files would corrupt both.
- **The gate is the documented command's exit code, and it equals the runner's.** The suite exits non-zero if any scenario fails and zero only when all pass; the wrapper captures that exit status, tears down, and re-exits with the same status, so the single documented command is a complete pass/fail gate. This is scenario 8 and it is a property of the runner plus an explicit exit-code hand-off in the wrapper, not a test case.

**Reference context.**

| System | Language | Relevance |
|---|---|---|
| `docs/prd/link-shortener.md` | Markdown | The PRD whose acceptance criteria this suite asserts, one test per criterion |
| `docs/prdr/0003-acceptance-suite-and-durability-proof.md` | Markdown | The project record; its definition of done is the eight scenarios below |
| `.faff/intake/2026-08-31-link-shortener-roadmap.md` | Markdown | The roadmap that sequences P3 last and groups its two epics under one project |
| `docker-compose.yml` | YAML | The stack under test: `api` (published `8080:8080`) plus `db` (postgres:16-alpine, no published port), api healthcheck on `127.0.0.1:8080/healthz` |
| `docker-entrypoint.sh` | Shell | The api entrypoint that applies migrations (`node-pg-migrate up`) before serving on every boot; the restart-survival proof rests on this being idempotent |
| `.env.example` | Shell | Documents the required `POSTGRES_PASSWORD` compose interpolates into both services |
| `package.json` | JSON | The existing `tsx --test test/*.test.ts` tooling this suite reuses and extends with a new script |
| `test/app.test.ts` | TypeScript | The existing in-process unit tests; the acceptance suite is deliberately separate and out-of-process |
| `src/app.ts` | TypeScript | The route surface under test: `POST /shorten`, `GET /:code`, `GET /healthz` (read for behaviour, never imported by the suite) |

**Scope statement.** This is the last increment of the link-shortener build: it adds no product behaviour and proves the behaviour P1 and P2 already shipped.

## 2. Out of scope

- **Any change to the service under test.** The suite is additive test-only code. If a scenario fails because the service is wrong, that is a service defect handled in P1 or P2, not patched here. Excluded because P3 proves the existing behaviour rather than changing it. Extension point: a fix lands in `src/` under the relevant P1/P2 epic, and this suite re-runs unchanged to confirm it.
- **Load, performance, or concurrency testing.** No throughput, latency, or parallel-request assertions. Excluded because no acceptance criterion states one. Extension point: a separate performance suite that reuses the same compose stack.
- **CI wiring.** The suite runs from a documented local command; wiring it into a pipeline (GitHub Actions or similar) is not part of this increment. Excluded because the DoD asks for a single documented command, not a pipeline. Extension point: a workflow that runs `npm run test:acceptance` on a runner with Docker.
- **Testing error-body shapes and validation branches.** The structured JSON error bodies, the 400 validation codes, and the malformed-code path are already covered by the in-process unit tests. Excluded because the acceptance criteria assert status codes and the `Location`/`code` values, not error-body internals. Extension point: the existing `test/app.test.ts` and `test/validation.test.ts` own that coverage.
- **Database-level assertions.** The suite never connects to Postgres to inspect rows; it observes persistence only through the redirect surviving a restart. Excluded because the acceptance criteria are black-box HTTP. Extension point: a maintenance script could inspect the `links` table, but it is not a test here.
- **Custom base image or a dedicated test-runner container.** The suite runs on the host against the published api port. Excluded to keep the runner simple and dependency-free. Extension point: a compose profile that adds a test container on the compose network if the api port is ever unpublished.

## 3. WHAT: vocabulary, types, and interfaces

**Vocabulary.**

| Term | Definition |
|---|---|
| scenario | One acceptance criterion from the PRD, asserted by one test in the suite |
| the stack | The `docker compose` services `api` and `db` defined in `docker-compose.yml` |
| base URL | The origin the suite sends HTTP to, default `http://127.0.0.1:8080`, matching the api's published port |
| code | A 7-character base62 string matching `^[0-9A-Za-z]{7}$`, returned by `POST /shorten` |
| durability | A code minted before an api-container restart still resolving after it, proving Postgres persistence |
| the gate | The suite's process exit status: zero when every scenario passed, non-zero otherwise |

**The endpoints under test.** The suite treats these as a fixed black-box contract; it reads them from `src/app.ts` for behaviour but never imports them.

```
POST /shorten
  REQUEST body (application/json):
    { "url": <absolute http(s) URL>, "ttl_seconds"?: <positive integer> }
  RESPONSE 201 (application/json):
    { "code": <string matching ^[0-9A-Za-z]{7}$> }

GET /{code}            # redirects must NOT be followed by the client
  RESPONSE 302 with header Location == the exact URL that was shortened
  RESPONSE 404         # unknown, never-issued, or expired code

GET /healthz
  RESPONSE 200 (application/json): { "status": "ok" }
```

**Suite configuration.** One environment variable, with a default that matches the compose port mapping so the documented command needs no setup.

```
RECORD SuiteConfig:
  baseUrl: String        # from env ACCEPTANCE_BASE_URL, default "http://127.0.0.1:8080"
  healthTimeoutMs: Int   # 60000; the scenario-7 budget, fixed by the PRD
  ttlWaitMs: Int         # 2500; the scenario-4 wait, > the 1s TTL plus clock-skew margin
  composeProject: String # the compose project name so up/restart/down target one stack
```

**Design decisions (surfaced here, collected in section 6).**

- Test runner and file layout. **Chosen:** node's built-in `node:test` run through `tsx`, the exact tooling `package.json` already uses for unit tests, with **all scenarios in one file** (`test/acceptance/acceptance.test.ts`) run at `--test-concurrency=1`. Adds no new runner dependency, keeps one test idiom, and gives a single lifecycle owner so the parallel-runner corruption of the durability and healthz proofs cannot arise.
- HTTP client. **Chosen:** the Node 20 global `fetch` with `{ redirect: "manual" }`. It exposes the 302 status and the raw `Location` header without following the redirect, and adds no dependency. The runtime is Node 20 (`Dockerfile`, `@types/node` ^20), where `fetch` is a stable global.
- Container control. **Chosen:** the `docker compose` CLI invoked from the suite via `node:child_process` `execFileSync` (argument-vector form, never a shell string). The suite already must run `compose` for the healthz-timing and restart scenarios, so the CLI is the one control surface.

## 4. HOW: behaviour

**Architecture and approach.** The suite is a **single** `node:test` file, `test/acceptance/acceptance.test.ts`, run out-of-process against the live stack with `--test-concurrency=1`. A shared harness module (`test/acceptance/harness.ts`) owns the base URL, a `fetch` helper that never follows redirects, a `mint` helper, and a `pollHealth` helper. Lifecycle (clean-slate, build, up, restart, down) is driven through `docker compose` from `node:child_process`. A single documented command runs the whole thing and the wrapper hands its exit status straight through as the gate.

**Single file, serial execution.** All scenarios are `test(...)` cases in one file, in definition order, and the runner is invoked with `--test-concurrency=1`. `node:test` runs files in parallel by default; with one file there is no cross-file parallelism, and `--test-concurrency=1` is a second guard so no future split can silently re-introduce a second lifecycle owner. One `before` hook brings the stack up and one `after` hook tears it down, so nothing can drop the db volume or re-create the stack while a scenario is mid-flight.

**Anti-pattern:** splitting the acceptance scenarios across several `test/acceptance/*.test.ts` files. Why: the default parallel runner would give each file its own `before`/`after`, so one file's `after` (`down -v`) can wipe the db volume while another file's durability test is running, and the healthz timer would measure a sibling's already-warm stack. Keep it one file.

**Lifecycle ownership.** The suite owns the compose lifecycle from inside its test hooks, so the two container-control scenarios are genuine assertions rather than manual pre-steps. The single `before` hook is what makes the stack ready for every scenario: it starts from a clean slate, times the cold start, and blocks until healthz answers, so no scenario runs against a still-booting api.

```
# ONE before() hook and ONE after() hook, each registered once with node:test.
PROCEDURE before():
  # -- untimed: acquire ALL images so the timed window is pure startup --
  1. docker compose -p <project> down -v   # clean slate; remove any stray stack + db volume from a prior/manual run
  2. docker compose -p <project> pull db   # fetch ONLY the remote db image (postgres:16-alpine); scoped to db so it never errors on the build-only api service
  3. docker compose -p <project> build     # build the api image now; build is NOT part of the 60s startup budget
  # -- timed: the readiness gate for ALL scenarios --
  4. record t0 := now()
  5. docker compose -p <project> up -d     # from nothing, all images already local: only container create + start
  6. healthElapsedMs := pollHealthSince(t0, 60000)  # BLOCKS until healthz 200; measures now()-t0; throws if it exceeds 60000ms; stored for scenario 7

# ... every test() case now runs against a proven-healthy stack; scenario 7 just asserts healthElapsedMs < 60000 ...

PROCEDURE after():
  7. docker compose -p <project> down -v   # remove containers and the db volume
```

**One `before`, one `after`.** The steps above are a single `before()` hook (untimed image-acquisition steps 1 to 3, then the timed steps 4 to 6) and a single `after()` hook (step 7), each registered once; not two `before` blocks. The untimed/timed split is a comment on the ordering of steps inside the one hook, since `t0` is recorded mid-hook at step 4; it is not two separate hook registrations.

**Readiness is gated in the `before` hook, not left to test ordering.** The `before` hook itself polls `/healthz` to 200 (step 6) before any `test(...)` case runs, so the mint, redirect, 404, uniqueness, TTL, and durability scenarios never race a cold start where the api is still waiting on the db healthcheck, applying migrations, or binding its port. Scenario 7 is not the readiness gate; it is a plain assertion over the `healthElapsedMs` the `before` hook already measured, so timing and readiness are one measurement rather than a fragile "healthz test must be defined first" ordering. Because the hook `throw`s when the poll exceeds 60000ms, a stack that never becomes healthy fails the whole suite loudly rather than letting scenario 1 fail with a confusing connection error.

**The budget is measured from `t0` before `up -d`, and covers only startup.** `healthElapsedMs` is `now() - t0` at the first healthz 200 (step 6), and `t0` is recorded immediately before `docker compose up -d` (step 4), so the measurement includes the whole `up -d` container-create and db-healthcheck-wait time. This is the faithful reading of the PRD's "within 60 seconds of `docker compose up`"; the clock starts at the `up` invocation, not at its return. Image acquisition is deliberately excluded: step 2 `pull db` fetches the remote `postgres:16-alpine` image (scoped to `db`, since `api` is build-only and a broad `pull` could error on it) and step 3 `build`s the api image, both while untimed, so `up -d` never spends the budget pulling or building. `pollHealthSince(t0, deadline)` takes `t0` as its origin (not its own internal start), so the budget cannot be silently narrowed to "time after `up -d` returned".

**The clock is the PRD's own, and a slow start is a real failure, not a measurement artefact.** The PRD criterion is, verbatim, "Given the stack started with `docker compose up`, When `GET /healthz` is polled, Then it returns status 200 within 60 seconds." The clock therefore runs from the `up` invocation to the first 200, which is exactly `now() - t0`. The window covers compose orchestration (container create plus the `db` healthcheck wait `up -d` blocks on) and then api startup (migrations plus listen); together they are what "the stack started with `docker compose up` answers healthz within 60s" means, so including them is faithful, not a conflation. If a service genuinely cannot answer healthz within 60 seconds of `up`, that is a real breach of the PRD criterion the suite must surface, not a false negative to engineer away by excluding compose time. The image `pull`/`build` is the only thing excluded, because it is acquisition, not "starting the stack".

**Clean slate is what makes the 60s budget honest.** Because `up -d` on an already-running project is a near-instant no-op, the `before` hook first runs `docker compose down -v` (step 1); so `t0` always precedes a genuine container creation, never a warm re-attach. This closes the "reused stack" confound at source rather than relying on the wrapper's teardown having run last time.

**The single documented command.** The command is exactly `npm run test:acceptance`. `package.json` `scripts.test:acceptance` is bound to the single value `bash scripts/acceptance.sh`, and `scripts/acceptance.sh`'s body is the `PROCEDURE acceptance_sh()` below; nothing else is a sanctioned entry point. Running `tsx` directly bypasses the password, the project pin, the teardown, and the exit-code hand-off, so it is not the gate. The wrapper's only responsibilities beyond invoking the suite are to hand the runner's exit status through unchanged, pin an isolated compose project, guarantee teardown, and provide an ephemeral compose password. This exact command is what the RUNBOOK documents.

```
PROCEDURE acceptance_sh():
  1. set -uo pipefail                    # NOT -e: a failing test must not abort before the exit-code hand-off
  2. export COMPOSE_PROJECT_NAME=link-shortener-acceptance   # isolate this stack; down -v never touches another project
  3. export POSTGRES_PASSWORD="${POSTGRES_PASSWORD:-$(openssl rand -hex 16)}"  # per-run random; never a committed literal
  4. trap 'docker compose down -v || echo "acceptance: teardown failed; stack may be leaked" >&2' EXIT  # crash-safe net, failure surfaced not swallowed
  5. tsx --test --test-concurrency=1 test/acceptance/acceptance.test.ts        # run the suite (one file, serial)
  6. rc=$?                                # capture the runner's exit status
  7. docker compose down -v || echo "acceptance: teardown failed; stack may be leaked" >&2
  8. exit "$rc"                           # the documented command's exit status IS the runner's
```

`COMPOSE_PROJECT_NAME` is exported once in the wrapper and inherited by the suite's own `docker compose` calls, so every up/restart/down in the run targets `link-shortener-acceptance` and can never tear down a developer's separately-running default-project stack. The `<project>` in `PROCEDURE before()`/`after()` above is this same name.

**One source of truth for the password.** `POSTGRES_PASSWORD` is set in exactly one place, the wrapper (step 3), and inherited by both compose services through the shipped `docker-compose.yml` interpolation. The suite's `before()` hook never sets or reads it; it only shells `docker compose`, which reads the already-exported value. There is no second setter to drift from.

**The wrapper's exit status equals the runner's; explicitly.** Scenario 8 requires the single documented command to exit non-zero if any scenario fails. The wrapper captures the runner's status into `rc` (step 6), tears down (step 7), then `exit "$rc"` (step 8), so no trap or trailing command can clobber the gate's verdict. `set -e` is deliberately omitted so a failing test reaches the capture line instead of aborting the shell first.

**Scenario 8's oracle is a one-time negative check at build time, named here because it cannot be an in-suite assertion.** A suite whose pass/fail is the input to the wrapper's exit code cannot, from inside itself, independently observe that exit code; asserting it in-suite would be circular. The oracle is therefore an out-of-suite, one-time verification the builder runs and the RUNBOOK documents: temporarily add a deliberately-failing assertion, run `npm run test:acceptance`, confirm it exits non-zero, then remove it; and confirm a clean run exits zero. This proves the exit-code hand-off (`rc` capture plus `exit "$rc"`, and that the EXIT trap does not overwrite the status) once, at the point the wrapper is written, rather than pretending an in-suite test covers it. Naming the oracle explicitly is how the born-verifiability requirement is met for a gate that gates on its own result.

**Anti-pattern:** `exec`-ing the test runner, or relying on the EXIT trap to set the exit code. Why: `exec` replaces the shell so the trap and the explicit `exit "$rc"` never run and containers leak; a trap that runs `exit` would overwrite the runner's status with the teardown's. Run the runner as an ordinary command, capture `rc`, and re-exit with it.

**Teardown failure is surfaced, not swallowed.** Both the explicit step-7 teardown and the EXIT-trap net print a warning to stderr on failure rather than `|| true`-ing it silently, so a Docker hiccup that leaves the stack up is visible to the operator instead of corrupting the next run.

**Idempotent teardown.** The `after` hook, the wrapper's explicit step-7 teardown, and the EXIT trap can each run `docker compose down -v`. A second `down -v` on an already-torn-down stack is a no-op that returns cleanly, so the layered teardown is safe; the trap exists only to cover a suite that died before step 7 ran.

**The HTTP helpers.**

```
PROCEDURE http(method, path, body?):
  return fetch(baseUrl + path, {
    method,
    redirect: "manual",                 # never follow the 302; Location must be read raw
    headers: body ? { "content-type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  })

PROCEDURE mint(url, ttlSeconds?):
  res := http("POST", "/shorten", ttlSeconds === undefined ? { url } : { url, ttl_seconds: ttlSeconds })
  ASSERT res.status == 201
  code := (await res.json()).code
  ASSERT code matches ^[0-9A-Za-z]{7}$
  return code

PROCEDURE pollHealthSince(t0, deadlineMs):     # t0 is the caller's origin (the up-invocation time), not now()
  LOOP:
    try: res := http("GET", "/healthz"); IF res.status == 200 → return now() - t0
    catch err:
      # ONLY swallow a connection-level error (the container is still starting). Node 20's global
      # fetch (undici) throws `TypeError: fetch failed` whose `.cause` carries the real error and its
      # `code`; so inspect err.cause?.code, NOT err.code (which is undefined on the TypeError).
      # Swallow when err.cause?.code is one of ECONNREFUSED / ECONNRESET / ECONNABORTED / ENOTFOUND /
      # EAI_AGAIN / UND_ERR_SOCKET (the connection- and DNS-phase errors a still-booting container or a
      # not-yet-resolved compose network throws); re-throw anything else so a genuinely broken api
      # surfaces instead of looking like "still starting".
      IF (err.cause?.code) not in {ECONNREFUSED, ECONNRESET, ECONNABORTED, ENOTFOUND, EAI_AGAIN, UND_ERR_SOCKET} → throw err
    IF now() - t0 >= deadlineMs → FAIL "healthz did not reach 200 within <deadlineMs>ms of docker compose up"
    sleep 500ms
```

**Container control.**

```
PROCEDURE compose(args...):
  execFileSync("docker", ["compose", ...args], { stdio: "inherit" })
  # argument-vector form: no shell, no interpolation of test data into a command string.
  # COMPOSE_PROJECT_NAME (exported by the wrapper) scopes every call to link-shortener-acceptance,
  # so up/restart/down -v only ever touch the suite's own stack.
```

**Edge cases and error handling.**

- Connection refused during startup. While `api` is still booting (db health wait, migrations, listen), a `fetch` to healthz throws `ECONNREFUSED`. `pollHealth` swallows the throw and retries until the deadline; only the deadline, not a transient refusal, fails the scenario.
- Redirect following. Every request uses `redirect: "manual"`. A default `fetch` would transparently follow the 302 to the target URL and the `Location` assertion would be lost. The helper pins manual so this cannot happen.
- TTL timing margin. Scenario 4 waits 2500ms after minting a 1-second TTL before the expiry read, comfortably clearing the 1s lifetime plus any container-clock skew, while staying well inside a reasonable test runtime.
- Restart readiness and the restart mechanism. The durability scenario uses `docker compose stop api` then `docker compose start api`, not `docker compose restart api`. `docker compose stop api` sends SIGTERM to the container's main process (PID 1, the entrypoint's `node dist/server.js`) and **blocks until the container has actually exited** (compose waits out the stop grace period, then SIGKILLs if needed), so when `stop` returns the old process is provably gone. The compose `restart: on-failure` policy is not a factor here regardless of the process's exit status: a restart policy governs *unexpected* container exits, and Docker does **not** auto-restart a container that was explicitly stopped via `docker compose stop`; an explicit stop suppresses the policy until the container is explicitly started again. So there is no competing second start to race, whatever exit code SIGTERM produces. Only after `stop` returns does `docker compose start api` run, re-executing the entrypoint from scratch, so the api comes back as a genuinely new process with empty memory (migrations re-applied idempotently, a new pg pool opened). The two commands cannot overlap, because `stop` returns only after the container is down and `start` is issued after it. The container's filesystem is the same, but its process and in-memory state are new. This makes the proof unambiguous: a 302 after the cycle can only be served by a fresh process that re-read the code from the surviving Postgres, never from anything held in the old process's memory. Using `stop`+`start` rather than `docker compose restart` also sidesteps any question of how `restart` interacts with the policy; the explicit-stop semantics are the clear, documented ones. After `start`, the scenario re-runs `pollHealthSince(restartT0, 60000)` (a fresh origin at the `start` call) before the durability read, so it never races the boot.
- Port already in use. If `8080` is occupied on the host, `docker compose up` fails in the `before` hook and the suite errors out before any scenario, which surfaces as a non-zero gate. This is a host-environment problem, not a service defect, and the failure message names the port bind.
- Leaked stack after a teardown failure. If `down -v` fails (Docker daemon hiccup, or the process was `SIGKILL`ed so no cleanup ran), the api keeps serving unauthenticated on host port 8080. The teardown warning to stderr names the leaked stack and the exact remedy (`docker compose -p link-shortener-acceptance down -v`), so the operator closes it; the exposure is a local, ephemeral, reversible one, and the RUNBOOK notes it. Authentication is a PRD non-goal, so the fix is teardown hygiene, not adding authz to the service under test.

**Failure modes; how the approach could be wrong, and how you would notice.**

- **The stack is reused instead of freshly started, hiding a startup regression.** If the suite attached to an already-running stack, scenario 7 would measure a warm no-op instead of a cold start. How you would know: an instant healthz on every run regardless of host cost. What it means: the `before` hook runs `docker compose down -v` before `t0` and `up -d`, so the timer always precedes a genuine container creation; the clean-slate step closes the confound at source rather than depending on the previous run having torn down. A still-instant healthz after that would indicate `down -v` itself is not removing the stack (a Docker fault), which the teardown warnings surface.
- **Restart-survival passes without proving persistence, because the db was also reset, or the api never actually went down.** If the scenario touched the whole stack, a fresh db could coincidentally hold the row (or drop it and fail spuriously); and if the api never genuinely stopped, a 302 could be served from a process that never re-read Postgres. How you would know: the scenario stops then starts `api` only (`docker compose stop api` / `docker compose start api`), leaving `db` and its volume untouched, and the api is definitively down between the two commands; a code minted before and resolving after can only have come from the surviving Postgres. What it means: keep the cycle scoped to `api` and use stop+start (not `restart`, whose interaction with `restart: on-failure` leaves the single-clean-reboot property unproven); touching `db` or adding `-v` would invalidate the proof.
- **A following redirect masks a wrong Location.** If any request accidentally follows the 302, the assertion would compare against the followed response, not the header. How you would know: the byte-exact `Location` assertion would read `null` (no header on the followed response) and fail loudly. What it means: the manual-redirect pin in the shared `http` helper is the single control point; no scenario constructs its own `fetch`.

## 5. Scenarios: born-verifiable main objectives

These are the eight PRD acceptance criteria, each asserted by one test against the running stack, plus one supplementary byte-exact instantiation (the percent-encoded redirect). **Every one is executed by the suite and counts toward the gate**; none is withheld from the runner. No scenario is marked `holdout`: the PRD requires the suite to cover and pass every acceptance scenario, so withholding any of them from the executed gate would defeat the increment. They are the definition of done.

```
Given the stack has just been started with docker compose up
When the suite polls GET /healthz
Then a 200 is observed within 60000ms of the up call
```

```
Given a valid absolute URL "https://example.com/a/b?c=d"
When the suite sends POST /shorten with that url
Then the status is 201 and the body field code matches ^[0-9A-Za-z]{7}$
```

```
Given a code just returned by POST /shorten for a URL U
When the suite sends GET /{code} without following redirects
Then the status is 302 and the Location header equals U byte for byte
```

```
Given a URL "https://example.com/percent?q=a%20b&x=%C3%A9" shortened via POST /shorten
When the suite sends GET /{code} without following redirects
Then the status is 302 and the Location header equals that percent-encoded URL byte for byte
```

```
Given a code that was never issued (a well-formed 7-char base62 string)
When the suite sends GET /{code}
Then the status is 404
```

```
Given a code created via POST /shorten with ttl_seconds: 1
When the suite waits at least 2 seconds and then sends GET /{code}
Then the status is 404
```

```
Given the same URL submitted to POST /shorten twice
When both responses return 201
Then the two code values are different
```

```
Given a URL shortened with ttl_seconds omitted, then the api container stopped and started (docker compose stop api; docker compose start api; db and its volume untouched)
When the suite re-polls GET /healthz to 200 and then sends GET /{code}
Then the status is 302 and the Location header equals the original URL byte for byte
```

```
Given the full acceptance suite
When it is run from the single documented command npm run test:acceptance
Then the process exits zero only if every scenario passed and non-zero if any failed
```

Non-functional assertion:

- The suite adds no runtime dependency to `package.json` beyond the existing `tsx`/`@types/node` devtooling; it uses only `node:test`, the global `fetch`, and `node:child_process`.

## 6. Design decision rationale

**Which test runner?** Options: (a) `node:test` via `tsx`, already in the repo; (b) add Vitest or Jest; (c) a shell script of `curl` assertions. **Chosen:** (a) `node:test` via `tsx`. It reuses the exact tooling `package.json` already declares, adds no dependency, keeps one test idiom, and gives structured pass/fail with a non-zero exit on failure for free. Vitest/Jest would add a dependency for no capability the built-in runner lacks here; a `curl` script would reimplement assertions and JSON parsing badly.

**How should the suite make HTTP requests?** Options: (a) global `fetch` with manual redirect; (b) `undici` directly; (c) an axios/got dependency; (d) `node:http`. **Chosen:** (a) global `fetch`. On Node 20 it is a stable global, exposes the 302 and raw `Location` under `{ redirect: "manual" }`, parses JSON, and needs nothing installed. `undici` is what backs `fetch` anyway; a third-party client adds a dependency; raw `node:http` is more code for the same result.

**Who owns the compose lifecycle?** Options: (a) the suite's own `before`/`after` hooks; (b) the wrapper script does up/down around the runner; (c) a human starts the stack first. **Chosen:** (a) the suite owns it, with the wrapper adding only a crash-safe teardown trap and the compose password. Scenario 7 must time healthz from `docker compose up`, and scenario 6 must restart a container mid-run, so the suite has to drive `compose` regardless; putting up/restart/down in the suite keeps those scenarios genuine and lets `node --test` run standalone. The wrapper stays thin so there is one documented command and teardown survives a crash.

**How is the api container controlled?** Options: (a) the `docker compose` CLI via `child_process`; (b) the Docker Engine HTTP API / a Dockerode dependency. **Chosen:** (a) the `docker compose` CLI in argument-vector form. It matches how the stack is defined and operated, needs no dependency, and never interpolates test data into a shell string. Dockerode would add a dependency and a second control surface for no gain.

**Where do the acceptance tests live, and how are they invoked separately from the unit tests?** Options: (a) one file `test/acceptance/acceptance.test.ts` with a new `test:acceptance` script; (b) alongside the unit tests under `test/*.test.ts`; (c) many files under `test/acceptance/`. **Chosen:** (a). The existing `test` script globs `test/*.test.ts`, a shallow glob that does not descend into `test/acceptance/`, so the unit run stays fast and stack-free while the acceptance run is an explicit separate command. (b) would force every `npm test` to require Docker and a live stack; (c) would reintroduce the parallel-runner lifecycle corruption, so the suite is deliberately one file.

**How is `POSTGRES_PASSWORD` supplied for the ephemeral test stack?** Options: (a) a fixed committed default when unset; (b) a per-run random value when unset; (c) require the operator to create `.env` first. **Chosen:** (b) a per-run random value (`openssl rand -hex 16`) when unset. `docker-compose.yml` marks the password required (`:?required`), so the command would fail without one; a per-run random keeps the documented command a true one-liner while never committing a reusable credential into `scripts/acceptance.sh` or baking a fixed secret into the container env. An operator-supplied `POSTGRES_PASSWORD` or `.env` still wins because the default only applies when the variable is unset. A committed literal (a) was rejected: even for an ephemeral stack it is a reusable credential the moment the compose file is pointed anywhere shared.

**How does the documented command guarantee its exit code is the suite's?** Options: (a) rely on the runner being the shell's last command; (b) capture the runner's status explicitly and re-exit with it. **Chosen:** (b). The wrapper runs the suite, captures `rc=$?`, tears down, then `exit "$rc"`, with `set -e` omitted so a failing test reaches the capture rather than aborting first. Relying on last-command status (a) is fragile: the teardown line or an EXIT trap that calls `exit` would clobber the gate's verdict, and scenario 8's whole point is that the command's exit code is a trustworthy pass/fail signal.

**How long to wait for TTL expiry?** Options: fixed 2000ms; 2500ms; poll-until-404. **Chosen:** a fixed 2500ms wait. The criterion says "at least 2 seconds"; 2500ms clears the 1-second TTL plus container-clock skew with margin, and a fixed wait is simpler and more legible than polling for a negative. Poll-until-404 could mask a TTL that never expires by waiting indefinitely up to a cap.

## 7. Open questions and assumptions

**Open questions.** None. Every implementation decision is closed above at `appetite: full`.

**Assumptions.**

- **Assumes:** Docker with the Compose v2 plugin (`docker compose ...`) is available on the host that runs the suite. Validation: `docker compose version` succeeds before the suite is run; the `before` hook's `docker compose build` fails loudly if not.
- **Assumes:** the P1 mint-and-redirect service and P2 TTL expiry are built and merged on `main`, so the stack under test exhibits the behaviour the scenarios assert. Validation: `src/app.ts` exposes `POST /shorten`, `GET /:code`, `GET /healthz`, and `docker-compose.yml` defines `api` + `db`; both are present on `main` (the roadmap's blocked-by edges on P1 and P2 are satisfied; P1 shipped, P2 merged).
- **Assumes:** the api container applies its schema migrations idempotently at boot and never drops or recreates the `links` table on start, so a row written before a restart survives it. This is what makes the restart-survival scenario a valid persistence proof rather than a fresh-schema coincidence. Validation: `docker-entrypoint.sh` runs `node-pg-migrate up` before `node dist/server.js`, and both migration files note that re-running `up` on an already-migrated database is a safe no-op under node-pg-migrate's advisory lock; confirm both before relying on scenario 6.
- **Assumes:** host port `8080` is free when the suite runs, matching the compose published port. Validation: `docker compose up` in the `before` hook fails with a bind error naming `8080` if it is occupied; the RUNBOOK notes this.

## 8. Done: definition of done

### From WHY
- [ ] An automated suite runs against the live `docker compose` stack over HTTP and imports nothing from `src/`.
- [ ] The suite compares the `Location` header and `code` body byte-exact against the submitted values and follows no redirects (the byte-exact comparison is the oracle; there is no separate normalisation check to write).

### From WHAT (types and interfaces)
- [ ] Base URL is read once from `ACCEPTANCE_BASE_URL`, defaulting to `http://127.0.0.1:8080` (the compose published port); every HTTP call in the suite goes to it, so the default path is exercised by all scenarios and the override is a convenience knob, not a separately gated scenario.
- [ ] The suite adds no runtime dependency to `package.json`; it uses only `node:test`, global `fetch`, and `node:child_process`.
- [ ] The acceptance suite is a single file `test/acceptance/acceptance.test.ts` run at `--test-concurrency=1` via a new `test:acceptance` script, leaving the existing `test` (`test/*.test.ts`) run stack-free.
- [ ] The unit `test` glob (`test/*.test.ts`, shallow) does not match `test/acceptance/acceptance.test.ts`, and the two scripts are separate, so `npm test` never requires Docker; confirmed once at build time by running `npm test` and observing it does not start a stack.

### From HOW (behaviour)
- [ ] `package.json` `scripts.test:acceptance` is exactly `bash scripts/acceptance.sh`, and that script is the only sanctioned entry point; `npm run test:acceptance` is the documented command.
- [ ] `scripts/acceptance.sh` exports `COMPOSE_PROJECT_NAME=link-shortener-acceptance` and a per-run random `POSTGRES_PASSWORD` when unset, runs the suite, captures `rc=$?`, tears down, and `exit "$rc"` so the documented command's exit status equals the runner's.
- [ ] Every `docker compose` call (wrapper and suite) is scoped to the `link-shortener-acceptance` project, so `down -v` never touches another stack.
- [ ] The `before` hook runs `docker compose down -v` (clean slate), `docker compose pull db` (remote db image), and `docker compose build` (api image) untimed, then records `t0`, runs `docker compose up -d`, and blocks on `pollHealthSince(t0, 60000)` so every scenario runs against a proven-healthy stack and the budget is measured from the `up` invocation.
- [ ] Teardown failures (wrapper step 7 and the EXIT trap) print a warning to stderr rather than being silently swallowed.
- [ ] `pollHealth` swallows only connection-level errors and re-throws any other error.
- [ ] The shared `http` helper pins `redirect: "manual"` and every request goes through it.
- [ ] Container control uses `docker compose` in argument-vector form via `child_process`, never a shell string.

### From HOW (scenarios, one test each)
- [ ] Scenario 1: `POST /shorten` with a valid absolute URL → 201 and `code` matches `^[0-9A-Za-z]{7}$`.
- [ ] Scenario 2: `GET /{code}` (no follow) → 302 with `Location` byte-exact equal to the submitted URL.
- [ ] Scenario 2 (supplementary): a percent-encoded URL, written in the test as the literal already-encoded string `"https://example.com/percent?q=a%20b&x=%C3%A9"` (never a decoded Unicode form), round-trips into the `Location` header byte-exact; a second concrete instance of the byte-exact rule, executed by the suite like every other scenario.
- [ ] Scenario 3: `GET /{code}` for a never-issued code → 404.
- [ ] Scenario 4: `ttl_seconds: 1`, wait ≥2s, `GET /{code}` → 404.
- [ ] Scenario 5: same URL shortened twice → both 201, the two `code` values differ.
- [ ] Scenario 6: mint (no TTL), `docker compose stop api` then `docker compose start api` (db and its volume untouched), re-poll healthz, `GET /{code}` → 302 with the original `Location`. Executed by the gate (not a holdout), so the durability goal is proven by every passing run.
- [ ] Scenario 7: healthz reaches 200 within 60s of `docker compose up`, asserted over the `healthElapsedMs` the `before` hook measured.
- [ ] Scenario 8: the suite runs from `npm run test:acceptance`; the wrapper's exit status equals the runner's (captured `rc`, re-exited after teardown), so the command exits non-zero if any scenario fails and zero only when all pass.
- [ ] Scenario 8 oracle (one-time, build-time, documented in the RUNBOOK): injecting a deliberately-failing assertion makes `npm run test:acceptance` exit non-zero, and a clean run exits zero; the out-of-suite check that the exit-code hand-off works, since it cannot be asserted from inside the suite.

### From HOW (edge cases)
- [ ] `pollHealthSince` retries through connection-level errors during startup (inspecting `err.cause?.code`, not `err.code`) and fails only on the deadline.
- [ ] The durability scenario uses `docker compose stop api` then `start api` (not `restart`), leaving `db` and its volume intact, so the api is genuinely down between the two commands.
- [ ] Teardown is idempotent across the `after` hook, the wrapper's step-7 teardown, and the EXIT trap; a teardown failure prints a stderr warning naming the remedy.
- [ ] All scenarios live in one file run at `--test-concurrency=1`, so a single `before`/`after` pair owns the stack lifecycle.

**Integration smoke test.** This is an illustration of the single end-to-end path the one `before()` hook plus the scenarios already run; it is not a second script or a second lifecycle owner. The `before()`/`after()` hooks are the only place `docker compose` lifecycle is driven.

```
PROCEDURE smoke():   # all docker compose calls scoped to COMPOSE_PROJECT_NAME=link-shortener-acceptance
  1. docker compose down -v; docker compose pull db; docker compose build   # clean slate + acquire images, untimed
  2. t0 := now(); docker compose up -d
  3. healthElapsedMs := pollHealthSince(t0, 60000)  -> assert < 60000 (scenario 7); blocks so steps 4+ are healthy
  4. code := mint("https://example.com/x")  -> expect 201 + 7-char base62 (scenario 1)
  5. GET /{code} (manual redirect) -> expect 302, Location == "https://example.com/x" (scenario 2)
  6. docker compose stop api; docker compose start api; pollHealthSince(now(), 60000)
  7. GET /{code} -> expect 302, Location == "https://example.com/x" (scenario 6, durability)
  8. docker compose down -v
  9. wrapper: rc := runner status; exit rc  -> command exit 0 iff every assertion held (scenario 8)
```

## Methodology critique

Right-sized? The unit is one roadmap project, "Acceptance suite and durability proof", carrying its two epics: the harness plus synchronous scenarios and healthz-readiness (`gk-20260831-sw363m`), and the durability and TTL scenarios plus the pass gate (`gk-20260831-7ve8hi`). They always ship together: the pass gate has nothing to gate without the durability and TTL scenarios wired into it, and those scenarios have no harness to run in without the lead epic, so they share one deployable and one definition of done (the eight scenarios). This is a one-to-two-day increment of test-only code, not a multi-week effort.

Workstream fit? The increment is outcome-named (prove the acceptance criteria against the running stack) and cohesive. Nothing here belongs to a different outcome, and it adds no product behaviour, which keeps it cleanly separate from the P1 and P2 feature work it exercises.

Deps surfaced? The project's blocked-by edges on P1 (mint-and-redirect) and P2 (TTL) are satisfied: P1 shipped and P2 merged to `main`. The suite depends on the shipped route surface (`POST /shorten`, `GET /:code`, `GET /healthz`) and the shipped compose topology (`api` + `db`), both named in the reference context and the assumptions with validation notes. The one new external dependency, Docker with the Compose v2 plugin on the host, is called out as an `**Assumes:**` with a validation step.

Risk profile? The two de-risking targets are the container-control scenarios: healthz-within-60s and restart-survival. Both are addressed head-on, each with a named scenario and a failure-mode entry (the reused-stack confound for healthz timing, and the db-also-reset confound for restart-survival). There is no novel external integration warranting a separate spike; `docker compose` and `fetch` are standard.

confidence: high
spec-review: accept (judge, L4-final)
build-tier: standard

```faff-contract:spec-readiness
{ "confidence": "high",
  "decisions": [
    { "marker": "chosen" },
    { "marker": "chosen" },
    { "marker": "chosen" },
    { "marker": "chosen" },
    { "marker": "chosen" },
    { "marker": "chosen" },
    { "marker": "chosen" },
    { "marker": "chosen" },
    { "marker": "assumes" },
    { "marker": "assumes" },
    { "marker": "assumes" },
    { "marker": "assumes" }
  ] }
```
