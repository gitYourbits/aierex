# Categories & tags (platform-wide)

## Behavior

- **KB tags** (and thread tags) act as **categories** after normalization.
- **Built-ins** (Career, Health, …) share one canonical **slug** per concept; user-added tags register new slugs in the **category registry** (persisted in the runtime state JSON next to KBs).
- **URLs** use slugs: `/home?category=career`. Home top chips, left sidebar **Categories**, and right rail use the same list from `GET /api/categories`.
- **Feed APIs** accept `?category=<slug>` on `GET /api/feed/knowledgebases` and `GET /api/feed/threads`. A KB matches if **any normalized tag** or its **domain** slug equals the filter.

## Normalization (Python: `expertease.category_normalize`)

- Unicode **NFKC**, **casefold**-based slugging, `#` stripped, spaces/underscores → `-`, non word/hyphen characters removed, duplicate hyphens collapsed.
- Built-in slugs always map to **curated labels** (e.g. `money` → `Money`).
- Custom inputs get a **title-cased** label on first registration; later inputs that slug to the same key **dedupe** (no duplicate rows).

## Not covered (future)

- Fuzzy spelling merge (e.g. typo variants) — would need explicit aliases or an optional NLP/fuzzy layer.
- KB **PATCH** for tags — not implemented yet; new tags today come from **Create KB** (and thread creation).
