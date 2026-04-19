from __future__ import annotations

import os
from dataclasses import dataclass
from datetime import datetime, timezone
from decimal import Decimal, ROUND_CEILING
from typing import Any, Dict, List, Optional, Tuple


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def usd_cents(value: Decimal) -> int:
    return int((value * Decimal("100")).quantize(Decimal("1")))


def clamp_int(value: int, *, lo: int, hi: int) -> int:
    return max(lo, min(hi, int(value)))


def credits_for_tokens(total_tokens: int, tokens_per_credit: int) -> int:
    """
    Deterministic token->credit conversion.
    Uses ceiling so we never undercharge for usage.
    """
    t = max(0, int(total_tokens))
    per = max(1, int(tokens_per_credit))
    if t <= 0:
        return 1
    return int((Decimal(t) / Decimal(per)).to_integral_value(rounding=ROUND_CEILING))


def payout_rate_pct_for_trust_score(
    *,
    trust_score: int,
    min_pct: Optional[int] = None,
    max_pct: Optional[int] = None,
) -> int:
    """
    Map desk / publisher trust score (0–100) to a publisher revenue share percent (min_pct–max_pct).
    Linear: low trust → min, high trust → max.
    """
    lo = int(os.getenv("EXPERTEASE_BILLING_PUBLISHER_PAYOUT_MIN_PCT", str(min_pct if min_pct is not None else 10)))
    hi = int(os.getenv("EXPERTEASE_BILLING_PUBLISHER_PAYOUT_MAX_PCT", str(max_pct if max_pct is not None else 30)))
    lo = max(0, min(100, lo))
    hi = max(lo, min(100, hi))
    ts = clamp_int(int(trust_score), lo=0, hi=100)
    span = hi - lo
    return clamp_int(lo + int((Decimal(ts) / Decimal("100")) * Decimal(span)), lo=lo, hi=hi)


def payout_rate_pct_for_views(
    *,
    unique_views: int,
    view_threshold_start: int,
    threshold_step: int,
    min_pct: int = 10,
    max_pct: int = 30,
) -> int:
    """
    10% floor once threshold is crossed, +1% per step, capped at 30%.
    """
    uv = max(0, int(unique_views))
    start = max(1, int(view_threshold_start))
    step = max(1, int(threshold_step))
    if uv < start:
        return 0
    extra = max(0, (uv - start) // step)
    return clamp_int(min_pct + extra, lo=min_pct, hi=max_pct)


@dataclass(frozen=True)
class WalletSnapshot:
    user_id: str
    purchased_credits: int
    purchased_credits_used: int
    trial_credits_daily: int
    trial_credits_used_today: int
    trial_credits_reset_date: str
    updated_at: str

    @property
    def purchased_credits_available(self) -> int:
        return max(0, self.purchased_credits - self.purchased_credits_used)

    @property
    def trial_credits_available_today(self) -> int:
        return max(0, self.trial_credits_daily - self.trial_credits_used_today)


@dataclass(frozen=True)
class PurchaseLot:
    lot_id: str
    user_id: str
    credits_added: int
    unit_price_cents: int
    subtotal_cents: int
    tax_cents: int
    gateway_fee_cents: int
    total_cents: int
    currency: str
    region_code: str
    status: str
    payment_provider: str
    created_at: str
    updated_at: str
    metadata: Dict[str, Any]


@dataclass(frozen=True)
class UsageDebit:
    debit_id: str
    user_id: str
    tenant_id: str
    query_id: str
    chat_id: Optional[str]
    kb_id: Optional[str]
    owner_user_id: Optional[str]
    debit_credits: int
    debit_source: str
    input_tokens: int
    output_tokens: int
    total_tokens: int
    idempotency_key: str
    created_at: str
    metadata: Dict[str, Any]


@dataclass(frozen=True)
class EarningsLedgerRow:
    earning_id: str
    publisher_user_id: str
    consumer_user_id: str
    lot_id: str
    debit_id: str
    usage_share_pct: float
    payout_rate_pct: int
    gross_cents: int
    payout_cents: int
    created_at: str
    metadata: Dict[str, Any]


@dataclass(frozen=True)
class PayoutProfile:
    publisher_user_id: str
    account_holder_name: str
    bank_name: str
    account_last4: str
    ifsc_or_routing_hint: str
    country_code: str
    verification_status: str
    notes: str
    updated_at: str


def settle_consumer_usage_to_publishers(
    *,
    purchase_lot: PurchaseLot,
    debits: List[UsageDebit],
    views_by_kb: Dict[str, int],
    view_threshold_start: int,
    threshold_step: int,
    trust_payout_pct_by_kb: Optional[Dict[str, int]] = None,
    use_view_based_payout: bool = False,
) -> Tuple[List[Dict[str, Any]], int]:
    """
    Returns (publisher_rows, undistributed_cents).

    Allocates publisher share from the consumer lot's **subtotal** proportionally to each debit's
    credit weight. Payout rate defaults to **trust_score → 10–30%** via ``trust_payout_pct_by_kb``;
    set ``use_view_based_payout=True`` (env) to use the legacy view-threshold curve instead.

    If computed payouts exceed ``subtotal_cents`` (numerical drift or edge cases), payouts are
    scaled down so the platform never books more than collected subtotal for this lot.
    """
    if not debits:
        return ([], int(purchase_lot.subtotal_cents))
    total_credits = sum(max(0, int(d.debit_credits)) for d in debits)
    if total_credits <= 0:
        return ([], int(purchase_lot.subtotal_cents))
    subtotal = max(0, int(purchase_lot.subtotal_cents))
    cents_per_credit = Decimal(subtotal) / Decimal(max(1, purchase_lot.credits_added))
    rows: List[Dict[str, Any]] = []
    distributed = 0
    for d in debits:
        publisher_id = str(d.owner_user_id or "").strip()
        if not publisher_id:
            continue
        gross = int((Decimal(max(0, d.debit_credits)) * cents_per_credit).quantize(Decimal("1")))
        kid = str(d.kb_id or "").strip()
        if use_view_based_payout:
            rate = payout_rate_pct_for_views(
                unique_views=int(views_by_kb.get(kid, 0)),
                view_threshold_start=view_threshold_start,
                threshold_step=threshold_step,
            )
        elif trust_payout_pct_by_kb is not None and kid in trust_payout_pct_by_kb:
            rate = int(trust_payout_pct_by_kb[kid])
        else:
            rate = payout_rate_pct_for_views(
                unique_views=int(views_by_kb.get(kid, 0)),
                view_threshold_start=view_threshold_start,
                threshold_step=threshold_step,
            )
        payout = int((Decimal(gross) * Decimal(rate) / Decimal("100")).quantize(Decimal("1")))
        distributed += payout
        rows.append(
            {
                "publisher_user_id": publisher_id,
                "consumer_user_id": d.user_id,
                "lot_id": purchase_lot.lot_id,
                "debit_id": d.debit_id,
                "usage_share_pct": round((float(d.debit_credits) / float(total_credits)) * 100.0, 6),
                "payout_rate_pct": rate,
                "gross_cents": gross,
                "payout_cents": payout,
                "metadata": {"kb_id": d.kb_id, "query_id": d.query_id},
            }
        )
    if distributed > subtotal and distributed > 0:
        scale = Decimal(subtotal) / Decimal(distributed)
        distributed = 0
        for row in rows:
            pc = int((Decimal(int(row.get("payout_cents") or 0)) * scale).quantize(Decimal("1")))
            row["payout_cents"] = pc
            distributed += pc
    undistributed = max(0, subtotal - distributed)
    return (rows, undistributed)
