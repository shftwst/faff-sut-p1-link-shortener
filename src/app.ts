import Fastify, { FastifyInstance, FastifyReply } from 'fastify';
import type { Pool } from 'pg';
import { errorBody, ERROR_STATUS, ErrorCode } from './errors';
import { validateShortenBody } from './validation';
import { generateCode, CODE_RE } from './codes';
import { insertLink, findUrlByCode, UNIQUE_VIOLATION } from './db';

// Reject an oversized body before parsing, bounding a single request's cost
// independently of the 2048-character url cap.
const BODY_LIMIT = 16 * 1024;

// A code collision is astronomically unlikely at 62^7; retry a bounded number of
// times, then surface an internal error rather than looping forever.
const MAX_MINT_ATTEMPTS = 5;

function sendError(reply: FastifyReply, code: ErrorCode): FastifyReply {
  return reply.code(ERROR_STATUS[code]).type('application/json').send(errorBody(code));
}

export function buildApp(pool: Pool): FastifyInstance {
  const app = Fastify({ bodyLimit: BODY_LIMIT, logger: false });

  // Any body-parse, empty-body, or unsupported-media-type error is an invalid
  // JSON request. The error hook keeps SQL text and stack traces out of the
  // response body on every path; an unexpected error becomes a structured 500.
  app.setErrorHandler((err, _req, reply) => {
    const code = (err as { code?: string }).code;
    if (err instanceof SyntaxError || (typeof code === 'string' && code.startsWith('FST_ERR_CTP'))) {
      return sendError(reply, 'invalid_json');
    }
    return sendError(reply, 'internal');
  });

  // An unmatched route still answers with the structured error shape.
  app.setNotFoundHandler((_req, reply) => sendError(reply, 'not_found'));

  app.post('/shorten', async (req, reply) => {
    const validation = validateShortenBody(req.body);
    if (!validation.ok) {
      return sendError(reply, validation.error);
    }
    const { url, ttlSeconds } = validation.value;

    for (let attempt = 0; attempt < MAX_MINT_ATTEMPTS; attempt++) {
      const code = generateCode();
      try {
        await insertLink(pool, code, url, ttlSeconds);
        return reply.code(201).type('application/json').send({ code });
      } catch (err) {
        if ((err as { code?: string }).code === UNIQUE_VIOLATION) {
          continue;
        }
        return sendError(reply, 'internal');
      }
    }
    return sendError(reply, 'internal');
  });

  app.get('/healthz', async (_req, reply) => {
    // Process liveness only; it does not gate on the database connection.
    return reply.code(200).type('application/json').send({ status: 'ok' });
  });

  // Registered after the static /healthz route, which Fastify matches first.
  app.get('/:code', async (req, reply) => {
    const { code } = req.params as { code: string };
    if (!CODE_RE.test(code)) {
      return sendError(reply, 'code_malformed');
    }
    let url: string | null;
    try {
      url = await findUrlByCode(pool, code);
    } catch {
      return sendError(reply, 'internal');
    }
    if (url === null) {
      return sendError(reply, 'not_found');
    }
    // Echo the stored URL byte-for-byte. Mint-time validation guarantees it is
    // printable ASCII, so it round-trips the Location header unchanged and
    // carries no CR/LF to split the response.
    return reply.code(302).header('location', url).send();
  });

  return app;
}
