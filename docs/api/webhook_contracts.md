# Webhook Contracts

## Current event feed endpoint

- `GET /api/webhooks/events`

## Event envelope

- `event_id`: string
- `event_type`: string
- `tenant_id`: string
- `payload`: object
- `status`: `queued | delivered | failed` (implementation-dependent)
- `created_at`: ISO timestamp

## Event families in use

- `query.*`
- `validation.*`
- `thread.*`
- `drift.*`

## Delivery model (current)

- Events are recorded in backend event storage and exposed for polling.

## Phase 2 hardening targets

- signed deliveries (HMAC),
- retry policy with backoff,
- dead-letter handling,
- idempotency guidance for consumers.
