-- Partage public d'un évènement (item 833). Additif, idempotent.
CREATE TABLE IF NOT EXISTS event_shares (
  id serial PRIMARY KEY,
  event_id integer NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE,
  token_hash text NOT NULL UNIQUE,
  created_by integer NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  revoked_at timestamptz
);
CREATE INDEX IF NOT EXISTS event_shares_event_id_idx ON event_shares (event_id);
CREATE UNIQUE INDEX IF NOT EXISTS event_shares_one_live_idx ON event_shares (event_id) WHERE revoked_at IS NULL;
