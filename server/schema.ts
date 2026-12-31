import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

const ts = (name: string) => integer(name, { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date());

export const materials = sqliteTable("materials", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull().default(1),
  title: text("title").notNull(),
  category: text("category").notNull().default("school"),
  subcategory: text("subcategory").notNull().default(""),
  targetScore: text("target_score").notNull().default(""),
  examDate: text("exam_date"),
  subject: text("subject").notNull(),
  level: text("level").notNull().default(""),
  sourceText: text("source_text").notNull(),
  fileBlobKey: text("file_blob_key"),
  fileMime: text("file_mime"),
  fileName: text("file_name"),
  createdAt: ts("created_at"),
});

export const guides = sqliteTable("guides", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull().default(1),
  materialId: integer("material_id").notNull(),
  summary: text("summary").notNull(),
  sectionsJson: text("sections_json").notNull(),
  keyTermsJson: text("key_terms_json").notNull(),
  createdAt: ts("created_at"),
});

export const flashcards = sqliteTable("flashcards", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull().default(1),
  materialId: integer("material_id").notNull(),
  front: text("front").notNull(),
  back: text("back").notNull(),
  topic: text("topic").notNull(),
  mastery: integer("mastery").notNull().default(0),
  intervalDays: real("interval_days").notNull().default(0),
  dueAt: integer("due_at", { mode: "timestamp_ms" }),
  reviewCount: integer("review_count").notNull().default(0),
  lastReviewedAt: integer("last_reviewed_at", { mode: "timestamp_ms" }),
  createdAt: ts("created_at"),
});

export const questionSets = sqliteTable("question_sets", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull().default(1),
  materialId: integer("material_id"),
  kind: text("kind", { enum: ["practice", "exam", "mistake_retry", "weak_focus", "listening"] }).notNull(),
  category: text("category").notNull().default("school"),
  title: text("title").notNull(),
  subject: text("subject").notNull(),
  timeLimitSec: integer("time_limit_sec"),
  createdAt: ts("created_at"),
});

export const questions = sqliteTable("questions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull().default(1),
  setId: integer("set_id").notNull(),
  stem: text("stem").notNull(),
  optionsJson: text("options_json").notNull(),
  answerIndex: integer("answer_index").notNull(),
  qtype: text("qtype", { enum: ["choice", "truefalse", "fill", "short"] }).notNull().default("choice"),
  answerText: text("answer_text").notNull().default(""),
  acceptableJson: text("acceptable_json").notNull().default("[]"),
  mistakeMasteredAt: integer("mistake_mastered_at", { mode: "timestamp_ms" }),
  explanation: text("explanation").notNull(),
  mistakeAnalysis: text("mistake_analysis").notNull(),
  topic: text("topic").notNull(),
  difficulty: text("difficulty").notNull(),
});

export const attempts = sqliteTable("attempts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull().default(1),
  questionId: integer("question_id").notNull(),
  setId: integer("set_id").notNull(),
  chosenIndex: integer("chosen_index").notNull(),
  chosenText: text("chosen_text").notNull().default(""),
  correct: integer("correct").notNull(),
  durationSec: integer("duration_sec").notNull().default(0),
  answeredAt: ts("answered_at"),
});

export const tutorMessages = sqliteTable("tutor_messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull().default(1),
  materialId: integer("material_id"),
  role: text("role", { enum: ["user", "assistant"] }).notNull(),
  content: text("content").notNull(),
  createdAt: ts("created_at"),
});

export const studySessions = sqliteTable("study_sessions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull().default(1),
  mode: text("mode").notNull(),
  startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull(),
  endedAt: integer("ended_at", { mode: "timestamp_ms" }).notNull(),
  itemsDone: integer("items_done").notNull().default(0),
});

