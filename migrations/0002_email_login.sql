-- Email + password login (coexists with Google sign-in and PIN profiles).
-- email is stored lowercased; the unique index is case-insensitive.
-- password_hash holds a self-describing PBKDF2 string:
--   pbkdf2-sha256$<iterations>$<salt-hex>$<hash-hex>
-- email_verified_at is reserved for a future verification-email flow;
-- no verification or password-reset email is sent yet.
ALTER TABLE profiles ADD COLUMN email TEXT;
ALTER TABLE profiles ADD COLUMN password_hash TEXT;
ALTER TABLE profiles ADD COLUMN password_fail_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE profiles ADD COLUMN password_locked_until INTEGER;
ALTER TABLE profiles ADD COLUMN email_verified_at INTEGER;
CREATE UNIQUE INDEX profiles_email_unique_idx ON profiles (lower(email)) WHERE email IS NOT NULL;

CREATE TABLE auth_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_hash TEXT NOT NULL,
  profile_id INTEGER NOT NULL,
  kind TEXT NOT NULL DEFAULT 'email',
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX auth_sessions_token_hash_idx ON auth_sessions (token_hash);
CREATE INDEX auth_sessions_profile_idx ON auth_sessions (profile_id);
