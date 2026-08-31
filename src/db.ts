import { Pool } from 'pg';

export const UNIQUE_VIOLATION = '23505';

export function createPool(databaseUrl: string): Pool {
  return new Pool({ connectionString: databaseUrl });
}

// Insert one link. Throws a pg error with code UNIQUE_VIOLATION on a code
// collision, which the mint path retries. All values are bound parameters;
// user input is never concatenated into SQL.
export async function insertLink(
  pool: Pool,
  code: string,
  url: string,
  ttlSeconds: number | null,
): Promise<void> {
  await pool.query('INSERT INTO links (code, url, ttl_seconds) VALUES ($1, $2, $3)', [
    code,
    url,
    ttlSeconds,
  ]);
}

// Look up the stored URL for a code. Returns null when no row matches. The code
// column is CHAR(7) and every stored code is exactly 7 characters, so the
// equality match needs no trimming.
export async function findUrlByCode(pool: Pool, code: string): Promise<string | null> {
  const result = await pool.query<{ url: string }>('SELECT url FROM links WHERE code = $1', [code]);
  if (result.rowCount === 0) {
    return null;
  }
  return result.rows[0].url;
}
