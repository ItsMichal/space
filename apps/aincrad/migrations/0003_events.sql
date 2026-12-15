-- A timeline of everything that happened in one attempt: start, code and notes snapshots, test runs, AI calls (sent or
-- skipped), the grade. GET /api/attempts/:id/log merges it with ai_calls into one JSON document.
CREATE TABLE IF NOT EXISTS attempt_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  attempt_id INTEGER NOT NULL,
  at TEXT NOT NULL,
  type TEXT NOT NULL,
  data TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS attempt_events_attempt ON attempt_events(attempt_id);
