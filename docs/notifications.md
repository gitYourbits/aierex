# Notifications

## Behavior

- **Discussion activity**: When a **human** posts (or records a resolution) in a thread, every other **participant** and every **owner of a linked KB** receives a notification. In-discussion assistant messages (`assistant-xpert`) do not generate notifications.
- **Document indexed**: When an author’s upload finishes **ingestion in the API process** (today: synchronous in `POST /api/knowledgebases/{kb_id}/documents`), the **KB owner** gets a notification with a link to **manage** that KB.

Internal storage kinds (not shown in the UI): `discussion_message`, `discussion_resolution`, `document_ready`.

## Persistence

- Dedicated SQLite file, default next to the trust DB: `…/expertease_notifications.db`.
- Override with **`EXPERTEASE_NOTIFICATIONS_DB_PATH`**.

## API (authenticated)

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/notifications` | List (`limit`, `unread_only`) |
| GET | `/api/notifications/unread-count` | Badge count |
| PATCH | `/api/notifications/{id}` | Body `{ "read": true }` |
| POST | `/api/notifications/read-all` | Mark all read |

## Background indexing (future)

The codebase includes a generic **job queue** (`expertease.jobs`) for workers; the web API currently runs ingest **inline** on upload. When moving ingest to Redis/Celery/etc., call the same notification emission **once** when the job completes successfully so the author still gets a “document ready” signal.
