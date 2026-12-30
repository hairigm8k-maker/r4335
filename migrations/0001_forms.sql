CREATE TABLE forms (
  slug TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  form TEXT NOT NULL,
  destinations TEXT,
  channels TEXT NOT NULL DEFAULT '[]',
  open INTEGER NOT NULL DEFAULT 1,
  updated INTEGER NOT NULL
);
CREATE INDEX forms_owner ON forms(owner, updated DESC);
CREATE TABLE answers (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL REFERENCES forms(slug) ON DELETE CASCADE,
  created INTEGER NOT NULL,
  entries TEXT NOT NULL,
  deliveries TEXT NOT NULL
);
CREATE INDEX answers_slug ON answers(slug, created DESC);
