-- Billing + earnings ledger foundation (placeholder payment execution).

CREATE TABLE IF NOT EXISTS core_billing_wallets (
    user_id TEXT PRIMARY KEY,
    purchased_credits INT NOT NULL DEFAULT 0,
    purchased_credits_used INT NOT NULL DEFAULT 0,
    trial_credits_daily INT NOT NULL DEFAULT 15,
    trial_credits_used_today INT NOT NULL DEFAULT 0,
    trial_credits_reset_date DATE NOT NULL DEFAULT ((NOW() AT TIME ZONE 'UTC')::date),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS core_billing_purchase_lots (
    lot_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    credits_added INT NOT NULL,
    unit_price_cents INT NOT NULL,
    subtotal_cents INT NOT NULL,
    tax_cents INT NOT NULL DEFAULT 0,
    gateway_fee_cents INT NOT NULL DEFAULT 0,
    total_cents INT NOT NULL,
    currency TEXT NOT NULL DEFAULT 'USD',
    region_code TEXT NOT NULL DEFAULT 'GLOBAL',
    status TEXT NOT NULL DEFAULT 'pending',
    payment_provider TEXT NOT NULL DEFAULT 'coming_soon',
    metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_core_billing_lots_user_created
ON core_billing_purchase_lots (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS core_billing_usage_debits (
    debit_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    tenant_id TEXT NOT NULL,
    query_id TEXT NOT NULL,
    chat_id TEXT,
    kb_id TEXT,
    owner_user_id TEXT,
    debit_credits INT NOT NULL,
    debit_source TEXT NOT NULL,
    input_tokens INT NOT NULL DEFAULT 0,
    output_tokens INT NOT NULL DEFAULT 0,
    total_tokens INT NOT NULL DEFAULT 0,
    idempotency_key TEXT NOT NULL,
    metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT core_billing_usage_debits_idempotency_unique UNIQUE (idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_core_billing_debits_user_created
ON core_billing_usage_debits (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_core_billing_debits_owner_created
ON core_billing_usage_debits (owner_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS core_billing_publisher_earnings (
    earning_id TEXT PRIMARY KEY,
    publisher_user_id TEXT NOT NULL,
    consumer_user_id TEXT NOT NULL,
    lot_id TEXT NOT NULL,
    debit_id TEXT NOT NULL,
    usage_share_pct DOUBLE PRECISION NOT NULL,
    payout_rate_pct INT NOT NULL,
    gross_cents INT NOT NULL,
    payout_cents INT NOT NULL,
    metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT core_billing_publisher_earnings_unique UNIQUE (lot_id, debit_id, publisher_user_id)
);

CREATE INDEX IF NOT EXISTS idx_core_billing_earnings_publisher_created
ON core_billing_publisher_earnings (publisher_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS core_billing_payout_profiles (
    publisher_user_id TEXT PRIMARY KEY,
    account_holder_name TEXT NOT NULL DEFAULT '',
    bank_name TEXT NOT NULL DEFAULT '',
    account_last4 TEXT NOT NULL DEFAULT '',
    ifsc_or_routing_hint TEXT NOT NULL DEFAULT '',
    country_code TEXT NOT NULL DEFAULT 'IN',
    verification_status TEXT NOT NULL DEFAULT 'pending',
    notes TEXT NOT NULL DEFAULT '',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
