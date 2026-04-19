# Environment variables: billing metering & publisher payout

**Code:** `src/expertease/billing_metering.py`, `src/expertease/billing_models.py`, `src/expertease/web_api.py` (billing helpers).  
**Related:** [`env.md`](./env.md) (short list + other billing vars), [`internal_algorithms_and_monetization.md`](./internal_algorithms_and_monetization.md).

This document describes **metering** (OpenAI usage → USD → credits), **preflight** (upper-bound credit estimates before a desk query), and **publisher payout mode** env vars. Values are read at runtime; pricing is **not** stored in the repo.

---

## 1. Model list prices (USD per 1M tokens)

Used to convert measured or estimated **input/output/embedding** token counts into **USD**, then into **credits** via the reference USD/credit anchor (§2).

### `EXPERTEASE_BILLING_MODEL_PRICE_JSON`

| | |
|--|--|
| **Role** | Single JSON object (inline string in env or Docker `environment:`) that **merges over** built-in default list prices. |
| **Shape** | Top-level keys are **model names** (normalized to lowercase for lookup). Each value is an object with USD per **1 million** tokens: |
| **Fields** | Prefer `input_per_1m`, `output_per_1m`, `embedding_per_1m`. Aliases `input`, `output`, `embedding` are also accepted. |
| **Example** | `{"gpt-4.1-mini":{"input_per_1m":0.15,"output_per_1m":0.6},"text-embedding-3-small":{"embedding_per_1m":0.02}}` |
| **Notes** | Invalid JSON is ignored (empty merge). Use this when you want one place to sync many models after OpenAI price changes. |

### `EXPERTEASE_BILLING_PRICE_<MODELSLUG>_<KIND>_PER_1M`

| | |
|--|--|
| **Role** | Per-model **scalar** overrides merged **after** defaults and **after** `EXPERTEASE_BILLING_MODEL_PRICE_JSON`. |
| **Pattern** | `EXPERTEASE_BILLING_PRICE_` + model slug using **underscores** + `_INPUT_PER_1M` \| `_OUTPUT_PER_1M` \| `_EMBEDDING_PER_1M`. |
| **Slug → id** | The loader strips the prefix and suffix, lowercases, replaces `_` with `-`, and uses that as the model id (e.g. `GPT_4O_MINI` → `gpt-4o-mini`). |
| **Examples** | `EXPERTEASE_BILLING_PRICE_GPT_4_1_MINI_INPUT_PER_1M=0.15` · `EXPERTEASE_BILLING_PRICE_GPT_4_1_MINI_OUTPUT_PER_1M=0.60` · `EXPERTEASE_BILLING_PRICE_TEXT_EMBEDDING_3_SMALL_EMBEDDING_PER_1M=0.02` |
| **Notes** | Only keys that contain `_PER_1M` and start with `EXPERTEASE_BILLING_PRICE_` are scanned. Handy for one-off overrides without editing JSON. |

**Resolution:** `resolve_model_rates()` exact-matches the normalized model string, else uses the **longest** table key that the runtime model id **starts with** (so dated snapshot names like `gpt-4.1-mini-2025-04` still pick up `gpt-4.1-mini` rates). Ultimate fallback is the `gpt-4.1-mini` tier in code.

---

## 2. USD ↔ credits anchor

### `EXPERTEASE_BILLING_REFERENCE_USD_PER_CREDIT`

| | |
|--|--|
| **Role** | **Explicit** USD charged **per one credit** (e.g. `0.05` for five cents per credit). |
| **Precedence** | If set and parseable, this value is used. **Otherwise** the anchor is derived from `EXPERTEASE_BILLING_CREDITS_PER_USD`. |
| **Typical use** | Lock credit economics to a round number independent of “credits per dollar” display on marketing pages. |

### `EXPERTEASE_BILLING_CREDITS_PER_USD`

| | |
|--|--|
| **Role** | How many credits **one US dollar** buys when the reference env above is **unset** (default **20**). |
| **Derived anchor** | `reference_usd_per_credit = 1 / credits_per_usd` (e.g. 20 → **$0.05** per credit), quantized to six decimal places. |
| **Also used** | Elsewhere in billing (e.g. quotes, pseudo-lot defaults); keep consistent with product pricing. |

### Credit count from USD

Fractional USD is converted to **whole credits** with **ceiling** (`credits_from_usd`); any positive cost yields **at least 1** credit.

---

## 3. Preflight (wallet check before running retrieval/synthesis)

`preflight_estimated_credits()` in `billing_metering.py` builds a **conservative** USD estimate using **fixed token caps** (not live API usage), then applies the safety multiplier, then converts to credits using §2.

Model names for chat/embed steps come from call sites (see §5).

