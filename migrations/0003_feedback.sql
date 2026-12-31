-- User feedback (bug reports / suggestions). Anyone may submit; only the
-- site owner (profile email jeffrey696909@gmail.com) can list/manage them,
-- enforced server-side in server/actions.ts.
-- viewer_key identifies the submitting browser for simple rate limiting.
CREATE TABLE feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  profile_id INTEGER,
  email TEXT,
  type TEXT NOT NULL DEFAULT 'other',
  content TEXT NOT NULL,
  page TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'unread',
  viewer_key TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX feedback_created_idx ON feedback (created_at);
CREATE INDEX feedback_status_idx ON feedback (status);
CREATE INDEX feedback_viewer_idx ON feedback (viewer_key, created_at);
