-- AI Study Platform: initial schema for Cloudflare D1.
-- Consolidated final schema (equivalent to the Space's drizzle migrations
-- 0002-0007). Contains no user data and no seed profile: the first visitor
-- creates a learner profile or signs in with Google.
-- Timestamps are epoch milliseconds (INTEGER), matching server/schema.ts.

CREATE TABLE profiles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_key TEXT NOT NULL DEFAULT 'owner',
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#232946',
  category TEXT NOT NULL DEFAULT 'school',
  target_score TEXT NOT NULL DEFAULT '',
  exam_date TEXT,
  language TEXT NOT NULL DEFAULT 'zh-CN',
  privacy_json TEXT NOT NULL DEFAULT '{}',
  pin_salt TEXT,
  pin_hash TEXT,
  pin_fail_count INTEGER NOT NULL DEFAULT 0,
  pin_locked_until INTEGER,
  google_sub TEXT,
  google_email TEXT,
  google_name TEXT,
  google_avatar_blob_key TEXT,
  is_default INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX profiles_owner_key_idx ON profiles (owner_key);
CREATE INDEX profiles_google_sub_idx ON profiles (google_sub);

CREATE TABLE materials (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  profile_id INTEGER NOT NULL DEFAULT 1,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'school',
  subcategory TEXT NOT NULL DEFAULT '',
  target_score TEXT NOT NULL DEFAULT '',
  exam_date TEXT,
  subject TEXT NOT NULL,
  level TEXT NOT NULL DEFAULT '',
  source_text TEXT NOT NULL,
  file_blob_key TEXT,
  file_mime TEXT,
  file_name TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX materials_profile_idx ON materials (profile_id);

CREATE TABLE guides (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  profile_id INTEGER NOT NULL DEFAULT 1,
  material_id INTEGER NOT NULL,
  summary TEXT NOT NULL,
  sections_json TEXT NOT NULL,
  key_terms_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX guides_material_idx ON guides (material_id);

CREATE TABLE flashcards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  profile_id INTEGER NOT NULL DEFAULT 1,
  material_id INTEGER NOT NULL,
  front TEXT NOT NULL,
  back TEXT NOT NULL,
  topic TEXT NOT NULL,
  mastery INTEGER NOT NULL DEFAULT 0,
  interval_days REAL NOT NULL DEFAULT 0,
  due_at INTEGER,
  review_count INTEGER NOT NULL DEFAULT 0,
  last_reviewed_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX flashcards_material_idx ON flashcards (material_id);
CREATE INDEX flashcards_profile_due_idx ON flashcards (profile_id, due_at);

CREATE TABLE question_sets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  profile_id INTEGER NOT NULL DEFAULT 1,
  material_id INTEGER,
  kind TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'school',
  title TEXT NOT NULL,
  subject TEXT NOT NULL,
  time_limit_sec INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX question_sets_profile_idx ON question_sets (profile_id);

CREATE TABLE questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  profile_id INTEGER NOT NULL DEFAULT 1,
  set_id INTEGER NOT NULL,
  stem TEXT NOT NULL,
  options_json TEXT NOT NULL,
  answer_index INTEGER NOT NULL,
  qtype TEXT NOT NULL DEFAULT 'choice',
  answer_text TEXT NOT NULL DEFAULT '',
  acceptable_json TEXT NOT NULL DEFAULT '[]',
  mistake_mastered_at INTEGER,
  explanation TEXT NOT NULL,
  mistake_analysis TEXT NOT NULL,
  topic TEXT NOT NULL,
  difficulty TEXT NOT NULL
);
CREATE INDEX questions_set_idx ON questions (set_id);

CREATE TABLE attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  profile_id INTEGER NOT NULL DEFAULT 1,
  question_id INTEGER NOT NULL,
  set_id INTEGER NOT NULL,
  chosen_index INTEGER NOT NULL,
  chosen_text TEXT NOT NULL DEFAULT '',
  correct INTEGER NOT NULL,
  duration_sec INTEGER NOT NULL DEFAULT 0,
  answered_at INTEGER NOT NULL
);
CREATE INDEX attempts_profile_idx ON attempts (profile_id);
CREATE INDEX attempts_question_idx ON attempts (question_id);

