CREATE TABLE reports (
  id INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE, owner TEXT NOT NULL, kind TEXT NOT NULL,
  x INTEGER NOT NULL, y INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'assigned', 'fixed', 'rejected')),
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX reports_kind ON reports (kind, status, x);
CREATE TABLE votes (report_id INTEGER NOT NULL REFERENCES reports (id), voter TEXT NOT NULL, PRIMARY KEY (report_id, voter)) WITHOUT ROWID;
