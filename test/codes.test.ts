import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateCode, CODE_RE, CODE_LENGTH } from '../src/codes';

test('generateCode returns 7 base62 characters', () => {
  for (let i = 0; i < 1000; i++) {
    const code = generateCode();
    assert.equal(code.length, CODE_LENGTH);
    assert.match(code, CODE_RE);
  }
});

test('generateCode does not derive the code from a sequence (codes vary)', () => {
  const seen = new Set<string>();
  for (let i = 0; i < 1000; i++) {
    seen.add(generateCode());
  }
  // 1000 draws from a 3.5-trillion space should be all distinct in practice.
  assert.equal(seen.size, 1000);
});

test('CODE_RE rejects malformed code shapes', () => {
  assert.doesNotMatch('abc', CODE_RE);
  assert.doesNotMatch('abcdefgh', CODE_RE);
  assert.doesNotMatch('abcde-f', CODE_RE);
  assert.doesNotMatch('abcde f', CODE_RE);
});
