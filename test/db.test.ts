import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Pool } from 'pg';
import { insertLink, findUrlByCode } from '../src/db';

// A capturing stub Pool: it records the SQL text and bound parameters of the one
// query each function issues, and returns a caller-supplied result. The expiry
// behaviour itself is enforced by Postgres (make_interval, now()) and is proven
// by the live holdout scenarios; these tests guard the build-time query
// invariants the spec fixes — the expires_at write on insert and the expiry
// filter on read — so a regression of the query text is caught before CI.
function capturingPool(result: { rowCount: number; rows: unknown[] }): {
  pool: Pool;
  calls: Array<{ text: string; params: unknown[] }>;
} {
  const calls: Array<{ text: string; params: unknown[] }> = [];
  const pool = {
    async query(text: string, params: unknown[]) {
      calls.push({ text, params });
      return result;
    },
  } as unknown as Pool;
  return { pool, calls };
}

// Collapse runs of whitespace so a multi-line SQL string can be matched with
// simple substring assertions regardless of indentation.
function flatten(sql: string): string {
  return sql.replace(/\s+/g, ' ').trim();
}

test('insertLink writes expires_at from the bound ttl and keeps ttl_seconds raw', async () => {
  const { pool, calls } = capturingPool({ rowCount: 1, rows: [] });
  await insertLink(pool, 'Abc123Z', 'https://example.com/a', 60);
  assert.equal(calls.length, 1);
  const text = flatten(calls[0].text);
  assert.match(text, /^INSERT INTO links \(code, url, ttl_seconds, expires_at\)/);
  // The expiry instant is computed with the database clock, not the app clock.
  assert.match(text, /now\(\) \+ make_interval\(secs => \$3::int\)/);
  // A null ttl persists a null expires_at (never expires).
  assert.match(text, /CASE WHEN \$3::int IS NULL THEN NULL/);
  // ttl_seconds continues to store the raw request value; $3 is bound once.
  assert.deepEqual(calls[0].params, ['Abc123Z', 'https://example.com/a', 60]);
});

test('insertLink binds a null ttl through unchanged', async () => {
  const { pool, calls } = capturingPool({ rowCount: 1, rows: [] });
  await insertLink(pool, 'Abc123Z', 'https://example.com/a', null);
  assert.deepEqual(calls[0].params, ['Abc123Z', 'https://example.com/a', null]);
});

test('findUrlByCode filters out expired rows in the resolve query', async () => {
  const { pool, calls } = capturingPool({ rowCount: 1, rows: [{ url: 'https://example.com/a' }] });
  const url = await findUrlByCode(pool, 'Abc123Z');
  assert.equal(url, 'https://example.com/a');
  const text = flatten(calls[0].text);
  assert.match(text, /SELECT url FROM links WHERE code = \$1/);
  assert.match(text, /\(expires_at IS NULL OR expires_at > now\(\)\)/);
  assert.deepEqual(calls[0].params, ['Abc123Z']);
});

test('findUrlByCode returns null when the resolve query matches no row', async () => {
  // An expired row and an unknown code both land here: the query returns no row.
  const { pool } = capturingPool({ rowCount: 0, rows: [] });
  const url = await findUrlByCode(pool, 'Abc123Z');
  assert.equal(url, null);
});
