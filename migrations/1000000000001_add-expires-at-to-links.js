/* eslint-disable */
// node-pg-migrate migration: add a nullable expires_at column to links. The
// column has no default and no backfill, so every row the create-table
// migration already wrote keeps expires_at = NULL (never expires). This
// ALTER TABLE is a metadata-only change that does not rewrite existing rows.
// The filename prefix sorts after 1000000000000, so it applies second; applied
// migrations are tracked in node-pg-migrate's own pgmigrations table under an
// advisory lock, so re-running up is a safe no-op.

exports.up = (pgm) => {
  pgm.sql('ALTER TABLE links ADD COLUMN expires_at TIMESTAMPTZ;');
};

exports.down = (pgm) => {
  pgm.sql('ALTER TABLE links DROP COLUMN expires_at;');
};
