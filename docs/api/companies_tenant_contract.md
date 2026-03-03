# Companies and Tenant Contract

## Canonical entities

- **Tenant**: workspace boundary for data, auth, trust, and policy.
- **User membership**: relationship of user to tenant with role (`author`, `reader`, `admin`).
- **Knowledgebase**: tenant-scoped knowledge unit managed by authors.
- **Thread/Trust artifacts**: tenant-scoped validation and governance signals.

## Role model

- `author`: can create/manage KBs and represent authored knowledge in community.
- `reader`: can consume feeds, query, discuss, and create community threads/messages.
- `admin`: operational governance inside tenant.

## Backward compatibility mapping

- legacy `expert` -> `author`
- legacy `member` -> `reader`

## Isolation guarantees

- Every read/write path is evaluated against tenant membership.
- Header/body tenant mismatch returns `403`.
- Cross-tenant resource access is rejected consistently.

## Future company mapping (Phase 2)

- `company` will map to one or more `tenant` workspaces.
- Company dashboard aggregates selected tenant telemetry with explicit allow-lists.
