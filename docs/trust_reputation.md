# Trust & reputation (author / KB)

**Operator / engineering deep dive (billing tie-in, payout mapping, UI disclosure policy):** [`internal_algorithms_and_monetization.md`](./internal_algorithms_and_monetization.md).

## Clarification (admins & public discovery)

**`admin` is a first-class role** in the product (not legacy-only): seed/demo users can be `admin`; `_canonical_role` / Author Studio gates treat **`author` and `admin`**; optional dev headers (`x-role`, `x-user-id`) and **`EXPERTEASE_API_KEYS`** may also carry `admin`. **Signup does not grant `admin`.**

Admins get **Author Studio** via the `admin` role. They **do not** appear on public “hot authors” or `/api/public/authors/{id}` until they set **`author_opted_in`** (same as any user). That keeps public author listings opt-in while preserving admin tooling.

## Model

- **Per-KB trust** is a number in **`[0, 1]`**, stored on the KB as `trust_value` and displayed as **`trust_score = round(trust_value × 100)`** (0–100).
- **Author reputation** (also 0–1 internally, `reputation_score` 0–100 on the user) is the **arithmetic mean** of `trust_value` over **all KBs owned** by that user (any tenant).
- **Default:** if a KB has **no views and no engagement**, trust is **`0.5`** (neutral).

## Formula (deterministic)

Let:

- `U` = upvotes, `D` = downvotes, `L` = likes (distinct likers, **excluding self-likes** by the KB owner),
- `V` = **deduplicated** viewer count for the KB (**excluding** the owner opening their own KB),
- `A` = sum of those `V` across **all KBs** with the same `owner_id`.

Then:

1. `engagement_raw = (U + L − D) / max(V, 1)` → clamp to **`[−1, 1]`**  
2. `term_engagement = 0.5 + 0.5 × engagement_raw`  
3. `view_share = V / max(A, 1)` (clamped to `[0, 1]`)  
4. **`trust = clamp(0.5 × term_engagement + 0.5 × view_share, 0, 1)`**

## Unique viewers (authenticated vs anonymous)

Dedup is **one logical viewer per key per KB** (not one per page refresh). Keys are **namespaced** so spaces never collide:

| Client | Stored key (example) | Notes |
|--------|------------------------|--------|
| Signed-in | `uid:<user_id>` | From session only on `POST /api/knowledgebases/{kb_id}/view`. |
| Anonymous | `fp:<48-hex>` | SHA-256 of `expertease.viewer.fp.v1\|` + client fingerprint (`POST /api/public/knowledgebases/{kb_id}/view` body `fingerprint`, 8–512 chars). |

- The same human may count as **two** viewers if they view logged out (`fp:…`) and again logged in (`uid:…`); that is **acceptable** and avoids merging identities.
- A malicious client cannot turn a fingerprint into a `uid:…` row: `uid:` is only issued from verified sessions.
- Legacy keys (`anon:…`, raw `u-…`) are **migrated** on each recompute to `fp:…` / `uid:…` (see `migrate_kb_unique_viewer_keys`).

## Data & APIs

- **State (persisted in `EXPERTEASE_STATE_FILE`):** `kb_votes`, `kb_unique_viewers`, `kb_activity_by_day`, `kb_trust_history`, `author_reputation_history`.
- **Endpoints:**
  - `POST /api/knowledgebases/{kb_id}/view` — record deduped view for **authenticated** callers (`uid:…`).
  - `POST /api/public/knowledgebases/{kb_id}/view` — body `{ "fingerprint": "<8–512 chars>" }`; **public KB only**. If `Authorization: Bearer` is present, the server uses **`uid:…`** (same as the authenticated route) and still accepts the body for compatibility.
  - `POST /api/knowledgebases/{kb_id}/vote` — `{ "value": "up" | "down" | "neutral" }` (auth user; owner blocked). **Home feed** KB cards and **KB detail** use this same endpoint; counts and `trust_score` update from one source of truth (`kb_votes` + recompute + persist).
  - `GET /api/trust/author-analytics` — charts payload for the signed-in author/admin.
  - `GET /api/trust/authors` / `GET /api/trust/users` — SQLite read models. **Authors** (non-admin) see **only their own row** by default (Author Studio). Pass **`?discovery=true`** for tenant-wide lists (e.g. Home feed authors, dashboard benchmarks). **Admins** always get the full tenant projection.
- **Likes** (`POST/DELETE /api/likes/{kb_id}`) update **`kb_activity_by_day`** and recompute trust; self-likes do not count toward `L`.

## UI

- **Home feed (`/home`):** KB cards expose **upvote / downvote** (net score in the center) wired to `POST .../vote`; owners see controls disabled (server also rejects). **Query count** appears in the card subtitle.
- **Reader KB page:** records **one** view per KB mount: signed-in → authenticated view route; no token → public view route + persisted browser fingerprint (`expertease_viewer_fp_v1`).
- **`/author/stats`:** Recharts-based analytics (reputation line, stacked activity, per-KB trust & activity).
- **Trust overview (`/trust`):** SQLite-backed rows synced from the same engine after each projection pass.

## Tiers

From trust or reputation in `[0,1]`:

| Range   | Tier        |
|--------|-------------|
| ≥ 0.85 | verified    |
| ≥ 0.65 | trusted     |
| ≥ 0.35 | provisional |
| < 0.35 | contested   |

## Legacy

Previous trust projections based on validation accept/reject counts and ad-hoc KB event scoring **are removed** from the author/KB trust path. Drift/dispute **counts** may still appear in trust UI as **diagnostics** only; they are **not** inputs to the trust formula.
