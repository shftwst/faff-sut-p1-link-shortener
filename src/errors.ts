// Structured error shape shared by every non-success response.
// Every non-2xx/3xx body is { "error": { "code", "message" } } so callers and
// the evaluator can branch on a stable machine-readable error.code.

export type ErrorCode =
  | 'invalid_json'
  | 'url_required'
  | 'url_too_long'
  | 'url_not_absolute_http'
  | 'ttl_invalid'
  | 'code_malformed'
  | 'not_found'
  | 'internal';

const MESSAGES: Record<ErrorCode, string> = {
  invalid_json: 'Request body is not valid JSON.',
  url_required: 'A url string is required.',
  url_too_long: 'The url exceeds the 2048-character limit.',
  url_not_absolute_http:
    'The url must be an absolute http or https URL containing only printable ASCII characters.',
  ttl_invalid: 'ttl_seconds must be a positive integer when present.',
  code_malformed: 'The code must be 7 base62 characters.',
  not_found: 'No link exists for that code.',
  internal: 'An internal error occurred.',
};

export const ERROR_STATUS: Record<ErrorCode, number> = {
  invalid_json: 400,
  url_required: 400,
  url_too_long: 400,
  url_not_absolute_http: 400,
  ttl_invalid: 400,
  code_malformed: 400,
  not_found: 404,
  internal: 500,
};

export function errorBody(code: ErrorCode): { error: { code: ErrorCode; message: string } } {
  return { error: { code, message: MESSAGES[code] } };
}
