-- Qualité des photos (item 837). Cache d'analyse : une ligne par fichier, recalculée seulement à la demande. Additif, idempotent.
CREATE TABLE IF NOT EXISTS media_quality (
  media_path text PRIMARY KEY,
  dhash text,
  sharpness real,
  brightness real,
  width int,
  height int,
  bytes bigint,
  analyzed_at timestamptz NOT NULL DEFAULT now(),
  error text
);
