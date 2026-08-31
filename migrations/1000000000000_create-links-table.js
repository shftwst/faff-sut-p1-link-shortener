/* eslint-disable */
// node-pg-migrate migration: create the links table. Applied migrations are
// tracked in node-pg-migrate's own pgmigrations table under an advisory lock,
// so re-running `up` on an already-migrated database is a safe no-op.

exports.up = (pgm) => {
  pgm.sql(`
    CREATE TABLE links (
      id          BIGSERIAL PRIMARY KEY,
      code        CHAR(7) NOT NULL UNIQUE,
      url         TEXT NOT NULL,
      ttl_seconds INTEGER,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
};

exports.down = (pgm) => {
  pgm.sql('DROP TABLE IF EXISTS links;');
};
