-- Publisher qualification applications (reviewed by platform admins).
-- user_id references logical app users (stored in runtime JSON / auth); no FK to keep deployment simple.

CREATE TABLE IF NOT EXISTS core_publisher_applications (
    application_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    tenant_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    answers_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    admin_remarks TEXT,
    reviewed_by_user_id TEXT,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT core_publisher_applications_user_unique UNIQUE (user_id)
);

CREATE INDEX IF NOT EXISTS idx_core_publisher_apps_status_created
ON core_publisher_applications (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_core_publisher_apps_user
ON core_publisher_applications (user_id);
