import { Pool } from 'pg';

export const UNIQUE_VIOLATION = '23505';

export function createPool(databaseUrl: string): Pool {
  return new Pool({ connectionString: databaseUrl });
}

// Insert one link. Throws a pg error with code UNIQUE_VIOLATION on a code
// collision, which the mint path retries. All values are bound parameters;
// user input is never concatenated into SQL. expires_at is computed in SQL from
// the bound ttl_seconds parameter so the database clock sets it: when
// ttl_seconds is a positive integer it is now() plus that many seconds, and
// when ttl_seconds is null it is null (the code never expires). ttl_seconds
// continues to store the raw request value; $3 is bound once and referenced
// twice.
export async function insertLink(
  pool: Pool,
  code: string,
  url: string,
  ttlSeconds: number | null,
): Promise<void> {
  await pool.query(
    `INSERT INTO links (code, url, ttl_seconds, expires_at)
     VALUES ($1, $2, $3,
             CASE WHEN $3::int IS NULL THEN NULL
                  ELSE now() + make_interval(secs => $3::int) END)`,
    [code, url, ttlSeconds],
  );
}

// Look up the stored URL for a code. Returns null when no row matches, which now
// covers both an unknown code and an expired one: a row matches only when its
// expires_at is null (never expires) or still in the future against the database
// clock. An expired row returns no row, so it reads as 404 exactly like an
// unknown code. The code column is CHAR(7) and every stored code is exactly 7
// characters, so the equality match needs no trimming.
export async function findUrlByCode(pool: Pool, code: string): Promise<string | null> {
  const result = await pool.query<{ url: string }>(
    'SELECT url FROM links WHERE code = $1 AND (expires_at IS NULL OR expires_at > now())',
    [code],
  );
  if (result.rowCount === 0) {
    return null;
  }
  return result.rows[0].url;
}
