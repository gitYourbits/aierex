# Endpoint Catalog (Current Phase 1)

## Public

- `GET /api/public/landing`
- `GET /api/public/tenants`
- `POST /api/public/assistant/ask`

## Auth and workspace

- `POST /api/auth/signup`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `GET /api/auth/tenants`
- `POST /api/auth/switch-tenant`
- `POST /api/auth/workspaces`

## Knowledgebase

- `GET /api/knowledgebases`
- `POST /api/knowledgebases`
- `GET /api/knowledgebases/{kb_id}`
- `GET /api/knowledgebases/{kb_id}/documents`
- `POST /api/knowledgebases/{kb_id}/documents`
- `GET /api/knowledgebases/{kb_id}/ingestion`
- `GET /api/knowledgebases/{kb_id}/authors`
- `GET /api/knowledgebases/{kb_id}/trust-signals`

## Query and chat

- `POST /api/router/intent`
- `GET /api/search/knowledge`
- `GET /api/feed/knowledgebases`
- `POST /api/query/ask`
- `POST /api/query/feedback`
- `GET /api/chats`
- `POST /api/chats`
- `GET /api/chats/{chat_id}`
- `PATCH /api/chats/{chat_id}`
- `DELETE /api/chats/{chat_id}`
- `GET /api/chats/{chat_id}/messages`

## Community

- `GET /api/feed/threads`
- `GET /api/threads`
- `POST /api/threads`
- `GET /api/threads/{thread_id}`
- `GET /api/threads/{thread_id}/messages`
- `POST /api/threads/{thread_id}/messages`
- `POST /api/threads/{thread_id}/resolve`

## Trust and operations

- `GET /api/trust/authors`
- `GET /api/trust/kbs`
- `GET /api/trust/users`
- `GET /api/trust/drift-alerts`
- `POST /api/trust/drift-alerts/{alert_id}/ack`
- `GET /api/trust/disputes`
- `GET /api/trust/audit-log`
- `GET /api/trust/dashboard/kpis`
- `GET /api/trust/dashboard/activity`
- `GET /api/metering/usage`
- `GET /api/webhooks/events`
