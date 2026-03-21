# Near-Future Backend Compatibility

This document specifies backend changes required to fully realize the unauth landing and public read-only UX, and related public-facing features. Implement when ready; frontend and stubs are built to this contract.

---

## 1. Public landing and cards

### 1.1 Public landing API (`/api/public/landing`)

**Current shape (keep):**

- `hot_kbs`: array of `{ kb_id, name, description?, domain?, query_count?, tags[] }`
- `hot_authors` / `top_authors`: array of `{ author_id, name, trust_score?, trust_tier? }`
- `discussion_topics`: array of `{ topic, score?, status? }`

**Additions (optional, for richer cards):**

- On each `hot_kbs` item: `doc_count` (number of documents) if not already present.
- On each `discussion_topics` item (future): `thread_id`, `title`, `summary`, `comment_count` when a dedicated public trending-threads API exists so discussion cards can link to `/reader/community/:thread_id` and show more detail.

### 1.2 Public author profile API

**Goal:** Serve read-only public author profile data for `/public/authors/:author_id`.

**Proposed endpoint:** `GET /api/public/authors/:author_id`

**Response shape:**

- `author_id`, `name`, `avatar_url?`, `bio?`, `role?`
- `reputation`: number in [0, 1] (normalize from existing trust_score, e.g. `trust_score / 100`)
- **Stats:** `total_kbs`, `total_docs`, `total_queries`, `average_trust?`
- **Authored KBs:** array of `{ kb_id, name, description?, domain?, query_count?, doc_count?, tags[] }` (same contract as reader KB list items)

**Data source:** Reuse or extend trust/author APIs (`/api/trust/authors`, `/api/trust/users`) or add a dedicated read model; no new auth—endpoint must remain callable unauthenticated.

### 1.3 Public tenant (channel) detail API

**Goal:** Serve read-only tenant/channel detail for `/public/tenants/:tenant_id`.

**Proposed endpoint:** `GET /api/public/tenants/:tenant_id`

**Response shape:**

- `tenant_id`, `name`, `domain`, `plan`, `description?`
- **Owner:** `owner_id?`, `owner_name?` (author id/name; link to `/public/authors/:owner_id`)
- **KBs:** array of `{ kb_id, name, description?, domain?, query_count?, doc_count?, owner_id?, tags[] }` with stats

**Data source:** Same tenant/KB data used by explore-tenants and reader KB listing; filter by `tenant_id`, expose without auth.

### 1.4 Public trending threads (discussion cards)

**Goal:** Allow discussion cards to link to real threads and show comment count, summary, etc.

**Proposed endpoint:** `GET /api/public/trending/threads` or extend `/api/public/landing` with a `trending_threads` array.

**Per-thread shape:**

- `thread_id`, `title`, `summary?`, `topic?`, `score?`, `comment_count?`, `created_at?`
- Optional: `trust` or similar signal for display

**Behavior:** Read-only; no auth. Used to render “Trending discussion” cards that navigate to `/reader/community/:thread_id` (auth required to view thread).


view count algo:

EXPERTEASE_REQUIRE_AUTH=false (default): Requests without a Bearer token still get a dev-style principal inside _authorize (tenant / user from headers or defaults). So the app can call GET /api/knowledgebases/{id} and load the KB payload without a real login, which is why the guest view flow can work end-to-end today in dev.

EXPERTEASE_REQUIRE_AUTH=true: No session and no valid API key → _authorize returns 401 for normal routes. A guest browser then cannot load GET /api/knowledgebases/{id} at all, even if the KB is “public” in your data model. POST /api/public/knowledgebases/{id}/view is only useful if something on the client can first obtain KB data (or you add a public read path, e.g. GET /api/public/knowledgebases/{id}, or relax _authorize for read-only public KBs).

So: the view counter for guests is ready; strict auth + anonymous browsing needs an explicit public GET (or auth rule change) so guests can render the KB page.

---

## 2. Unauthenticated (public) assistant / guide

### 2.1 Public guide LLM and context

**Current:** Canned responses based on intent classification; no LLM, no dynamic context.

**Target:**

