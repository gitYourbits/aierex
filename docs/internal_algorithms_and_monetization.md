# Internal reference: algorithms, scoring, and monetization

**Audience:** aierex / operator / engineering (not end users).  
**Purpose:** Single place for formulas, env-driven parameters, and ledger behavior that were **removed or softened in the public UI** so the product stays self-explanatory without exposing confidential mechanics.

**Related docs:** [`trust_reputation.md`](./trust_reputation.md) (trust model + APIs, reader-facing context), [`revenue_model_internal_notes.md`](./revenue_model_internal_notes.md) (ledger principles), [`env_billing_metering.md`](./env_billing_metering.md) (metering & payout env vars), [`billing_reader_guide.md`](./billing_reader_guide.md), [`publisher_earnings_guide.md`](./publisher_earnings_guide.md).

---

## 1. Frontend disclosure policy (what changed vs what runs)

### 1.1 Logical flows

**No application logic paths were intentionally changed** by the UI-only refinements:

- **No** new routes, **no** changes to which API calls fire, **no** changes to auth, billing enforcement, or chat/query pipelines.
- **Display and copy only** on affected pages: labels, helper text, removal of raw identifiers (e.g. account `user_id` in Settings), removal of formula blocks and engine version strings, softer trust/event wording, and **richer desk labeling** on usage debits (desk **name** resolved from existing `by_content` data instead of showing raw `kb_id`).
- **Publisher earnings UI:** the API still returns `effective_payout_rate_pct` in aggregated daily rows; the **frontend stopped rendering** that field so readers are not shown an implicit “rate” line item. Backend math is unchanged.

If behavior ever diverges from this policy, treat it as a regression and restore parity with backend contracts.

### 1.2 What remains user-visible (high level)

Users still see **tiers**, **trends**, **credits balances**, **quotes**, and **aggregated usage/earnings**—but not internal formulas, raw internal IDs in account screens, token-level metering on usage rows, or step-by-step payout algebra.

---

## 2. Trust and reputation (knowledgebases)

**Source of truth (code):** `src/expertease/trust_reputation_engine.py`  
**Narrative + APIs:** [`trust_reputation.md`](./trust_reputation.md)

### 2.1 Per–KB trust (continuous)

- Stored as `trust_value ∈ [0, 1]` on the KB; **displayed** historically as `trust_score = round(trust_value × 100)`.
- **Engagement term** uses upvotes, downvotes, **distinct likers excluding owner self-like**, and **deduplicated unique viewers** (owner’s own views excluded).
- **View-share term:** this KB’s unique views divided by the author’s **total** unique views across all their KBs (prevents one desk from dominating by raw engagement alone).
- **Combine:** `trust = 0.5 × term_engagement + 0.5 × view_share_term`, clamped to `[0, 1]`.
- **Default:** if there is **no** engagement and **no** views, trust defaults to **0.5** (neutral).

### 2.2 Author reputation

- **Arithmetic mean** of `trust_value` across **all KBs owned** by that user (same tenant model as in code).
- Stored as `reputation_score` 0–100 on the user; tier derived from the **same** `[0,1]` thresholds as KB trust.

### 2.3 Tiers (labels)

From unit value `t ∈ [0,1]`:

| Condition   | Tier        |
|------------|-------------|
| `t ≥ 0.85` | `verified`  |
| `t ≥ 0.65` | `trusted`   |
| `t ≥ 0.35` | `provisional` |
| else       | `contested` |

### 2.4 Unique viewers

- **Authenticated:** `uid:<user_id>` (from session on view endpoints).
- **Anonymous:** `fp:<48-hex>` from SHA-256 of `expertease.viewer.fp.v1|` + client fingerprint.
- Legacy keys are normalized on recompute (`migrate_kb_unique_viewer_keys`).

### 2.5 Drift / disputes / “trust signals” UI

- **Drift and dispute counts** in analytics/trust projections are **diagnostics** and **not** inputs to the closed-form trust formula above (see [`trust_reputation.md`](./trust_reputation.md) “Legacy” section).
- Event rows may still show directional impact in the product without exposing numeric point deltas to end users.

### 2.6 Downstream uses (non-exhaustive)

- Feed ranking and discoverability combine trust with usage, freshness, personalization, etc. (`web_api` helpers such as `_kb_discoverability_score`, feed sorting).
- **Publisher payout rate mapping** can use desk `trust_score` (see §4).

---

## 3. Reader credits and metering

**Core modules:** `src/expertease/billing_metering.py`, `src/expertease/billing_repo.py`, `src/expertease/web_api.py` (`_apply_billing_debit_for_query`, `_billing_query_readiness`).

### 3.1 What consumes credits

- **Desk-linked assistant chat** requests with a **chat_id** and scoped KBs—see `_apply_billing_debit_for_query`. Other surfaces may be explicitly non-billable.

### 3.2 USD → credits (model-based)