export const listeningMaterials = sqliteTable("listening_materials", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull().default(1),
  materialId: integer("material_id"),
  setId: integer("set_id"),
  category: text("category").notNull().default("school"),
  subcategory: text("subcategory").notNull().default(""),
  title: text("title").notNull(),
  scenario: text("scenario").notNull().default("对话"),
  difficulty: text("difficulty").notNull().default("中等"),
  language: text("language").notNull().default("en-US"),
  source: text("source", { enum: ["generated", "uploaded"] }).notNull().default("generated"),
  linesJson: text("lines_json").notNull().default("[]"),
  keyPhrasesJson: text("key_phrases_json").notNull().default("[]"),
  audioBlobKey: text("audio_blob_key"),
  audioMime: text("audio_mime"),
  audioName: text("audio_name"),
  createdAt: ts("created_at"),
});

export const speakingAttempts = sqliteTable("speaking_attempts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull().default(1),
  materialId: integer("material_id"),
  category: text("category").notNull().default("school"),
  template: text("template").notNull(),
  prompt: text("prompt").notNull(),
  cuePoints: text("cue_points").notNull().default(""),
  transcript: text("transcript").notNull(),
  transcriptSource: text("transcript_source").notNull().default("manual"),
  durationSec: integer("duration_sec").notNull().default(0),
  wpm: integer("wpm").notNull().default(0),
  fillerCount: integer("filler_count").notNull().default(0),
  scoreLabel: text("score_label").notNull().default(""),
  feedbackJson: text("feedback_json").notNull().default("{}"),
  audioBlobKey: text("audio_blob_key"),
  audioMime: text("audio_mime"),
  createdAt: ts("created_at"),
});

export const writingDrafts = sqliteTable("writing_drafts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull().default(1),
  materialId: integer("material_id"),
  category: text("category").notNull().default("ielts"),
  template: text("template").notNull().default("ielts_task2"),
  prompt: text("prompt").notNull().default(""),
  essay: text("essay").notNull().default(""),
  outline: text("outline").notNull().default(""),
  mode: text("mode", { enum: ["exam", "practice"] }).notNull().default("practice"),
  targetScore: text("target_score").notNull().default(""),
  parentAttemptId: integer("parent_attempt_id"),
  createdAt: ts("created_at"),
  updatedAt: ts("updated_at"),
});

export const writingAttempts = sqliteTable("writing_attempts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull().default(1),
  materialId: integer("material_id"),
  parentId: integer("parent_id"),
  category: text("category").notNull().default("ielts"),
  template: text("template").notNull(),
  templateLabel: text("template_label").notNull().default(""),
  prompt: text("prompt").notNull(),
  essay: text("essay").notNull(),
  outline: text("outline").notNull().default(""),
  mode: text("mode", { enum: ["exam", "practice"] }).notNull().default("practice"),
  targetScore: text("target_score").notNull().default(""),
  wordCount: integer("word_count").notNull().default(0),
  durationSec: integer("duration_sec").notNull().default(0),
  scoreLabel: text("score_label").notNull().default(""),
  scoreValue: real("score_value"),
  scoreRatio: real("score_ratio"),
  errorCount: integer("error_count").notNull().default(0),
  feedbackJson: text("feedback_json").notNull().default("{}"),
  createdAt: ts("created_at"),
});

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export const profiles = sqliteTable("profiles", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  ownerKey: text("owner_key").notNull().default("owner"),
  name: text("name").notNull(),
  color: text("color").notNull().default("#232946"),
  category: text("category").notNull().default("school"),
  targetScore: text("target_score").notNull().default(""),
  examDate: text("exam_date"),
  language: text("language").notNull().default("zh-CN"),
  privacyJson: text("privacy_json").notNull().default("{}"),
  pinSalt: text("pin_salt"),
  pinHash: text("pin_hash"),
  pinFailCount: integer("pin_fail_count").notNull().default(0),
  pinLockedUntil: integer("pin_locked_until", { mode: "timestamp_ms" }),
  googleSub: text("google_sub"),
  googleEmail: text("google_email"),
  googleName: text("google_name"),
  googleAvatarBlobKey: text("google_avatar_blob_key"),
  // Email + password login. email is stored lowercased; passwordHash is a
  // self-describing PBKDF2 string (never plain text). emailVerifiedAt is
  // reserved for a future verification-email flow (not yet sent).
  email: text("email"),
  passwordHash: text("password_hash"),
  passwordFailCount: integer("password_fail_count").notNull().default(0),
  passwordLockedUntil: integer("password_locked_until", { mode: "timestamp_ms" }),
  emailVerifiedAt: integer("email_verified_at", { mode: "timestamp_ms" }),
  isDefault: integer("is_default").notNull().default(0),
  createdAt: ts("created_at"),
  updatedAt: ts("updated_at"),
});

