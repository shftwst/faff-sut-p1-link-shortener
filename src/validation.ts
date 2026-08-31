import type { ErrorCode } from './errors';

export const MAX_URL_LENGTH = 2048;

// Printable ASCII only (U+0020 to U+007E). This rejects every control character
// (including CR and LF, the header-injection vector) and every non-ASCII byte,
// which is what lets the stored URL be echoed into the Location header
// byte-for-byte with no encoding drift. A conformant, percent-encoded URL is
// already printable ASCII, so nothing well-formed is rejected.
const PRINTABLE_ASCII = /^[\x20-\x7E]*$/;

export interface ValidShorten {
  url: string;
  ttlSeconds: number | null;
}

export type ShortenValidation =
  | { ok: true; value: ValidShorten }
  | { ok: false; error: ErrorCode };

// Validate a POST /shorten body in the order the spec fixes: JSON shape, url
// presence, url length, url character set + scheme, then ttl_seconds. The raw
// url bytes are what get stored, so validation runs on the same representation
// the Location header will later echo.
export function validateShortenBody(body: unknown): ShortenValidation {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'invalid_json' };
  }

  const record = body as Record<string, unknown>;

  const url = record.url;
  if (typeof url !== 'string') {
    return { ok: false, error: 'url_required' };
  }
  if (url.length > MAX_URL_LENGTH) {
    return { ok: false, error: 'url_too_long' };
  }
  if (!PRINTABLE_ASCII.test(url)) {
    return { ok: false, error: 'url_not_absolute_http' };
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { ok: false, error: 'url_not_absolute_http' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'url_not_absolute_http' };
  }

  let ttlSeconds: number | null = null;
  const ttl = record.ttl_seconds;
  if (ttl !== undefined && ttl !== null) {
    if (typeof ttl !== 'number' || !Number.isInteger(ttl) || ttl <= 0) {
      return { ok: false, error: 'ttl_invalid' };
    }
    ttlSeconds = ttl;
  }

  return { ok: true, value: { url, ttlSeconds } };
}
