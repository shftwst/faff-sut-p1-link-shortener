import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Pool } from 'pg';
import { buildApp } from '../src/app';
import { CODE_RE } from '../src/codes';

// A minimal in-memory stand-in for the pg Pool so the full route stack can be
// exercised over Fastify's inject() without a live database. It honours the two
// queries the app issues and simulates the UNIQUE(code) violation.
function fakePool(): Pool {
  const store = new Map<string, string>();
  return {
    async query(text: string, params: unknown[]) {
      if (text.startsWith('INSERT')) {
        const [code, url] = params as [string, string, number | null];
        if (store.has(code)) {
          const err = new Error('duplicate key') as Error & { code: string };
          err.code = '23505';
          throw err;
        }
        store.set(code, url);
        return { rowCount: 1, rows: [] };
      }
      if (text.startsWith('SELECT')) {
        const [code] = params as [string];
        if (store.has(code)) {
          return { rowCount: 1, rows: [{ url: store.get(code) }] };
        }
        return { rowCount: 0, rows: [] };
      }
      return { rowCount: 0, rows: [] };
    },
  } as unknown as Pool;
}

async function mint(app: ReturnType<typeof buildApp>, url: string, ttl?: number): Promise<string> {
  const payload: Record<string, unknown> = { url };
  if (ttl !== undefined) payload.ttl_seconds = ttl;
  const res = await app.inject({ method: 'POST', url: '/shorten', payload });
  assert.equal(res.statusCode, 201);
  const body = res.json() as { code: string };
  assert.match(body.code, CODE_RE);
  return body.code;
}

test('POST /shorten mints a 201 with a 7-char base62 code', async () => {
  const app = buildApp(fakePool());
  await mint(app, 'https://example.com/a/b?c=d');
  await app.close();
});

test('GET /{code} redirects 302 with Location byte-for-byte', async () => {
  const app = buildApp(fakePool());
  const url = 'https://example.com/a/b?c=d';
  const code = await mint(app, url);
  const res = await app.inject({ method: 'GET', url: `/${code}` });
  assert.equal(res.statusCode, 302);
  assert.equal(res.headers.location, url);
  assert.equal(res.body, '');
  await app.close();
});

test('GET /{code} preserves a percent-encoded URL byte-for-byte', async () => {
  const app = buildApp(fakePool());
  const url = 'https://example.com/p?q=a%20b&x=%C3%A9';
  const code = await mint(app, url);
  const res = await app.inject({ method: 'GET', url: `/${code}` });
  assert.equal(res.statusCode, 302);
  assert.equal(res.headers.location, url);
  await app.close();
});

test('the same URL twice yields two different codes', async () => {
  const app = buildApp(fakePool());
  const url = 'https://example.com/same';
  const first = await mint(app, url);
  const second = await mint(app, url);
  assert.notEqual(first, second);
  await app.close();
});

test('GET unknown well-formed code is 404 not_found', async () => {
  const app = buildApp(fakePool());
  const res = await app.inject({ method: 'GET', url: '/Abc123Z' });
  assert.equal(res.statusCode, 404);
  assert.deepEqual(res.json(), {
    error: { code: 'not_found', message: 'No link exists for that code.' },
  });
  await app.close();
});

test('GET malformed code segment is 400 code_malformed', async () => {
  const app = buildApp(fakePool());
  const res = await app.inject({ method: 'GET', url: '/abc' });
  assert.equal(res.statusCode, 400);
  assert.equal((res.json() as { error: { code: string } }).error.code, 'code_malformed');
  await app.close();
});

test('GET /healthz is 200 { status: ok }', async () => {
  const app = buildApp(fakePool());
  const res = await app.inject({ method: 'GET', url: '/healthz' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json(), { status: 'ok' });
  await app.close();
});

test('invalid JSON body is 400 invalid_json', async () => {
  const app = buildApp(fakePool());
  const res = await app.inject({
    method: 'POST',
    url: '/shorten',
    headers: { 'content-type': 'application/json' },
    payload: '{not valid json',
  });
  assert.equal(res.statusCode, 400);
  assert.equal((res.json() as { error: { code: string } }).error.code, 'invalid_json');
  await app.close();
});

test('non-http(s) scheme is 400 url_not_absolute_http', async () => {
  const app = buildApp(fakePool());
  const res = await app.inject({ method: 'POST', url: '/shorten', payload: { url: 'javascript:alert(1)' } });
  assert.equal(res.statusCode, 400);
  assert.equal((res.json() as { error: { code: string } }).error.code, 'url_not_absolute_http');
  await app.close();
});

test('raw CRLF in url is 400 url_not_absolute_http', async () => {
  const app = buildApp(fakePool());
  const res = await app.inject({
    method: 'POST',
    url: '/shorten',
    payload: { url: 'https://example.com/\r\nSet-Cookie: x' },
  });
  assert.equal(res.statusCode, 400);
  assert.equal((res.json() as { error: { code: string } }).error.code, 'url_not_absolute_http');
  await app.close();
});

test('ttl_seconds of 0 is 400 ttl_invalid', async () => {
  const app = buildApp(fakePool());
  const res = await app.inject({
    method: 'POST',
    url: '/shorten',
    payload: { url: 'https://example.com', ttl_seconds: 0 },
  });
  assert.equal(res.statusCode, 400);
  assert.equal((res.json() as { error: { code: string } }).error.code, 'ttl_invalid');
  await app.close();
});

test('ttl_seconds valid is accepted (201)', async () => {
  const app = buildApp(fakePool());
  await mint(app, 'https://example.com', 60);
  await app.close();
});

test('url one over the 2048 limit is 400 url_too_long', async () => {
  const app = buildApp(fakePool());
  const url = 'https://example.com/' + 'a'.repeat(2049 - 'https://example.com/'.length);
  const res = await app.inject({ method: 'POST', url: '/shorten', payload: { url } });
  assert.equal(res.statusCode, 400);
  assert.equal((res.json() as { error: { code: string } }).error.code, 'url_too_long');
  await app.close();
});
