# Assistants (four surfaces)

| Assistant | Audience | Entry | Backend | Grounding |
|-----------|----------|--------|---------|-------------|
| **Public guide** | Visitors | Landing page | `POST /api/public/assistant/ask` | Platform copy + trending summary; LLM via `EXPERTEASE_ENABLE_PUBLIC_GUIDE_LLM` |
| **Platform (personal)** | Signed-in users | Top bar query → `/assistant`, `POST /api/assistant/reader/ask` | `expertease.assistants.personal` | User context bundle (profile, subscriptions, engagement, manageable KBs, discussions); LLM via `EXPERTEASE_ENABLE_PLATFORM_ASSISTANT_LLM` |
| **Core KB RAG** | Signed-in | KB chat / `POST /api/query/ask` | Existing pipeline | Documents + retrieval |
| **Xpert (in-discussion)** | Thread participants | `@xpert` in a message (legacy `@expertease`) | `expertease.assistants.discussion_xpert` | Thread transcript + linked KB/doc excerpts; LLM via `EXPERTEASE_ENABLE_DISCUSSION_XPERT_LLM` |

## Environment

Shared: `OPENAI_API_KEY` or `EXPERTEASE_OPENAI_API_KEY`, `EXPERTEASE_OPENAI_MODEL`.

- `EXPERTEASE_ENABLE_PUBLIC_GUIDE_LLM` — landing assistant  
- `EXPERTEASE_ENABLE_PLATFORM_ASSISTANT_LLM` — authenticated platform assistant  
- `EXPERTEASE_ENABLE_DISCUSSION_XPERT_LLM` — Xpert replies in threads  

When flags are off, assistants use safe structured fallbacks (no external calls). For the **platform assistant**, that fallback still includes a short **workspace summary** (name, role, likes/saves, sample KBs/discussions when the full context builder succeeds). Enable `EXPERTEASE_ENABLE_PLATFORM_ASSISTANT_LLM` plus an API key for richer, conversational answers.

## Persistence

- **Platform assistant**: session turns in `memory_store` under key `platform-assistant:{user_id}` (same as before, key prefix updated).
- **Xpert**: assistant reply is a normal `thread_messages` row (`author_id`: `assistant-xpert`); optional `xpert_metadata` on the message for `llm_used` / `model`. Thread state persists with the main app state file.

## Frontend

- **Home**: top bar → platform assistant; in-page search filters the active tab only.
- **Thread detail**: composer mentions `@xpert`.
- **Rendering**: Assistant replies (platform, author, public guide, KB chat assistant, **Xpert**) are shown as **Markdown** (headings, lists, bold, horizontal rules) via `AssistantMarkdown` + Tailwind Typography for readable layout.
