# Future Scope: Missing Backend Endpoints

This document tracks backend endpoints that are intentionally not implemented yet, but are required to fully support the remaining UI controls and admin actions in a production-complete way.

## Current State

- Core end-to-end flows are live and API-backed: auth, KB CRUD (current scope), upload, ask, feedback, threads, trust dashboards, drift acknowledge, metering, webhooks.
- UI controls that lacked backend persistence were removed or converted to explicit read-only messaging.
- This avoids synthetic behavior in production mode.

## Priority 0: Global Top-Bar Intent Router

### Why

- The dashboard top bar currently routes all input to query flow, but product intent is dual-mode:
  - knowledge search (navigation/discovery)
  - question answering (AI response path)
- This needs an explicit intent classifier before dispatch.

### Target behavior

- Input classifier decides:
  - `search_intent` -> search KB/catalog entities (not chat history)
  - `question_intent` -> route to query-answer subsystem (later unified with chat/thread/KB/doc refs)
- Return-mode indicator should be visible so users know how input was interpreted.

### Endpoints to add

- `GET /api/search/knowledge?q=&limit=&tenant_id=`
  - Returns KB + doc + author matches (ranked, tenant-scoped).
- `POST /api/router/intent`
  - Body: `{ "text": string }`
  - Returns: `{ "intent": "search" | "question", "confidence": number, "reason": string }`

### Acceptance criteria

- Top bar no longer assumes all input is a question.
- Search mode returns KB/domain results, question mode routes to answer flow.
- Contract covered by frontend integration test and backend acceptance test.

## Priority 1: Admin Dispute Mutation APIs

### Why

- Admin UI can read disputes but cannot perform authoritative dispute lifecycle actions through backend.
- Without these APIs, moderation remains incomplete.

### Endpoints to add

- `POST /api/trust/disputes/{dispute_id}/resolve`
  - Body:
    - `resolution`: string
  - Behavior:
    - Set dispute status to `resolved`
    - Persist `resolution` and `updated_at`
    - Emit usage + webhook + trust event

- `POST /api/trust/disputes/{dispute_id}/dismiss`
  - Body:
    - `reason`: string (optional)
  - Behavior:
    - Set dispute status to `dismissed`
    - Persist `updated_at`
    - Emit usage + webhook + trust event

### Guardrails

- Require write auth and admin role.
- Enforce tenant isolation (`tenant_id` match).
- Return `404` when dispute does not exist in tenant scope.

### Acceptance criteria

- Admin action updates `disputes` read model immediately.
- Action appears in `/api/trust/audit-log`.
- Webhook events emitted with stable event types.

## Priority 2: Profile Settings Mutation APIs

### Why

- UI currently shows profile settings as read-only because mutation endpoints do not exist.

### Endpoints to add

- `PATCH /api/auth/profile`
  - Body:
    - `name`: string (optional)
    - `avatar_url`: string (optional)
  - Behavior:
    - Update user profile in auth store
    - Return updated user payload

- `PATCH /api/auth/password`
  - Body:
    - `current_password`: string
    - `new_password`: string
  - Behavior:
    - Verify current password hash
    - Enforce password policy
    - Rotate credential securely

### Guardrails

- Session token required.
- Rate-limit password changes.
- Audit log entries for profile and password mutations.

### Acceptance criteria

- Settings UI can save profile changes and reflect them after refresh.
- Invalid password update returns explicit validation errors.

## Priority 3: Notification Preferences API

### Why

- Notification toggle controls were removed from UI because no backend persistence exists.

### Endpoints to add

- `GET /api/settings/notifications`
- `PUT /api/settings/notifications`
  - Body:
    - `drift`: boolean
    - `threads`: boolean
    - `validations`: boolean
    - `digest`: boolean

### Persistence

- Per-user, per-tenant preferences table.

### Acceptance criteria

- Preferences survive logout/login and tenant switch boundaries.

## Priority 4: Safety Threshold Settings API

### Why

- Safety sliders in UI were removed because there is no tenant-config endpoint for these knobs.

### Endpoints to add

- `GET /api/settings/safety`
- `PUT /api/settings/safety`
  - Body:
    - `escalation_threshold`: number
    - `drift_sensitivity`: number
    - `min_validators`: integer

### Guardrails

- Admin-only writes.
- Strict validation ranges with clear error messages.

### Acceptance criteria

- Stored values are used by policy/evaluation paths where applicable.
- Changes are visible in trust/admin behavior over time.

## Priority 5: Audit Log Contract Hardening

### Why

- Audit log endpoint exists, but should be formalized for filtering/pagination and long-term retention.

### Endpoint improvements

- `GET /api/trust/audit-log?limit=&cursor=&action=&actor_id=&target_type=`
- Stable ordering, pagination cursor, and documented schema.

### Acceptance criteria

- UI can render large logs without loading everything.
- Contract is tested and documented.

## Suggested Implementation Order

1. Dispute mutation endpoints (unblocks moderation completeness).
2. Profile mutation endpoints (unblocks user settings).
3. Notifications + safety settings persistence.
4. Audit-log filtering/pagination hardening.

## Testing Plan (for all above)

- Add backend acceptance tests per endpoint:
  - auth, role, tenant isolation, invalid input, happy path.
- Add frontend integration checks:
  - UI actions map to API and persist after refresh.
- Add regression tests:
  - no cross-tenant mutation leaks.

