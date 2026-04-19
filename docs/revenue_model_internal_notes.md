# Revenue model internal notes

Operator-facing summary for the current billing MVP.

**Full formulas, settlement, and metering parameters:** [`internal_algorithms_and_monetization.md`](./internal_algorithms_and_monetization.md).

## Core principles

- Ledger-first accounting: immutable debit/earning rows.
- Deterministic token-to-credit conversion (ceiling).
- Paid surface is restricted to desk-linked chat requests.
- Per-user/per-publisher allocation is persisted and auditable.

## Data stores

- Postgres tables (`core_billing_*`) when `EXPERTEASE_POSTGRES_DSN` is configured.
- JSON fallback in runtime state when Postgres is not configured.

## Safety checks

- Usage debit idempotency key uniqueness.
- Earnings allocation guardrail: payout never exceeds allocable subtotal.
- Admin reconcile endpoint available for read-only recompute checks.

## Payment status

- Quote and purchase-intent persistence are active.
- Gateway execution and capture remain `coming soon`.
