"""
Billing and earnings persistence:
- Postgres-backed via PostgresCoreStore when configured
- JSON runtime fallback in WebApiState for deployments without Postgres
"""

from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal
from typing import Any, Dict, List, Optional
from uuid import uuid4

from expertease.adapters.postgres_core_store import PostgresCoreStore
from expertease.billing_models import (
    PurchaseLot,
    WalletSnapshot,
    now_iso,
    usd_cents,
)


def _today_utc() -> str:
    return datetime.now(timezone.utc).date().isoformat()


def new_id(prefix: str) -> str:
    return f"{prefix}-{uuid4().hex[:12]}"


def _wallets(runtime: Any) -> Dict[str, Dict[str, Any]]:
    return runtime.billing_wallets


def _lots(runtime: Any) -> Dict[str, Dict[str, Any]]:
    return runtime.billing_purchase_lots


def _debits(runtime: Any) -> Dict[str, Dict[str, Any]]:
    return runtime.billing_usage_debits


def _earnings(runtime: Any) -> Dict[str, Dict[str, Any]]:
    return runtime.billing_publisher_earnings


def _payouts(runtime: Any) -> Dict[str, Dict[str, Any]]:
    return runtime.billing_payout_profiles


def _trial_defaults() -> int:
    return 15


def get_wallet(runtime: Any, user_id: str) -> WalletSnapshot:
    store: Optional[PostgresCoreStore] = runtime.core_store
    uid = str(user_id).strip()
    if store is not None:
        row = store.get_or_create_billing_wallet(user_id=uid, trial_credits_daily=_trial_defaults())
        return WalletSnapshot(
            user_id=uid,
            purchased_credits=int(row.get("purchased_credits") or 0),
            purchased_credits_used=int(row.get("purchased_credits_used") or 0),
            trial_credits_daily=int(row.get("trial_credits_daily") or _trial_defaults()),
            trial_credits_used_today=int(row.get("trial_credits_used_today") or 0),
            trial_credits_reset_date=str(row.get("trial_credits_reset_date") or _today_utc()),
            updated_at=str(row.get("updated_at") or now_iso()),
        )
    row = dict(_wallets(runtime).get(uid) or {})
    if not row:
        row = {
            "user_id": uid,
            "purchased_credits": 0,
            "purchased_credits_used": 0,
            "trial_credits_daily": _trial_defaults(),
            "trial_credits_used_today": 0,
            "trial_credits_reset_date": _today_utc(),
            "updated_at": now_iso(),
        }
        _wallets(runtime)[uid] = row
    if str(row.get("trial_credits_reset_date", "")) != _today_utc():
        row["trial_credits_used_today"] = 0
        row["trial_credits_reset_date"] = _today_utc()
        row["updated_at"] = now_iso()
        _wallets(runtime)[uid] = row
    return WalletSnapshot(
        user_id=uid,
        purchased_credits=int(row.get("purchased_credits") or 0),
        purchased_credits_used=int(row.get("purchased_credits_used") or 0),
        trial_credits_daily=int(row.get("trial_credits_daily") or _trial_defaults()),
        trial_credits_used_today=int(row.get("trial_credits_used_today") or 0),
        trial_credits_reset_date=str(row.get("trial_credits_reset_date") or _today_utc()),
        updated_at=str(row.get("updated_at") or now_iso()),
    )


def update_wallet_balances(
    runtime: Any,
    *,
    user_id: str,
    purchased_delta: int = 0,
    purchased_used_delta: int = 0,
    trial_used_delta: int = 0,
    trial_credits_daily: Optional[int] = None,
) -> WalletSnapshot:
    store: Optional[PostgresCoreStore] = runtime.core_store
    uid = str(user_id).strip()
    if store is not None:
        row = store.update_billing_wallet_balances(
            user_id=uid,
            purchased_delta=int(purchased_delta),
            purchased_used_delta=int(purchased_used_delta),
            trial_used_delta=int(trial_used_delta),
            trial_credits_daily=trial_credits_daily,
        )
        return WalletSnapshot(
            user_id=uid,
            purchased_credits=int(row.get("purchased_credits") or 0),
            purchased_credits_used=int(row.get("purchased_credits_used") or 0),
            trial_credits_daily=int(row.get("trial_credits_daily") or _trial_defaults()),
            trial_credits_used_today=int(row.get("trial_credits_used_today") or 0),
            trial_credits_reset_date=str(row.get("trial_credits_reset_date") or _today_utc()),
            updated_at=str(row.get("updated_at") or now_iso()),
        )
    wallet = get_wallet(runtime, uid)
    row = {
        "user_id": uid,
        "purchased_credits": max(0, wallet.purchased_credits + int(purchased_delta)),
        "purchased_credits_used": max(0, wallet.purchased_credits_used + int(purchased_used_delta)),
        "trial_credits_daily": int(trial_credits_daily) if trial_credits_daily is not None else wallet.trial_credits_daily,
        "trial_credits_used_today": max(0, wallet.trial_credits_used_today + int(trial_used_delta)),
        "trial_credits_reset_date": wallet.trial_credits_reset_date,
        "updated_at": now_iso(),
    }
    _wallets(runtime)[uid] = row
    return WalletSnapshot(
        user_id=uid,
        purchased_credits=int(row["purchased_credits"]),
        purchased_credits_used=int(row["purchased_credits_used"]),
        trial_credits_daily=int(row["trial_credits_daily"]),
        trial_credits_used_today=int(row["trial_credits_used_today"]),
        trial_credits_reset_date=str(row["trial_credits_reset_date"]),
        updated_at=str(row["updated_at"]),
    )


