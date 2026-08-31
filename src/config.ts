export interface Config {
  databaseUrl: string;
  port: number;
}

// Read configuration from the environment. DATABASE_URL is required; the process
// must exit non-zero at boot when it is unset. The connection string is never
// echoed back in an error message, so it can never reach a log.
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const databaseUrl = env.DATABASE_URL;
  if (databaseUrl === undefined || databaseUrl.trim() === '') {
    throw new Error('DATABASE_URL is not set');
  }

  let port = 8080;
  const portRaw = env.PORT;
  if (portRaw !== undefined && portRaw !== '') {
    const parsed = Number(portRaw);
    if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 65535) {
      throw new Error('PORT is not a valid TCP port');
    }
    port = parsed;
  }

  return { databaseUrl, port };
}