| Variable | Default (code) | Role |
|----------|----------------|------|
| `EXPERTEASE_BILLING_PREFLIGHT_REFINE_INPUT_MAX` | `3500` | Upper cap on **estimated** refinement **input** tokens (combined with `min(approx_tokens_from_text(query) + 800, cap)`). |
| `EXPERTEASE_BILLING_PREFLIGHT_REFINE_OUTPUT_MAX` | `400` | Estimated refinement **output** tokens. |
| `EXPERTEASE_BILLING_PREFLIGHT_SYNTH_INPUT_MAX` | `12000` | Estimated synthesis **input** tokens (large context). |
| `EXPERTEASE_BILLING_PREFLIGHT_SYNTH_OUTPUT_MAX` | `2500` | Estimated synthesis **output** tokens. |
| `EXPERTEASE_BILLING_PREFLIGHT_SAFETY_MULTIPLIER` | `1.08` | Multiplier applied to **total estimated USD** after metering components (extra margin before comparing to wallet). |

**Embedding preflight** uses `approx_tokens_from_text(query_text)` for the retrieval embedding step (no separate `*_MAX` env for that path beyond the price table).

---

## 4. Publisher payout curve (trust vs views)

These control **publisher revenue share percent** when allocating from consumer spend (`settle_consumer_usage_to_publishers` in `billing_models.py`). Not the same as reader credit metering, but operators tune both together.

### `EXPERTEASE_BILLING_USE_VIEW_BASED_PAYOUT`

| | |
|--|--|
| **Default** | `false` (falsy) |
| **false** | Payout **%** per desk comes from **trust score** (linear map between min/max below). |
| **true** | Legacy **unique-view** staircase: `payout_rate_pct_for_views` using `EXPERTEASE_BILLING_PUBLISHER_VIEWS_START` and `EXPERTEASE_BILLING_PUBLISHER_VIEWS_STEP` (see [`env.md`](./env.md)). |

### `EXPERTEASE_BILLING_PUBLISHER_PAYOUT_MIN_PCT` / `EXPERTEASE_BILLING_PUBLISHER_PAYOUT_MAX_PCT`

| | |
|--|--|
| **Default** | **10** and **30** (if unset, code uses these as defaults inside `payout_rate_pct_for_trust_score`). |
| **Role** | Trust score **0–100** maps **linearly** to publisher share **\[min_pct, max_pct\]**. |

---

## 5. OpenAI model names (metering / preflight wiring)

These are **not** defined in `billing_metering.py` but are passed into metering and preflight from `web_api` (and elsewhere):

| Variable | Typical default in code | Role |
|----------|-------------------------|------|
| `EXPERTEASE_OPENAI_MODEL` | `gpt-4.1-mini` | Chat model id for **synthesis-style** paths and **preflight** refinement/synthesis **price lookup** when billing readiness runs. |
| `EXPERTEASE_OPENAI_EMBED_MODEL` | `text-embedding-3-small` | Embedding model for **retrieval** pricing and preflight **embedding** cost. |

**Requirement:** Whatever you set here should have sensible entries in the price table (§1) or overrides, or resolution falls back to the built-in / longest-prefix behavior.

---

## 6. Quick reference table

| Variable | Role |
|----------|------|
| `EXPERTEASE_BILLING_MODEL_PRICE_JSON` | JSON override for per-model `input_per_1m`, `output_per_1m`, `embedding_per_1m` (USD per 1M tokens). |
| `EXPERTEASE_BILLING_PRICE_<MODELSLUG>_INPUT_PER_1M` / `_OUTPUT_PER_1M` / `_EMBEDDING_PER_1M` | Per-model env overrides (underscore slug; normalized to model ids). |
| `EXPERTEASE_BILLING_REFERENCE_USD_PER_CREDIT` | Explicit USD per credit (overrides derived value from credits per USD). |
| `EXPERTEASE_BILLING_CREDITS_PER_USD` | Credits purchased per $1 when reference USD/credit is unset; derives `1/credits_per_usd`. |
| `EXPERTEASE_BILLING_PREFLIGHT_REFINE_INPUT_MAX` / `EXPERTEASE_BILLING_PREFLIGHT_REFINE_OUTPUT_MAX` | Preflight token caps for refinement. |
| `EXPERTEASE_BILLING_PREFLIGHT_SYNTH_INPUT_MAX` / `EXPERTEASE_BILLING_PREFLIGHT_SYNTH_OUTPUT_MAX` | Preflight caps for synthesis. |
| `EXPERTEASE_BILLING_PREFLIGHT_SAFETY_MULTIPLIER` | Extra margin on preflight USD before credit conversion / wallet check. |
| `EXPERTEASE_BILLING_USE_VIEW_BASED_PAYOUT` | `false` = trust-based publisher % (default); `true` = view-threshold curve. |
| `EXPERTEASE_BILLING_PUBLISHER_PAYOUT_MIN_PCT` / `EXPERTEASE_BILLING_PUBLISHER_PAYOUT_MAX_PCT` | Bounds for trust-score → payout %. |
| `EXPERTEASE_OPENAI_MODEL` / `EXPERTEASE_OPENAI_EMBED_MODEL` | Model ids used for pricing and preflight paths (often already set in production). |

Other billing env vars (enforcement, trial credits, tax, gateway fees, token bucket helpers) remain documented in [`env.md`](./env.md) § Billing and earnings.