def create_purchase_lot(
    runtime: Any,
    *,
    user_id: str,
    credits_added: int,
    unit_price_usd: Decimal,
    tax_rate_pct: Decimal,
    gateway_fee_rate_pct: Decimal,
    gateway_fee_fixed_usd: Decimal,
    currency: str,
    region_code: str,
    status: str,
    payment_provider: str,
    metadata: Optional[Dict[str, Any]] = None,
) -> PurchaseLot:
    store: Optional[PostgresCoreStore] = runtime.core_store
    lot_id = new_id("lot")
    subtotal_c = usd_cents(unit_price_usd * Decimal(max(0, int(credits_added))))
    tax_c = usd_cents(Decimal(subtotal_c) / Decimal("100") * (tax_rate_pct / Decimal("100")))
    fee_c = usd_cents(Decimal(subtotal_c) / Decimal("100") * (gateway_fee_rate_pct / Decimal("100")) + gateway_fee_fixed_usd)
    total_c = max(0, subtotal_c + tax_c + fee_c)
    row = {
        "lot_id": lot_id,
        "user_id": str(user_id),
        "credits_added": int(credits_added),
        "unit_price_cents": usd_cents(unit_price_usd),
        "subtotal_cents": subtotal_c,
        "tax_cents": tax_c,
        "gateway_fee_cents": fee_c,
        "total_cents": total_c,
        "currency": str(currency or "USD").upper(),
        "region_code": str(region_code or "GLOBAL").upper(),
        "status": status,
        "payment_provider": payment_provider,
        "metadata": dict(metadata or {}),
    }
    if store is not None:
        out = store.insert_billing_purchase_lot(**row)
        return PurchaseLot(**out)
    ts = now_iso()
    rec = {**row, "created_at": ts, "updated_at": ts}
    _lots(runtime)[lot_id] = rec
    return PurchaseLot(**rec)


def list_purchase_lots(runtime: Any, user_id: str, *, limit: int = 100) -> List[Dict[str, Any]]:
    store: Optional[PostgresCoreStore] = runtime.core_store
    uid = str(user_id)
    if store is not None:
        return store.list_billing_purchase_lots(user_id=uid, limit=limit)
    rows = [r for r in _lots(runtime).values() if str(r.get("user_id")) == uid]
    rows.sort(key=lambda r: str(r.get("created_at", "")), reverse=True)
    return rows[: max(1, min(limit, 500))]


def add_usage_debit(runtime: Any, row: Dict[str, Any]) -> Dict[str, Any]:
    store: Optional[PostgresCoreStore] = runtime.core_store
    if store is not None:
        return store.insert_billing_usage_debit(**row)
    debit_id = str(row.get("debit_id") or new_id("debit"))
    rec = dict(row)
    rec["debit_id"] = debit_id
    rec.setdefault("created_at", now_iso())
    _debits(runtime)[debit_id] = rec
    return rec


def list_usage_debits(runtime: Any, *, user_id: str, limit: int = 500) -> List[Dict[str, Any]]:
    store: Optional[PostgresCoreStore] = runtime.core_store
    uid = str(user_id)
    if store is not None:
        return store.list_billing_usage_debits(user_id=uid, limit=limit)
    rows = [r for r in _debits(runtime).values() if str(r.get("user_id")) == uid]
    rows.sort(key=lambda r: str(r.get("created_at", "")), reverse=True)
    return rows[: max(1, min(limit, 3000))]


def add_publisher_earning(runtime: Any, row: Dict[str, Any]) -> Dict[str, Any]:
    store: Optional[PostgresCoreStore] = runtime.core_store
    if store is not None:
        return store.insert_billing_publisher_earning(**row)
    earning_id = str(row.get("earning_id") or new_id("earn"))
    rec = dict(row)
    rec["earning_id"] = earning_id
    rec.setdefault("created_at", now_iso())
    _earnings(runtime)[earning_id] = rec
    return rec


def list_publisher_earnings(runtime: Any, *, publisher_user_id: str, limit: int = 1000) -> List[Dict[str, Any]]:
    store: Optional[PostgresCoreStore] = runtime.core_store
    pid = str(publisher_user_id)
    if store is not None:
        return store.list_billing_publisher_earnings(publisher_user_id=pid, limit=limit)
    rows = [r for r in _earnings(runtime).values() if str(r.get("publisher_user_id")) == pid]
    rows.sort(key=lambda r: str(r.get("created_at", "")), reverse=True)
    return rows[: max(1, min(limit, 5000))]


def upsert_payout_profile(runtime: Any, *, publisher_user_id: str, payload: Dict[str, Any]) -> Dict[str, Any]:
    store: Optional[PostgresCoreStore] = runtime.core_store
    if store is not None:
        return store.upsert_billing_payout_profile(publisher_user_id=publisher_user_id, payload=payload)
    row = {
        "publisher_user_id": publisher_user_id,
        "account_holder_name": str(payload.get("account_holder_name", "") or ""),
        "bank_name": str(payload.get("bank_name", "") or ""),
        "account_last4": str(payload.get("account_last4", "") or ""),
        "ifsc_or_routing_hint": str(payload.get("ifsc_or_routing_hint", "") or ""),
        "country_code": str(payload.get("country_code", "IN") or "IN").upper(),
        "verification_status": str(payload.get("verification_status", "pending") or "pending"),
        "notes": str(payload.get("notes", "") or ""),
        "updated_at": now_iso(),
    }
    _payouts(runtime)[str(publisher_user_id)] = row
    return row


def get_payout_profile(runtime: Any, *, publisher_user_id: str) -> Optional[Dict[str, Any]]:
    store: Optional[PostgresCoreStore] = runtime.core_store
    if store is not None:
        return store.get_billing_payout_profile(publisher_user_id=publisher_user_id)
    return _payouts(runtime).get(str(publisher_user_id))
