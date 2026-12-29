-- Mystic Myopia schema. Receipts are immutable snapshots; nothing here deletes history.

CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE printer_profiles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  paper_mm INTEGER NOT NULL,
  dots_width INTEGER NOT NULL,        -- actual printable dots, NOT derived from paper width
  cols INTEGER NOT NULL,              -- text columns at normal size
  image_max_height INTEGER NOT NULL,  -- dots
  feed_lines INTEGER NOT NULL,
  cut_supported INTEGER NOT NULL DEFAULT 0,
  dots_per_mm REAL NOT NULL DEFAULT 8
);

CREATE TABLE printers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'mock' CHECK (mode IN ('mock','hardware')),
  profile_id TEXT NOT NULL REFERENCES printer_profiles(id),
  created_at INTEGER NOT NULL
);

CREATE TABLE devices (
  id TEXT PRIMARY KEY,
  printer_id TEXT NOT NULL REFERENCES printers(id),
  name TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,    -- sha256 of the bearer token; token itself is never stored
  last_seen_at INTEGER,
  heartbeat_json TEXT,
  revoked_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE experiences (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,                 -- stored name, e.g. "Magic Squares"
  heading TEXT NOT NULL,              -- receipt heading, e.g. "MYSTIC MAGIC SQUARES"
  description TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT 'star',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','archived')),
  display_order INTEGER NOT NULL DEFAULT 0,
  duration_seconds INTEGER NOT NULL DEFAULT 300,
  min_participants INTEGER NOT NULL DEFAULT 4,
  max_participants INTEGER NOT NULL DEFAULT 6,
  setup TEXT NOT NULL DEFAULT '',
  props TEXT NOT NULL DEFAULT '',
  music TEXT NOT NULL DEFAULT '',
  opening TEXT NOT NULL DEFAULT '',
  closing TEXT NOT NULL DEFAULT '',
  sequence_json TEXT NOT NULL DEFAULT '[]',   -- [{at:"0:00", text:"..."}]
  notes TEXT NOT NULL DEFAULT '',
  revision INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE experience_revisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  experience_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  snapshot_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE assets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT '',
  attribution TEXT NOT NULL DEFAULT '',
  license_note TEXT NOT NULL DEFAULT '',
  original INTEGER NOT NULL DEFAULT 0,   -- 1 = original installation art ("Escher-inspired")
  created_at INTEGER NOT NULL
);

-- Immutable: rows are only ever inserted.
CREATE TABLE asset_versions (
  id TEXT PRIMARY KEY,
  asset_id TEXT NOT NULL REFERENCES assets(id),
  version INTEGER NOT NULL,
  r2_key TEXT NOT NULL,
  mime TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (asset_id, version)
);

CREATE TABLE roles (
  id TEXT PRIMARY KEY,
  experience_id TEXT NOT NULL REFERENCES experiences(id),
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  mission TEXT NOT NULL DEFAULT '',
  instruction TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 1,
  position INTEGER NOT NULL DEFAULT 0,
  art_kind TEXT NOT NULL DEFAULT 'none' CHECK (art_kind IN ('none','magic_square','asset')),
  asset_id TEXT REFERENCES assets(id),    -- latest version is used for FUTURE sessions only
  draw_height_mm INTEGER NOT NULL DEFAULT 0,
  stamp_area INTEGER NOT NULL DEFAULT 0,
  field_label TEXT NOT NULL DEFAULT ''    -- e.g. "MY FIRST ORDER"
);
CREATE INDEX idx_roles_exp ON roles(experience_id, position);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  number INTEGER NOT NULL UNIQUE,
  experience_id TEXT NOT NULL,            -- no FK cascade: experiences are archived, never deleted
  experience_name TEXT NOT NULL,
  heading TEXT NOT NULL,
  participant_count INTEGER NOT NULL,
  role_ids_json TEXT NOT NULL,
  printer_id TEXT NOT NULL REFERENCES printers(id),
  idempotency_key TEXT NOT NULL UNIQUE,
  guide_json TEXT NOT NULL,               -- snapshot of the host guide
  duration_seconds INTEGER NOT NULL,
  timer_state TEXT NOT NULL DEFAULT 'idle' CHECK (timer_state IN ('idle','running','paused','finished')),
  timer_started_at INTEGER,               -- epoch ms of the current running segment
  timer_elapsed_ms INTEGER NOT NULL DEFAULT 0,  -- accumulated before the current segment
  finished_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE receipts (
  id TEXT PRIMARY KEY,
  session_id TEXT REFERENCES sessions(id),   -- NULL for test prints
  position INTEGER NOT NULL,                 -- 1-based guest receipt number
  total INTEGER NOT NULL,
  role_id TEXT,
  role_name TEXT NOT NULL,
  heading TEXT NOT NULL,
  doc_json TEXT NOT NULL,                    -- canonical render document, frozen
  content_hash TEXT NOT NULL,
  layout_version INTEGER NOT NULL,
  asset_version_id TEXT REFERENCES asset_versions(id),
  profile_json TEXT NOT NULL,                -- printer profile snapshot
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_receipts_session ON receipts(session_id, position);

CREATE TABLE print_jobs (
  id TEXT PRIMARY KEY,
  receipt_id TEXT NOT NULL REFERENCES receipts(id),
  session_id TEXT,
  printer_id TEXT NOT NULL REFERENCES printers(id),
  sequence INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('original','reprint','test')),
  state TEXT NOT NULL DEFAULT 'queued' CHECK (state IN
    ('queued','claimed','sending','sent','confirmed','failed','uncertain','cancelled')),
  resolution TEXT,                           -- 'host_marked_received' | 'host_reprinted'
  idempotency_key TEXT NOT NULL UNIQUE,
  claim_token TEXT,
  lease_expires_at INTEGER,
  attempts INTEGER NOT NULL DEFAULT 0,
  mock INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  created_at INTEGER NOT NULL,
  claimed_at INTEGER,
  started_at INTEGER,
  finished_at INTEGER
);
CREATE INDEX idx_jobs_queue ON print_jobs(printer_id, state, created_at, sequence);
CREATE INDEX idx_jobs_session ON print_jobs(session_id);

CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  actor TEXT NOT NULL,                       -- 'volunteer' | 'device:<id>' | 'system'
  action TEXT NOT NULL,
  subject TEXT,
  detail TEXT
);
CREATE INDEX idx_audit_subject ON audit_log(subject);

-- Volunteer auth is intentionally deferred (see docs/AUTH.md). When it lands it adds
-- an auth_sessions table in a new migration; nothing here needs to change.