CREATE TABLE tutor_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  profile_id INTEGER NOT NULL DEFAULT 1,
  material_id INTEGER,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE study_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  profile_id INTEGER NOT NULL DEFAULT 1,
  mode TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  ended_at INTEGER NOT NULL,
  items_done INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE listening_materials (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  profile_id INTEGER NOT NULL DEFAULT 1,
  material_id INTEGER,
  set_id INTEGER,
  category TEXT NOT NULL DEFAULT 'school',
  subcategory TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  scenario TEXT NOT NULL DEFAULT '对话',
  difficulty TEXT NOT NULL DEFAULT '中等',
  language TEXT NOT NULL DEFAULT 'en-US',
  source TEXT NOT NULL DEFAULT 'generated',
  lines_json TEXT NOT NULL DEFAULT '[]',
  key_phrases_json TEXT NOT NULL DEFAULT '[]',
  audio_blob_key TEXT,
  audio_mime TEXT,
  audio_name TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE speaking_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  profile_id INTEGER NOT NULL DEFAULT 1,
  material_id INTEGER,
  category TEXT NOT NULL DEFAULT 'school',
  template TEXT NOT NULL,
  prompt TEXT NOT NULL,
  cue_points TEXT NOT NULL DEFAULT '',
  transcript TEXT NOT NULL,
  transcript_source TEXT NOT NULL DEFAULT 'manual',
  duration_sec INTEGER NOT NULL DEFAULT 0,
  wpm INTEGER NOT NULL DEFAULT 0,
  filler_count INTEGER NOT NULL DEFAULT 0,
  score_label TEXT NOT NULL DEFAULT '',
  feedback_json TEXT NOT NULL DEFAULT '{}',
  audio_blob_key TEXT,
  audio_mime TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE writing_drafts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  profile_id INTEGER NOT NULL DEFAULT 1,
  material_id INTEGER,
  category TEXT NOT NULL DEFAULT 'ielts',
  template TEXT NOT NULL DEFAULT 'ielts_task2',
  prompt TEXT NOT NULL DEFAULT '',
  essay TEXT NOT NULL DEFAULT '',
  outline TEXT NOT NULL DEFAULT '',
  mode TEXT NOT NULL DEFAULT 'practice',
  target_score TEXT NOT NULL DEFAULT '',
  parent_attempt_id INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE writing_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  profile_id INTEGER NOT NULL DEFAULT 1,
  material_id INTEGER,
  parent_id INTEGER,
  category TEXT NOT NULL DEFAULT 'ielts',
  template TEXT NOT NULL,
  template_label TEXT NOT NULL DEFAULT '',
  prompt TEXT NOT NULL,
  essay TEXT NOT NULL,
  outline TEXT NOT NULL DEFAULT '',
  mode TEXT NOT NULL DEFAULT 'practice',
  target_score TEXT NOT NULL DEFAULT '',
  word_count INTEGER NOT NULL DEFAULT 0,
  duration_sec INTEGER NOT NULL DEFAULT 0,
  score_label TEXT NOT NULL DEFAULT '',
  score_value REAL,
  score_ratio REAL,
  error_count INTEGER NOT NULL DEFAULT 0,
  feedback_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE shares (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code_hash TEXT NOT NULL,
  owner_profile_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  ref_id INTEGER NOT NULL DEFAULT 0,
  title TEXT NOT NULL DEFAULT '',
  permission TEXT NOT NULL DEFAULT 'view',
  include_json TEXT NOT NULL DEFAULT '{}',
  expires_at INTEGER,
  revoked_at INTEGER,
  view_count INTEGER NOT NULL DEFAULT 0,
  import_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX shares_code_hash_idx ON shares (code_hash);

CREATE TABLE study_groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  owner_profile_id INTEGER NOT NULL,
  invite_code_hash TEXT NOT NULL,
  leaderboard_enabled INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX study_groups_invite_idx ON study_groups (invite_code_hash);

CREATE TABLE group_members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id INTEGER NOT NULL,
  profile_id INTEGER NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',
  joined_at INTEGER NOT NULL
);

CREATE TABLE group_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id INTEGER NOT NULL,
  share_id INTEGER NOT NULL,
  created_by_profile_id INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE group_comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  group_item_id INTEGER NOT NULL,
  profile_id INTEGER NOT NULL,
  kind TEXT NOT NULL DEFAULT 'comment',
  content TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

CREATE TABLE google_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_hash TEXT NOT NULL,
  profile_id INTEGER NOT NULL,
  google_sub TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE auth_nonces (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nonce_hash TEXT NOT NULL,
  viewer_key TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  created_at INTEGER NOT NULL
);
