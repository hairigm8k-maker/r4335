ALTER TABLE forms ADD COLUMN published INTEGER NOT NULL DEFAULT 1 CHECK (published IN (0,1));

CREATE TABLE creator_sessions (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  challenge TEXT UNIQUE NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX creator_sessions_expiry ON creator_sessions(expires);
