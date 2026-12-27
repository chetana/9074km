-- Résumé bilingue d'un évènement (item 835). Cache : un texte par évènement, recalculé si inputs_hash change. Additif, idempotent.
CREATE TABLE IF NOT EXISTS event_summaries (
  event_id integer PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
  lang text NOT NULL DEFAULT 'fr',
  fr_text text NOT NULL,
  kh_text text NOT NULL,
  source text NOT NULL,
  model text,
  inputs_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT event_summaries_source_chk CHECK (source IN ('ai', 'template'))
);
