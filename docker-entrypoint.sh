#!/bin/sh
set -eu

# The api container entrypoint: prove config, apply migrations, then serve.
# depends_on: service_healthy already orders this after the db is accepting
# connections; the bounded retry below rides out a database that is still warming
# up, and restart: on-failure recovers a container that did exit.

if [ -z "${DATABASE_URL:-}" ]; then
  echo '{"level":"fatal","msg":"DATABASE_URL is not set"}' >&2
  exit 1
fi

# node-pg-migrate reads DATABASE_URL from the environment; the connection string
# is never passed as a CLI argument, so it never appears in a process listing.
attempts=0
max_attempts=10
until ./node_modules/.bin/node-pg-migrate up -m migrations; do
  attempts=$((attempts + 1))
  if [ "$attempts" -ge "$max_attempts" ]; then
    echo '{"level":"fatal","msg":"migrations failed after retries"}' >&2
    exit 1
  fi
  echo '{"level":"warn","msg":"migration attempt failed; retrying"}' >&2
  sleep 1
done

exec node dist/server.js
