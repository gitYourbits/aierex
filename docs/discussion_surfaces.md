# Discussions and threads (product surfaces)

ExpertEase distinguishes **where** a discussion is listed in the UI. All types share the same underlying thread model and open the same detail route (`/community/:thread_id`).

## Surfaces

| Surface | Route | API feed `view` | Meaning |
|--------|--------|-----------------|--------|
| Home → Discussions | `/home` (tab) | `explore` | Platform-wide threads the user has **not** yet participated in (starter or messages). |
| Social → Discussions | `/community` | `social` | Threads the user **has** participated in. |
| Social → Threads | `/threads` | `my_ideas` (list) | **Thread posts** (`discussion_source=idea_post`): short standalone ideas; no KB linkage; first message is the body. |
| Author Studio → Discussions | `/discussions` | `author` | Threads **linked to the author’s work**: KB ids owned by the user, `kb_author_id` reference, or a reader chat scoped to their KB. |

## Backend

- `GET /api/feed/threads?view=explore|social|author|my_ideas` — optional `category` slug filters by thread tags.
- `POST /api/threads` — `discussion_source`: `community` (default) or `idea_post`. For `idea_post`, `content` is required and `kb_ids` must be empty. An initial message is created from `content`.
- `thread_meta` stores `discussion_source`, `participant_ids` (maintained on post/resolve), `updated_at`, and existing `kb_ids` / `references`.

## Frontend

- Cards use `DiscussionThreadCard` (preview, tags, thread-post / KB-linked badges).
- Detail page back navigation uses router `state.discussionBack` when opened from a feed; otherwise defaults to `/community`.
