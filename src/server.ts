import { loadConfig } from './config';
import { createPool } from './db';
import { buildApp } from './app';

// Boot: read and validate config, create the pool, then listen. Schema
// migrations run in the container entrypoint before this process starts, so the
// links table already exists by the time the server accepts requests.
async function main(): Promise<void> {
  let config;
  try {
    config = loadConfig();
  } catch (err) {
    // Never include the connection string in the log line.
    process.stderr.write(
      JSON.stringify({ level: 'fatal', msg: (err as Error).message }) + '\n',
    );
    process.exit(1);
    return;
  }

  const pool = createPool(config.databaseUrl);
  const app = buildApp(pool);

  try {
    await app.listen({ port: config.port, host: '0.0.0.0' });
  } catch {
    process.stderr.write(JSON.stringify({ level: 'fatal', msg: 'failed to start server' }) + '\n');
    process.exit(1);
  }
}

void main();
