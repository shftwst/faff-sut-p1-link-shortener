import { execFileSync } from 'node:child_process';

// Shared harness for the acceptance suite. It owns the base URL, an HTTP helper
// that never follows redirects, a mint helper, a health poll, and the docker
// compose control surface. The suite imports nothing from src/; every scenario is
// asserted over HTTP against the running stack.

export const config = {
  // The origin the suite sends HTTP to. Default matches the compose published
  // port so the documented command needs no setup; an operator can override it.
  baseUrl: process.env.ACCEPTANCE_BASE_URL ?? 'http://127.0.0.1:8080',
  // The scenario-7 budget, fixed by the PRD: healthz must answer within 60s of up.
  healthTimeoutMs: 60000,
  // The scenario-4 wait: over the 1s TTL plus a clock-skew margin.
  ttlWaitMs: 2500,
};

// The 7-character base62 code contract, matched byte-exact against the PRD regex.
export const CODE_RE = /^[0-9A-Za-z]{7}$/;

// Connection- and DNS-phase error codes a still-booting container or an
// unresolved compose network throws. Node's global fetch (undici) reports the
// real code on err.cause.code, not err.code; a TypeError carrying one of these
// means "not up yet", so the health poll retries. Anything else is a genuine
// fault and is re-thrown so a broken api surfaces instead of looking transient.
const CONNECTION_ERROR_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ECONNABORTED',
  'ENOTFOUND',
  'EAI_AGAIN',
  'UND_ERR_SOCKET',
]);

// One request path for the whole suite. redirect: "manual" is pinned here so no
// scenario can accidentally follow the 302 and lose the raw Location header.
export function http(method: string, path: string, body?: unknown): Promise<Response> {
  return fetch(config.baseUrl + path, {
    method,
    redirect: 'manual',
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export async function mint(url: string, ttlSeconds?: number): Promise<string> {
  const body = ttlSeconds === undefined ? { url } : { url, ttl_seconds: ttlSeconds };
  const res = await http('POST', '/shorten', body);
  if (res.status !== 201) {
    throw new Error(`mint: expected 201, got ${res.status}`);
  }
  const code = ((await res.json()) as { code: string }).code;
  if (!CODE_RE.test(code)) {
    throw new Error(`mint: code ${JSON.stringify(code)} does not match ${CODE_RE}`);
  }
  return code;
}

function connectionErrorCode(err: unknown): string | undefined {
  return (err as { cause?: { code?: string } } | undefined)?.cause?.code;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Poll GET /healthz until it returns 200, measured from the caller's origin t0
// (the docker compose up invocation time), not from now(). Returns the elapsed
// milliseconds on the first 200; throws once deadlineMs elapses, so a stack that
// never becomes healthy fails the suite loudly rather than as a later scenario's
// confusing connection error.
export async function pollHealthSince(t0: number, deadlineMs: number): Promise<number> {
  for (;;) {
    try {
      const res = await http('GET', '/healthz');
      if (res.status === 200) {
        return Date.now() - t0;
      }
    } catch (err) {
      const code = connectionErrorCode(err);
      if (code === undefined || !CONNECTION_ERROR_CODES.has(code)) {
        throw err;
      }
      // connection-level error while the container is still starting: retry.
    }
    if (Date.now() - t0 >= deadlineMs) {
      throw new Error(`healthz did not reach 200 within ${deadlineMs}ms of docker compose up`);
    }
    await sleep(500);
  }
}

// Container control via the docker compose CLI in argument-vector form: no shell,
// no interpolation of test data into a command string. COMPOSE_PROJECT_NAME
// (exported by scripts/acceptance.sh) scopes every call to the suite's own stack,
// so up/stop/start/down -v never touch another project.
export function compose(...args: string[]): void {
  execFileSync('docker', ['compose', ...args], { stdio: 'inherit' });
}
