CREATE TABLE IF NOT EXISTS entries (
  id          INTEGER PRIMARY KEY,          -- JMdict ent_seq
  kanji       TEXT[] NOT NULL DEFAULT '{}', -- <keb>
  kana        TEXT[] NOT NULL DEFAULT '{}', -- <reb>
  pos         TEXT[] NOT NULL DEFAULT '{}'  -- POS tags (JMdict codes)
);

CREATE TABLE IF NOT EXISTS senses (
  id          BIGSERIAL PRIMARY KEY,
  entry_id    INTEGER REFERENCES entries(id) ON DELETE CASCADE,
  lang        TEXT   NOT NULL DEFAULT 'en',
  gloss       TEXT   NOT NULL,
  sense_index INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_entries_kanji ON entries USING GIN (kanji);
CREATE INDEX IF NOT EXISTS idx_entries_kana  ON entries USING GIN (kana);
CREATE INDEX IF NOT EXISTS idx_senses_gloss  ON senses USING GIN (to_tsvector('simple', gloss));