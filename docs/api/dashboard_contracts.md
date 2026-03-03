# Dashboard Contracts

## Author dashboard

Primary sources:

- `GET /api/trust/dashboard/kpis`
- `GET /api/trust/dashboard/activity`
- `GET /api/trust/authors`
- `GET /api/trust/kbs`
- `GET /api/trust/users`

### KPI row contract

- `label`: string
- `value`: number
- `trend`: `up | down | stable`
- `icon`: string
- `delta`: number
- `delta_label`: string

## Reader dashboard

Primary sources:

- `GET /api/feed/knowledgebases`
- `GET /api/feed/threads`
- `GET /api/chats`
- `GET /api/trust/dashboard/activity`

## Feed ranking semantics

- recency-weighted usage events
- domain/tag overlap with user interaction history
- trust-weighted KB baseline score

## Pagination and filtering (Phase 2 extension)

- Current phase uses bounded `limit`.
- Phase 2 will add cursor pagination and filter contracts per endpoint.
