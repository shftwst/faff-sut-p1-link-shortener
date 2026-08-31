import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { compose, config, http, mint, pollHealthSince } from './harness';

// The acceptance suite: all eight PRD scenarios asserted over HTTP against the
// live docker compose stack, in one file run at --test-concurrency=1 so a single
// before/after pair owns the stack lifecycle. Run only through the documented
// command: npm run test:acceptance (which wraps scripts/acceptance.sh).

// Measured once by the before hook and asserted by scenario 7. The before hook
// blocks on it, so every scenario below runs against a proven-healthy stack.
let healthElapsedMs = -1;

before(async () => {
  // Untimed image acquisition, so the 60s budget covers only startup.
  compose('down', '-v'); // clean slate: remove any stray stack and db volume
  compose('pull', 'db'); // fetch only the remote db image (postgres:16-alpine)
  compose('build'); // build the api image now; build is not part of the budget
  // Timed: the readiness gate for every scenario. t0 is recorded immediately
  // before up -d, so the measurement includes container-create and the db
  // healthcheck wait, matching the PRD's "within 60 seconds of docker compose up".
  const t0 = Date.now();
  compose('up', '-d');
  healthElapsedMs = await pollHealthSince(t0, config.healthTimeoutMs);
});

after(() => {
  compose('down', '-v'); // remove containers and the db volume
});

test('scenario 1: POST /shorten with a valid absolute URL returns 201 and a base62 code', async () => {
  const res = await http('POST', '/shorten', { url: 'https://example.com/a/b?c=d' });
  assert.equal(res.status, 201);
  const code = ((await res.json()) as { code: string }).code;
  assert.match(code, /^[0-9A-Za-z]{7}$/);
});

test('scenario 2: GET /{code} returns 302 with the Location header byte-exact', async () => {
  const url = 'https://example.com/a/b?c=d';
  const code = await mint(url);
  const res = await http('GET', `/${code}`);
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), url);
});

test('scenario 2 (supplementary): a percent-encoded URL round-trips into Location byte-exact', async () => {
  // Written as the literal already-encoded string, never a decoded Unicode form.
  const url = 'https://example.com/percent?q=a%20b&x=%C3%A9';
  const code = await mint(url);
  const res = await http('GET', `/${code}`);
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), url);
});

test('scenario 3: GET /{code} for a never-issued code returns 404', async () => {
  // Well-formed 7-char base62 that the suite never mints; a random collision at
  // 62^7 is astronomically unlikely.
  const res = await http('GET', '/AAAAAAA');
  assert.equal(res.status, 404);
});

test('scenario 4: a code minted with ttl_seconds:1 returns 404 after it expires', async () => {
  const code = await mint('https://example.com/ephemeral', 1);
  await new Promise((resolve) => setTimeout(resolve, config.ttlWaitMs));
  const res = await http('GET', `/${code}`);
  assert.equal(res.status, 404);
});

test('scenario 5: the same URL shortened twice yields two different codes', async () => {
  const url = 'https://example.com/same';
  const first = await mint(url);
  const second = await mint(url);
  assert.notEqual(first, second);
});

test('scenario 6: a code survives an api container stop/start (durability)', async () => {
  const url = 'https://example.com/durable';
  const code = await mint(url);
  // stop blocks until the container has exited; start re-executes the entrypoint
  // as a fresh process. db and its volume are untouched, so a 302 after the cycle
  // can only be served from the surviving Postgres row.
  compose('stop', 'api');
  compose('start', 'api');
  await pollHealthSince(Date.now(), config.healthTimeoutMs);
  const res = await http('GET', `/${code}`);
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), url);
});

test('scenario 7: healthz reached 200 within 60s of docker compose up', () => {
  assert.ok(healthElapsedMs >= 0, 'the before hook did not record healthElapsedMs');
  assert.ok(
    healthElapsedMs < config.healthTimeoutMs,
    `healthz took ${healthElapsedMs}ms, over the ${config.healthTimeoutMs}ms budget`,
  );
});
