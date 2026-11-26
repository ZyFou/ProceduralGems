-- Package versions shown on the website. `version` is a SemVer string; ordering
-- is done in application code because SQLite cannot sort SemVer.
CREATE TABLE versions (
  version      TEXT PRIMARY KEY NOT NULL,
  channel      TEXT NOT NULL DEFAULT 'latest' CHECK (channel IN ('latest', 'next')),
  status       TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'deprecated', 'yanked')),
  notes        TEXT NOT NULL DEFAULT '',
  git_sha      TEXT,
  size_bytes   INTEGER CHECK (size_bytes IS NULL OR size_bytes >= 0),
  gzip_bytes   INTEGER CHECK (gzip_bytes IS NULL OR gzip_bytes >= 0),
  published_at TEXT,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

-- Usage events. No raw IP address or user agent is ever stored: `visitor_hash`
-- is an HMAC whose scope rotates every UTC day, so a visitor cannot be joined
-- across days.
CREATE TABLE events (
  id            INTEGER PRIMARY KEY,
  kind          TEXT NOT NULL CHECK (kind IN ('pageview', 'event')),
  name          TEXT NOT NULL,
  path          TEXT NOT NULL,
  referrer_host TEXT,
  version       TEXT,
  visitor_hash  BLOB NOT NULL,
  day           TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE INDEX events_day ON events (day);
CREATE INDEX events_kind_day ON events (kind, day);
CREATE INDEX events_name_day ON events (name, day);

-- One row per admin or CI write.
CREATE TABLE audit_log (
  id         INTEGER PRIMARY KEY,
  action     TEXT NOT NULL,
  target     TEXT,
  metadata   TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE INDEX audit_log_created_at ON audit_log (created_at);