- Use an LLM (model from env, e.g. `EXPERTEASE_PUBLIC_GUIDE_LLM_MODEL` or `EXPERTEASE_OPENAI_MODEL`) to answer general platform questions.
- **Context** supplied to the LLM must be maintained separately from core RAG and other assistants:
  - **Platform info:** about, vision, what, why (editable content; source: DB or file-based modules).
  - **Trending summary:** high-level summary of what’s trending *at current time* (e.g. derived from landing `hot_kbs`, `discussion_topics`, `hot_authors`; refreshed periodically or on demand).
  - **Platform guide:** how to use the platform for reader, author, and other workflows (step-by-step, links to signup/explore/FAQ/contact).
- **Tone:** Friendly, like a friend guiding around the platform; not overly formal.
- **Out-of-scope:** When the question is beyond the assistant’s remit (e.g. specific account issues, billing, custom integrations), respond with a short explanation and direct the user to the **contact section** (e.g. “For that, the best next step is to use the Contact section so the team can help you.”).

### 2.2 Public guide data maintenance (dynamic DB workflow)

**Requirement:** A dedicated, modular data workflow for the public guide, separate from core RAG and other assistants.

**Proposed:**

- **Storage:** Separate logical store (DB tables or vector store) for “public guide” content modules, e.g.:
  - `public_guide_platform` (or equivalent): about, vision, what, why, short platform description.
  - `public_guide_sections`: modular blobs (e.g. reader_guide, author_guide, faq_summary) with `key`, `content`, `updated_at`.
  - Optional: vector index over these modules for retrieval-augmented answers (semantic search over guide content before calling LLM).
- **Trending summary:** Either:
  - A cached/scheduled job that writes a “trending summary” text (or structured snippet) into the above store from current `hot_kbs`, `discussion_topics`, `hot_authors`, tenants; or
  - Built on-the-fly at request time from the same APIs and passed as context to the LLM.
- **Maintenance:** Admin or cron updates `public_guide_*` content; no dependency on core KB ingest or tenant RAG pipelines.

### 2.3 Public guide API contract (already used by frontend)

**Endpoint:** `POST /api/public/assistant/ask`

**Request:** `{ "query": string, "options": { "assistant_mode": "public-guide" } }`

**Response:** `{ "answer": string, "confidence": number, "assistant_mode": "public-guide" }`

**Backend behavior (target):** Build context from public guide store + trending summary; call env-configured LLM with system prompt (friendly guide, contact fallback); return synthesized answer and confidence (e.g. from LLM or heuristic).

---

## 3. Contact form

**Goal:** Let visitors send a message to the dev team (name, email, subject, content).

**Proposed endpoint:** `POST /api/public/contact`

**Request body:**

- `name`: string (required)
- `email`: string (required, validated as email)
- `subject`: string (required)
- `content` or `message`: string (required)

**Response (success):** `201 Created` or `200 OK` with `{ "ok": true, "message": "Thanks, we'll get back to you." }`

**Response (validation error):** `400` with error details.

**Backend (future):** Send email to configured dev-team address (e.g. env `EXPERTEASE_CONTACT_EMAIL`), optionally store in DB for tracking; rate-limit by IP or cookie to prevent abuse.

**Frontend:** Form on landing page (name, email, subject, content); submit to this endpoint; show success/error message. Section fits current landing UI and is linkable (e.g. `#contact`).

---

## 4. Auth and routes (no change)

- **Public routes** (no auth): `/`, `/explore/tenants`, `/login`, `/signup`, `/public/authors/:author_id`, `/public/tenants/:tenant_id`.
- **Reader/author routes** (auth required): `/reader/*`, `/author/*`. Unauthenticated users hitting these get redirected to login.
- No change to existing auth guard logic; new public endpoints must remain outside `RequireAuth`.

---

## 5. Summary checklist

| Item | Endpoint / area | Status |
|------|------------------|--------|
| Landing `doc_count` on hot_kbs | `/api/public/landing` | Optional |
| Public author profile | `GET /api/public/authors/:id` | To implement |
| Public tenant detail | `GET /api/public/tenants/:id` | To implement |
| Public trending threads | New or extend landing | To implement |
| Public guide LLM + context | `POST /api/public/assistant/ask` | To implement / extend |
| Public guide content store | DB or file-based modules | To implement |
| Contact form backend | `POST /api/public/contact` | To implement |

Frontend and stubs are built so that when these backend pieces are added, behavior and UI align with this document without breaking changes.