- OpenAI usage (chat + embeddings where applicable) is converted to **USD** using configurable **per-model** rates (`load_model_price_table()`).
- **Pricing config:** not committed as a repo file; use `EXPERTEASE_BILLING_MODEL_PRICE_JSON` and/or `EXPERTEASE_BILLING_PRICE_<MODEL>_…_PER_1M` env vars (see docstring in `billing_metering.load_model_price_table`).
- **Reference anchor:** `reference_usd_per_credit()` — default derives from `EXPERTEASE_BILLING_CREDITS_PER_USD` (default **20** credits per $1 ⇒ **$0.05** per credit unless `EXPERTEASE_BILLING_REFERENCE_USD_PER_CREDIT` overrides).
- **Credits:** `credits_from_usd` uses **ceiling** to whole credits; **minimum 1** when cost > 0.

### 3.3 Preflight (upper-bound estimates)

- `preflight_estimated_credits()` builds conservative token budgets for refinement + retrieval embed + synthesis, then applies `EXPERTEASE_BILLING_PREFLIGHT_SAFETY_MULTIPLIER` (default **1.08**).

### 3.4 Information desks vs paid desks (wallet)

- **Information-demo KBs** (`_kb_is_information_demo`): consume **daily trial pool first**, then **purchased** credits for the remainder (`trial_to_use`, `purchased_to_use`). Debit `debit_source`: `trial` | `purchased` | `mixed`.
- **Non-information paid desks:** debits draw **purchased** credits only (`debit_source` typically `purchased`).
- **Trial budget:** `_billing_trial_daily_credits()` from `EXPERTEASE_BILLING_INFO_TRIAL_DAILY_CREDITS` (default **15**); wallet resets `trial_credits_used_today` when UTC date changes (see `get_wallet` / store).

### 3.5 Beta simulation mode

- `_billing_simulation_mode()` is **true** when `EXPERTEASE_BILLING_ENFORCE_CHAT_CREDITS` is **false** (default): ledgers can still record debits/earnings, but **402 insufficient-credit** enforcement is off and readiness messages describe simulation.

### 3.6 Ledger row contents

- Debits store `input_tokens`, `output_tokens`, `total_tokens`, and **full `metering` summary in metadata** for audit—**not** all of this is shown in the simplified reader UI.

### 3.7 Legacy helper

- `credits_for_tokens()` in `billing_models.py` is a **deterministic token→credit** ceiling using `EXPERTEASE_BILLING_TOKENS_PER_CREDIT`; the **live chat path** prefers **metering-based** credits from actual/estimated model usage. Know both when debugging.

---

## 4. Publisher earnings and settlement

**Core:** `src/expertease/billing_models.py` (`settle_consumer_usage_to_publishers`, `payout_rate_pct_for_trust_score`, `payout_rate_pct_for_views`), `web_api._aggregate_publisher_earnings_by_calendar_day`.

### 4.1 When earnings rows are created

- In `_apply_billing_debit_for_query`, publisher settlement runs for **purchased** (non-trial) paid-desk debits when not in simulation mode, using the latest purchase lot as allocation context (see pseudo-lot construction in code).

### 4.2 Gross attributed to publisher

- For each debit, **gross cents** scales with that debit’s share of credits vs the lot: proportional to `debit_credits` and the lot’s `subtotal_cents` / `credits_added` (see `cents_per_credit` in `settle_consumer_usage_to_publishers`).

### 4.3 Payout rate percent

- **Default path:** `payout_rate_pct_for_trust_score(trust_score=desk trust_score)` with env bounds `EXPERTEASE_BILLING_PUBLISHER_PAYOUT_MIN_PCT` / `EXPERTEASE_BILLING_PUBLISHER_PAYOUT_MAX_PCT` (defaults **10–30**), **linear** in trust score.
- **Alternate path:** `EXPERTEASE_BILLING_USE_VIEW_BASED_PAYOUT=true` uses `payout_rate_pct_for_views` with `EXPERTEASE_BILLING_PUBLISHER_VIEWS_START` and `EXPERTEASE_BILLING_PUBLISHER_VIEWS_STEP`.

### 4.4 Guardrail

- If sum of payouts would exceed the lot **subtotal**, payouts are **scaled down** proportionally so the platform never books more than collected subtotal for that lot.

### 4.5 Daily aggregation (publisher API)

- `_aggregate_publisher_earnings_by_calendar_day` rolls up ledger rows per UTC day and computes:
  - `effective_payout_rate_pct = round(payout_cents * 100 / gross_cents)` when `gross_cents > 0`.
- This is an **aggregate outcome rate**, not a promised user-facing formula; the UI may hide it while operators retain API access.

---

## 5. Quotes and purchase lots

- `create_purchase_lot` in `billing_repo.py` builds **subtotal** from unit price × credits, adds **tax** and **gateway fee** components, persists **status** (e.g. pending / coming_soon provider).
- **Checkout execution** may still be placeholder while quotes and intents are persisted for future capture.

---

## 6. Personalization / feed (brief)

- Home feed ordering combines **trust_score**, **affinity**, **trend boosts**, **subscription boost**, **discoverability** (trust + capped usage + freshness), etc. Exact weights live in `web_api` feed helpers—treat as **product tuning**, not user-facing promises.

---

## 7. Maintenance checklist

- When OpenAI or commercial terms change, update **env** pricing and reference USD/credit anchor, then verify metering + wallet + settlement in staging.
- When trust tiers or payout bounds change, update **env** and this doc’s parameter table in the same PR.
- Keep **user-facing** copy in billing/trust pages aligned with this doc at a **summary** level only.