export const shares = sqliteTable("shares", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  codeHash: text("code_hash").notNull(),
  ownerProfileId: integer("owner_profile_id").notNull(),
  kind: text("kind", { enum: ["material", "guide", "cards", "set", "listening", "writing", "progress"] }).notNull(),
  refId: integer("ref_id").notNull().default(0),
  title: text("title").notNull().default(""),
  permission: text("permission", { enum: ["view", "copy", "practice"] }).notNull().default("view"),
  includeJson: text("include_json").notNull().default("{}"),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
  revokedAt: integer("revoked_at", { mode: "timestamp_ms" }),
  viewCount: integer("view_count").notNull().default(0),
  importCount: integer("import_count").notNull().default(0),
  createdAt: ts("created_at"),
});

export const studyGroups = sqliteTable("study_groups", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  ownerProfileId: integer("owner_profile_id").notNull(),
  inviteCodeHash: text("invite_code_hash").notNull(),
  leaderboardEnabled: integer("leaderboard_enabled").notNull().default(0),
  createdAt: ts("created_at"),
});

export const groupMembers = sqliteTable("group_members", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  groupId: integer("group_id").notNull(),
  profileId: integer("profile_id").notNull(),
  role: text("role", { enum: ["admin", "member", "viewer"] }).notNull().default("member"),
  joinedAt: ts("joined_at"),
});

export const groupItems = sqliteTable("group_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  groupId: integer("group_id").notNull(),
  shareId: integer("share_id").notNull(),
  createdByProfileId: integer("created_by_profile_id").notNull(),
  createdAt: ts("created_at"),
});

export const groupComments = sqliteTable("group_comments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  groupItemId: integer("group_item_id").notNull(),
  profileId: integer("profile_id").notNull(),
  kind: text("kind", { enum: ["like", "comment"] }).notNull().default("comment"),
  content: text("content").notNull().default(""),
  createdAt: ts("created_at"),
});

export const googleSessions = sqliteTable("google_sessions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  tokenHash: text("token_hash").notNull(),
  profileId: integer("profile_id").notNull(),
  googleSub: text("google_sub").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  createdAt: ts("created_at"),
});

export const authNonces = sqliteTable("auth_nonces", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  nonceHash: text("nonce_hash").notNull(),
  viewerKey: text("viewer_key").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  usedAt: integer("used_at", { mode: "timestamp_ms" }),
  createdAt: ts("created_at"),
});

export const feedback = sqliteTable("feedback", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id"),
  email: text("email"),
  type: text("type", { enum: ["bug", "suggestion", "other"] }).notNull().default("other"),
  content: text("content").notNull(),
  page: text("page").notNull().default(""),
  status: text("status", { enum: ["unread", "read", "done"] }).notNull().default("unread"),
  viewerKey: text("viewer_key").notNull().default(""),
  createdAt: ts("created_at"),
});

export const authSessions = sqliteTable("auth_sessions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  tokenHash: text("token_hash").notNull(),
  profileId: integer("profile_id").notNull(),
  kind: text("kind").notNull().default("email"),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  createdAt: ts("created_at"),
});
