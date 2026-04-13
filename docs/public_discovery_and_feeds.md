# Public discovery: landing, home feed, and “why don’t I see every publisher?”

This document explains how **anonymous visitors** and **signed-in readers** discover desks and publisher **sites** (public profiles), and why some publishers never appear on the landing page or Home → Sites.

## Data sources

- **Identity, desks (KB metadata), memberships, subscriptions, votes, threads:** stored in the API **runtime state** (`EXPERTEASE_STATE_FILE` JSON in typical deployments), not in Postgres core tables.
- **Postgres (`EXPERTEASE_POSTGRES_DSN`):** document ingestion state, jobs, and related runtime data—**not** a second copy of user accounts for the stock web API.

## Landing page (logged-out `/`)

- **Trending desks:** up to **8** public desks, ordered by **`query_count`** (highest first). Only **public** desks are eligible.
- **Top publishers:** primarily derived from **owners of those trending desks** (opted-in publishers). If there are **fewer than 8** such publishers, the API **backfills** with other **opted-in** publishers who have **at least one public desk**, ordered by **reputation**, so the grid can show more than only “hot desk” owners.
- **Trending topics / categories:** derived from platform discussion activity signals exposed by the public landing endpoint—not an exhaustive list of every tag in the system.

So: the landing page is **curated for marketing**, not a directory of every publisher. Low-activity or non-public desks do not push their owners into “trending.”

## Home → Desks tab

- Lists **public desks** the reader is allowed to see, with **personalization** (subscriptions, interests, trending boosts, category filters). Ordering blends trust, affinity, and activity—not strictly “every desk ever created.”

## Home → Sites tab (`GET /api/trust/authors?discovery=true`)

- Shows **opted-in** publishers (`author_opted_in`) who have **at least one public desk**.
- Sorted primarily by **trust / reputation** signals, not alphabetical order.
- Publishers with **no public desk**, or who never completed publisher opt-in, **do not appear**.

## Public publisher pages (`/public/authors/:id`)

- Available when the user has opted into public publishing; otherwise the API returns a profile-unavailable message.

## Summary answer for operators and power users

**Yes:** surfaces like landing and Home Sites intentionally emphasize **public, opted-in publishers** and **activity/discovery signals**. They are **not** meant to enumerate every account. To see a specific publisher, use their **public URL**, search (where implemented), or open a desk you already know and follow from there.
