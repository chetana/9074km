-- Cadeaux du coffre (chronologie des cadeaux et des petites attentions). Idempotent, non destructif.
-- Une instruction par bloc terminé par un point-virgule en fin de ligne (découpage par coffre-db.ts).
CREATE TABLE IF NOT EXISTS gifts (
  id serial PRIMARY KEY,
  date_start date NOT NULL,
  title text NOT NULL,
  title_kh text,
  story text,
  story_kh text,
  giver text NOT NULL DEFAULT 'nous',
  giver_label text,
  kind text NOT NULL DEFAULT 'cadeau',
  media jsonb NOT NULL DEFAULT '[]',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  CONSTRAINT gifts_giver_chk CHECK (giver IN ('chetana', 'lys', 'nous', 'autres')),
  CONSTRAINT gifts_kind_chk CHECK (kind IN ('attention', 'cadeau', 'souvenir'))
);
CREATE INDEX IF NOT EXISTS gifts_date_start_idx ON gifts (date_start ASC);
CREATE INDEX IF NOT EXISTS gifts_deleted_at_idx ON gifts (deleted_at);
