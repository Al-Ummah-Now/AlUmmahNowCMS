-- Release notes indexer, history, audit log, job queue and per-user unread tracking
-- (AUN-RELEASE-NOTES §2–§4). Worker-owned tables, outside bknd's schema. Expand-only.

CREATE TABLE IF NOT EXISTS release_notes (
   id INTEGER PRIMARY KEY AUTOINCREMENT,
   repo TEXT NOT NULL,
   tag TEXT NOT NULL,
   product TEXT NOT NULL,
   status TEXT NOT NULL DEFAULT 'live',
   published_at TEXT NOT NULL,
   previous_tag TEXT,
   compare_url TEXT,
   release_url TEXT,
   rollback_url TEXT,
   rollback_reason TEXT,
   summary_en TEXT NOT NULL DEFAULT '',
   summary_ar TEXT NOT NULL DEFAULT '',
   summary_missing INTEGER NOT NULL DEFAULT 0,
   highlights_json TEXT NOT NULL DEFAULT '[]',
   technical_json TEXT NOT NULL DEFAULT '[]',
   migrations_json TEXT NOT NULL DEFAULT '[]',
   deployed_json TEXT NOT NULL DEFAULT '[]',
   source TEXT NOT NULL DEFAULT 'asset',
   edited_at TEXT,
   edited_by_id INTEGER,
   edited_by_email TEXT,
   edited_by_name TEXT,
   indexed_at TEXT NOT NULL,
   updated_at TEXT NOT NULL,
   UNIQUE (repo, tag, product)
);
CREATE INDEX IF NOT EXISTS idx_release_notes_published ON release_notes (published_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_release_notes_product ON release_notes (product, published_at DESC);

CREATE TABLE IF NOT EXISTS release_note_edits (
   id INTEGER PRIMARY KEY AUTOINCREMENT,
   release_note_id INTEGER NOT NULL,
   repo TEXT NOT NULL,
   tag TEXT NOT NULL,
   product TEXT NOT NULL,
   actor_id INTEGER,
   actor_email TEXT,
   actor_name TEXT,
   before_json TEXT NOT NULL,
   after_json TEXT NOT NULL,
   created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_release_note_edits_note ON release_note_edits (release_note_id, created_at DESC);

CREATE TABLE IF NOT EXISTS release_index_jobs (
   id TEXT PRIMARY KEY,
   repo TEXT NOT NULL,
   tag TEXT NOT NULL,
   kind TEXT NOT NULL DEFAULT 'tag',
   status TEXT NOT NULL DEFAULT 'queued',
   attempts INTEGER NOT NULL DEFAULT 0,
   max_attempts INTEGER NOT NULL DEFAULT 5,
   next_attempt_at TEXT,
   last_error TEXT,
   logs_json TEXT NOT NULL DEFAULT '[]',
   meta_json TEXT,
   dead_at TEXT,
   resolved_at TEXT,
   trigger TEXT NOT NULL DEFAULT 'cron',
   created_at TEXT NOT NULL,
   updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_release_index_jobs_due ON release_index_jobs (status, next_attempt_at);
CREATE INDEX IF NOT EXISTS idx_release_index_jobs_repo_tag ON release_index_jobs (repo, tag, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_release_index_jobs_dead ON release_index_jobs (dead_at, resolved_at);

CREATE TABLE IF NOT EXISTS release_notes_seen (
   user_id INTEGER PRIMARY KEY,
   last_seen_at TEXT NOT NULL,
   last_seen_tag TEXT,
   updated_at TEXT NOT NULL
);
