-- Normalize billing trial reset date defaults/checks to UTC day boundaries.

ALTER TABLE core_billing_wallets
    ALTER COLUMN trial_credits_reset_date
    SET DEFAULT ((NOW() AT TIME ZONE 'UTC')::date);

UPDATE core_billing_wallets
SET
    trial_credits_used_today = CASE
        WHEN trial_credits_reset_date <> ((NOW() AT TIME ZONE 'UTC')::date) THEN 0
        ELSE trial_credits_used_today
    END,
    trial_credits_reset_date = CASE
        WHEN trial_credits_reset_date <> ((NOW() AT TIME ZONE 'UTC')::date) THEN ((NOW() AT TIME ZONE 'UTC')::date)
        ELSE trial_credits_reset_date
    END,
    updated_at = NOW();
