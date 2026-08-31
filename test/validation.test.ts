import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateShortenBody, MAX_URL_LENGTH } from '../src/validation';

test('accepts a valid absolute https URL', () => {
  const result = validateShortenBody({ url: 'https://example.com/a/b?c=d' });
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.value.url, 'https://example.com/a/b?c=d');
    assert.equal(result.value.ttlSeconds, null);
  }
});

test('accepts a valid http URL', () => {
  const result = validateShortenBody({ url: 'http://example.com' });
  assert.equal(result.ok, true);
});

test('accepts and preserves a percent-encoded URL byte-for-byte', () => {
  const url = 'https://example.com/p?q=a%20b&x=%C3%A9';
  const result = validateShortenBody({ url });
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.value.url, url);
  }
});

test('accepts a positive integer ttl_seconds', () => {
  const result = validateShortenBody({ url: 'https://example.com', ttl_seconds: 60 });
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.value.ttlSeconds, 60);
  }
});

test('rejects a non-object body as invalid_json', () => {
  assert.deepEqual(validateShortenBody(123), { ok: false, error: 'invalid_json' });
  assert.deepEqual(validateShortenBody('hello'), { ok: false, error: 'invalid_json' });
  assert.deepEqual(validateShortenBody(null), { ok: false, error: 'invalid_json' });
  assert.deepEqual(validateShortenBody([]), { ok: false, error: 'invalid_json' });
});

test('rejects a missing or non-string url as url_required', () => {
  assert.deepEqual(validateShortenBody({}), { ok: false, error: 'url_required' });
  assert.deepEqual(validateShortenBody({ url: 42 }), { ok: false, error: 'url_required' });
});

test('rejects a url of 2049 characters as url_too_long', () => {
  const url = 'https://example.com/' + 'a'.repeat(2049 - 'https://example.com/'.length);
  assert.equal(url.length, 2049);
  assert.deepEqual(validateShortenBody({ url }), { ok: false, error: 'url_too_long' });
});

test('accepts a url of exactly 2048 characters (boundary)', () => {
  const url = 'https://example.com/' + 'a'.repeat(2048 - 'https://example.com/'.length);
  assert.equal(url.length, MAX_URL_LENGTH);
  const result = validateShortenBody({ url });
  assert.equal(result.ok, true);
});

test('rejects a non-http(s) scheme as url_not_absolute_http', () => {
  assert.deepEqual(validateShortenBody({ url: 'javascript:alert(1)' }), {
    ok: false,
    error: 'url_not_absolute_http',
  });
  assert.deepEqual(validateShortenBody({ url: 'data:text/plain,hi' }), {
    ok: false,
    error: 'url_not_absolute_http',
  });
  assert.deepEqual(validateShortenBody({ url: 'file:///etc/passwd' }), {
    ok: false,
    error: 'url_not_absolute_http',
  });
});

test('rejects a relative URL as url_not_absolute_http', () => {
  assert.deepEqual(validateShortenBody({ url: '/just/a/path' }), {
    ok: false,
    error: 'url_not_absolute_http',
  });
});

test('rejects a raw CRLF in the url as url_not_absolute_http', () => {
  assert.deepEqual(validateShortenBody({ url: 'https://example.com/\r\nSet-Cookie: x' }), {
    ok: false,
    error: 'url_not_absolute_http',
  });
});

test('rejects a raw non-ASCII byte in the url as url_not_absolute_http', () => {
  assert.deepEqual(validateShortenBody({ url: 'https://example.com/é' }), {
    ok: false,
    error: 'url_not_absolute_http',
  });
});

test('rejects a non-positive-integer ttl_seconds as ttl_invalid', () => {
  for (const ttl of [0, -1, 1.5, '60', true]) {
    assert.deepEqual(
      validateShortenBody({ url: 'https://example.com', ttl_seconds: ttl }),
      { ok: false, error: 'ttl_invalid' },
      `ttl ${JSON.stringify(ttl)} should be ttl_invalid`,
    );
  }
});
