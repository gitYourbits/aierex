from __future__ import annotations

import contextvars
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from decimal import Decimal
import logging
import json
import os
import queue
import re
import secrets
import threading
from pathlib import Path
import time
from urllib import error as urllib_error
from urllib import request as urllib_request
from typing import Any, Callable, Dict, Iterator, List, Optional, Set, Tuple
from uuid import uuid4

from fastapi import FastAPI, File, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from starlette.responses import StreamingResponse
from starlette.staticfiles import StaticFiles
from expertease.auth_password import hash_password as _hash_password, verify_password as _verify_password
from expertease.publisher_applications_repo import (
    get_by_application_id as _pubapp_get_by_app_id,
    get_by_user as _pubapp_get_by_user,
    list_all as _pubapp_list_all,
    new_application_id as _pubapp_new_id,
    update_review as _pubapp_update_review,
    upsert_application as _pubapp_upsert,
)
from expertease.billing_metering import (
    RequestUsageMeter,
    approx_tokens_from_text,
    metering_summary_to_ledger_dict,
    preflight_estimated_credits,
    reference_usd_per_credit,
)
from expertease.billing_models import (
    PurchaseLot,
    UsageDebit,
    now_iso as _billing_now_iso,
    payout_rate_pct_for_trust_score,
    settle_consumer_usage_to_publishers,
)
from expertease.billing_repo import (
    add_publisher_earning as _billing_add_publisher_earning,
    add_usage_debit as _billing_add_usage_debit,
    create_purchase_lot as _billing_create_purchase_lot,
    get_payout_profile as _billing_get_payout_profile,
    get_wallet as _billing_get_wallet,
    list_publisher_earnings as _billing_list_publisher_earnings,
    list_purchase_lots as _billing_list_purchase_lots,
    list_usage_debits as _billing_list_usage_debits,
    new_id as _billing_new_id,
    update_wallet_balances as _billing_update_wallet_balances,
    upsert_payout_profile as _billing_upsert_payout_profile,
)
from expertease.adapters.pageindex_adapter import PageIndexAdapter
from expertease.adapters.postgres_core_store import PostgresCoreStore
from expertease.adapters.redis_queue import RedisJobQueue
from expertease.ocr_provider import build_ocr_provider

from expertease.api import (
    ExperteaseService,
    FeedbackRequest,
    IngestRequest,
    QueryRequest,
    ThreadRequest,
    ThreadResolveRequest,
)
from expertease.core_rag_stack import create_indexed_core_rag_stack
from expertease.impl import InMemoryLayeredMemoryStore, IndexedKnowledgeBase
from expertease.document_extract import extract_upload_text
from expertease.core.query_router import DeterministicQueryRouter
from expertease.core.prompt_contracts import (
    build_citation_marker_synthesis_instruction,
    build_core_kb_chat_synthesis_policy_block,
    build_memory_prompt_block,
    build_platform_nomenclature_block,
    build_router_synthesis_instruction,
)
from expertease.core.query_refinement import (
    detect_redirect_intent,
    last_turn_pair_from_messages,
    refine_query_for_retrieval,
)
from expertease.assistants.openai_client import openai_responses_text_streamed
from expertease.memory import MemoryManager, TurnPair
from expertease.memory.detectors import classify_cross_chat_with_llm, detect_cross_chat_reference
from expertease.public_guide import get_public_guide_context, public_guide_answer
from expertease.trust_store import SqliteTrustStore
from expertease.notification_store import SqliteNotificationStore
from expertease.assistants.personal import run_personal_assistant_turn
from expertease.assistants.discussion_xpert import (
    ASSISTANT_DISPLAY_NAME,
    ASSISTANT_USER_ID,
    DISCUSSION_ASSISTANT_AUTHOR_IDS,
    discussion_triggered,
    reply_discussion_xpert,
)
from expertease.trust_reputation_engine import (
    append_daily_history,
    auth_viewer_key,
    bump_activity_day,
    fp_key_from_client_fingerprint,
    recompute_trust_and_reputation,
    viewer_key_is_owner,
)
from expertease.category_normalize import (
    kb_matches_category_slug,
    list_categories_public,
    normalize_tag_list,
    register_labels,
    seed_builtin_registry,
    slugify_category,
    thread_matches_category_slug,
)
from expertease.contact_mail import send_contact_submission
from expertease.reader_personalization import (
    compute_reader_category_affinity,
    ensure_trend_snapshot,
    kb_affinity_match,
    merge_reader_rag_options,
    personalization_score_all_feed,
    personalization_score_category_feed,
    sort_key_all,
    trend_rank_and_boost,
)
from expertease.jobs import Job
from expertease.analytics.aggregates import daily_count_series, parse_iso_utc, range_bounds

logger = logging.getLogger("expertease.web_api")

_PAGEINDEX_ADAPTER = PageIndexAdapter()
_QUERY_ROUTER = DeterministicQueryRouter()
_MEMORY_MANAGER = MemoryManager(core_store=None)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


_QUERY_ASK_PROGRESS_EMIT: contextvars.ContextVar[Optional[Callable[[Dict[str, Any]], None]]] = contextvars.ContextVar(
    "_QUERY_ASK_PROGRESS_EMIT", default=None
)

# Token-level streaming hook for the core KB chat synthesizer.
#
# Set inside the SSE worker thread by ``/api/query/ask/stream``. When non-None,
# ``_synthesize_with_openai`` forwards each incremental text delta from the
# OpenAI Responses streaming API so the frontend can render the answer as it
# arrives. The existing ``progress`` and ``result`` events are unchanged; clients
# that don't subscribe to the new ``delta`` event simply ignore it. The blocking
# ``/api/query/ask`` path never sets this var, so non-streaming consumers see
# exactly the same response shape they always did.
_QUERY_ASK_DELTA_EMIT: contextvars.ContextVar[Optional[Callable[[str], None]]] = contextvars.ContextVar(
    "_QUERY_ASK_DELTA_EMIT", default=None
)

# Companion to ``_QUERY_ASK_DELTA_EMIT``: invoked by the streaming OpenAI client
# **between** retry attempts when the prior attempt had already forwarded
# deltas. Tells the SSE consumer to discard whatever it accumulated so the
# retry's tokens start cleanly (no duplicate / overlapping text on screen).
_QUERY_ASK_DELTA_RESET: contextvars.ContextVar[Optional[Callable[[], None]]] = contextvars.ContextVar(
    "_QUERY_ASK_DELTA_RESET", default=None
)


def _emit_core_query_progress(*, assistant_mode: str, stage: str, message: str, **extra: Any) -> None:
    """Ephemeral UX only: no persistence. Active when ``/api/query/ask/stream`` sets the context var."""
    if assistant_mode != "core-rag":
        return
    cb = _QUERY_ASK_PROGRESS_EMIT.get()
    if cb is None:
        return
    payload: Dict[str, Any] = {"type": "progress", "stage": stage, "message": message, "ts": _now_iso(), **extra}
    try:
        cb(payload)
    except Exception:
        logger.exception("core query progress emit failed")


def _emit_core_query_delta(text: str) -> None:
    """Forward a synthesizer text delta to the active SSE stream, if one is set.

    Always safe to call: returns silently when no stream is attached or the
    delta is empty. Errors in the consumer are logged but never propagated so
    a flaky receiver can't break synthesis itself.
    """
    if not text:
        return
    cb = _QUERY_ASK_DELTA_EMIT.get()
    if cb is None:
        return
    try:
        cb(text)
    except Exception:
        logger.exception("core query delta emit failed")


def _emit_core_query_delta_reset() -> None:
    """Tell the active SSE consumer to discard previously forwarded deltas.

    Used between OpenAI retry attempts when the prior attempt had already
    forwarded text. Safe to call when no stream is attached.
    """
    cb = _QUERY_ASK_DELTA_RESET.get()
    if cb is None:
        return
    try:
        cb()
    except Exception:
        logger.exception("core query delta reset emit failed")


def _env_true(name: str, default: bool = False) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _strict_production() -> bool:
    return _env_true("EXPERTEASE_STRICT_PRODUCTION", default=False) or _env_true(
        "EXPERTEASE_STRICT_TRUST_READS", default=False
    )


def _async_ingestion_enabled() -> bool:
    return _env_true("EXPERTEASE_ASYNC_INGESTION_ENABLED", default=True)


def _query_router_special_flows_enabled() -> bool:
    return _env_true("EXPERTEASE_QUERY_ROUTER_SPECIAL_FLOWS_ENABLED", default=True)


def _memory_agentic_core_enabled() -> bool:
    return _env_true("EXPERTEASE_MEMORY_AGENTIC_CORE_ENABLED", default=True)


def _platform_assistant_memory_enabled() -> bool:
    """Persist/load rolling platform-assistant memory in Postgres (separate from KB chat memory)."""
    return _env_true("EXPERTEASE_PLATFORM_ASSISTANT_MEMORY_ENABLED", default=True)


def _billing_enforce_chat_credits() -> bool:
    return _env_true("EXPERTEASE_BILLING_ENFORCE_CHAT_CREDITS", default=False)


def _billing_simulation_mode() -> bool:
    # Beta simulation mode: debit/earnings ledgers continue, but credit insufficiency is not enforced.
    return not _billing_enforce_chat_credits()


def _billing_tokens_per_credit() -> int:
    return max(1000, int(os.getenv("EXPERTEASE_BILLING_TOKENS_PER_CREDIT", "1200") or 1200))


def _billing_credits_per_usd() -> int:
    return max(1, int(os.getenv("EXPERTEASE_BILLING_CREDITS_PER_USD", "20") or 20))


def _billing_trial_daily_credits() -> int:
    return max(0, int(os.getenv("EXPERTEASE_BILLING_INFO_TRIAL_DAILY_CREDITS", "15") or 15))


def _billing_view_threshold_start() -> int:
    return max(1, int(os.getenv("EXPERTEASE_BILLING_PUBLISHER_VIEWS_START", "100") or 100))


def _billing_view_threshold_step() -> int:
    return max(1, int(os.getenv("EXPERTEASE_BILLING_PUBLISHER_VIEWS_STEP", "100") or 100))


def _billing_use_view_based_payout() -> bool:
    """When true, publisher share uses legacy unique-view thresholds instead of desk trust score."""
    return _env_true("EXPERTEASE_BILLING_USE_VIEW_BASED_PAYOUT", default=False)


def _trust_payout_pct_for_kb(runtime: "WebApiState", kb_id: str) -> int:
    kb = runtime.kb_records.get(str(kb_id).strip()) or {}
    score = int(kb.get("trust_score", 50) or 50)
    return payout_rate_pct_for_trust_score(trust_score=score)


def _canonical_role(role: str) -> str:
    value = (role or "").strip().lower()
    if value == "expert":
        return "author"
    if value == "member":
        return "reader"
    return value or "reader"


def _role_can_write(role: str) -> bool:
    return _canonical_role(role) in {"writer", "admin", "author"}


def _principal_is_admin(principal: Dict[str, Any]) -> bool:
    return _canonical_role(str(principal.get("role", ""))) == "admin"


def _strip_non_admin_information_tags(raw_tags: List[str], principal: Dict[str, Any]) -> List[str]:
    if _principal_is_admin(principal):
        return list(raw_tags)
    return [t for t in raw_tags if slugify_category(str(t)) != "information"]


def _apply_author_publisher_opt_in(runtime: WebApiState, user_id: str) -> None:
    """Promote a user to publisher (author) after admin approval."""
    user = runtime.users.get(user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if user.get("author_opted_in"):
        return
    user["author_opted_in"] = True
    user["author_opted_in_at"] = _now_iso()
    uid = str(user["user_id"])
    for m in runtime.memberships.get(uid, []):
        if _canonical_role(str(m.get("role", ""))) == "reader":
            m["role"] = "author"
    if _canonical_role(str(user.get("role", ""))) == "reader":
        user["role"] = "author"


def _author_trust_views_personalized(principal: Dict[str, str]) -> bool:
    """
    Regular authors (not admins) only see their own rows in trust read models
    (authors list, user reputation card, KPIs scoped to owned KBs, etc.).
    Admins keep tenant-wide visibility for management.
    """
    return _canonical_role(str(principal.get("role", ""))) == "author"


def _trust_discovery_author_rows(runtime: "WebApiState") -> List[Dict[str, Any]]:
    """Home / benchmarks: opted-in authors with at least one public KB (not scoped to viewer channel)."""
    recompute_trust_and_reputation(runtime)
    now = _now_iso()
    by_oid: Dict[str, Dict[str, Any]] = {}
    for kb in runtime.kb_records.values():
        if not _kb_is_public(kb):
            continue
        oid = str(kb.get("owner_id", "")).strip()
        if not oid:
            continue
        user = runtime.users.get(oid)
        if not user or not bool(user.get("author_opted_in", False)):
            continue
        if oid not in by_oid:
            by_oid[oid] = {
                "tenant_id": oid,
                "author_id": oid,
                "name": user.get("name", oid),
                "trust_score": int(user.get("reputation_score", 50)),
                "trust_tier": str(user.get("trust_tier", "provisional")),
                "domain": str(kb.get("domain", "General")),
                "doc_count": 0,
                "desk_count": 0,
                "avatar_url": str(user.get("avatar_url", "") or ""),
                "bio": (str(user.get("bio", "") or "").strip())[:280],
                "location": (str(user.get("location", "") or "").strip())[:200],
                "validated_claims": 0,
                "contested_claims": 0,
                "trend": 0,
                "score_history": "[]",
                "created_at": user.get("created_at", now),
                "updated_at": now,
                "last_active": str(kb.get("last_activity", now)),
            }
        ent = by_oid[oid]
        kid = str(kb.get("kb_id", "") or "").strip()
        doc_n = len(runtime.documents.get(kid, [])) if kid else 0
        ent["doc_count"] = int(ent["doc_count"]) + int(doc_n)
        ent["desk_count"] = int(ent.get("desk_count", 0)) + 1
        la = str(kb.get("last_activity", now))
        if la > str(ent.get("last_active", "")):
            ent["last_active"] = la
    out: List[Dict[str, Any]] = []
    for oid, entry in by_oid.items():
        hist = runtime.author_reputation_history.get(oid, [])
        trend = 0
        if len(hist) >= 2:
            trend = int(round((float(hist[-1]["value"]) - float(hist[-2]["value"])) * 100))
        entry["trend"] = trend
        entry["score_history"] = json.dumps(
            [{"date": h["date"], "score": int(round(float(h["value"]) * 100))} for h in hist[-30:]]
        )
        out.append(entry)
    out.sort(key=lambda row: int(row.get("trust_score", 0)), reverse=True)
    return out


def _trust_discovery_user_rows(runtime: "WebApiState") -> List[Dict[str, Any]]:
    """Benchmark-style user cards for opted-in authors with public work."""
    recompute_trust_and_reputation(runtime)
    now = _now_iso()
    seen: Set[str] = set()
    rows: List[Dict[str, Any]] = []
    for kb in runtime.kb_records.values():
        if not _kb_is_public(kb):
            continue
        oid = str(kb.get("owner_id", "")).strip()
        if not oid or oid in seen:
            continue
        user = runtime.users.get(oid)
        if not user or not bool(user.get("author_opted_in", False)):
            continue
        seen.add(oid)
        hist_u = runtime.author_reputation_history.get(oid, [])
        tr = 0
        if len(hist_u) >= 2:
            tr = int(round((float(hist_u[-1]["value"]) - float(hist_u[-2]["value"])) * 100))
        domains = sorted(
            {
                str(k.get("domain", "General"))
                for k in runtime.kb_records.values()
                if str(k.get("owner_id", "")) == oid
            }
        ) or ["General"]
        rows.append(
            {
                "tenant_id": oid,
                "user_id": oid,
                "name": user.get("name", oid),
                "role": "author",
                "trust_tier": str(user.get("trust_tier", "provisional")),
                "score": int(user.get("reputation_score", 50)),
                "trend": tr,
                "accepted": 0,
                "rejected": 0,
                "total_validations": 0,
                "expertise_domains": json.dumps(domains[:8]),
                "last_active": str(user.get("created_at", now)),
                "created_at": str(user.get("created_at", now)),
                "updated_at": now,
            }
        )
    rows.sort(key=lambda r: int(r.get("score", 0)), reverse=True)
    return rows


def _create_session(
    state: "WebApiState",
    *,
    user_id: str,
    tenant_id: str,
    role: str,
) -> str:
    token = secrets.token_urlsafe(32)
    state.sessions[token] = {
        "user_id": user_id,
        "tenant_id": tenant_id,
        "role": role,
        "expires_at": time.time() + 60 * 60 * 24,
    }
    return token


def _seed_auth(state: "WebApiState") -> None:
    state.tenants = {
        "t-001": {
            "tenant_id": "t-001",
            "name": "aierex Labs",
            "domain": "xpertt.in",
            "plan": "enterprise",
        },
        "t-002": {
            "tenant_id": "t-002",
            "name": "BioMed Research",
            "domain": "biomed.org",
            "plan": "pro",
        },
    }
    seed_users = [
        {
            "user_id": "u-001",
            "name": "Dr. Aisha Kowalski",
            "email": "aisha@xpertt.in",
            "tenant_id": "t-001",
            "role": "admin",
            "reputation_score": 94,
            "trust_tier": "verified",
        },
        {
            "user_id": "u-002",
            "name": "Marcus Chen",
            "email": "marcus@xpertt.in",
            "tenant_id": "t-001",
            "role": "author",
            "reputation_score": 82,
            "trust_tier": "trusted",
        },
    ]
    for item in seed_users:
        canon = _canonical_role(str(item.get("role", "reader")))
        author_opted = canon == "author"
        state.users[item["user_id"]] = {
            **item,
            "bio": "",
            "location": "",
            "author_opted_in": author_opted,
            "author_opted_in_at": _now_iso() if author_opted else "",
            "password_hash": _hash_password("demo12345"),
            "created_at": _now_iso(),
        }
        state.memberships[item["user_id"]] = [
            {
                "tenant_id": item["tenant_id"],
                "role": item["role"],
                "joined_at": _now_iso(),
            }
        ]


class AskBody(BaseModel):
    query: str
    options: Dict[str, Any] = Field(default_factory=dict)
    user_id: Optional[str] = None
    session_id: Optional[str] = None
    tenant_id: Optional[str] = None
    chat_id: Optional[str] = None


class FeedbackBody(BaseModel):
    query_id: str
    score: float
    correction: Optional[str] = None


class SignupBody(BaseModel):
    name: str
    email: str
    password: str
    role: str = "reader"


class ReaderRagPrefsBody(BaseModel):
    """Defaults merged into core-rag / reader assistant asks when options omit them."""

    tone: Optional[str] = None
    step_by_step: Optional[bool] = None
    opposing_views: Optional[bool] = None
    assistant_mode: Optional[str] = None


class UpdateProfileBody(BaseModel):
    """Editable profile fields + reader personalization (feed + RAG defaults)."""

    name: Optional[str] = None
    bio: Optional[str] = None
    location: Optional[str] = None
    avatar_url: Optional[str] = None
    reader_interests_narrative: Optional[str] = None
    reader_platform_goals: Optional[str] = None
    reader_preferred_category_slugs: Optional[List[str]] = None
    reader_rag_preferences: Optional[ReaderRagPrefsBody] = None


class KbVoteBody(BaseModel):
    """Upvote / downvote on a KB (one effective vote per user; not counted for KB owner)."""

    value: str = "neutral"


class PublicKbViewBody(BaseModel):
    """Anonymous unique view: client-held fingerprint (see docs/trust_reputation.md)."""

    fingerprint: str = Field(..., min_length=8, max_length=512)


class LoginBody(BaseModel):
    email: str
    password: str
    tenant_id: Optional[str] = None


class SwitchTenantBody(BaseModel):
    tenant_id: str


class CreateWorkspaceBody(BaseModel):
    name: str
    role: str = "reader"


class CreateKbBody(BaseModel):
    name: str
    description: str = ""
    domain: str = "General"
    tags: List[str] = Field(default_factory=list)
    tenant_id: Optional[str] = None


class UpdateKbPatchBody(BaseModel):
    """Partial KB update (author-owned); vetted image URLs or cleared uploads."""

    thumbnail_url: Optional[str] = None
    platform_unlisted: Optional[bool] = None


class CreateThreadBody(BaseModel):
    title: str
    kb_ids: List[str] = Field(default_factory=list)
    atom_ids: List[str] = Field(default_factory=list)
    tags: List[str] = Field(default_factory=list)
    created_by: str = "u-001"
    created_by_name: str = "User"
    kb_author_id: Optional[str] = None
    chat_id: Optional[str] = None
    chat_message_id: Optional[str] = None
    referenced_doc_ids: List[str] = Field(default_factory=list)
    reference_note: Optional[str] = None
    # Full assistant answer when branching from a desk chat (hero context on the discussion page).
    assistant_context: Optional[str] = Field(default=None, max_length=120000)
    # ``idea_post`` = Social → Threads (brief standalone post; becomes a normal discussion). ``community`` = general / KB-linked flow.
    discussion_source: str = "community"
    """Initial message body; required when discussion_source is ``idea_post``."""
    content: Optional[str] = None


class ResolveThreadBody(BaseModel):
    note: str = Field(..., min_length=1, max_length=12000)


class NotificationReadBody(BaseModel):
    read: bool = True


class PostMessageBody(BaseModel):
    content: str
    author_id: str = "u-001"
    author_name: str = "User"


class ChatCreateBody(BaseModel):
    kb_id: Optional[str] = None
    title: Optional[str] = None
    doc_scope: str = "all"
    doc_ids: List[str] = Field(default_factory=list)


class ChatUpdateBody(BaseModel):
    title: str


class IntentRouteBody(BaseModel):
    text: str


_CONTACT_FORM_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class ContactBody(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    email: str = Field(..., min_length=3, max_length=254)
    subject: str = Field(..., min_length=1, max_length=200)
    content: str = Field(..., min_length=1, max_length=10000)


class PublisherApplicationSubmitBody(BaseModel):
    """Structured publisher qualification questionnaire (stored as JSON)."""

    professional_title: str = Field(..., min_length=1, max_length=200)
    years_experience: str = Field(..., min_length=1, max_length=120)
    primary_domain: str = Field(..., min_length=1, max_length=160)
    roles_and_impact: str = Field(..., min_length=30, max_length=12000)
    credentials_or_proof: str = Field(..., min_length=10, max_length=12000)
    motivation: str = Field(..., min_length=20, max_length=12000)
    brief_self_description: str = Field(..., min_length=10, max_length=12000)
    personal_learning: str = Field(..., min_length=10, max_length=12000)
    problem_solving_approach: str = Field(..., min_length=20, max_length=12000)
    integrity_self_rating: int = Field(..., ge=1, le=5)
    additional_notes: str = Field("", max_length=12000)


class PublisherApplicationReviewBody(BaseModel):
    action: str = Field(..., min_length=3, max_length=32)
    remarks: str = Field("", max_length=12000)


class BillingQuoteBody(BaseModel):
    credits: int = Field(..., ge=1, le=500000)
    region_code: str = Field(default="GLOBAL", min_length=2, max_length=16)


class BillingPurchaseIntentBody(BaseModel):
    credits: int = Field(..., ge=1, le=500000)
    region_code: str = Field(default="GLOBAL", min_length=2, max_length=16)


class BillingPayoutProfileBody(BaseModel):
    account_holder_name: str = Field(default="", max_length=200)
    bank_name: str = Field(default="", max_length=200)
    account_last4: str = Field(default="", max_length=4)
    ifsc_or_routing_hint: str = Field(default="", max_length=120)
    country_code: str = Field(default="IN", min_length=2, max_length=8)
    notes: str = Field(default="", max_length=1000)


class BillingQueryReadinessBody(BaseModel):
    chat_id: str = Field(..., min_length=1, max_length=120)
    query: str = Field(..., min_length=1, max_length=20000)


@dataclass
class WebApiState:
    service: ExperteaseService
    kb_records: Dict[str, Dict[str, Any]] = field(default_factory=dict)
    documents: Dict[str, List[Dict[str, Any]]] = field(default_factory=dict)
    ingestion_events: Dict[str, List[Dict[str, Any]]] = field(default_factory=dict)
    query_cache_keys: Dict[str, str] = field(default_factory=dict)
    query_contexts: Dict[str, Dict[str, Any]] = field(default_factory=dict)
    thread_messages: Dict[str, List[Dict[str, Any]]] = field(default_factory=dict)
    thread_meta: Dict[str, Dict[str, Any]] = field(default_factory=dict)
    drift_alerts: List[Dict[str, Any]] = field(default_factory=list)
    disputes: List[Dict[str, Any]] = field(default_factory=list)
    audit_log: List[Dict[str, Any]] = field(default_factory=list)
    usage_events: List[Dict[str, Any]] = field(default_factory=list)
    webhook_events: List[Dict[str, Any]] = field(default_factory=list)
    rate_limit_windows: Dict[str, Dict[str, float]] = field(default_factory=dict)
    users: Dict[str, Dict[str, Any]] = field(default_factory=dict)
    memberships: Dict[str, List[Dict[str, Any]]] = field(default_factory=dict)
    sessions: Dict[str, Dict[str, Any]] = field(default_factory=dict)
    tenants: Dict[str, Dict[str, Any]] = field(default_factory=dict)
    subscriptions: Dict[str, List[Dict[str, Any]]] = field(default_factory=dict)
    user_likes: Dict[str, List[Dict[str, Any]]] = field(default_factory=dict)
    user_saved: Dict[str, List[Dict[str, Any]]] = field(default_factory=dict)
    trust_store: Optional[SqliteTrustStore] = None
    notification_store: Optional[SqliteNotificationStore] = None
    chat_rooms: Dict[str, Dict[str, Any]] = field(default_factory=dict)
    chat_messages: Dict[str, List[Dict[str, Any]]] = field(default_factory=dict)
    state_file: str = ""
    # Engagement: kb_id -> { user_id: "up" | "down" } (one effective vote per user per KB; excludes owner votes)
    kb_votes: Dict[str, Dict[str, str]] = field(default_factory=dict)
    # Deduped viewer keys per KB (user_id or anon fingerprint); owner excluded at count time
    kb_unique_viewers: Dict[str, List[str]] = field(default_factory=dict)
    # kb_id -> YYYY-MM-DD -> counters for author analytics charts
    kb_activity_by_day: Dict[str, Dict[str, Dict[str, int]]] = field(default_factory=dict)
    kb_trust_history: Dict[str, List[Dict[str, Any]]] = field(default_factory=dict)
    author_reputation_history: Dict[str, List[Dict[str, Any]]] = field(default_factory=dict)
    # slug -> canonical display label (built-ins + user-discovered categories from KB tags/domains)
    category_registry: Dict[str, str] = field(default_factory=dict)
    # Daily platform trending (UTC); refreshed lazily when serving feeds
    feed_trending_snapshot: Dict[str, Any] = field(default_factory=dict)
    core_store: Optional[PostgresCoreStore] = None
    ingestion_queue: Optional[RedisJobQueue] = None
    # Fallback when Postgres is off: user_id -> application record (same shape as DB rows).
    publisher_applications: Dict[str, Dict[str, Any]] = field(default_factory=dict)
    # Billing fallback maps (used only when Postgres core_store is not configured).
    billing_wallets: Dict[str, Dict[str, Any]] = field(default_factory=dict)
    billing_purchase_lots: Dict[str, Dict[str, Any]] = field(default_factory=dict)
    billing_usage_debits: Dict[str, Dict[str, Any]] = field(default_factory=dict)
    billing_publisher_earnings: Dict[str, Dict[str, Any]] = field(default_factory=dict)
    billing_payout_profiles: Dict[str, Dict[str, Any]] = field(default_factory=dict)
    billing_publisher_withdrawals: Dict[str, List[Dict[str, Any]]] = field(default_factory=dict)
    analytics_events: List[Dict[str, Any]] = field(default_factory=list)
    analytics_cache: Dict[str, Dict[str, Any]] = field(default_factory=dict)


def _sync_categories_state(runtime: WebApiState) -> None:
    """Idempotent: normalize all KB/thread tags, register slugs, persist curated labels."""
    seed_builtin_registry(runtime.category_registry)
    for kb in runtime.kb_records.values():
        raw_tags = [str(t) for t in (kb.get("tags") or [])]
        norm = normalize_tag_list(raw_tags)
        kb["tags"] = norm
        register_labels(runtime.category_registry, norm)
        dom = str(kb.get("domain") or "").strip()
        if dom:
            register_labels(runtime.category_registry, [dom])
    store = getattr(runtime.service.community, "store", None)
    if store is not None and hasattr(store, "_threads"):
        for th in list(store._threads.values()):
            raw_t = [str(t) for t in (th.tags or [])]
            norm_t = normalize_tag_list(raw_t)
            if norm_t != list(th.tags or []):
                store.update_thread(th.thread_id, tags=norm_t)
            register_labels(runtime.category_registry, norm_t)


def _register_new_kb_categories(runtime: WebApiState, tags: List[str], domain: str) -> None:
    seed_builtin_registry(runtime.category_registry)
    register_labels(runtime.category_registry, tags)
    dom = str(domain or "").strip()
    if dom:
        register_labels(runtime.category_registry, [dom])


def _build_service() -> WebApiState:
    global _MEMORY_MANAGER
    stack = create_indexed_core_rag_stack()
    service = ExperteaseService(
        kb=stack.kb,
        query_engine=stack.pipeline.query_engine,
        retrieval_engine=stack.pipeline.retrieval_engine,
        analysis_engine=stack.pipeline.analysis_engine,
        brain=stack.pipeline.brain,
        community=stack.pipeline.community,
        memory_store=InMemoryLayeredMemoryStore(),
    )
    state = WebApiState(service=service)
    postgres_dsn = os.getenv("EXPERTEASE_POSTGRES_DSN", "").strip()
    if postgres_dsn:
        try:
            state.core_store = PostgresCoreStore(postgres_dsn)
            _MEMORY_MANAGER = MemoryManager(core_store=state.core_store)
        except Exception:
            logger.exception("Failed to initialize PostgresCoreStore")
    redis_url = os.getenv("EXPERTEASE_REDIS_URL", "").strip()
    if redis_url:
        try:
            state.ingestion_queue = RedisJobQueue(
                redis_url,
                queue_key=os.getenv("EXPERTEASE_REDIS_JOBS_KEY", "expertease:jobs:ingestion"),
                dlq_key=os.getenv("EXPERTEASE_REDIS_JOBS_DLQ_KEY", "expertease:jobs:ingestion:dlq"),
            )
        except Exception:
            logger.exception("Failed to initialize Redis ingestion queue")
    state.state_file = os.getenv("EXPERTEASE_STATE_FILE", "").strip()
    trust_db_path = os.getenv("EXPERTEASE_TRUST_DB_PATH", ".tmp/expertease_trust.db")
    state.trust_store = SqliteTrustStore(trust_db_path)
    notifications_db = os.getenv("EXPERTEASE_NOTIFICATIONS_DB_PATH", "").strip()
    if not notifications_db:
        notifications_db = str(Path(trust_db_path).resolve().parent / "expertease_notifications.db")
    state.notification_store = SqliteNotificationStore(notifications_db)
    loaded = _load_runtime_state(state)
    if not loaded:
        if _env_true("EXPERTEASE_SEED_AUTH_DEMO", default=not _strict_production()):
            _seed_auth(state)
        if _env_true("EXPERTEASE_SEED_DEMO_DATA", default=not _strict_production()):
            _seed_data(state)
    _ensure_user_profile_fields(state)
    _ensure_kb_thumbnail_field(state)
    _apply_author_channel_model(state)
    _sync_categories_state(state)
    recompute_trust_and_reputation(state)
    if state.state_file:
        _persist_runtime_state(state)
    return state


def _seed_data(state: WebApiState) -> None:
    seeds = [
        {
            "kb_id": "kb-001",
            "name": "Clinical Oncology Research 2024",
            "domain": "BioMed / Oncology",
            "desc": "Curated oncology trials and treatment protocols.",
            "docs": [
                "Pembrolizumab improves OS in PD-L1 TPS >= 50%. [author: Dr. Sarah Johnson] 2024.",
                "Combination immunochemotherapy expands benefit to broader cohorts. [author: ASCO Committee] 2024.",
            ],
        },
        {
            "kb_id": "kb-002",
            "name": "Financial Risk Models Q3 2024",
            "domain": "Finance / Risk",
            "desc": "Stress tests, capital thresholds, and model notes.",
            "docs": [
                "Basel III stress assumptions require periodic revision. [author: Marcus Chen] 2024.",
            ],
        },
    ]
    for item in seeds:
        kb_id = item["kb_id"]
        state.kb_records[kb_id] = {
            "kb_id": kb_id,
            "name": item["name"],
            "description": item["desc"],
            "owner_id": "u-001",
            "owner_name": "Dr. Aisha Kowalski",
            "domain": item["domain"],
            "status": "active",
            "trust_score": 82,
            "trust_tier": "trusted",
            "doc_count": len(item["docs"]),
            "query_count": 0,
            "tags": ["seeded"],
            "is_public": True,
            "tenant_id": "t-001",
            "created_at": _now_iso(),
            "updated_at": _now_iso(),
            "last_activity": _now_iso(),
            "thumbnail_url": "",
        }
        state.documents[kb_id] = []
        state.ingestion_events[kb_id] = []
        for index, doc_text in enumerate(item["docs"], start=1):
            doc_id = f"d-{kb_id}-{index}"
            state.documents[kb_id].append(
                {
                    "doc_id": doc_id,
                    "kb_id": kb_id,
                    "title": f"Seed Document {index}",
                    "file_type": "txt",
                    "file_size_kb": max(1, len(doc_text) // 4),
                    "status": "indexed",
                    "author": "System",
                    "tags": ["seeded"],
                    "ingested_at": _now_iso(),
                    "page_count": 1,
                    "chunk_count": 1,
                    "extracted_text": doc_text,
                }
            )
            state.ingestion_events[kb_id].append(
                {
                    "event_id": f"e-{doc_id}",
                    "kb_id": kb_id,
                    "doc_id": doc_id,
                    "event_type": "completed",
                    "message": f"Indexed {doc_id}",
                    "created_at": _now_iso(),
                }
            )
            state.service.ingest(
                IngestRequest(
                    documents=[doc_text],
                    source=f"kb:{kb_id};doc:{doc_id}",
                    tenant_id="t-001",
                )
            )


def _auth_enabled() -> bool:
    return os.getenv("EXPERTEASE_REQUIRE_AUTH", "false").lower() == "true"


def _parse_api_keys() -> Dict[str, Dict[str, str]]:
    raw = os.getenv("EXPERTEASE_API_KEYS", "")
    parsed: Dict[str, Dict[str, str]] = {}
    for item in [part.strip() for part in raw.split(",") if part.strip()]:
        key, tenant, role = (item.split(":") + ["", ""])[:3]
        if key:
            parsed[key] = {"tenant": tenant or "t-001", "role": role or "reader"}
    return parsed


def _user_memberships(state: WebApiState, user_id: str) -> List[Dict[str, Any]]:
    memberships = list(state.memberships.get(user_id, []))
    if memberships:
        return memberships
    user = state.users.get(user_id)
    if not user:
        return []
    tenant_id = str(user.get("tenant_id", "")).strip()
    role = _canonical_role(str(user.get("role", "reader")).strip() or "reader")
    if not tenant_id:
        return []
    fallback = [{"tenant_id": tenant_id, "role": role, "joined_at": user.get("created_at", _now_iso())}]
    state.memberships[user_id] = fallback
    return fallback


def _membership_for(
    state: WebApiState,
    *,
    user_id: str,
    tenant_id: Optional[str],
) -> Optional[Dict[str, Any]]:
    memberships = _user_memberships(state, user_id)
    if not memberships:
        return None
    if tenant_id:
        return next((m for m in memberships if m.get("tenant_id") == tenant_id), None)
    return memberships[0]


def _session_principal(state: WebApiState, request: Request) -> Optional[Dict[str, str]]:
    auth = request.headers.get("authorization", "")
    if not auth.lower().startswith("bearer "):
        return None
    token = auth.split(" ", 1)[1].strip()
    session = state.sessions.get(token)
    if not session:
        return None
    if float(session.get("expires_at", 0)) <= time.time():
        state.sessions.pop(token, None)
        return None
    user = state.users.get(session["user_id"])
    if not user:
        return None
    membership = _membership_for(
        state,
        user_id=str(user["user_id"]),
        tenant_id=str(session.get("tenant_id", "")) or None,
    )
    if not membership:
        return None
    return {
        "tenant_id": str(session["tenant_id"]),
        "role": _canonical_role(str(session["role"])),
        "user_id": str(user["user_id"]),
        "auth_type": "user",
    }


def _authorize(request: Request, *, tenant_id: Optional[str], require_write: bool = False) -> Dict[str, str]:
    runtime: WebApiState = request.app.state.runtime
    principal = _session_principal(runtime, request)
    if principal is None:
        if _auth_enabled():
            api_key = request.headers.get("x-api-key")
            keys = _parse_api_keys()
            if not api_key or api_key not in keys:
                raise HTTPException(status_code=401, detail="Missing or invalid credentials")
            principal = {
                "tenant_id": keys[api_key]["tenant"],
                "role": _canonical_role(keys[api_key]["role"]),
                "user_id": "api-key",
                "auth_type": "api_key",
            }
        else:
            principal = {
                "tenant_id": request.headers.get("x-tenant-id", "t-001"),
                "role": _canonical_role(request.headers.get("x-role", "admin")),
                "user_id": request.headers.get("x-user-id", "u-001"),
                "auth_type": "dev_header",
            }
    if principal["auth_type"] == "user":
        memberships = _user_memberships(runtime, principal["user_id"])
        if not any(m.get("tenant_id") == principal["tenant_id"] for m in memberships):
            raise HTTPException(status_code=403, detail="Tenant membership not found")
    header_tenant = request.headers.get("x-tenant-id")
    if header_tenant and principal["tenant_id"] != header_tenant:
        raise HTTPException(status_code=403, detail="Tenant mismatch")
    if tenant_id and principal["tenant_id"] != tenant_id:
        raise HTTPException(status_code=403, detail="Tenant mismatch")
    if require_write and not _role_can_write(principal["role"]):
        raise HTTPException(status_code=403, detail="Insufficient role")
    return principal


def _apply_rate_limit(state: WebApiState, request: Request, *, bucket: str) -> None:
    limit = int(os.getenv("EXPERTEASE_RATE_LIMIT_PER_MIN", "120"))
    auth_header = request.headers.get("authorization", "")
    bearer = auth_header.split(" ", 1)[1].strip() if auth_header.lower().startswith("bearer ") else None
    key = (
        request.headers.get("x-api-key")
        or bearer
        or (request.client.host if request.client else "unknown")
    )
    window_key = f"{bucket}:{key}"
    now = time.time()
    state.rate_limit_windows.setdefault(window_key, {"start": now, "count": 0})
    window = state.rate_limit_windows[window_key]
    if now - window["start"] >= 60:
        window["start"] = now
        window["count"] = 0
    window["count"] += 1
    if window["count"] > limit:
        raise HTTPException(status_code=429, detail="Rate limit exceeded")


def _emit_usage(
    state: WebApiState,
    *,
    event_type: str,
    tenant_id: str,
    actor_id: str,
    metadata: Optional[Dict[str, Any]] = None,
) -> None:
    row = {
        "event_id": f"u-{uuid4().hex[:10]}",
        "event_type": event_type,
        "tenant_id": tenant_id,
        "actor_id": actor_id,
        "metadata": metadata or {},
        "created_at": _now_iso(),
    }
    state.usage_events.append(row)
    if state.trust_store:
        try:
            state.trust_store.record_event(
                {
                    "event_id": row["event_id"],
                    "tenant_id": tenant_id,
                    "event_type": f"usage.{event_type}",
                    "entity_type": "user",
                    "entity_id": actor_id,
                    "payload": row["metadata"],
                    "created_at": row["created_at"],
                }
            )
        except Exception:
            logger.exception(
                "trust_store.record_event failed (usage.%s tenant=%s actor=%s)",
                event_type,
                tenant_id,
                actor_id,
            )
    _emit_analytics(
        state,
        event_type=f"usage.{event_type}",
        tenant_id=tenant_id,
        actor_id=actor_id,
        metadata=metadata or {},
        source="usage",
    )


def _emit_analytics(
    state: WebApiState,
    *,
    event_type: str,
    tenant_id: str,
    actor_id: str,
    actor_role: str = "",
    kb_id: str = "",
    chat_id: str = "",
    thread_id: str = "",
    metadata: Optional[Dict[str, Any]] = None,
    source: str = "api",
) -> None:
    row = {
        "event_id": f"a-{uuid4().hex[:12]}",
        "event_type": str(event_type or "").strip(),
        "tenant_id": str(tenant_id or "").strip(),
        "actor_id": str(actor_id or "").strip(),
        "actor_role": str(actor_role or "").strip(),
        "kb_id": str(kb_id or "").strip(),
        "chat_id": str(chat_id or "").strip(),
        "thread_id": str(thread_id or "").strip(),
        "source": str(source or "api"),
        "metadata": dict(metadata or {}),
        "created_at": _now_iso(),
    }
    state.analytics_events.append(row)
    if len(state.analytics_events) > 200000:
        state.analytics_events = state.analytics_events[-200000:]
    if state.core_store:
        try:
            state.core_store.insert_analytics_event(row)
        except Exception:
            logger.exception("Failed to persist analytics event type=%s", row.get("event_type"))


def _admin_analytics_window(
    runtime: WebApiState,
    *,
    days: int,
    event_types: Optional[List[str]] = None,
    limit: int = 120000,
) -> List[Dict[str, Any]]:
    start_dt, end_dt = range_bounds(days)
    if runtime.core_store:
        try:
            return runtime.core_store.list_analytics_events(
                start_iso=start_dt.isoformat(),
                end_iso=end_dt.isoformat(),
                event_types=event_types,
                limit=limit,
            )
        except Exception:
            logger.exception("list_analytics_events failed; using in-memory fallback")
    out: List[Dict[str, Any]] = []
    for row in runtime.analytics_events:
        try:
            created = parse_iso_utc(str(row.get("created_at") or ""))
        except Exception:
            continue
        if created < start_dt or created > end_dt:
            continue
        if event_types and str(row.get("event_type") or "") not in event_types:
            continue
        out.append(dict(row))
    out.sort(key=lambda r: str(r.get("created_at") or ""), reverse=True)
    return out[:limit]


def _admin_thread_rows(runtime: WebApiState) -> List[Dict[str, Any]]:
    rows = list(runtime.thread_meta.values())
    if rows:
        return rows
    store = getattr(runtime.service.community, "store", None)
    thread_map = getattr(store, "_threads", {}) if store is not None else {}
    out: List[Dict[str, Any]] = []
    for thread in thread_map.values():
        out.append(
            {
                "thread_id": str(getattr(thread, "thread_id", "") or ""),
                "status": str(getattr(thread, "status", "open") or "open"),
                "created_at": str(getattr(thread, "created_at", "") or ""),
                "updated_at": str(getattr(thread, "updated_at", "") or ""),
            }
        )
    return out


def _admin_billing_rows(runtime: WebApiState) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    if runtime.core_store:
        try:
            lots = runtime.core_store.list_billing_purchase_lots_global(limit=120000)
            earnings = runtime.core_store.list_billing_publisher_earnings_global(limit=120000)
            return lots, earnings
        except Exception:
            logger.exception("Failed to load global billing rows for admin analytics")
    return list(runtime.billing_purchase_lots.values()), list(runtime.billing_publisher_earnings.values())


def _admin_compute_analytics(runtime: WebApiState, *, days: int) -> Dict[str, Any]:
    day_window = max(1, min(int(days or 30), 365))
    events = _admin_analytics_window(runtime, days=day_window)
    start_dt, _ = range_bounds(day_window)
    users = list(runtime.users.values())
    now = datetime.now(timezone.utc)
    day_cut = now - timedelta(days=1)
    week_cut = now - timedelta(days=7)
    month_cut = now - timedelta(days=30)
    signups = [u for u in users if parse_iso_utc(str(u.get("created_at") or now.isoformat())) >= start_dt]
    publishers = [
        u
        for u in users
        if _canonical_role(str(u.get("role", ""))) in {"author", "admin"} or bool(u.get("author_opted_in"))
    ]
    applications = _pubapp_list_all(runtime, status=None)
    pending_apps = [a for a in applications if str(a.get("status", "")) == "pending"]
    approved_apps = [a for a in applications if str(a.get("status", "")) == "approved"]
    reviewed_apps = [a for a in applications if str(a.get("status", "")) in {"approved", "rejected", "clarification_requested"}]
    threads = _admin_thread_rows(runtime)
    open_threads = [t for t in threads if str(t.get("status", "open")) != "resolved"]
    resolved_threads = [t for t in threads if str(t.get("status", "")) == "resolved"]
    kbs = list(runtime.kb_records.values())
    assistant_events = [
        e
        for e in events
        if str(e.get("event_type", "")).startswith("usage.query.ask")
        or str(e.get("event_type", "")) in {"assistant.request", "assistant.response"}
    ]
    usage_events = [e for e in events if str(e.get("event_type", "")).startswith("usage.")]
    traffic_events = [e for e in events if str(e.get("event_type", "")).startswith("traffic.")]
    active_day_users = {str(e.get("actor_id", "")) for e in events if parse_iso_utc(str(e.get("created_at") or now.isoformat())) >= day_cut}
    active_week_users = {str(e.get("actor_id", "")) for e in events if parse_iso_utc(str(e.get("created_at") or now.isoformat())) >= week_cut}
    active_month_users = {str(e.get("actor_id", "")) for e in events if parse_iso_utc(str(e.get("created_at") or now.isoformat())) >= month_cut}

    total_tokens = 0
    total_credits = 0
    for e in usage_events:
        m = dict(e.get("metadata") or {})
        total_tokens += int(m.get("total_tokens") or m.get("tokens_total") or 0)
        total_credits += int(m.get("credits") or m.get("debit_credits") or 0)

    lots, earnings = _admin_billing_rows(runtime)
    lot_window = [l for l in lots if parse_iso_utc(str(l.get("created_at") or now.isoformat())) >= start_dt]
    earn_window = [r for r in earnings if parse_iso_utc(str(r.get("created_at") or now.isoformat())) >= start_dt]
    total_purchase_value_cents = sum(int(x.get("total_cents") or 0) for x in lot_window)
    total_purchase_count = len(lot_window)
    total_payout_cents = sum(int(x.get("payout_cents") or 0) for x in earn_window)
    total_gross_cents = sum(int(x.get("gross_cents") or 0) for x in earn_window)
    publisher_payout_map: Dict[str, int] = {}
    for row in earn_window:
        pid = str(row.get("publisher_user_id") or "")
        if not pid:
            continue
        publisher_payout_map[pid] = publisher_payout_map.get(pid, 0) + int(row.get("payout_cents") or 0)
    top_publishers = sorted(publisher_payout_map.items(), key=lambda kv: kv[1], reverse=True)[:10]

    return {
        "window_days": day_window,
        "generated_at": _now_iso(),
        "overview": {
            "traffic_events": len(traffic_events),
            "total_users": len(users),
            "new_signups": len(signups),
            "publishers": len(publishers),
            "publisher_applications": len(applications),
            "publisher_applications_pending": len(pending_apps),
            "publisher_application_approval_rate_pct": (
                round((len(approved_apps) / max(1, len(reviewed_apps))) * 100.0, 2)
            ),
            "total_desks": len(kbs),
            "open_discussions": len(open_threads),
            "resolved_discussions": len(resolved_threads),
            "assistant_requests": len(assistant_events),
            "assistant_total_tokens": total_tokens,
            "assistant_total_credits": total_credits,
            "purchase_count": total_purchase_count,
            "purchase_value_usd": round(total_purchase_value_cents / 100.0, 2),
            "publisher_payout_usd": round(total_payout_cents / 100.0, 2),
            "publisher_gross_usd": round(total_gross_cents / 100.0, 2),
            "active_users_dau": len([u for u in active_day_users if u]),
            "active_users_wau": len([u for u in active_week_users if u]),
            "active_users_mau": len([u for u in active_month_users if u]),
        },
        "traffic": {
            "series": daily_count_series(traffic_events),
            "events": len(traffic_events),
        },
        "users": {
            "series": daily_count_series([e for e in events if str(e.get("event_type", "")).startswith("auth.signup")]),
            "total": len(users),
            "new_signups": len(signups),
            "publishers": len(publishers),
            "applications_pending": len(pending_apps),
        },
        "content": {
            "total_desks": len(kbs),
            "open_discussions": len(open_threads),
            "resolved_discussions": len(resolved_threads),
            "desk_series": [
                {"date": parse_iso_utc(str(x.get("created_at") or now.isoformat())).strftime("%Y-%m-%d"), "value": 1}
                for x in kbs
                if parse_iso_utc(str(x.get("created_at") or now.isoformat())) >= start_dt
            ],
        },
        "assistant": {
            "requests": len(assistant_events),
            "token_total": total_tokens,
            "credit_total": total_credits,
            "series": daily_count_series(assistant_events),
        },
        "revenue": {
            "purchase_count": total_purchase_count,
            "purchase_value_usd": round(total_purchase_value_cents / 100.0, 2),
            "publisher_payout_usd": round(total_payout_cents / 100.0, 2),
            "publisher_gross_usd": round(total_gross_cents / 100.0, 2),
            "top_publishers": [
                {
                    "publisher_user_id": pid,
                    "publisher_name": str((runtime.users.get(pid) or {}).get("name") or pid),
                    "payout_usd": round(cents / 100.0, 2),
                }
                for pid, cents in top_publishers
            ],
        },
        "funnels": {
            "signup_to_application_pct": round((len(applications) / max(1, len(users))) * 100.0, 2),
            "application_to_approval_pct": round((len(approved_apps) / max(1, len(applications))) * 100.0, 2),
        },
    }


def _apply_billing_debit_for_query(
    runtime: "WebApiState",
    *,
    principal: Dict[str, str],
    query_id: str,
    chat_id: Optional[str],
    scoped_kbs: List[str],
    metering_summary: Dict[str, Any],
) -> Optional[Dict[str, Any]]:
    """
    Debits credits for paid knowledge-desk assistant usage from measured/estimated USD cost
    (see ``billing_metering``). Returns ledger row when debit occurred, else None.
    """
    simulation_mode = _billing_simulation_mode()
    # Initial phase monetization: only desk-linked chat requests are billable.
    if not str(chat_id or "").strip():
        return None
    if not scoped_kbs:
        return None
    kb_id = str(scoped_kbs[0]).strip()
    kb = runtime.kb_records.get(kb_id) or {}
    if not kb_id or not kb:
        return None
    info_demo = _kb_is_information_demo(kb)
    uid = str(principal.get("user_id", "")).strip()
    if not uid:
        return None
    credits_needed = max(1, int(metering_summary.get("credits") or 1))
    tin = int(metering_summary.get("total_input_tokens") or 0)
    tout = int(metering_summary.get("total_output_tokens") or 0)
    total_tokens = max(0, tin + tout)
    wallet = _billing_get_wallet(runtime, uid)
    source = "purchased"
    trial_to_use = 0
    purchased_to_use = 0
    if info_demo:
        trial_to_use = min(int(wallet.trial_credits_available_today), int(credits_needed))
        purchased_to_use = max(0, int(credits_needed) - int(trial_to_use))
        if (not simulation_mode) and purchased_to_use > 0 and wallet.purchased_credits_available < purchased_to_use:
            raise HTTPException(
                status_code=402,
                detail=(
                    "Your daily trial credits are low and purchased credits are also insufficient. "
                    "Please recharge from Billing > Credits to continue."
                ),
            )
        if not simulation_mode:
            wallet = _billing_update_wallet_balances(
                runtime,
                user_id=uid,
                trial_used_delta=int(trial_to_use),
                purchased_used_delta=int(purchased_to_use),
                trial_credits_daily=_billing_trial_daily_credits(),
            )
        source = "mixed" if trial_to_use > 0 and purchased_to_use > 0 else ("trial" if trial_to_use > 0 else "purchased")
    else:
        if (not simulation_mode) and wallet.purchased_credits_available < credits_needed:
            raise HTTPException(
                status_code=402,
                detail="Insufficient credits for this request. Please add credits from Billing > Credits.",
            )
        if not simulation_mode:
            wallet = _billing_update_wallet_balances(runtime, user_id=uid, purchased_used_delta=credits_needed)
        source = "purchased"
    owner_user_id = str(kb.get("owner_id", "")).strip() or None
    debit_row = _billing_add_usage_debit(
        runtime,
        {
            "debit_id": _billing_new_id("debit"),
            "user_id": uid,
            "tenant_id": str(principal.get("tenant_id", "")),
            "query_id": str(query_id),
            "chat_id": str(chat_id) if chat_id else None,
            "kb_id": kb_id,
            "owner_user_id": owner_user_id,
            "debit_credits": credits_needed,
            "debit_source": source,
            "input_tokens": tin,
            "output_tokens": tout,
            "total_tokens": int(total_tokens),
            "idempotency_key": f"{uid}:{query_id}:{kb_id}",
            "metadata": {
                "wallet_purchased_available": ("infinite" if simulation_mode else wallet.purchased_credits_available),
                "wallet_trial_available_today": wallet.trial_credits_available_today,
                "trial_credits_debited": int(trial_to_use),
                "purchased_credits_debited": int(credits_needed if not info_demo else purchased_to_use),
                "billing_mode": ("beta_simulation" if simulation_mode else "live"),
                "metering": metering_summary,
            },
        },
    )
    if source == "purchased" and owner_user_id and not info_demo and not simulation_mode:
        lots = _billing_list_purchase_lots(runtime, uid, limit=1)
        lot_id = str((lots[0] if lots else {}).get("lot_id") or "lot-unassigned")
        pseudo_lot = PurchaseLot(
            lot_id=lot_id,
            user_id=uid,
            credits_added=max(1, int((lots[0] if lots else {}).get("credits_added") or _billing_credits_per_usd())),
            unit_price_cents=int((lots[0] if lots else {}).get("unit_price_cents") or 5),
            subtotal_cents=int((lots[0] if lots else {}).get("subtotal_cents") or 100),
            tax_cents=int((lots[0] if lots else {}).get("tax_cents") or 0),
            gateway_fee_cents=int((lots[0] if lots else {}).get("gateway_fee_cents") or 0),
            total_cents=int((lots[0] if lots else {}).get("total_cents") or 100),
            currency=str((lots[0] if lots else {}).get("currency") or "USD"),
            region_code=str((lots[0] if lots else {}).get("region_code") or "GLOBAL"),
            status=str((lots[0] if lots else {}).get("status") or "pending"),
            payment_provider=str((lots[0] if lots else {}).get("payment_provider") or "coming_soon"),
            created_at=str((lots[0] if lots else {}).get("created_at") or _billing_now_iso()),
            updated_at=str((lots[0] if lots else {}).get("updated_at") or _billing_now_iso()),
            metadata=dict((lots[0] if lots else {}).get("metadata") or {}),
        )
        settled, _ = settle_consumer_usage_to_publishers(
            purchase_lot=pseudo_lot,
            debits=[
                UsageDebit(
                    debit_id=str(debit_row.get("debit_id")),
                    user_id=uid,
                    tenant_id=str(principal.get("tenant_id", "")),
                    query_id=str(query_id),
                    chat_id=chat_id,
                    kb_id=kb_id,
                    owner_user_id=owner_user_id,
                    debit_credits=int(credits_needed),
                    debit_source=source,
                    input_tokens=int(tin),
                    output_tokens=int(tout),
                    total_tokens=int(total_tokens),
                    idempotency_key=f"{uid}:{query_id}:{kb_id}",
                    created_at=_billing_now_iso(),
                    metadata={},
                )
            ],
            views_by_kb={kb_id: int(kb.get("unique_view_count") or 0)},
            view_threshold_start=_billing_view_threshold_start(),
            threshold_step=_billing_view_threshold_step(),
            trust_payout_pct_by_kb={kb_id: _trust_payout_pct_for_kb(runtime, kb_id)},
            use_view_based_payout=_billing_use_view_based_payout(),
        )
        for row in settled:
            _billing_add_publisher_earning(runtime, {"earning_id": _billing_new_id("earn"), **row})
    return debit_row


def _billing_query_readiness(
    runtime: "WebApiState",
    *,
    principal: Dict[str, str],
    chat_id: Optional[str],
    scoped_kbs: List[str],
    query_text: str,
) -> Dict[str, Any]:
    simulation_mode = _billing_simulation_mode()
    if simulation_mode:
        return {
            "enforced": False,
            "can_send": True,
            "simulation_mode": True,
            "message": "Beta simulation mode is active. Credits are shown as unlimited while spend and earnings analytics continue.",
        }
    uid = str(principal.get("user_id", "")).strip()
    if not uid:
        return {"enforced": True, "can_send": True}
    if not str(chat_id or "").strip():
        return {"enforced": True, "can_send": True}
    if not scoped_kbs:
        return {"enforced": True, "can_send": True}
    kb_id = str((scoped_kbs or [""])[0]).strip()
    kb = runtime.kb_records.get(kb_id) or {}
    if not kb_id or not kb:
        return {"enforced": True, "can_send": True}
    refine_m = (os.getenv("EXPERTEASE_OPENAI_MODEL") or "gpt-4.1-mini").strip() or "gpt-4.1-mini"
    embed_m = (os.getenv("EXPERTEASE_OPENAI_EMBED_MODEL") or "text-embedding-3-small").strip() or "text-embedding-3-small"
    credits_needed, usd_preflight = preflight_estimated_credits(
        query_text=query_text,
        refinement_model=refine_m,
        synthesis_model=refine_m,
        embed_model=embed_m,
    )
    wallet = _billing_get_wallet(runtime, uid)
    info_demo = _kb_is_information_demo(kb)
    if info_demo:
        trial_cover = min(int(wallet.trial_credits_available_today), int(credits_needed))
        purchase_needed = max(0, int(credits_needed) - int(trial_cover))
        can_send = purchase_needed <= int(wallet.purchased_credits_available)
        message = (
            "Trial credits are running low for this information desk. Please recharge to continue."
            if not can_send
            else "This information desk will use trial credits first and purchased credits if needed."
        )
        return {
            "enforced": True,
            "can_send": bool(can_send),
            "simulation_mode": False,
            "desk_type": "information",
            "kb_id": kb_id,
            "estimated_usd_preflight": str(usd_preflight),
            "estimated_credits_needed": int(credits_needed),
            "trial_credits_available_today": int(wallet.trial_credits_available_today),
            "purchased_credits_available": int(wallet.purchased_credits_available),
            "trial_credits_will_use": int(trial_cover),
            "purchased_credits_will_use": int(purchase_needed),
            "message": message,
        }
    can_send = int(wallet.purchased_credits_available) >= int(credits_needed)
    return {
        "enforced": True,
        "can_send": bool(can_send),
        "simulation_mode": False,
        "desk_type": "paid",
        "kb_id": kb_id,
        "estimated_usd_preflight": str(usd_preflight),
        "estimated_credits_needed": int(credits_needed),
        "trial_credits_available_today": int(wallet.trial_credits_available_today),
        "purchased_credits_available": int(wallet.purchased_credits_available),
        "trial_credits_will_use": 0,
        "purchased_credits_will_use": int(credits_needed),
        "message": (
            "Your credits are low for this paid desk. Please recharge to avail the service."
            if not can_send
            else "You have enough credits for this request."
        ),
    }


def _aggregate_publisher_earnings_by_calendar_day(
    rows: List[Dict[str, Any]], *, max_days: int = 120
) -> List[Dict[str, Any]]:
    """
    Roll up raw per-usage ledger rows into one record per UTC calendar day for publisher UI.
    Underlying rows remain stored; this is read-model aggregation only.
    """
    by_day: Dict[str, Dict[str, int]] = {}
    consumers_by_day: Dict[str, Set[str]] = {}
    for r in rows:
        created = str(r.get("created_at") or "").strip()
        if len(created) < 10:
            continue
        day = created[:10]
        if day not in by_day:
            by_day[day] = {"payout_cents": 0, "gross_cents": 0, "usage_events": 0}
            consumers_by_day[day] = set()
        acc = by_day[day]
        acc["payout_cents"] += int(r.get("payout_cents") or 0)
        acc["gross_cents"] += int(r.get("gross_cents") or 0)
        acc["usage_events"] += 1
        cid = str(r.get("consumer_user_id") or "").strip()
        if cid:
            consumers_by_day[day].add(cid)
    ordered_days = sorted(by_day.keys(), reverse=True)[: max(1, max_days)]
    out: List[Dict[str, Any]] = []
    for day in ordered_days:
        acc = by_day[day]
        gc = int(acc["gross_cents"])
        pc = int(acc["payout_cents"])
        eff = int(round((pc * 100.0 / gc) if gc > 0 else 0.0))
        out.append(
            {
                "date": day,
                "payout_cents": pc,
                "gross_cents": gc,
                "usage_events": int(acc["usage_events"]),
                "distinct_consumers": len(consumers_by_day.get(day, set())),
                "effective_payout_rate_pct": eff,
            }
        )
    return out


def _emit_webhook_event(
    state: WebApiState,
    *,
    event_type: str,
    tenant_id: str,
    payload: Dict[str, Any],
) -> None:
    state.webhook_events.append(
        {
            "event_id": f"wh-{uuid4().hex[:10]}",
            "event_type": event_type,
            "tenant_id": tenant_id,
            "payload": payload,
            "status": "queued",
            "created_at": _now_iso(),
        }
    )


def _record_trust_event(
    state: WebApiState,
    *,
    tenant_id: str,
    event_type: str,
    entity_type: str,
    entity_id: str,
    payload: Optional[Dict[str, Any]] = None,
) -> None:
    if not state.trust_store:
        return
    try:
        state.trust_store.record_event(
            {
                "event_id": f"te-{uuid4().hex[:12]}",
                "tenant_id": tenant_id,
                "event_type": event_type,
                "entity_type": entity_type,
                "entity_id": entity_id,
                "payload": payload or {},
                "created_at": _now_iso(),
            }
        )
    except Exception:
        logger.exception(
            "trust_store.record_event failed (%s entity=%s/%s)",
            event_type,
            entity_type,
            entity_id,
        )


def _tokenize(text: str) -> List[str]:
    return [part for part in "".join(ch.lower() if ch.isalnum() else " " for ch in text).split() if part]


def _auto_scope_kbs(state: WebApiState, *, tenant_id: str, query_text: str, limit: int = 3) -> List[str]:
    query_tokens = set(_tokenize(query_text))
    if not query_tokens:
        return []
    ranked: List[tuple[int, str]] = []
    for kb in state.kb_records.values():
        if kb.get("tenant_id") != tenant_id and not _kb_is_public(kb):
            continue
        haystack = " ".join(
            [
                str(kb.get("name", "")),
                str(kb.get("description", "")),
                str(kb.get("domain", "")),
                " ".join(kb.get("tags", [])),
            ]
        )
        kb_tokens = set(_tokenize(haystack))
        overlap = len(query_tokens.intersection(kb_tokens))
        if overlap > 0:
            ranked.append((overlap, kb["kb_id"]))
    ranked.sort(key=lambda item: item[0], reverse=True)
    return [kb_id for _, kb_id in ranked[:limit]]


def _auto_scope_docs(
    state: WebApiState,
    *,
    kb_ids: List[str],
    query_text: str,
    limit: int = 3,
) -> List[str]:
    query_tokens = set(_tokenize(query_text))
    if not query_tokens:
        return []
    ranked: List[tuple[int, str]] = []
    for kb_id in kb_ids:
        for doc in state.documents.get(kb_id, []):
            haystack = " ".join(
                [
                    str(doc.get("title", "")),
                    str(doc.get("file_type", "")),
                    " ".join(doc.get("tags", [])),
                ]
            )
            doc_tokens = set(_tokenize(haystack))
            overlap = len(query_tokens.intersection(doc_tokens))
            if overlap > 0:
                ranked.append((overlap, str(doc.get("doc_id", ""))))
    ranked.sort(key=lambda item: item[0], reverse=True)
    return [doc_id for _, doc_id in ranked[:limit] if doc_id]


def _pageindex_retrieval_enabled() -> bool:
    mode = os.getenv("EXPERTEASE_PAGEINDEX_RETRIEVAL_MODE", "off").strip().lower()
    return mode in {"hybrid", "pageindex"}


def _pageindex_mode() -> str:
    return os.getenv("EXPERTEASE_PAGEINDEX_RETRIEVAL_MODE", "off").strip().lower()


def _ensure_pageindex_artifact(kb_id: str, doc: Dict[str, Any]) -> Dict[str, Any]:
    artifact = doc.get("pageindex")
    if isinstance(artifact, dict):
        return artifact
    doc_id = str(doc.get("doc_id", "")).strip() or f"d-{uuid4().hex[:8]}"
    title = str(doc.get("title", doc_id)).strip() or doc_id
    extracted_text = str(doc.get("extracted_text", "")).strip()
    if not extracted_text:
        extracted_text = title
    source = f"kb:{kb_id};doc:{doc_id}"
    artifact = _PAGEINDEX_ADAPTER.build_artifact(
        doc_id=doc_id,
        title=title,
        text=extracted_text,
        source=source,
    )
    doc["pageindex"] = artifact
    return artifact


def _pageindex_stage1_rank_docs(
    state: WebApiState,
    *,
    kb_ids: List[str],
    query_text: str,
    limit: int = 3,
) -> List[Dict[str, Any]]:
    if not _pageindex_retrieval_enabled():
        return []
    query_tokens = set(_tokenize(query_text))
    if not query_tokens:
        return []
    scored: List[Dict[str, Any]] = []
    for kb_id in kb_ids:
        for doc in state.documents.get(kb_id, []):
            doc_id = str(doc.get("doc_id", "")).strip()
            if not doc_id:
                continue
            artifact = _ensure_pageindex_artifact(kb_id, doc)
            catalog = str(artifact.get("catalog_text", "")).strip()
            if not catalog:
                catalog = " ".join(
                    [
                        str(doc.get("title", "")),
                        str(doc.get("file_type", "")),
                        str(doc.get("extracted_text", ""))[:600],
                    ]
                )
            catalog_tokens = set(_tokenize(catalog))
            overlap = len(query_tokens.intersection(catalog_tokens))
            if overlap <= 0:
                continue
            overlap_ratio = overlap / max(1, len(query_tokens))
            score = float(overlap) + overlap_ratio
            scored.append(
                {
                    "doc_id": doc_id,
                    "kb_id": kb_id,
                    "title": str(doc.get("title", doc_id)),
                    "score": score,
                    "overlap": overlap,
                    "overlap_ratio": overlap_ratio,
                    "catalog_length": len(catalog),
                    "extracted_char_count": len(str(doc.get("extracted_text", "") or "")),
                    "extraction_status": str(doc.get("extraction_status", "unknown")),
                }
            )
    scored.sort(key=lambda item: float(item.get("score", 0.0)), reverse=True)
    return scored[: max(1, min(limit, 8))]


def _pageindex_stage1_select_docs(
    state: WebApiState,
    *,
    kb_ids: List[str],
    query_text: str,
    limit: int = 3,
) -> List[str]:
    ranked = _pageindex_stage1_rank_docs(
        state,
        kb_ids=kb_ids,
        query_text=query_text,
        limit=limit,
    )
    return [str(item.get("doc_id", "")).strip() for item in ranked if str(item.get("doc_id", "")).strip()]


def _pageindex_stage2_select_sections(
    state: WebApiState,
    *,
    kb_ids: List[str],
    doc_ids: List[str],
    query_text: str,
    per_doc_limit: int = 2,
) -> List[Dict[str, Any]]:
    if not _pageindex_retrieval_enabled():
        return []
    query_tokens = set(_tokenize(query_text))
    if not query_tokens:
        return []
    selected: List[Dict[str, Any]] = []
    target_docs = {doc_id for doc_id in doc_ids if doc_id}
    if not target_docs:
        return []
    for kb_id in kb_ids:
        for doc in state.documents.get(kb_id, []):
            doc_id = str(doc.get("doc_id", "")).strip()
            if doc_id not in target_docs:
                continue
            artifact = _ensure_pageindex_artifact(kb_id, doc)
            sections = artifact.get("sections", [])
            if not isinstance(sections, list):
                continue
            scored_sections: List[tuple[float, Dict[str, Any]]] = []
            for section in sections:
                if not isinstance(section, dict):
                    continue
                haystack = " ".join(
                    [
                        str(section.get("title", "")),
                        str(section.get("summary", "")),
                        str(section.get("span_text", ""))[:2000],
                    ]
                )
                tokens = set(_tokenize(haystack))
                overlap = len(query_tokens.intersection(tokens))
                if overlap <= 0:
                    continue
                score = float(overlap) / max(1, len(query_tokens))
                scored_sections.append((score, section))
            scored_sections.sort(key=lambda item: item[0], reverse=True)
            for score, section in scored_sections[: max(1, per_doc_limit)]:
                selected.append(
                    {
                        "doc_id": doc_id,
                        "kb_id": kb_id,
                        "node_id": section.get("node_id"),
                        "title": section.get("title"),
                        "summary": section.get("summary"),
                        "span_text": section.get("span_text", ""),
                        "start_index": section.get("start_index"),
                        "end_index": section.get("end_index"),
                        "score": score,
                    }
                )
    selected.sort(key=lambda item: float(item.get("score", 0.0)), reverse=True)
    return selected[:12]


def _inject_pageindex_hints(text: str, sections: List[Dict[str, Any]]) -> str:
    if not sections:
        return text
    hints: List[str] = []
    for section in sections[:4]:
        title = str(section.get("title", "")).strip()
        summary = str(section.get("summary", "")).strip()
        span = str(section.get("span_text", "")).strip()
        snippet = (span[:220] + "…") if len(span) > 220 else span
        if title:
            hints.append(title)
        if summary:
            hints.append(summary[:160])
        if snippet:
            hints.append(snippet)
    if not hints:
        return text
    return f"{text} [pageindex-hints: {' | '.join(hints)}]"


def _enrich_pageindex_sections_with_spans(
    state: "WebApiState",
    kb_ids: List[str],
    sections: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    """Attach kb_id and full span_text from runtime PageIndex artifacts (router sections are often summary-only)."""
    out: List[Dict[str, Any]] = []
    for sec in sections:
        if not isinstance(sec, dict):
            continue
        row = dict(sec)
        doc_id = str(row.get("doc_id", "")).strip()
        node_id = str(row.get("node_id", "")).strip()
        if not doc_id:
            continue
        for kb_id in kb_ids:
            for doc in state.documents.get(kb_id, []) or []:
                if str(doc.get("doc_id", "")).strip() != doc_id:
                    continue
                row.setdefault("kb_id", kb_id)
                if not str(row.get("span_text") or "").strip():
                    for ps in (doc.get("pageindex") or {}).get("sections") or []:
                        if isinstance(ps, dict) and str(ps.get("node_id", "")).strip() == node_id:
                            row["span_text"] = ps.get("span_text", "")
                            break
                break
        out.append(row)
    return out


def _merge_pageindex_section_lists(
    primary: List[Dict[str, Any]],
    secondary: List[Dict[str, Any]],
    *,
    max_total: int = 20,
) -> List[Dict[str, Any]]:
    seen: Set[str] = set()
    merged: List[Dict[str, Any]] = []
    for sec in primary + secondary:
        if not isinstance(sec, dict):
            continue
        key = f"{sec.get('doc_id', '')}|{sec.get('node_id', '')}"
        if key in seen:
            continue
        seen.add(key)
        merged.append(sec)
        if len(merged) >= max_total:
            break
    return merged


def _extract_interests_from_usage(usage_events: List[Dict[str, Any]], *, user_id: str, tenant_id: str) -> Dict[str, int]:
    scores: Dict[str, int] = {}
    for event in usage_events:
        if event.get("actor_id") != user_id:
            continue
        for token in _tokenize(str(event.get("event_type", "")) + " " + str(event.get("metadata", {}))):
            if len(token) < 4:
                continue
            scores[token] = int(scores.get(token, 0)) + 1
    return scores


def _kb_is_public(kb: Dict[str, Any]) -> bool:
    if bool(kb.get("platform_unlisted")):
        return False
    explicit_flag = kb.get("is_public")
    if explicit_flag is not None:
        return bool(explicit_flag)
    # Backward-compatible default: only indexed/live KBs are discoverable.
    return str(kb.get("status", "")).lower() in {"active", "indexing"}


def _kb_is_information_demo(kb: Dict[str, Any]) -> bool:
    tags = [str(t).strip().lower() for t in (kb.get("tags") or [])]
    return "information" in tags


def _billing_quote_for_credits(*, credits: int, region_code: str) -> Dict[str, Any]:
    credits_i = max(1, int(credits))
    region = str(region_code or "GLOBAL").upper()
    credits_per_usd = _billing_credits_per_usd()
    unit_usd = Decimal("1") / Decimal(credits_per_usd)
    subtotal = unit_usd * Decimal(credits_i)
    tax_map_raw = os.getenv("EXPERTEASE_BILLING_TAX_RATE_MAP", "IN:18,GLOBAL:0")
    tax_map: Dict[str, Decimal] = {}
    for entry in str(tax_map_raw).split(","):
        if ":" not in entry:
            continue
        k, v = entry.split(":", 1)
        k = k.strip().upper()
        try:
            tax_map[k] = Decimal(v.strip())
        except Exception:
            continue
    tax_rate = tax_map.get(region, tax_map.get("GLOBAL", Decimal("0")))
    gateway_rate = Decimal(str(os.getenv("EXPERTEASE_BILLING_GATEWAY_RATE_PCT", "2.5")))
    gateway_fixed = Decimal(str(os.getenv("EXPERTEASE_BILLING_GATEWAY_FIXED_USD", "0.3")))
    tax = subtotal * (tax_rate / Decimal("100"))
    fee = subtotal * (gateway_rate / Decimal("100")) + gateway_fixed
    total = subtotal + tax + fee
    return {
        "credits": credits_i,
        "credits_per_usd": credits_per_usd,
        "unit_price_usd": str(unit_usd.quantize(Decimal("0.0001"))),
        "subtotal_usd": str(subtotal.quantize(Decimal("0.01"))),
        "tax_rate_pct": float(tax_rate),
        "tax_usd": str(tax.quantize(Decimal("0.01"))),
        "gateway_rate_pct": float(gateway_rate),
        "gateway_fixed_usd": str(gateway_fixed.quantize(Decimal("0.01"))),
        "gateway_fee_usd": str(fee.quantize(Decimal("0.01"))),
        "total_usd": str(total.quantize(Decimal("0.01"))),
        "region_code": region,
        "currency": "USD",
    }


def _subscribed_author_ids_set(state: "WebApiState", user_id: str) -> Set[str]:
    """Author (channel) user_ids the subscriber follows."""
    out: Set[str] = set()
    uid = str(user_id or "").strip()
    if not uid:
        return out
    for item in state.subscriptions.get(uid, []):
        aid = str(item.get("author_id", "")).strip()
        if aid:
            out.add(aid)
    return out


def _kb_visible_to(state: "WebApiState", principal: Dict[str, str], kb: Dict[str, Any]) -> bool:
    """KB visible if you own it, it is public, or you subscribe to the author (channel)."""
    uid = str(principal.get("user_id", "")).strip()
    owner = str(kb.get("owner_id", "")).strip()
    if uid and owner and uid == owner:
        return True
    if bool(kb.get("platform_unlisted")):
        return str(principal.get("role", "")) == "admin"
    if str(kb.get("tenant_id", "")) == str(principal.get("tenant_id", "")):
        return True
    if _kb_is_public(kb):
        return True
    if uid and owner and owner in _subscribed_author_ids_set(state, uid):
        return True
    return False


def _kb_queryable_by(state: "WebApiState", principal: Dict[str, str], kb: Dict[str, Any]) -> bool:
    return _kb_visible_to(state, principal, kb)


def _kb_manageable_by(principal: Dict[str, str], kb: Dict[str, Any]) -> bool:
    if str(principal.get("role", "")) == "admin":
        return True
    principal_user_id = str(principal.get("user_id", "")).strip()
    if principal_user_id and str(kb.get("owner_id", "")) == principal_user_id:
        return True
    if bool(kb.get("platform_unlisted")):
        return False
    return not principal_user_id and str(kb.get("tenant_id", "")) == str(principal.get("tenant_id", "")) and _role_can_write(principal["role"])


def _purge_kb_document_from_index(runtime: "WebApiState", kb_id: str, doc_id: str) -> None:
    kb = getattr(runtime.service, "kb", None)
    if isinstance(kb, IndexedKnowledgeBase):
        kb.purge_document_for_kb_doc(kb_id=str(kb_id).strip(), doc_id=str(doc_id).strip())


def _ingestion_event_from_job_row(row: Dict[str, Any]) -> Dict[str, Any]:
    """Map a ``core_ingestion_jobs`` row to the ingestion-log shape used by the publisher UI."""
    payload_raw = row.get("payload_json") or {}
    payload = dict(payload_raw) if isinstance(payload_raw, dict) else {}
    fn = str(payload.get("filename") or "file")
    doc_id = str(payload.get("doc_id") or "")
    st = str(row.get("status") or "").lower().strip()
    last_err = row.get("last_error")
    if st == "queued":
        et = "queued"
        msg = f"Queued {fn} (deferred extraction; awaiting worker)"
    elif st == "processing":
        et = "indexing"
        msg = f"Processing {fn} (OCR / extraction / indexing)…"
    elif st == "indexed":
        et = "completed"
        msg = f"Indexed {fn}"
    elif st == "failed":
        et = "failed"
        err = (str(last_err).strip() if last_err else "") or "unknown error"
        msg = f"Failed {fn}: {err}"
    else:
        et = "indexing"
        msg = f"Ingestion ({st}) for {fn}"
    ts = row.get("updated_at") or row.get("created_at")
    ts_str = str(ts) if ts is not None else _now_iso()
    return {
        "event_id": f"job-{row.get('job_id')}",
        "kb_id": str(row.get("kb_id") or ""),
        "doc_id": doc_id,
        "event_type": et,
        "message": msg,
        "created_at": ts_str,
    }


def _get_visible_kb(runtime: "WebApiState", principal: Dict[str, str], kb_id: str) -> Dict[str, Any]:
    kb = runtime.kb_records.get(kb_id)
    if not kb:
        raise HTTPException(status_code=404, detail="Knowledgebase not found")
    if not _kb_visible_to(runtime, principal, kb):
        raise HTTPException(status_code=403, detail="Knowledgebase is not accessible")
    return kb


def _get_queryable_kb(runtime: "WebApiState", principal: Dict[str, str], kb_id: str) -> Dict[str, Any]:
    kb = _get_visible_kb(runtime, principal, kb_id)
    if not _kb_queryable_by(runtime, principal, kb):
        raise HTTPException(status_code=403, detail="Knowledgebase is not queryable")
    return kb


def _manageable_kb_ids_for(principal: Dict[str, str], runtime: "WebApiState") -> List[str]:
    return [str(kb.get("kb_id", "")) for kb in runtime.kb_records.values() if _kb_manageable_by(principal, kb)]


def _public_subscriptions(state: "WebApiState", user_id: str) -> List[Dict[str, Any]]:
    """Personal → Subscriptions: authors (channels) you follow."""
    uid = str(user_id or "").strip()
    if not uid:
        return []
    rows = list(state.subscriptions.get(uid, []))
    rows.sort(key=lambda item: str(item.get("subscribed_at", "")), reverse=True)
    out: List[Dict[str, Any]] = []
    seen: Set[str] = set()
    for item in rows:
        aid = str(item.get("author_id", "")).strip()
        if not aid or aid in seen:
            continue
        seen.add(aid)
        author = state.users.get(aid, {})
        out.append(
            {
                "author_id": aid,
                "name": author.get("name", aid),
                "subscribed_at": str(item.get("subscribed_at", _now_iso())),
                "trust_tier": author.get("trust_tier", "provisional"),
                "reputation_score": int(author.get("reputation_score", 50) or 50),
            }
        )
    return out


def _subscriber_count_for_author(state: "WebApiState", author_user_id: str) -> int:
    """How many distinct users subscribe to this author (channel)."""
    aid = str(author_user_id or "").strip()
    if not aid:
        return 0
    n = 0
    for uid, rows in state.subscriptions.items():
        uid_s = str(uid).strip()
        if not uid_s or uid_s == aid:
            continue
        if any(str(item.get("author_id", "")).strip() == aid for item in rows):
            n += 1
    return n


def _kb_subscription_score(state: "WebApiState", user_id: str, kb: Dict[str, Any]) -> float:
    oid = str(kb.get("owner_id", "")).strip()
    return 0.3 if oid and oid in _subscribed_author_ids_set(state, user_id) else 0.0


def _user_liked_kb_ids(state: "WebApiState", user_id: str) -> List[str]:
    rows = list(state.user_likes.get(user_id, []))
    rows.sort(key=lambda item: str(item.get("created_at", "")), reverse=True)
    return [str(item.get("kb_id", "")).strip() for item in rows if str(item.get("kb_id", "")).strip()]


def _user_saved_kb_ids(state: "WebApiState", user_id: str) -> List[str]:
    rows = list(state.user_saved.get(user_id, []))
    rows.sort(key=lambda item: str(item.get("created_at", "")), reverse=True)
    return [str(item.get("kb_id", "")).strip() for item in rows if str(item.get("kb_id", "")).strip()]


def _reader_ranking_reason(
    runtime: "WebApiState",
    *,
    principal: Optional[Dict[str, str]],
    kb: Dict[str, Any],
    interests: Optional[Dict[str, int]] = None,
    affinity_match: float = 0.0,
    is_platform_trending: bool = False,
) -> Tuple[str, str]:
    if is_platform_trending:
        return (
            "Trending today",
            "High platform-wide engagement and trust today; refreshed daily for the reader feed.",
        )
    if principal and principal.get("user_id") and str(kb.get("owner_id", "")).strip() in _subscribed_author_ids_set(
        runtime, principal["user_id"]
    ):
        return ("Because you subscribed", "You follow this author, so their public knowledgebases are boosted in your feed.")
    if affinity_match >= 0.28:
        return (
            "Matched to your interests",
            "Topics align with your profile, likes, saves, or selected categories.",
        )
    if int(kb.get("query_count", 0)) >= 10:
        return ("Trending platform-wide", "This KB is receiving comparatively high query activity across the platform.")
    haystack = " ".join(
        [str(kb.get("name", "")), str(kb.get("description", "")), str(kb.get("domain", "")), " ".join(kb.get("tags", []))]
    )
    overlap = sum((interests or {}).get(token, 0) for token in _tokenize(haystack))
    if overlap > 0:
        return ("Similar to your activity", "This KB overlaps with topics from your recent queries, chats, or subscriptions.")
    return ("Worth exploring", "This KB is public, trusted, and currently discoverable in the wider reader feed.")


def _derive_kb_display_status(document_statuses: List[str], stored: str) -> str:
    """Map per-document indexing statuses to a single KB card status for the UI.

    ``kb_records.status`` stays ``draft`` until a sync upload path flips it; async/deferred
    ingestion (worker + Postgres) updates ``core_documents`` only, so we derive display status
    from document rows when serving the API.
    """
    if not document_statuses:
        return str(stored or "draft")
    sl = [str(s or "").lower().strip() for s in document_statuses]
    if any(s == "failed" for s in sl):
        return "error"
    if any(s in ("queued", "processing", "pending") for s in sl):
        return "indexing"
    if any(s == "indexed" for s in sl):
        return "active"
    return str(stored or "draft")


def _annotate_kb_for_reader(
    runtime: "WebApiState",
    principal: Optional[Dict[str, str]],
    kb: Dict[str, Any],
    *,
    interests: Optional[Dict[str, int]] = None,
    affinity_match: float = 0.0,
    is_platform_trending: bool = False,
) -> Dict[str, Any]:
    row = dict(kb)
    kb_id = str(kb.get("kb_id", "") or "").strip()
    stored_status = str(kb.get("status") or "draft")
    # Doc count + status: Postgres is source of truth when core_store is enabled (async worker).
    if kb_id:
        if runtime.core_store:
            try:
                rows = runtime.core_store.list_documents(kb_id)
                row["doc_count"] = len(rows)
                row["status"] = _derive_kb_display_status(
                    [str(r.get("status") or "") for r in rows],
                    stored_status,
                )
            except Exception:
                logger.exception("annotate_kb list_documents failed kb_id=%s", kb_id)
                row["doc_count"] = int(len(runtime.documents.get(kb_id, [])))
                row["status"] = _derive_kb_display_status(
                    [str(d.get("status") or "") for d in runtime.documents.get(kb_id, [])],
                    stored_status,
                )
        else:
            docs = runtime.documents.get(kb_id, [])
            row["doc_count"] = int(len(docs))
            row["status"] = _derive_kb_display_status([str(d.get("status") or "") for d in docs], stored_status)
    oid = str(kb.get("owner_id", "") or "").strip()
    owner_u = runtime.users.get(oid) if oid else None
    if owner_u:
        row["owner_avatar_url"] = str(owner_u.get("avatar_url", "") or "")
        ob = str(owner_u.get("bio", "") or "").strip()
        row["owner_bio"] = ob[:220] if ob else ""
        name_from_user = str(owner_u.get("name", "") or "").strip()
        if name_from_user:
            row["owner_name"] = name_from_user
    else:
        row["owner_avatar_url"] = ""
        row["owner_bio"] = ""
    if principal and principal.get("user_id"):
        subscribed = str(kb.get("owner_id", "")).strip() in _subscribed_author_ids_set(runtime, principal["user_id"])
        row["is_subscribed"] = subscribed
        kb_id = str(kb.get("kb_id", ""))
        row["is_liked"] = kb_id in set(_user_liked_kb_ids(runtime, principal["user_id"]))
        row["is_saved"] = kb_id in set(_user_saved_kb_ids(runtime, principal["user_id"]))
        row["user_vote"] = runtime.kb_votes.get(kb_id, {}).get(str(principal["user_id"])) or None
    reason, reason_detail = _reader_ranking_reason(
        runtime,
        principal=principal,
        kb=kb,
        interests=interests,
        affinity_match=affinity_match,
        is_platform_trending=is_platform_trending,
    )
    row["ranking_reason"] = reason
    row["ranking_reason_detail"] = reason_detail
    row["reader_affinity_match"] = round(float(affinity_match), 4)
    return row


def _visible_thread_meta(runtime: "WebApiState", principal: Dict[str, str], thread_id: str) -> Dict[str, Any]:
    meta = runtime.thread_meta.get(thread_id)
    if not meta:
        raise HTTPException(status_code=404, detail="Thread not found")
    if not _thread_visible_to(principal, runtime, meta):
        raise HTTPException(status_code=404, detail="Thread not found")
    return meta


def _thread_message_author_trust(runtime: WebApiState, author_id: Optional[str]) -> str:
    """Trust tier shown on thread messages: poster's author trust_tier, or verified for in-discussion assistant."""
    aid = str(author_id or "").strip()
    if aid in DISCUSSION_ASSISTANT_AUTHOR_IDS:
        return "verified"
    user = runtime.users.get(aid)
    if isinstance(user, dict):
        return str(user.get("trust_tier", "provisional") or "provisional")
    return "provisional"


def _thread_message_author_avatar_url(runtime: WebApiState, author_id: Optional[str]) -> Optional[str]:
    aid = str(author_id or "").strip()
    if not aid or aid in DISCUSSION_ASSISTANT_AUTHOR_IDS:
        return None
    user = runtime.users.get(aid)
    if isinstance(user, dict):
        raw = user.get("avatar_url")
        if raw:
            return str(raw).strip()
    return None


def _thread_message_with_resolved_trust(runtime: WebApiState, msg: Dict[str, Any]) -> Dict[str, Any]:
    out = dict(msg)
    out["author_trust"] = _thread_message_author_trust(runtime, msg.get("author_id"))
    av = _thread_message_author_avatar_url(runtime, msg.get("author_id"))
    if av:
        out["author_avatar_url"] = av
    return out


def _thread_usage_tenant_id(meta: Dict[str, Any], principal: Dict[str, str]) -> str:
    """First non-empty owner tenant from thread meta, else principal's tenant (never blank)."""
    raw = meta.get("owner_tenant_ids")
    if isinstance(raw, list):
        for item in raw:
            tid = str(item).strip()
            if tid:
                return tid
    return str(principal.get("tenant_id") or "").strip() or "t-001"


def _thread_visible_to(principal: Dict[str, str], runtime: "WebApiState", meta: Dict[str, Any]) -> bool:
    kb_ids = [str(item) for item in meta.get("kb_ids", []) if str(item).strip()]
    if not kb_ids:
        return bool(meta.get("is_public", True))
    for kb_id in kb_ids:
        kb = runtime.kb_records.get(kb_id)
        if kb and _kb_visible_to(runtime, principal, kb):
            return True
    return False


def _thread_resolver_role_label(runtime: "WebApiState", meta: Dict[str, Any], resolver_user_id: str) -> str:
    """How to refer to who closed the thread in UI copy: desk owner vs participant."""
    rid = str(resolver_user_id or "").strip()
    if not rid:
        return "user"
    for kb_id in meta.get("kb_ids") or []:
        kb = runtime.kb_records.get(str(kb_id))
        if kb and str(kb.get("owner_id", "")).strip() == rid:
            return "publisher"
    return "user"


def _thread_manageable_by(principal: Dict[str, str], runtime: "WebApiState", thread_id: str) -> bool:
    meta = runtime.thread_meta.get(thread_id, {})
    if not meta:
        return False
    if str(principal.get("role", "")) == "admin":
        return True
    if str(meta.get("created_by", "")) == str(principal.get("user_id", "")):
        return True
    for kb_id in meta.get("kb_ids", []):
        kb = runtime.kb_records.get(str(kb_id))
        if kb and _kb_manageable_by(principal, kb):
            return True
    return False


def _thread_participant_ids(runtime: "WebApiState", thread_id: str, meta: Dict[str, Any]) -> set:
    ids = {str(x).strip() for x in (meta.get("participant_ids") or []) if str(x).strip()}
    for msg in runtime.thread_messages.get(thread_id, []):
        aid = str(msg.get("author_id", "")).strip()
        if aid and aid not in DISCUSSION_ASSISTANT_AUTHOR_IDS:
            ids.add(aid)
    cb = str(meta.get("created_by", "")).strip()
    if cb:
        ids.add(cb)
    return ids


def _user_participates_in_thread(runtime: "WebApiState", principal: Dict[str, str], thread_id: str, meta: Dict[str, Any]) -> bool:
    uid = str(principal.get("user_id", "")).strip()
    if not uid:
        return False
    return uid in _thread_participant_ids(runtime, thread_id, meta)


def _thread_linked_author_work(runtime: "WebApiState", principal: Dict[str, str], meta: Dict[str, Any]) -> bool:
    """Discussions tied to this user's authored KBs or reader chats on those KBs."""
    uid = str(principal.get("user_id", "")).strip()
    if not uid:
        return False
    for kb_id in meta.get("kb_ids") or []:
        kb = runtime.kb_records.get(str(kb_id))
        if kb and str(kb.get("owner_id", "")).strip() == uid:
            return True
    refs = meta.get("references") or {}
    if str(refs.get("kb_author_id", "")).strip() == uid:
        return True
    chat_id = refs.get("chat_id")
    if chat_id:
        chat = runtime.chat_rooms.get(str(chat_id))
        if chat:
            kb_id = str(chat.get("kb_id") or "")
            kb = runtime.kb_records.get(kb_id)
            if kb and str(kb.get("owner_id", "")).strip() == uid:
                return True
    return False


def _thread_body_preview(runtime: "WebApiState", thread_id: str, max_chars: int = 200) -> str:
    for msg in runtime.thread_messages.get(thread_id, []):
        aid = str(msg.get("author_id", "")).strip()
        if aid in DISCUSSION_ASSISTANT_AUTHOR_IDS:
            continue
        text = str(msg.get("content", "")).strip()
        if text:
            return _truncate_text(text, max_chars=max_chars)
    return ""


def _thread_updated_at_iso(runtime: "WebApiState", thread_id: str, meta: Dict[str, Any]) -> str:
    base = str(meta.get("updated_at") or meta.get("created_at") or "").strip() or _now_iso()
    msgs = runtime.thread_messages.get(thread_id, [])
    if msgs:
        last_t = str(msgs[-1].get("created_at", "")).strip()
        if last_t and last_t > base:
            return last_t
    return base


def _thread_record_title(runtime: "WebApiState", thread_id: str) -> str:
    store = getattr(runtime.service.community, "store", None)
    if not store:
        return "Discussion"
    th = store.get_thread(thread_id)
    if th:
        return str(th.title or "Discussion").strip() or "Discussion"
    return "Discussion"


def _emit_discussion_notifications(
    runtime: "WebApiState",
    *,
    thread_id: str,
    meta: Dict[str, Any],
    actor_id: str,
    actor_name: str,
    content: str,
    kind: str = "discussion_message",
) -> None:
    """Notify participants (except actor) and linked KB owners when a human posts or resolves."""
    ns = runtime.notification_store
    if not ns:
        return
    aid = str(actor_id).strip()
    if not aid or aid in DISCUSSION_ASSISTANT_AUTHOR_IDS:
        return
    recipients: Set[str] = set()
    for uid in _thread_participant_ids(runtime, thread_id, meta):
        u = str(uid).strip()
        if u and u != aid and u not in DISCUSSION_ASSISTANT_AUTHOR_IDS:
            recipients.add(u)
    for kb_id in meta.get("kb_ids") or []:
        kb = runtime.kb_records.get(str(kb_id))
        if kb:
            oid = str(kb.get("owner_id", "")).strip()
            if oid and oid != aid:
                recipients.add(oid)
    if not recipients:
        return
    title_display = _thread_record_title(runtime, thread_id)
    preview = _truncate_text(str(content or "").strip(), max_chars=220)
    card_title = _truncate_text(f"{actor_name or 'Someone'} · {title_display}", max_chars=120)
    card_detail = preview if preview else "Open the discussion to read more."
    href = f"/community/{thread_id}"
    for rid in recipients:
        if rid not in runtime.users:
            continue
        try:
            ns.insert(
                user_id=rid,
                kind=str(kind)[:64],
                title=card_title,
                body=card_detail,
                href=href,
                context={"thread_id": thread_id, "actor_id": aid, "thread_title": title_display},
            )
        except Exception:
            logger.exception(
                "notification_store.insert failed (discussion %s recipient=%s)",
                thread_id,
                rid,
            )


def _emit_document_indexed_notification(
    runtime: "WebApiState",
    *,
    kb_id: str,
    doc_id: str,
    doc_title: str,
    owner_id: str,
    extraction_status: str = "ok",
) -> None:
    ns = runtime.notification_store
    if not ns:
        return
    oid = str(owner_id).strip()
    if not oid:
        return
    kb = runtime.kb_records.get(kb_id) or {}
    kb_name = str(kb.get("name", kb_id))
    title = _truncate_text(f"Document ready · {kb_name}", max_chars=120)
    detail = f"“{_truncate_text(doc_title, max_chars=100)}” is indexed and ready to query."
    if extraction_status == "fallback_no_text":
        detail += " Text extraction was limited — review the document if retrieval seems weak."
    href = f"/knowledgebases/{kb_id}/manage"
    ns.insert(
        user_id=oid,
        kind="document_ready",
        title=title,
        body=detail,
        href=href,
        context={"kb_id": kb_id, "doc_id": doc_id},
    )


def _emit_publisher_application_review_notification(
    runtime: "WebApiState",
    *,
    applicant_user_id: str,
    action: str,
    remarks: Optional[str],
    application_id: str,
) -> None:
    """Notify applicant when an admin approves, rejects, or requests clarification."""
    ns = runtime.notification_store
    if not ns:
        return
    uid = str(applicant_user_id).strip()
    if not uid:
        return
    remarks_t = _truncate_text(str(remarks or "").strip(), max_chars=800)
    if action == "approve":
        title = "Publisher application approved"
        body = (
            "Your application to publish has been approved. Open Publisher workspace to create desks and upload sources."
        )
    elif action == "reject":
        title = "Publisher application not approved"
        body = "Your application to publish was not approved."
        if remarks_t:
            body += f" Details: {remarks_t}"
    else:
        title = "Clarification needed on your publisher application"
        body = (
            "The team needs more detail before they can decide. Update your answers on the application form and resubmit."
        )
        if remarks_t:
            body += f" Note from the team: {remarks_t}"
    href = "/publisher"
    ns.insert(
        user_id=uid,
        kind="publisher_application",
        title=title,
        body=body,
        href=href,
        context={"application_id": application_id, "action": action},
    )


def _is_approved_publisher_user(runtime: "WebApiState", principal: Dict[str, str]) -> bool:
    """True when the account has publisher privileges (post-application approval)."""
    uid = str(principal.get("user_id", "")).strip()
    if not uid:
        return False
    u = runtime.users.get(uid) or {}
    return bool(u.get("author_opted_in", False))


def _build_approved_publisher_workspace_context_block(runtime: "WebApiState", principal: Dict[str, str]) -> str:
    """
    Structured publisher-studio facts for the **platform assistant** context bundle only.
    Same grounding as the legacy author-assistant route (discussions + review queue); does not
    merge author-assistant session memory or change routing.
    """
    if not _is_approved_publisher_user(runtime, principal):
        return ""
    tenant_id = str(principal.get("tenant_id", "")).strip()
    user_id = str(principal.get("user_id", "")).strip()
    authored_kbs = [
        kb
        for kb in runtime.kb_records.values()
        if str(kb.get("tenant_id", "")) == tenant_id and _kb_manageable_by(principal, kb)
    ]
    authored_kbs.sort(key=lambda kb: str(kb.get("updated_at", "")), reverse=True)
    authored_kb_ids = {str(kb.get("kb_id", "")) for kb in authored_kbs}
    authored_threads = [
        {
            "thread_id": thread_id,
            "title": str(meta.get("title", f"Thread {thread_id}")),
            "status": str(meta.get("status", "open")),
            "kb_ids": list(meta.get("kb_ids", [])),
        }
        for thread_id, meta in runtime.thread_meta.items()
        if _thread_visible_to(principal, runtime, meta)
        and (
            str(meta.get("created_by", "")) == user_id
            or any(str(kb_id) in authored_kb_ids for kb_id in meta.get("kb_ids", []))
        )
    ]
    open_threads = [thread for thread in authored_threads if thread.get("status") in {"open", "contested"}]
    alerts = [item for item in runtime.drift_alerts if str(item.get("tenant_id", tenant_id)) == tenant_id]
    disputes = [item for item in runtime.disputes if str(item.get("tenant_id", tenant_id)) == tenant_id]
    lines: List[str] = [
        "\n## Publisher workspace (approved publisher)",
        "Operational snapshot for Publisher Studio: discussions tied to your authored work and trust/review queue. "
        "Your desk list (names/ids) is under **Your manageable KBs** above; domains below are extra detail only. "
        "Document-grounded answers still require opening a desk and using desk chat—not this assistant.",
    ]
    if authored_kbs:
        lines.append("\n### Desk domains (supplemental)")
        for kb in authored_kbs[:12]:
            dom = str(kb.get("domain", "") or "").strip() or "—"
            lines.append(f"- {kb.get('name', '')} (`{kb.get('kb_id', '')}`): {_truncate_text(dom, max_chars=80)}")
    else:
        lines.append("\n### Desks\n- No manageable desks yet—create one from Publisher Studio when ready.")
    if open_threads:
        lines.append("\n### Open discussions (authored or linked to your desks)")
        for thread in open_threads[:8]:
            lines.append(
                f"- {_truncate_text(str(thread.get('title', '') or 'Thread'), max_chars=100)} "
                f"(`{thread.get('thread_id', '')}`) · status: {thread.get('status', '')}"
            )
    else:
        lines.append("\n### Open discussions\n- None in open/contested status for this workspace sample.")
    lines.append(
        f"\n### Review queue (tenant)\n- Drift alerts: {len(alerts)}\n- Disputes: {len(disputes)}"
    )
    return "\n".join(lines)


def _minimal_platform_assistant_context(runtime: "WebApiState", principal: Dict[str, str]) -> str:
    """
    Small, defensive context when the full bundle builder fails.
    Avoids scary “unavailable” copy in the UI; uses only simple lookups.
    """
    uid = str(principal.get("user_id", "")).strip()
    u = runtime.users.get(uid) or {}
    role = _canonical_role(str(principal.get("role", "reader")))
    name = str(u.get("name", "") or "").strip() or "Member"
    lines: List[str] = [
        "## User",
        f"- Name: {name}",
        f"- Account role: {role}",
        f"- Author studio opt-in: {bool(u.get('author_opted_in'))}",
        f"- Workspace channel: {str(principal.get('tenant_id', '') or uid or '—')}",
    ]
    try:
        likes_n = len(_user_liked_kb_ids(runtime, uid))
        saves_n = len(_user_saved_kb_ids(runtime, uid))
        lines.append(f"\n## Engagement\n- Liked KBs: {likes_n}\n- Saved KBs: {saves_n}")
    except Exception:
        pass
    if _is_approved_publisher_user(runtime, principal):
        lines.append("\n## Publisher workspace\n- Approved publisher: yes (see full bundle when available for desk domains, discussions, review queue)")
    return "\n".join(lines)


def _build_personal_assistant_user_context(runtime: "WebApiState", principal: Dict[str, str]) -> str:
    """Structured bundle for the authenticated platform assistant (not for public clients)."""
    uid = str(principal.get("user_id", "")).strip()
    tenant = str(principal.get("tenant_id", "")).strip()
    user = runtime.users.get(uid) or {}
    role = _canonical_role(str(principal.get("role", "reader")))
    lines: List[str] = [
        "## User",
        f"- Name: {user.get('name', '')}",
        f"- Account role: {role}",
        f"- Author studio opt-in: {bool(user.get('author_opted_in'))}",
    ]
    bio = str(user.get("bio", "") or "").strip()
    if bio:
        lines.append(f"- Bio: {_truncate_text(bio, max_chars=400)}")
    ri = str(user.get("reader_interests_narrative", "") or "").strip()
    if ri:
        lines.append(f"- Reader interests (self-reported): {_truncate_text(ri, max_chars=500)}")
    rg = str(user.get("reader_platform_goals", "") or "").strip()
    if rg:
        lines.append(f"- Platform goals (self-reported): {_truncate_text(rg, max_chars=400)}")
    pref = user.get("reader_preferred_category_slugs") or []
    if isinstance(pref, list) and pref:
        lines.append("- Preferred category slugs: " + ", ".join(str(x) for x in pref[:16]))

    subs = _public_subscriptions(runtime, uid)
    if subs:
        lines.append("\n## Subscriptions")
        lines.extend(f"- {s.get('name', s.get('author_id', ''))}" for s in subs[:16])

    likes_n = len(_user_liked_kb_ids(runtime, uid))
    saves_n = len(_user_saved_kb_ids(runtime, uid))
    lines.append(f"\n## Engagement\n- Liked KBs: {likes_n}\n- Saved KBs: {saves_n}")

    interests = _extract_interests_from_usage(runtime.usage_events, user_id=uid, tenant_id=tenant)
    if interests:
        lines.append("\n## Recent activity themes (usage-derived)\n" + ", ".join(list(interests.keys())[:10]))

    public_kbs = [kb for kb in runtime.kb_records.values() if _kb_visible_to(runtime, principal, kb)]
    public_kbs.sort(key=_kb_discoverability_score, reverse=True)
    if public_kbs:
        lines.append("\n## Discoverable KBs (top sample)")
        lines.extend(f"- {kb.get('name', '')} (`{kb.get('kb_id', '')}`)" for kb in public_kbs[:6])

    authored = [kb for kb in runtime.kb_records.values() if _kb_manageable_by(principal, kb)]
    if authored:
        authored.sort(key=lambda k: str(k.get("updated_at", "")), reverse=True)
        lines.append("\n## Your manageable KBs")
        lines.extend(f"- {kb.get('name', '')} (`{kb.get('kb_id', '')}`)" for kb in authored[:10])

    if _is_approved_publisher_user(runtime, principal):
        pub_block = _build_approved_publisher_workspace_context_block(runtime, principal).strip()
        if pub_block:
            lines.append(pub_block)

    part_titles: List[str] = []
    for tid, tmeta in runtime.thread_meta.items():
        if not _thread_visible_to(principal, runtime, tmeta):
            continue
        if _user_participates_in_thread(runtime, principal, tid, tmeta):
            part_titles.append(_thread_record_title(runtime, tid))
    if part_titles:
        lines.append("\n## Discussions you participate in (sample)")
        lines.extend(f"- {_truncate_text(t, max_chars=100)}" for t in part_titles[:8])

    return "\n".join(lines)


def _resolve_queryable_scope_kbs(
    runtime: "WebApiState",
    principal: Dict[str, str],
    query_text: str,
    *,
    requested_kb_ids: List[str],
) -> List[str]:
    unique_requested = [str(item).strip() for item in requested_kb_ids if str(item).strip()]
    if unique_requested:
        rows = []
        for kb_id in unique_requested:
            kb = _get_queryable_kb(runtime, principal, kb_id)
            rows.append(str(kb.get("kb_id", "")))
        return list(dict.fromkeys(rows))
    auto_scoped = _auto_scope_kbs(runtime, tenant_id=principal["tenant_id"], query_text=query_text)
    visible_ids = []
    for kb_id in auto_scoped:
        kb = runtime.kb_records.get(kb_id)
        if kb and _kb_queryable_by(runtime, principal, kb):
            visible_ids.append(kb_id)
    if visible_ids:
        return list(dict.fromkeys(visible_ids))
    # Fall back to the most discoverable public/manageable KBs so query routing never silently widens to hidden data.
    candidates = [kb for kb in runtime.kb_records.values() if _kb_queryable_by(runtime, principal, kb)]
    candidates.sort(key=lambda item: _kb_discoverability_score(item), reverse=True)
    return [str(kb.get("kb_id", "")) for kb in candidates[:5]]


def _kb_discoverability_score(kb: Dict[str, Any]) -> float:
    trust = float(kb.get("trust_score", 50)) / 100.0
    usage = min(0.35, float(int(kb.get("query_count", 0))) / 400.0)
    freshness = 0.08 if str(kb.get("last_activity", "")).startswith(datetime.now(timezone.utc).date().isoformat()) else 0.0
    return trust + usage + freshness


def _sanitize_answer_text(text: str) -> str:
    cleaned = "".join(ch for ch in text if ch == "\n" or ch == "\t" or ch.isprintable())
    return cleaned.replace("\x00", "").strip()


def _truncate_text(text: str, max_chars: int) -> str:
    """Truncate sanitized text. ``max_chars`` is a normal parameter (not keyword-only) so call sites can use either ``_truncate_text(s, 120)`` or ``_truncate_text(s, max_chars=120)``."""
    cleaned = _sanitize_answer_text(text)
    if len(cleaned) <= max_chars:
        return cleaned
    return cleaned[: max(0, max_chars - 3)].rstrip() + "..."


def _approx_tokens(text: str) -> int:
    return max(1, int(len(text.split()) * 1.35))


def _slice_recent_chat_messages(state: "WebApiState", chat_id: str, *, max_turns: int = 8) -> List[Dict[str, Any]]:
    messages = list(state.chat_messages.get(chat_id, []))
    if not messages:
        return []
    return messages[-max_turns:]


def _recent_turn_payload(
    state: "WebApiState",
    *,
    chat_id: Optional[str],
    max_turns: int = 4,
) -> List[Dict[str, str]]:
    if not chat_id:
        return []
    rows: List[Dict[str, str]] = []
    for msg in _slice_recent_chat_messages(state, chat_id, max_turns=max_turns):
        content = _truncate_text(str(msg.get("content", "")), max_chars=220)
        if not content:
            continue
        rows.append(
            {
                "role": str(msg.get("role", "unknown")),
                "content": content,
            }
        )
    return rows


def _doc_title_map(state: "WebApiState", *, kb_ids: List[str]) -> Dict[str, str]:
    rows: Dict[str, str] = {}
    for kb_id in kb_ids:
        for doc in state.documents.get(kb_id, []):
            doc_id = str(doc.get("doc_id", "")).strip()
            if not doc_id:
                continue
            rows[doc_id] = str(doc.get("title", doc_id))
    return rows


def _parse_kb_doc_from_source(raw_source: str) -> Tuple[Optional[str], Optional[str]]:
    """Extract kb_id and doc_id from internal evidence source strings (e.g. kb:x doc:y)."""
    source = str(raw_source or "").strip()
    kb_match = re.search(r"kb:([^;\]]+)", source)
    doc_match = re.search(r"doc:([^;\]]+)", source)
    kb_id = kb_match.group(1).strip() if kb_match else None
    doc_id = doc_match.group(1).strip() if doc_match else None
    return kb_id or None, doc_id or None


def _evidence_matches_citation_raw(evidence_ref: str, raw_citation: str) -> bool:
    er = (evidence_ref or "").strip()
    rc = (raw_citation or "").strip()
    if not er or not rc:
        return False
    if er == rc:
        return True
    _, ed = _parse_kb_doc_from_source(er)
    _, cd = _parse_kb_doc_from_source(rc)
    if ed and cd and ed == cd:
        return True
    if ed and ed in rc:
        return True
    return False


def _build_citation_retrieval_scoped(
    state: "WebApiState",
    *,
    raw_citation_sources: List[str],
    evidence_items: List[Dict[str, Any]],
    kb_ids: List[str],
) -> Dict[str, Any]:
    """
    Per-citation retrieval transparency: map each displayed citation to evidence chunks used for that source.
    Stored on the assistant message metadata only (not in rolling memory).
    """
    by_citation: Dict[str, Any] = {}
    default_kb = str(kb_ids[0]).strip() if kb_ids else ""
    for idx, raw in enumerate(raw_citation_sources, start=1):
        cid = f"c-{idx}"
        kb_id, doc_id = _parse_kb_doc_from_source(raw)
        kb_resolved = kb_id or (default_kb or None)
        chunks: List[Dict[str, Any]] = []
        for e in evidence_items:
            ref = str(e.get("source_ref", "") or "")
            if _evidence_matches_citation_raw(ref, raw):
                chunks.append(
                    {
                        "evidence_id": str(e.get("evidence_id") or e.get("atom_id") or ""),
                        "text": str(e.get("claim", "") or "")[:12000],
                        "source_ref": ref,
                    }
                )
        detail_path = None
        if kb_resolved and doc_id:
            detail_path = f"/knowledgebases/{kb_resolved}/documents/{doc_id}"
        by_citation[cid] = {
            "citation_index": idx,
            "source_ref": raw,
            "kb_id": kb_resolved,
            "doc_id": doc_id,
            "document_detail_path": detail_path,
            "chunks": chunks[:32],
            "chunk_count": len(chunks),
        }
    return {
        "version": 1,
        "by_citation_id": by_citation,
        "generated_at": _now_iso(),
    }


def _build_synthesis_citation_excerpt_block(
    state: "WebApiState",
    *,
    raw_citation_sources: List[str],
    evidence_items: List[Dict[str, Any]],
    max_citations: int = 16,
    max_claims_per_citation: int = 8,
) -> str:
    """
    Group retrieved claims under stable citation ids (c-1, c-2, …) so the synthesis model can
    emit inline ``[c-N]`` markers aligned with ``metadata.citation_retrieval``.
    """
    parts: List[str] = []
    for idx, raw in enumerate(raw_citation_sources[:max_citations], start=1):
        raw_s = str(raw or "").strip()
        if not raw_s:
            continue
        label = _humanize_source_label(state, raw_s)
        matched = [
            item
            for item in evidence_items
            if _evidence_matches_citation_raw(str(item.get("source_ref", "") or ""), raw_s)
        ]
        if not matched:
            continue
        bullets: List[str] = []
        for item in matched[:max_claims_per_citation]:
            claim = str(item.get("claim", "") or "").strip()
            if claim:
                bullets.append(f"- {claim[:2000]}")
        if not bullets:
            continue
        parts.append(
            f"### Citation id `[c-{idx}]` — {label}\n"
            f"Anchor source: `{raw_s}`\n"
            + "\n".join(bullets)
        )
    return "\n\n".join(parts).strip()


def _humanize_source_label(state: "WebApiState", raw_source: str) -> str:
    source = str(raw_source or "").strip()
    if not source:
        return "Xpert"
    kb_match = re.search(r"kb:([^;]+)", source)
    doc_match = re.search(r"doc:([^;]+)", source)
    kb_id = kb_match.group(1).strip() if kb_match else ""
    doc_id = doc_match.group(1).strip() if doc_match else ""
    kb_name = str(state.kb_records.get(kb_id, {}).get("name", kb_id or "Desk")).strip()
    if doc_id:
        for docs in state.documents.values():
            for doc in docs:
                if str(doc.get("doc_id", "")).strip() == doc_id:
                    return f"{kb_name} / {str(doc.get('title', doc_id))}"
        return f"{kb_name} / {doc_id}"
    return kb_name or source


def _replace_doc_ids_with_titles(text: str, doc_titles: Dict[str, str]) -> str:
    rendered = str(text or "")
    for doc_id, title in doc_titles.items():
        if not doc_id or not title:
            continue
        rendered = rendered.replace(doc_id, title)
    return rendered


def _score_to_tier(score: int) -> str:
    if score >= 90:
        return "verified"
    if score >= 72:
        return "trusted"
    if score >= 45:
        return "provisional"
    return "contested"


def _bounded_score(value: float) -> int:
    return max(1, min(99, int(round(value))))


def _cross_chat_snapshots(
    state: "WebApiState",
    *,
    principal: Dict[str, str],
    active_chat_id: Optional[str],
    max_chats: int = 3,
) -> List[str]:
    rows: List[Dict[str, Any]] = []
    for chat in state.chat_rooms.values():
        if chat.get("tenant_id") != principal.get("tenant_id"):
            continue
        if chat.get("user_id") != principal.get("user_id"):
            continue
        if active_chat_id and chat.get("chat_id") == active_chat_id:
            continue
        rows.append(chat)
    rows.sort(key=lambda item: str(item.get("updated_at", "")), reverse=True)
    snapshots: List[str] = []
    for chat in rows[:max_chats]:
        chat_id = str(chat.get("chat_id", ""))
        turns = state.chat_messages.get(chat_id, [])
        tail = turns[-1]["content"] if turns else ""
        snapshots.append(
            f"{chat.get('title', 'Chat')} | kb={chat.get('kb_id', 'none')} | last={_truncate_text(str(tail), max_chars=140)}"
        )
    return snapshots


def _memory_snapshot(
    state: "WebApiState",
    *,
    user_id: str,
    session_id: Optional[str],
    tenant_id: str,
) -> Dict[str, Dict[str, Any]]:
    store = getattr(state.service, "memory_store", None)
    if not store:
        return {"user": {}, "session": {}, "kb": {}}
    session_key = session_id or "default-session"
    return {
        "user": store.get(user_id, namespace="user") or {},
        "session": store.get(session_key, namespace="session") or {},
        "kb": store.get(tenant_id, namespace="kb") or {},
    }


def _build_chat_context_block(
    state: "WebApiState",
    *,
    principal: Dict[str, str],
    query: str,
    session_id: Optional[str],
    chat: Optional[Dict[str, Any]],
    policy_hints: Dict[str, Any],
    per_chat_memory_chunk: str = "",
    last_user_message: str = "",
    last_assistant_message: str = "",
    cross_chat_memory_chunk: str = "",
) -> Dict[str, Any]:
    """
    Continuity bundle for final LLM synthesis (not for embedding retrieval).

    Includes: explicit previous user/assistant turn, rolling per-chat memory from Postgres,
    recent UI turns, optional cross-chat memory, and lightweight session snapshot fields.
    """
    budget_tokens = int(os.getenv("EXPERTEASE_LLM_CONTEXT_TOKEN_BUDGET", "1100") or "1100")
    budget_tokens = max(400, min(budget_tokens, 2400))
    budget_chars = budget_tokens * 4

    pcm = (per_chat_memory_chunk or "").strip()
    pcm_block = _truncate_text(pcm, max_chars=min(14000, budget_chars // 2)) if pcm else "(none)"

    lu = (last_user_message or "").strip()
    la = (last_assistant_message or "").strip()
    prev_turn_block = (
        f"Previous user message:\n{_truncate_text(lu, max_chars=900) if lu else '(none)'}\n\n"
        f"Previous assistant reply:\n{_truncate_text(la, max_chars=1400) if la else '(none)'}"
    )

    cc = (cross_chat_memory_chunk or "").strip()
    cross_chat_block = _truncate_text(cc, max_chars=8000) if cc else ""

    chat_lines: List[str] = []
    if chat:
        for msg in _slice_recent_chat_messages(state, str(chat.get("chat_id", "")), max_turns=8):
            role = str(msg.get("role", "unknown"))
            content = _truncate_text(str(msg.get("content", "")), max_chars=220)
            chat_lines.append(f"{role}: {content}")

    cross_lines = _cross_chat_snapshots(
        state,
        principal=principal,
        active_chat_id=str(chat.get("chat_id")) if chat else None,
        max_chats=3,
    )
    memory = _memory_snapshot(
        state,
        user_id=str(principal.get("user_id", "api-user")),
        session_id=session_id,
        tenant_id=str(principal.get("tenant_id", "t-001")),
    )
    memory_lines = [
        f"user.last_query={_truncate_text(str(memory['user'].get('last_query', '')), max_chars=120)}",
        f"session.last_query={_truncate_text(str(memory['session'].get('last_query', '')), max_chars=120)}",
        f"kb.recent_queries={len(memory['kb'].get('recent_queries', []))}",
    ]
    desk_context_lines: List[str] = []
    if chat:
        kb_id = str(chat.get("kb_id", "")).strip()
        kb = state.kb_records.get(kb_id, {}) if kb_id else {}
        owner_id = str(kb.get("owner_id", "")).strip() if kb else ""
        owner = state.users.get(owner_id, {}) if owner_id else {}
        desk_context_lines = [
            f"desk.kb_id={kb_id or 'none'}",
            f"desk.name={_truncate_text(str(kb.get('name', '') or ''), max_chars=160) if kb else '(unknown)'}",
            f"desk.domain={_truncate_text(str(kb.get('domain', '') or ''), max_chars=80) if kb else '(unknown)'}",
            f"desk.tags={','.join([str(t) for t in (kb.get('tags') or [])][:8]) if kb else ''}",
            f"desk.owner_name={_truncate_text(str(owner.get('name', '') or ''), max_chars=120) if owner else '(unknown)'}",
            f"desk.owner_role={str(owner.get('role', '') or '').strip() or '(unknown)'}",
        ]
    current_uid = str(principal.get("user_id", "")).strip()
    current_user = state.users.get(current_uid, {}) if current_uid else {}
    user_context_lines = [
        f"user.user_id={current_uid or 'none'}",
        f"user.name={_truncate_text(str(current_user.get('name', '') or ''), max_chars=120) if current_user else '(unknown)'}",
        f"user.role={str(principal.get('role', '') or '').strip() or '(unknown)'}",
        f"user.tenant_id={str(principal.get('tenant_id', '') or '').strip() or '(unknown)'}",
    ]
    platform_context_lines = [
        "platform.name=aierex",
        "platform.scope=desk-linked grounded assistant for uploaded organizational knowledge",
        "platform.behavior=prioritize desk context and cited document-grounded answers over generic responses",
    ]
    policy_lines = [
        f"assistant_mode={policy_hints.get('assistant_mode', 'core-rag')}",
        f"tone={policy_hints.get('tone', 'default')}",
        f"step_by_step={bool(policy_hints.get('step_by_step', False))}",
        f"opposing_views={bool(policy_hints.get('opposing_views', False))}",
    ]
    qrr = policy_hints.get("query_router_route")
    if qrr:
        policy_lines.append(f"query_router_route={qrr}")
    assembled = (
        "Query context for synthesis (conversational continuity).\n"
        f"Current user message: {_truncate_text(query, max_chars=260)}\n\n"
        "### This chat — rolling memory (server-maintained)\n"
        f"{pcm_block}\n\n"
        "### Immediately previous turn (explicit)\n"
        f"{prev_turn_block}\n\n"
    )
    if cross_chat_block:
        assembled += "### Other chats (cross-chat memory — user referenced elsewhere)\n" + cross_chat_block + "\n\n"
    assembled += (
        "Policy hints:\n"
        + "\n".join(f"- {item}" for item in policy_lines)
        + "\nRecent chat turns (short):\n"
        + ("\n".join(f"- {item}" for item in chat_lines) if chat_lines else "- none")
        + "\nCross-chat snapshots (titles):\n"
        + ("\n".join(f"- {item}" for item in cross_lines) if cross_lines else "- none")
        + "\nSession / KB memory snapshot:\n"
        + "\n".join(f"- {item}" for item in memory_lines)
        + "\nDesk context:\n"
        + ("\n".join(f"- {item}" for item in desk_context_lines) if desk_context_lines else "- none")
        + "\nCurrent user context:\n"
        + "\n".join(f"- {item}" for item in user_context_lines)
        + "\nPlatform context:\n"
        + "\n".join(f"- {item}" for item in platform_context_lines)
    )
    context_text = _truncate_text(assembled, max_chars=budget_chars)
    return {
        "context_text": context_text,
        "context_budget_tokens": budget_tokens,
        "context_tokens_used": _approx_tokens(context_text),
        "recent_turns_included": len(chat_lines),
        "cross_chat_items": len(cross_lines),
        "per_chat_memory_chars": len(pcm),
        "cross_chat_memory_chars": len(cc),
    }


def _update_chat_memory_summary(
    state: "WebApiState",
    *,
    principal: Dict[str, str],
    session_id: Optional[str],
    query: str,
    answer: str,
) -> None:
    store = getattr(state.service, "memory_store", None)
    if not store:
        return
    user_id = str(principal.get("user_id", "api-user"))
    session_key = session_id or "default-session"
    existing = store.get(session_key, namespace="session") or {}
    turns = list(existing.get("recent_turn_summaries", []))
    turns.append(
        {
            "q": _truncate_text(query, max_chars=120),
            "a": _truncate_text(answer, max_chars=180),
            "at": _now_iso(),
        }
    )
    store.put(
        session_key,
        {**existing, "recent_turn_summaries": turns[-8:]},
        namespace="session",
    )
    user_mem = store.get(user_id, namespace="user") or {}
    topics = list(user_mem.get("active_topics", []))
    topics.extend(_tokenize(query)[:6])
    store.put(
        user_id,
        {
            **user_mem,
            "active_topics": list(dict.fromkeys(topics))[-25:],
            "last_seen_at": _now_iso(),
        },
        namespace="user",
    )


def _classify_intent(text: str) -> Dict[str, Any]:
    lowered = text.strip().lower()
    if not lowered:
        return {"intent": "search", "confidence": 0.5, "reason": "empty_input"}
    question_tokens = ("what", "why", "how", "when", "where", "which", "explain", "compare")
    is_question = lowered.endswith("?") or any(lowered.startswith(token + " ") for token in question_tokens)
    if is_question:
        return {"intent": "question", "confidence": 0.86, "reason": "question_pattern"}
    search_tokens = ("find", "search", "show", "list", "kb", "knowledgebase", "document")
    if any(token in lowered for token in search_tokens):
        return {"intent": "search", "confidence": 0.78, "reason": "search_keyword"}
    return {"intent": "question", "confidence": 0.62, "reason": "default_question_bias"}


def _reader_guide_response(
    runtime: "WebApiState",
    *,
    principal: Dict[str, str],
    query: str,
    session_id: Optional[str],
    progress: Optional[Callable[[str, str], None]] = None,
) -> Dict[str, Any]:
    """Authenticated platform assistant (personalized; separate from core KB RAG)."""
    if progress:
        try:
            progress("starting", "Starting your request")
        except Exception:
            logger.exception("reader guide progress callback failed")
    store = getattr(runtime.service, "memory_store", None)
    session_key = session_id or f"platform-assistant:{principal.get('user_id', 'reader')}"
    rolling_chunk = ""
    tid = str(principal.get("tenant_id", "") or "").strip()
    uid = str(principal.get("user_id", "") or "").strip()
    if (
        runtime.core_store
        and tid
        and uid
        and _platform_assistant_memory_enabled()
    ):
        try:
            rolling_chunk = _MEMORY_MANAGER.load_platform_assistant_memory(
                tenant_id=tid,
                user_id=uid,
            ).chunk_text
        except Exception:
            logger.exception("load_platform_assistant_memory failed user=%s", uid)
            rolling_chunk = ""
    try:
        user_context = _build_personal_assistant_user_context(runtime, principal)
    except Exception:
        logger.exception(
            "_build_personal_assistant_user_context failed user=%s",
            principal.get("user_id"),
        )
        user_context = _minimal_platform_assistant_context(runtime, principal)
    if progress:
        try:
            progress("context", "Gathering your platform context")
        except Exception:
            logger.exception("reader guide progress callback failed")
    try:
        out = run_personal_assistant_turn(
            query=query,
            user_context=user_context,
            session_key=session_key,
            memory_store=store,
            now_iso=_now_iso(),
            rolling_memory_chunk=rolling_chunk,
            progress=progress,
        )
    except Exception:
        logger.exception(
            "run_personal_assistant_turn failed user=%s",
            principal.get("user_id"),
        )
        out = {
            "answer": (
                "The platform assistant hit an internal error while processing your message. "
                "Please try again in a moment."
            ),
            "confidence": 0.2,
            "assistant_mode": "reader-guide",
            "session_id": session_key,
            "metadata": {"llm_used": False, "model": "xpert-core", "error": True},
        }
    public_kbs = [kb for kb in runtime.kb_records.values() if _kb_visible_to(runtime, principal, kb)]
    public_kbs.sort(key=_kb_discoverability_score, reverse=True)
    out["suggested_kb_ids"] = [str(kb.get("kb_id", "")) for kb in public_kbs[:3]]
    if (
        runtime.core_store
        and tid
        and uid
        and _platform_assistant_memory_enabled()
        and not out.get("metadata", {}).get("error")
    ):
        try:
            _MEMORY_MANAGER.append_platform_assistant_turn(
                tenant_id=tid,
                user_id=uid,
                turn=TurnPair(user_query=query, assistant_answer=str(out.get("answer", ""))),
            )
        except Exception:
            logger.exception("append_platform_assistant_turn failed user=%s", uid)
    return out


def _author_guide_response(
    runtime: "WebApiState",
    *,
    principal: Dict[str, str],
    query: str,
    session_id: Optional[str],
) -> Dict[str, Any]:
    """
    Legacy **author / publisher assistant** (template-heavy, separate session key).

    Publisher-studio facts are now included in the **platform assistant** context for
    ``author_opted_in`` users; this endpoint remains for backward compatibility and tests.
    """
    tenant_id = str(principal.get("tenant_id", ""))
    user_id = str(principal.get("user_id", ""))
    authored_kbs = [
        kb
        for kb in runtime.kb_records.values()
        if str(kb.get("tenant_id", "")) == tenant_id and _kb_manageable_by(principal, kb)
    ]
    authored_kbs.sort(key=lambda kb: str(kb.get("updated_at", "")), reverse=True)
    authored_kb_ids = {str(kb.get("kb_id", "")) for kb in authored_kbs}
    authored_threads = [
        {
            "thread_id": thread_id,
            "title": str(meta.get("title", f"Thread {thread_id}")),
            "status": str(meta.get("status", "open")),
            "kb_ids": list(meta.get("kb_ids", [])),
        }
        for thread_id, meta in runtime.thread_meta.items()
        if _thread_visible_to(principal, runtime, meta)
        and (
            str(meta.get("created_by", "")) == user_id
            or any(str(kb_id) in authored_kb_ids for kb_id in meta.get("kb_ids", []))
        )
    ]
    open_threads = [thread for thread in authored_threads if thread.get("status") in {"open", "contested"}]
    interests = _extract_interests_from_usage(runtime.usage_events, user_id=user_id, tenant_id=tenant_id)
    alerts = [item for item in runtime.drift_alerts if str(item.get("tenant_id", tenant_id)) == tenant_id]
    disputes = [item for item in runtime.disputes if str(item.get("tenant_id", tenant_id)) == tenant_id]
    store = getattr(runtime.service, "memory_store", None)
    session_key = session_id or f"author-guide:{user_id}"
    session_memory_raw = store.get(session_key, namespace="session") if store else None
    session_memory: Dict[str, Any] = session_memory_raw if isinstance(session_memory_raw, dict) else {}
    recent_turns = list(session_memory.get("recent_turn_summaries", []))[-3:]
    ans_parts: List[str] = [
        "### Author assistant\n\n",
        "I can help with your authored knowledge bases, discussions around your work, platform rules, and operational next steps. "
        "This is separate from the core KB RAG assistant.\n\n",
    ]
    if authored_kbs:
        ans_parts.append("### Your recent KBs\n\n")
        ans_parts.append(", ".join(f"**{str(kb.get('name', '') or 'KB').strip()}**" for kb in authored_kbs[:4]) + ".\n\n")
    if open_threads:
        ans_parts.append("### Open discussions\n\n")
        ans_parts.append(
            ", ".join(f"*{str(thread.get('title', '') or 'Thread').strip()}*" for thread in open_threads[:3]) + ".\n\n"
        )
    if alerts or disputes:
        ans_parts.append("### Review queue\n\n")
        ans_parts.append(
            f"{len(alerts)} drift alert(s) and {len(disputes)} dispute(s) linked to your workspace.\n\n"
        )
    if interests:
        ans_parts.append("### Activity themes\n\n")
        ans_parts.append(", ".join(list(interests.keys())[:5]) + ".\n\n")
    if recent_turns:
        ans_parts.append(
            "_I'm keeping short recent-turn context so follow-up questions stay coherent in this session._\n\n"
        )
    ans_parts.append("### Your question\n\n")
    ans_parts.append(_truncate_text(query, max_chars=220))
    if store:
        try:
            turns = list(session_memory.get("recent_turn_summaries", []))
            turns.append({"q": _truncate_text(query, max_chars=120), "a": "author-guide", "at": _now_iso()})
            store.put(
                session_key,
                {
                    **session_memory,
                    "recent_turn_summaries": turns[-8:],
                    "last_query": _truncate_text(query, max_chars=120),
                },
                namespace="session",
            )
        except Exception:
            logger.exception("author assistant session memory write failed user=%s", user_id)
    return {
        "answer": "".join(ans_parts),
        "confidence": 0.8,
        "assistant_mode": "author-guide",
        "session_id": session_key,
        "suggested_kb_ids": [str(kb.get("kb_id", "")) for kb in authored_kbs[:4]],
        "suggested_thread_ids": [str(thread.get("thread_id", "")) for thread in open_threads[:4]],
    }


# Heuristic: deterministic-pipeline answers can include literal "Beginner-friendly:" /
# "Expert-level detail:" prefixes that wrap raw evidence concatenations (see
# ``SimpleAnalysis.evaluate`` in ``impl/simple.py``). Those are useful as an
# *internal* ``fallback_answer`` for the LLM but must never reach end users
# verbatim — they read as raw chunk dumps. We detect that shape so we can swap
# it for a clean degraded message when LLM synthesis is unavailable.
_RAW_DETERMINISTIC_PREFIXES = ("Beginner-friendly:", "Expert-level detail:")


def _looks_like_raw_evidence_dump(answer: str) -> bool:
    text = (answer or "").strip()
    if not text:
        return False
    for prefix in _RAW_DETERMINISTIC_PREFIXES:
        if text.startswith(prefix):
            return True
    # Long deterministic concatenations (no Markdown structure, very long, single
    # paragraph) also tend to read as dumps even without a prefix.
    if len(text) > 1400 and "\n\n" not in text:
        return True
    return False


def _clean_degraded_answer() -> str:
    """User-facing message when LLM synthesis is unavailable on a turn.

    Stays short, conversational, and product-aware so it never looks like an
    error page or a copy of retrieved chunks.
    """
    return (
        "I'm having trouble drafting a clean reply for this turn — likely a momentary "
        "model hiccup on my side. Could you try the same question again? I'll usually "
        "come back with a proper answer on the next attempt."
    )


# Heuristic: skip the "Refined query" injection in the synthesis prompt when the
# user's original message is already specific enough to drive synthesis on its
# own. The refined query still drives retrieval upstream — this only governs
# whether we *also* hand it to the synthesizer (where it has been observed to
# lock the model into the refiner's interpretation on negation/redirect turns).
def _user_message_is_specific(message: str) -> bool:
    text = (message or "").strip()
    if len(text) < 8:
        return False
    # Strip punctuation and split into rough word tokens.
    tokens = [tok for tok in re.findall(r"[A-Za-z][A-Za-z\-']{2,}", text)]
    # Filter common pronouns / fillers that don't carry retrieval intent.
    fillers = {
        "this", "that", "these", "those", "it", "its", "the", "a", "an", "and",
        "or", "for", "with", "what", "why", "how", "ok", "okay", "yes", "no",
        "yeah", "nope", "thanks", "please", "actually", "kinda", "sorta",
    }
    content_tokens = [tok for tok in tokens if tok.lower() not in fillers]
    # ≥4 substantive words → treat as specific enough that the LLM doesn't need
    # the refiner's interpretation handed to it as a second authoritative line.
    return len(content_tokens) >= 4


def _synthesize_with_openai(
    *,
    query: str,
    evidence_items: List[Dict[str, Any]],
    fallback_answer: str,
    context_block: Optional[Dict[str, Any]] = None,
    router_route: Optional[str] = None,
    citation_excerpt_block: str = "",
    refined_query: Optional[str] = None,
    redirect_detected: bool = False,
) -> Dict[str, Any]:
    api_key = (os.getenv("OPENAI_API_KEY") or os.getenv("EXPERTEASE_OPENAI_API_KEY") or "").strip()
    enabled = _env_true("EXPERTEASE_ENABLE_LLM_SYNTHESIS", default=False)
    if router_route in {"full_doc_summarize", "full_doc_rewrite", "doc_compare"} and api_key:
        enabled = True
    # Common "synthesis didn't run" return path. We never expose the raw
    # deterministic concatenation to the user — if ``fallback_answer`` looks
    # like a chunk dump, swap to a clean degraded message instead.
    if not enabled or not api_key:
        safe_fallback = _clean_degraded_answer() if _looks_like_raw_evidence_dump(fallback_answer) else fallback_answer
        return {
            "answer": safe_fallback,
            "used": False,
            "model": "xpert-core",
            "usage": None,
            "telemetry": {"attempts": 0, "elapsed_ms": 0, "last_error": "synthesis_disabled"},
        }
    model = os.getenv("EXPERTEASE_OPENAI_MODEL", "gpt-4.1-mini").strip() or "gpt-4.1-mini"
    evidence_lines = []
    for item in evidence_items[:8]:
        evidence_lines.append(f"- {item.get('claim', '')} (source={item.get('source_kb', 'unknown')})")
    excerpt_block = (citation_excerpt_block or "").strip()
    if not excerpt_block:
        excerpt_block = "\n".join(evidence_lines)
    continuity_context = ""
    if context_block and isinstance(context_block.get("context_text"), str):
        continuity_context = context_block["context_text"]
    router_block = build_router_synthesis_instruction(router_route)
    citation_marker_block = build_citation_marker_synthesis_instruction()
    prompt = (
        "You are **Xpert**, the **desk chat assistant** for this chat: a capable human teammate who helps "
        "the user using the organization's uploaded materials. You represent the product with ownership "
        "and warmth—never a detached analyst.\n\n"
        "Style and voice:\n"
        "- Answer directly in first person where natural (I / we). No meta-commentary: never say things like "
        "\"based on the evidence\", \"the user is asking\", \"according to the provided context\", "
        "\"as an AI\", or \"I cannot find evidence\".\n"
        "- When documents are thin or missing detail, say it like a colleague would: e.g. "
        "\"I don't see that spelled out in what we have loaded—here's what I can still offer…\" "
        "then give a careful general answer or ask one sharp clarifying question.\n"
        "- Use the continuity block for pronouns, follow-ups, and tone; use the excerpt list as your factual "
        "anchor for this KB. If excerpts conflict, acknowledge it briefly and help the user decide.\n"
        "- **Reason briefly, then answer:** infer what this turn needs (depth, examples, definitions) using "
        "continuity and the user message together, then respond in one coherent voice—see the policy block "
        "below for memory-aware teaching and for blending general knowledge when desk text is silent.\n\n"
        "- Match detail to demand: when the user asks for depth, provide a comprehensive, well-structured answer "
        "instead of a short summary. Keep short only when the user clearly asks for brevity.\n"
        "- Stay neutral and evidence-led; do not favor any person, organization, or viewpoint without support in "
        "the retrieved material. If multiple plausible interpretations exist, present them fairly.\n\n"
        + build_platform_nomenclature_block()
        + (router_block or "")
        + citation_marker_block
        + build_core_kb_chat_synthesis_policy_block()
        + "\n"
        "- The beta closing paragraph (when required above) must **never** override, contradict, or dilute "
        "evidence-backed content in the main answer; it is only a brief sign-off after the substantive reply.\n\n"
        f"User message: {query}\n\n"
    )
    if redirect_detected:
        # The user is rejecting / redirecting away from the prior assistant turn.
        # Tell the model explicitly so it doesn't keep elaborating on the locked-in
        # topic — and so it doesn't treat any leftover anchored content from the
        # continuity block as authoritative on this turn.
        prompt += (
            "Redirect signal (this turn): the user is rejecting or pivoting away from the previous "
            "assistant topic. Do **not** continue the prior subject. Read the user message at face "
            "value, ask one tight clarifying question if intent is unclear, and feel free to ignore "
            "any topic anchoring that appears in the continuity block below.\n\n"
        )
    refined = (refined_query or "").strip()
    raw_user = (query or "").strip()
    # Only inject the refiner's rewrite when the original message is genuinely
    # under-specified AND no redirect was detected. Otherwise the LLM gets
    # locked into the refiner's interpretation and can't recover from a bad
    # refinement (e.g. pronoun-anchored to a stale prior topic).
    if (
        refined
        and refined.casefold() != raw_user.casefold()
        and not redirect_detected
        and not _user_message_is_specific(raw_user)
    ):
        prompt += (
            "Refined query (internal retrieval rewrite — guidance only, NOT canonical intent):\n"
            "Use it to disambiguate **only** if the user message is genuinely vague (e.g. pronouns, "
            "\"go ahead\", continuation cues). If it conflicts with the user's literal message or with "
            "the continuity block, prefer the user's message and ignore this rewrite.\n"
            f"{refined}\n\n"
        )
    prompt += (
        f"Continuity (memory + prior turn + policy hints):\n{continuity_context or 'none'}\n\n"
        "Excerpts from retrieved materials (grouped by citation id; use markers exactly as specified):\n"
        + excerpt_block
    )
    # Streaming call: per-chunk idle deadline + larger total budget + retry-once.
    # The frontend SSE shape is unchanged for the response payload — we still
    # return the assembled answer as a single string at the end of the call —
    # but if a delta-emit callback is registered for this request (only set by
    # ``/api/query/ask/stream`` workers), each incremental text fragment is
    # forwarded to the SSE generator so the UI can render tokens as they
    # arrive. ``/api/query/ask`` (non-streaming) never sets this hook.
    idle_timeout_sec = float(os.getenv("EXPERTEASE_LLM_SYNTH_IDLE_TIMEOUT_SEC", "30") or "30")
    total_timeout_sec = float(os.getenv("EXPERTEASE_LLM_SYNTH_TOTAL_TIMEOUT_SEC", "75") or "75")
    max_attempts = int(os.getenv("EXPERTEASE_LLM_SYNTH_MAX_ATTEMPTS", "2") or "2")
    delta_emitter = _QUERY_ASK_DELTA_EMIT.get()
    reset_emitter = _QUERY_ASK_DELTA_RESET.get()
    on_delta_cb: Optional[Callable[[str], None]]
    on_reset_cb: Optional[Callable[[], None]]
    if delta_emitter is not None:
        # Capture the callable up-front so the closure doesn't pay a contextvar
        # lookup per delta. The closure is intentionally tolerant of a None
        # delta or downstream consumer error.
        def on_delta_cb(delta: str) -> None:  # type: ignore[no-redef]
            if not delta:
                return
            try:
                delta_emitter(delta)
            except Exception:
                logger.exception("synthesis delta forward failed")
    else:
        on_delta_cb = None
    if reset_emitter is not None:
        def on_reset_cb() -> None:  # type: ignore[no-redef]
            try:
                reset_emitter()
            except Exception:
                logger.exception("synthesis delta reset forward failed")
    else:
        on_reset_cb = None
    text, used, model_used, usage, telemetry = openai_responses_text_streamed(
        prompt=prompt,
        model=model,
        idle_timeout_sec=max(5.0, idle_timeout_sec),
        total_timeout_sec=max(15.0, total_timeout_sec),
        max_attempts=max(1, max_attempts),
        on_delta=on_delta_cb,
        on_reset=on_reset_cb,
    )
    if used and text:
        clean = _sanitize_answer_text(text)
        if clean:
            return {
                "answer": clean,
                "used": True,
                "model": model_used,
                "usage": usage,
                "telemetry": telemetry,
            }
    # LLM didn't return usable text — degrade gracefully without leaking raw evidence.
    safe_fallback = _clean_degraded_answer() if _looks_like_raw_evidence_dump(fallback_answer) else fallback_answer
    return {
        "answer": safe_fallback,
        "used": False,
        "model": "xpert-core",
        "usage": usage,
        "telemetry": telemetry,
    }


def _persist_runtime_state(state: WebApiState) -> None:
    if not state.state_file:
        return
    store = getattr(state.service.community, "store", None)
    raw_threads = list(getattr(store, "_threads", {}).values()) if store else []
    threads = [
        {
            "thread_id": item.thread_id,
            "atom_ids": list(item.atom_ids),
            "title": item.title,
            "tags": list(item.tags),
            "status": item.status.value,
            "metadata": dict(item.metadata),
        }
        for item in raw_threads
    ]
    payload = {
        "users": state.users,
        "memberships": state.memberships,
        "subscriptions": state.subscriptions,
        "user_likes": state.user_likes,
        "user_saved": state.user_saved,
        "tenants": state.tenants,
        "kb_records": state.kb_records,
        "documents": state.documents,
        "ingestion_events": state.ingestion_events,
        "query_contexts": state.query_contexts,
        "thread_messages": state.thread_messages,
        "thread_meta": state.thread_meta,
        "audit_log": state.audit_log,
        "usage_events": state.usage_events,
        "analytics_events": state.analytics_events,
        "webhook_events": state.webhook_events,
        "chat_rooms": state.chat_rooms,
        "chat_messages": state.chat_messages,
        "threads": threads,
        "kb_votes": state.kb_votes,
        "kb_unique_viewers": state.kb_unique_viewers,
        "kb_activity_by_day": state.kb_activity_by_day,
        "kb_trust_history": state.kb_trust_history,
        "author_reputation_history": state.author_reputation_history,
        "category_registry": state.category_registry,
        "feed_trending_snapshot": state.feed_trending_snapshot,
        "publisher_applications": state.publisher_applications,
        "billing_wallets": state.billing_wallets,
        "billing_purchase_lots": state.billing_purchase_lots,
        "billing_usage_debits": state.billing_usage_debits,
        "billing_publisher_earnings": state.billing_publisher_earnings,
        "billing_payout_profiles": state.billing_payout_profiles,
        "billing_publisher_withdrawals": state.billing_publisher_withdrawals,
    }
    os.makedirs(os.path.dirname(state.state_file) or ".", exist_ok=True)
    try:
        serialized = json.dumps(payload, ensure_ascii=False)
    except TypeError as exc:
        logger.warning(
            "Runtime state contained non-JSON-serializable values (%s); persisting with default=str.",
            exc,
        )
        serialized = json.dumps(payload, ensure_ascii=False, default=str)
    try:
        with open(state.state_file, "w", encoding="utf-8") as handle:
            handle.write(serialized)
    except OSError:
        logger.exception("Failed to write runtime state file %s", state.state_file)


def _load_runtime_state(state: WebApiState) -> bool:
    if not state.state_file:
        return False
    if not os.path.exists(state.state_file):
        return False
    try:
        with open(state.state_file, "r", encoding="utf-8") as handle:
            payload = json.load(handle)
    except Exception:
        return False
    state.users = dict(payload.get("users", {}))
    state.memberships = dict(payload.get("memberships", {}))
    state.subscriptions = dict(payload.get("subscriptions", {}))
    state.user_likes = dict(payload.get("user_likes", {}))
    state.user_saved = dict(payload.get("user_saved", {}))
    state.tenants = dict(payload.get("tenants", {}))
    state.kb_records = dict(payload.get("kb_records", {}))
    state.documents = dict(payload.get("documents", {}))
    state.ingestion_events = dict(payload.get("ingestion_events", {}))
    state.query_contexts = dict(payload.get("query_contexts", {}))
    state.thread_messages = dict(payload.get("thread_messages", {}))
    state.thread_meta = dict(payload.get("thread_meta", {}))
    state.audit_log = list(payload.get("audit_log", []))
    state.usage_events = list(payload.get("usage_events", []))
    state.analytics_events = list(payload.get("analytics_events", []))
    state.webhook_events = list(payload.get("webhook_events", []))
    state.chat_rooms = dict(payload.get("chat_rooms", {}))
    state.chat_messages = dict(payload.get("chat_messages", {}))
    state.kb_votes = dict(payload.get("kb_votes", {}))
    state.kb_unique_viewers = dict(payload.get("kb_unique_viewers", {}))
    state.kb_activity_by_day = dict(payload.get("kb_activity_by_day", {}))
    state.kb_trust_history = dict(payload.get("kb_trust_history", {}))
    state.author_reputation_history = dict(payload.get("author_reputation_history", {}))
    state.category_registry = dict(payload.get("category_registry", {}))
    state.feed_trending_snapshot = dict(payload.get("feed_trending_snapshot", {}))
    state.publisher_applications = dict(payload.get("publisher_applications", {}))
    state.billing_wallets = dict(payload.get("billing_wallets", {}))
    state.billing_purchase_lots = dict(payload.get("billing_purchase_lots", {}))
    state.billing_usage_debits = dict(payload.get("billing_usage_debits", {}))
    state.billing_publisher_earnings = dict(payload.get("billing_publisher_earnings", {}))
    state.billing_payout_profiles = dict(payload.get("billing_payout_profiles", {}))
    state.billing_publisher_withdrawals = dict(payload.get("billing_publisher_withdrawals", {}))
    for thread in payload.get("threads", []):
        thread_id = str(thread.get("thread_id", "")).strip()
        if not thread_id:
            continue
        state.service.create_thread(
            ThreadRequest(
                thread_id=thread_id,
                atom_ids=list(thread.get("atom_ids", [])),
                title=str(thread.get("title", "Thread")),
                tags=list(thread.get("tags", [])),
            )
        )
        if str(thread.get("status", "")).lower() in {"resolved", "closed"}:
            try:
                state.service.resolve_thread(ThreadResolveRequest(thread_id=thread_id))
            except Exception:
                pass
        store = getattr(state.service.community, "store", None)
        restored = store.get_thread(thread_id) if store and hasattr(store, "get_thread") else None
        if restored:
            restored.metadata.update(dict(thread.get("metadata", {})))
    for kb_id, docs in state.documents.items():
        for doc in docs:
            extracted_text = str(doc.get("extracted_text", "")).strip()
            doc_id = str(doc.get("doc_id", ""))
            if not extracted_text or not doc_id:
                continue
            state.service.ingest(
                IngestRequest(
                    documents=[extracted_text],
                    source=f"kb:{kb_id};doc:{doc_id}",
                    tenant_id=str(state.kb_records.get(kb_id, {}).get("tenant_id", "t-001")),
                )
            )
    return True


def _core_store_row_to_runtime_document(row: Dict[str, Any]) -> Dict[str, Any]:
    """Build the in-memory `runtime.documents` entry from a Postgres `core_documents` row."""
    meta = row.get("metadata_json") if isinstance(row.get("metadata_json"), dict) else {}
    ext = row.get("extraction_json") if isinstance(row.get("extraction_json"), dict) else {}
    pin = row.get("pageindex_json") if isinstance(row.get("pageindex_json"), dict) else {}
    filename = str(row.get("filename") or "")
    doc_id = str(row.get("doc_id") or "").strip()
    kb_id = str(row.get("kb_id") or "").strip()
    title = str(meta.get("title") or (filename.rsplit(".", 1)[0] if filename else "") or doc_id).strip() or doc_id
    file_type = str(meta.get("file_type") or (filename.rsplit(".", 1)[-1] if "." in filename else "file")).strip() or "file"
    try:
        file_size_kb = int(meta.get("file_size_kb") or 0)
    except (TypeError, ValueError):
        file_size_kb = 0
    if file_size_kb < 1:
        file_size_kb = 1
    tags_raw = meta.get("tags")
    tags: List[str] = []
    if isinstance(tags_raw, list):
        tags = [str(t) for t in tags_raw if str(t).strip()]
    sections = pin.get("sections")
    page_count: Optional[int] = None
    if isinstance(sections, list) and sections:
        page_count = len(sections)
    extracted_text = str(ext.get("extracted_text", "") or "")
    extraction_status = str(ext.get("status", "") or "unknown")
    try:
        extracted_char_count = int(ext.get("char_count") or len(extracted_text))
    except (TypeError, ValueError):
        extracted_char_count = len(extracted_text)
    ingested_at = str(meta.get("uploaded_at") or row.get("created_at") or "")
    desc_m = str(meta.get("description") or "").strip()
    summ_m = str(meta.get("summary") or "").strip()
    desc_pi = str(pin.get("doc_description") or "").strip()
    summ_pi = str(pin.get("doc_summary") or "").strip()
    description = desc_m or desc_pi
    summary = summ_m or summ_pi
    ct_raw = row.get("content_type")
    content_type_val = str(ct_raw) if ct_raw is not None and str(ct_raw).strip() else None
    return {
        "doc_id": doc_id,
        "kb_id": kb_id,
        "title": title,
        "file_type": file_type,
        "file_size_kb": file_size_kb,
        "status": str(row.get("status") or "pending").strip() or "pending",
        "tags": tags,
        "ingested_at": ingested_at,
        "page_count": page_count,
        "extracted_text": extracted_text,
        "extraction_status": extraction_status,
        "extracted_char_count": extracted_char_count,
        "index_warning": ext.get("warning"),
        "pageindex": pin,
        "description": description,
        "summary": summary,
        "content_type": content_type_val,
        "created_at": str(row.get("created_at") or ""),
        "updated_at": str(row.get("updated_at") or ""),
    }


def _public_kb_document_list_item(doc: Dict[str, Any]) -> Dict[str, Any]:
    """Strip heavy / sensitive fields; ensure list API exposes description + summary only."""
    out = dict(doc)
    out.pop("extracted_text", None)
    pin = out.pop("pageindex", None)
    if isinstance(pin, dict):
        if not str(out.get("description") or "").strip():
            out["description"] = str(pin.get("doc_description") or "").strip()
        if not str(out.get("summary") or "").strip():
            out["summary"] = str(pin.get("doc_summary") or "").strip()
    return out


def _kb_document_detail_payload(
    doc: Dict[str, Any],
    kb: Optional[Dict[str, Any]],
    *,
    content_type: Optional[str] = None,
    created_at: str = "",
    updated_at: str = "",
) -> Dict[str, Any]:
    """Reader-safe document view: full extracted text + KB context; no pageindex blob."""
    kb = kb or {}
    d = dict(doc)
    pin = d.get("pageindex") if isinstance(d.get("pageindex"), dict) else {}
    desc = str(d.get("description") or pin.get("doc_description") or "").strip()
    summ = str(d.get("summary") or pin.get("doc_summary") or "").strip()
    extracted = str(d.get("extracted_text") or "")
    try:
        ecc = int(d.get("extracted_char_count") or len(extracted))
    except (TypeError, ValueError):
        ecc = len(extracted)
    try:
        fsz = int(d.get("file_size_kb") or 1)
    except (TypeError, ValueError):
        fsz = 1
    if fsz < 1:
        fsz = 1
    kb_out = {
        "kb_id": str(kb.get("kb_id") or d.get("kb_id") or ""),
        "name": str(kb.get("name") or ""),
        "owner_id": str(kb.get("owner_id") or ""),
        "owner_name": str(kb.get("owner_name") or ""),
        "domain": str(kb.get("domain") or ""),
    }
    return {
        "doc_id": str(d.get("doc_id") or ""),
        "kb_id": str(d.get("kb_id") or ""),
        "title": str(d.get("title") or d.get("doc_id") or ""),
        "description": desc,
        "summary": summ,
        "file_type": str(d.get("file_type") or "file"),
        "file_size_kb": fsz,
        "status": str(d.get("status") or "pending"),
        "tags": d.get("tags") if isinstance(d.get("tags"), list) else [],
        "ingested_at": str(d.get("ingested_at") or ""),
        "page_count": d.get("page_count"),
        "chunk_count": d.get("chunk_count"),
        "content_type": content_type if content_type is not None else d.get("content_type"),
        "created_at": created_at or str(d.get("created_at") or d.get("ingested_at") or ""),
        "updated_at": updated_at or str(d.get("updated_at") or ""),
        "extracted_text": extracted,
        "extraction_status": str(d.get("extraction_status") or ""),
        "extracted_char_count": ecc,
        "index_warning": d.get("index_warning"),
        "kb": kb_out,
    }


def _fallback_text_from_pageindex(pageindex: Dict[str, Any], title: str) -> str:
    """When full extracted text was never stored, use PageIndex summaries for weak retrieval."""
    parts: List[str] = [title]
    for key in ("doc_summary", "doc_description", "catalog_text"):
        v = str(pageindex.get(key, "") or "").strip()
        if v:
            parts.append(v)
    for sec in pageindex.get("sections") or []:
        if not isinstance(sec, dict):
            continue
        st = str(sec.get("title", "") or "").strip()
        su = str(sec.get("summary", "") or "").strip()
        if st or su:
            parts.append(f"{st}: {su}".strip(": "))
    return "\n\n".join(p for p in parts if str(p).strip())


def _kb_has_atoms_for_doc(kb: Any, doc_id: str) -> bool:
    """True if atoms for `doc:{doc_id}` already exist in this API process (ingestion happened here)."""
    if not doc_id:
        return False
    atom_store = getattr(kb, "atom_store", None)
    if atom_store is None or not hasattr(atom_store, "list_ids") or not hasattr(atom_store, "get"):
        return False
    needle = f"doc:{doc_id}"
    try:
        for aid in atom_store.list_ids():
            atom = atom_store.get(aid)
            if atom and atom.source and needle in str(atom.source):
                return True
    except Exception:
        return False
    return False


def _merge_postgres_documents_into_runtime(runtime: WebApiState, kb_ids: List[str]) -> None:
    """Reconcile `runtime.documents` with Postgres (source of truth for uploads when using core_store)."""
    store = runtime.core_store
    if not store:
        return
    for kb_id in kb_ids:
        kid = str(kb_id or "").strip()
        if not kid:
            continue
        try:
            rows = store.list_documents(kid)
        except Exception:
            logger.exception("Postgres list_documents failed kb_id=%s", kid)
            continue
        existing_list = list(runtime.documents.get(kid, []))
        by_id: Dict[str, Dict[str, Any]] = {
            str(d.get("doc_id", "")): dict(d) for d in existing_list if str(d.get("doc_id", "")).strip()
        }
        for row in rows:
            fresh = _core_store_row_to_runtime_document(row)
            fdid = str(fresh.get("doc_id", "")).strip()
            if not fdid:
                continue
            prev = by_id.get(fdid)
            if not prev:
                by_id[fdid] = fresh
                continue
            merged = dict(prev)
            pt_new = str(fresh.get("extracted_text", "") or "").strip()
            pt_old = str(merged.get("extracted_text", "") or "").strip()
            if len(pt_new) > len(pt_old):
                merged["extracted_text"] = fresh["extracted_text"]
                merged["extraction_status"] = fresh.get("extraction_status", merged.get("extraction_status"))
                merged["extracted_char_count"] = fresh.get("extracted_char_count", merged.get("extracted_char_count"))
                if fresh.get("index_warning") is not None:
                    merged["index_warning"] = fresh.get("index_warning")
            if not merged.get("pageindex") and fresh.get("pageindex"):
                merged["pageindex"] = fresh["pageindex"]
            if not str(merged.get("title", "")).strip():
                merged["title"] = fresh.get("title", fdid)
            by_id[fdid] = merged
        runtime.documents[kid] = list(by_id.values())


def _ensure_scoped_documents_ingested_into_kb(runtime: WebApiState, kb_ids: List[str]) -> None:
    """Hydrate the API process KB index from merged runtime documents (fixes async worker / multi-process gap)."""
    for kb_id in kb_ids:
        kid = str(kb_id or "").strip()
        if not kid:
            continue
        tenant_id = str(runtime.kb_records.get(kid, {}).get("tenant_id", "") or "").strip() or None
        for doc in runtime.documents.get(kid, []):
            doc_id = str(doc.get("doc_id", "")).strip()
            if not doc_id:
                continue
            if _kb_has_atoms_for_doc(runtime.service.kb, doc_id):
                continue
            text = str(doc.get("extracted_text", "") or "").strip()
            pin = doc.get("pageindex") if isinstance(doc.get("pageindex"), dict) else {}
            if not text:
                text = _fallback_text_from_pageindex(pin, str(doc.get("title", doc_id))).strip()
            if not text:
                continue
            try:
                runtime.service.ingest(
                    IngestRequest(
                        documents=[text],
                        source=f"kb:{kid};doc:{doc_id}",
                        tenant_id=tenant_id,
                    )
                )
            except Exception:
                logger.exception("KB hydration ingest failed kb_id=%s doc_id=%s", kid, doc_id)


def _ensure_user_profile_fields(state: WebApiState) -> None:
    """Backfill profile / authorship flags for persisted users (production-safe defaults)."""
    for user in state.users.values():
        user.setdefault("bio", "")
        user.setdefault("location", "")
        user.setdefault("reader_interests_narrative", "")
        user.setdefault("reader_platform_goals", "")
        user.setdefault("reader_preferred_category_slugs", [])
        user.setdefault("reader_rag_preferences", {})
        user["bio"] = str(user.get("bio", "") or "")
        user["location"] = str(user.get("location", "") or "")
        user["reader_interests_narrative"] = str(user.get("reader_interests_narrative", "") or "")
        user["reader_platform_goals"] = str(user.get("reader_platform_goals", "") or "")
        if not isinstance(user.get("reader_preferred_category_slugs"), list):
            user["reader_preferred_category_slugs"] = []
        if not isinstance(user.get("reader_rag_preferences"), dict):
            user["reader_rag_preferences"] = {}
        if "author_opted_in" not in user:
            canon = _canonical_role(str(user.get("role", "reader")))
            # Legacy authors are treated as having opted in; admins keep studio via role, not public author flag.
            user["author_opted_in"] = canon == "author"
        if user.get("author_opted_in") and not str(user.get("author_opted_in_at", "")).strip():
            user["author_opted_in_at"] = str(user.get("created_at", "") or _now_iso())
        user.setdefault("avatar_url", "")
        user["avatar_url"] = str(user.get("avatar_url", "") or "")


def _ensure_kb_thumbnail_field(state: WebApiState) -> None:
    for kb in state.kb_records.values():
        kb.setdefault("thumbnail_url", "")
        kb["thumbnail_url"] = str(kb.get("thumbnail_url", "") or "")


def _uploads_root() -> Path:
    raw = os.getenv("EXPERTEASE_UPLOAD_DIR", "").strip()
    if raw:
        return Path(raw).expanduser().resolve()
    return Path(__file__).resolve().parent.parent.parent / "uploads"


def _ensure_upload_dirs() -> Path:
    root = _uploads_root()
    (root / "avatars").mkdir(parents=True, exist_ok=True)
    (root / "kb_thumbnails").mkdir(parents=True, exist_ok=True)
    return root


_IMAGE_CT_TO_EXT = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
}
_MAX_PROFILE_IMAGE_BYTES = 2 * 1024 * 1024


def _validate_public_image_url(url: str) -> str:
    s = (url or "").strip()
    if not s:
        return ""
    if len(s) > 2048:
        raise HTTPException(status_code=400, detail="URL is too long")
    low = s.lower()
    if low.startswith("https://"):
        return s
    if s.startswith("/api/uploads/") and ".." not in s and "\n" not in s and "\r" not in s:
        return s
    raise HTTPException(
        status_code=400,
        detail="Invalid image URL (use https:// or an uploaded file path)",
    )


def _safe_upload_stem(raw: str) -> str:
    stem = re.sub(r"[^a-zA-Z0-9_-]+", "", str(raw).strip())
    return stem or "id"


def _write_uploaded_image(
    content: bytes,
    content_type: str,
    dest_dir: Path,
    base_stem: str,
    subdir: str,
) -> str:
    ct = (content_type or "").split(";")[0].strip().lower()
    ext = _IMAGE_CT_TO_EXT.get(ct)
    if not ext:
        raise HTTPException(status_code=400, detail="Unsupported image type")
    if len(content) > _MAX_PROFILE_IMAGE_BYTES:
        raise HTTPException(status_code=400, detail="Image file is too large (max 2MB)")
    dest_dir.mkdir(parents=True, exist_ok=True)
    stem = _safe_upload_stem(base_stem)
    for p in dest_dir.glob(f"{stem}.*"):
        try:
            p.unlink()
        except OSError:
            pass
    out = dest_dir / f"{stem}{ext}"
    out.write_bytes(content)
    return f"/api/uploads/{subdir}/{out.name}"


def _apply_author_channel_model(state: WebApiState) -> None:
    """
    One channel per account: internal ``tenant_id`` / membership ``tenant_id`` == ``user_id``.
    Subscriptions are to ``author_id`` (the creator). KB ``tenant_id`` == ``owner_id``.
    Idempotent migration for persisted state.
    """
    for uid, user in list(state.users.items()):
        cid = str(uid).strip()
        if not cid:
            continue
        prev_tid = str(user.get("tenant_id", "")).strip()
        legacy_name = (
            state.tenants.get(prev_tid, {}).get("name")
            or state.tenants.get(cid, {}).get("name")
            or f"{user.get('name', 'Creator')}'s channel"
        )
        state.tenants[cid] = {
            "tenant_id": cid,
            "name": legacy_name,
            "domain": str(user.get("location", "") or ""),
            "plan": str((state.tenants.get(prev_tid) or state.tenants.get(cid) or {}).get("plan", "starter") or "starter"),
        }
        user["tenant_id"] = cid
        mems = list(state.memberships.get(uid, []))
        best_role = _canonical_role(str(user.get("role", "reader")))
        joined = str(user.get("created_at", _now_iso()))
        for m in mems:
            r = _canonical_role(str(m.get("role", "reader")))
            jr = str(m.get("joined_at", joined))
            if r in {"author", "admin"}:
                best_role = r
            if jr:
                joined = jr
        if bool(user.get("author_opted_in")) and best_role not in {"admin"}:
            best_role = "author"
        state.memberships[uid] = [{"tenant_id": cid, "role": best_role, "joined_at": joined}]

    for kb in state.kb_records.values():
        oid = str(kb.get("owner_id", "")).strip()
        if oid:
            kb["tenant_id"] = oid

    for uid, rows in list(state.subscriptions.items()):
        new_rows: List[Dict[str, Any]] = []
        seen: Set[str] = set()
        for item in rows:
            ts = str(item.get("subscribed_at", _now_iso()))
            if str(item.get("author_id", "")).strip():
                aid = str(item["author_id"]).strip()
                if aid and aid not in seen:
                    seen.add(aid)
                    new_rows.append({"author_id": aid, "subscribed_at": ts})
                continue
            tid = str(item.get("tenant_id", "")).strip()
            owners = sorted(
                {
                    str(k.get("owner_id"))
                    for k in state.kb_records.values()
                    if str(k.get("tenant_id", "")) == tid and str(k.get("owner_id", "")).strip()
                }
            )
            if not owners and tid in state.users:
                owners = [tid]
            for aid in owners:
                if aid not in seen:
                    seen.add(aid)
                    new_rows.append({"author_id": aid, "subscribed_at": ts})
        state.subscriptions[uid] = new_rows


def _bearer_token(request: Request) -> Optional[str]:
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        return auth.split(" ", 1)[1].strip()
    return None


def _viewer_key_for_authenticated_request(principal: Dict[str, str]) -> str:
    """
    In-app KB view: always ``uid:<user_id>`` for any principal with a user_id (session **or** dev headers).
    Deliberately ignores ``x-viewer-fingerprint`` so auth and anon paths never merge for the same visit.
    """
    return auth_viewer_key(str(principal.get("user_id", "")))


def _vote_activity_adjust(
    state: WebApiState, kb_id: str, day: str, old: Optional[str], new: Optional[str]
) -> None:
    if old == new:
        return
    if old == "up":
        bump_activity_day(state.kb_activity_by_day, kb_id, day, "upvotes", -1)
    elif old == "down":
        bump_activity_day(state.kb_activity_by_day, kb_id, day, "downvotes", -1)
    if new == "up":
        bump_activity_day(state.kb_activity_by_day, kb_id, day, "upvotes", 1)
    elif new == "down":
        bump_activity_day(state.kb_activity_by_day, kb_id, day, "downvotes", 1)


def _record_kb_unique_view(state: WebApiState, kb_id: str, viewer_key: str) -> Dict[str, Any]:
    kb = state.kb_records.get(kb_id)
    if not kb:
        raise HTTPException(status_code=404, detail="Knowledgebase not found")
    owner_id = str(kb.get("owner_id", "") or "")
    if owner_id and viewer_key_is_owner(owner_id, viewer_key):
        recompute_trust_and_reputation(state)
        return {"recorded": False, "reason": "owner_excluded", "kb": kb}
    day = _now_iso()[:10]
    bucket = state.kb_unique_viewers.setdefault(kb_id, [])
    if viewer_key not in bucket:
        if len(bucket) >= 50000:
            del bucket[:2000]
        bucket.append(viewer_key)
        bump_activity_day(state.kb_activity_by_day, kb_id, day, "views", 1)
    recompute_trust_and_reputation(state)
    kb = state.kb_records[kb_id]
    return {
        "recorded": True,
        "unique_view_count": int(kb.get("unique_view_count", 0)),
        "trust_score": int(kb.get("trust_score", 50)),
    }


def _set_kb_vote(state: WebApiState, kb_id: str, user_id: str, value: str) -> Dict[str, Any]:
    kb = state.kb_records.get(kb_id)
    if not kb:
        raise HTTPException(status_code=404, detail="Knowledgebase not found")
    owner_id = str(kb.get("owner_id", "") or "")
    if owner_id == str(user_id):
        raise HTTPException(status_code=400, detail="You cannot vote on your own knowledgebase")
    day = _now_iso()[:10]
    votes = state.kb_votes.setdefault(kb_id, {})
    old = votes.get(str(user_id))
    v = (value or "").strip().lower()
    if v in {"neutral", "none", "clear", ""}:
        votes.pop(str(user_id), None)
        new: Optional[str] = None
    elif v in {"up", "upvote", "1"}:
        votes[str(user_id)] = "up"
        new = "up"
    elif v in {"down", "downvote", "-1"}:
        votes[str(user_id)] = "down"
        new = "down"
    else:
        raise HTTPException(status_code=400, detail="value must be up, down, or neutral")
    _vote_activity_adjust(state, kb_id, day, old, new)
    recompute_trust_and_reputation(state)
    kb = state.kb_records[kb_id]
    return {
        "kb_id": kb_id,
        "your_vote": new,
        "upvote_count": int(kb.get("upvote_count", 0)),
        "downvote_count": int(kb.get("downvote_count", 0)),
        "trust_score": int(kb.get("trust_score", 50)),
        "trust_value": float(kb.get("trust_value", 0.5)),
    }


def _project_trust_views(state: WebApiState, tenant_id: str) -> None:
    """Project trust KB + author reputation into SQLite read models (deterministic engine)."""
    store = state.trust_store
    if not store:
        return
    now = _now_iso()
    day = now[:10]

    recompute_trust_and_reputation(state)

    for kb in state.kb_records.values():
        kb_id = str(kb.get("kb_id", "") or "").strip()
        if not kb_id:
            continue
        append_daily_history(
            state.kb_trust_history,
            kb_id,
            float(kb.get("trust_value", 0.5)),
            day,
        )

    seen_owners: set[str] = set()
    for kb in state.kb_records.values():
        oid = str(kb.get("owner_id", "") or "").strip()
        if not oid or oid in seen_owners:
            continue
        seen_owners.add(oid)
        user = state.users.get(oid)
        if not user:
            continue
        rep_u = float(user.get("reputation_score", 50)) / 100.0
        append_daily_history(state.author_reputation_history, oid, rep_u, day)

    drift_rows = store.list_rows("drift_alerts", tenant_id)
    dispute_rows = store.list_rows("disputes", tenant_id)
    drift_count = len(drift_rows)
    dispute_count = len(dispute_rows)

    author_rows: List[Dict[str, Any]] = []
    for user in state.users.values():
        memberships = _user_memberships(state, user["user_id"])
        membership = next((item for item in memberships if item.get("tenant_id") == tenant_id), None)
        if not membership:
            continue
        if _canonical_role(str(membership.get("role", ""))) not in {"author", "admin"}:
            continue
        authored_kbs = [
            kb
            for kb in state.kb_records.values()
            if kb.get("owner_id") == user["user_id"] and kb.get("tenant_id") == tenant_id
        ]
        if not authored_kbs:
            continue
        domains = [str(kb.get("domain", "")).strip() for kb in authored_kbs if str(kb.get("domain", "")).strip()]
        score = int(user.get("reputation_score", 50))
        trust_tier = str(user.get("trust_tier", "provisional"))
        hist = state.author_reputation_history.get(user["user_id"], [])
        trend = 0
        if len(hist) >= 2:
            trend = int(round((float(hist[-1]["value"]) - float(hist[-2]["value"])) * 100))
        author_rows.append(
            {
                "tenant_id": tenant_id,
                "author_id": user["user_id"],
                "name": user["name"],
                "trust_score": score,
                "trust_tier": trust_tier,
                "domain": domains[0] if domains else "General",
                "doc_count": sum(int(kb.get("doc_count", 0)) for kb in authored_kbs),
                "validated_claims": 0,
                "contested_claims": 0,
                "trend": trend,
                "score_history": json.dumps(
                    [{"date": h["date"], "score": int(round(float(h["value"]) * 100))} for h in hist[-30:]]
                ),
                "created_at": user.get("created_at", now),
                "updated_at": now,
            }
        )
    store.replace_rows("trust_authors", tenant_id, author_rows)

    kb_rows: List[Dict[str, Any]] = []
    for kb in state.kb_records.values():
        if kb.get("tenant_id") != tenant_id:
            continue
        kb_id = str(kb.get("kb_id", ""))
        linked_thread_ids = {
            thread_id
            for thread_id, meta in state.thread_meta.items()
            if any(str(item) == kb_id for item in meta.get("kb_ids", []))
        }
        kb_dispute_count = len([row for row in dispute_rows if str(row.get("thread_id", "")) in linked_thread_ids])
        kb_drift_count = len([row for row in drift_rows if str(row.get("kb_id", "")) == kb_id])
        score = int(kb.get("trust_score", 50))
        trust_tier = str(kb.get("trust_tier", "provisional"))
        hist_kb = state.kb_trust_history.get(kb_id, [])
        trend = 0
        if len(hist_kb) >= 2:
            trend = int(round((float(hist_kb[-1]["value"]) - float(hist_kb[-2]["value"])) * 100))
        kb_rows.append(
            {
                "tenant_id": tenant_id,
                "kb_id": kb_id,
                "kb_name": kb["name"],
                "trust_score": score,
                "trust_tier": trust_tier,
                "doc_count": int(kb.get("doc_count", 0)),
                "contested_count": kb_dispute_count,
                "drift_alerts": kb_drift_count,
                "trend": trend,
                "score_history": json.dumps(
                    [{"date": h["date"], "score": int(round(float(h["value"]) * 100))} for h in hist_kb[-30:]]
                ),
                "created_at": kb.get("created_at", now),
                "updated_at": now,
            }
        )
    store.replace_rows("trust_kbs", tenant_id, kb_rows)

    user_rows: List[Dict[str, Any]] = []
    seen_user_ids: set[str] = set()
    for user in state.users.values():
        memberships = _user_memberships(state, user["user_id"])
        membership = next((item for item in memberships if item.get("tenant_id") == tenant_id), None)
        if not membership:
            continue
        uid = str(user["user_id"])
        owns_any_kb = any(str(k.get("owner_id", "")) == uid for k in state.kb_records.values())
        if owns_any_kb:
            score = int(user.get("reputation_score", 50))
            trust_tier = str(user.get("trust_tier", "provisional"))
            hist_u = state.author_reputation_history.get(uid, [])
            tr = 0
            if len(hist_u) >= 2:
                tr = int(round((float(hist_u[-1]["value"]) - float(hist_u[-2]["value"])) * 100))
        else:
            score = 50
            trust_tier = "provisional"
            tr = 0
        authored_domains = list(
            {
                str(kba.get("domain", "General"))
                for kba in state.kb_records.values()
                if str(kba.get("owner_id", "")) == uid and kba.get("tenant_id") == tenant_id
            }
        ) or ["General"]
        seen_user_ids.add(uid)
        user_rows.append(
            {
                "tenant_id": tenant_id,
                "user_id": uid,
                "name": user["name"],
                "role": _canonical_role(str(membership.get("role", user.get("role", "reader")))),
                "trust_tier": trust_tier,
                "score": score,
                "trend": tr,
                "accepted": 0,
                "rejected": 0,
                "total_validations": 0,
                "expertise_domains": json.dumps(authored_domains),
                "last_active": user.get("created_at", now),
                "created_at": user.get("created_at", now),
                "updated_at": now,
            }
        )
    for event in state.usage_events:
        actor_id = str(event.get("actor_id", "")).strip()
        if not actor_id or actor_id in seen_user_ids:
            continue
        if str(event.get("tenant_id", "")) != tenant_id:
            continue
        seen_user_ids.add(actor_id)
        user_rows.append(
            {
                "tenant_id": tenant_id,
                "user_id": actor_id,
                "name": actor_id,
                "role": "reader",
                "trust_tier": "provisional",
                "score": 50,
                "trend": 0,
                "accepted": 0,
                "rejected": 0,
                "total_validations": 0,
                "expertise_domains": json.dumps(["General"]),
                "last_active": str(event.get("created_at", now)),
                "created_at": str(event.get("created_at", now)),
                "updated_at": now,
            }
        )
    store.replace_rows("trust_users", tenant_id, user_rows)

    kpi_rows = [
        {
            "tenant_id": tenant_id,
            "label": "Active KBs",
            "value": len(kb_rows),
            "trend": "up" if len(kb_rows) > 0 else "stable",
            "icon": "database",
            "created_at": now,
            "updated_at": now,
        },
        {
            "tenant_id": tenant_id,
            "label": "Contested Threads",
            "value": dispute_count,
            "trend": "up" if dispute_count > 0 else "stable",
            "icon": "alert-triangle",
            "created_at": now,
            "updated_at": now,
        },
        {
            "tenant_id": tenant_id,
            "label": "Drift Alerts",
            "value": drift_count,
            "trend": "up" if drift_count > 0 else "stable",
            "icon": "activity",
            "created_at": now,
            "updated_at": now,
        },
        {
            "tenant_id": tenant_id,
            "label": "Answers Today",
            "value": len(
                [
                    item
                    for item in state.usage_events
                    if str(item.get("tenant_id", "")) == tenant_id and str(item.get("event_type", "")) == "query.ask"
                ]
            ),
            "trend": "up" if len(state.query_cache_keys) > 0 else "stable",
            "icon": "zap",
            "created_at": now,
            "updated_at": now,
        },
    ]
    store.replace_rows("dashboard_kpis", tenant_id, kpi_rows)

    activity_rows: List[Dict[str, Any]] = []
    for item in state.audit_log[-100:]:
        activity_rows.append(
            {
                "tenant_id": tenant_id,
                "activity_id": item.get("log_id", f"ac-{uuid4().hex[:8]}"),
                "type": "query",
                "description": item.get("details", "Query answered."),
                "actor_name": item.get("actor_name", "System"),
                "created_at": item.get("created_at", now),
                "updated_at": now,
            }
        )
    store.replace_rows("dashboard_activity", tenant_id, activity_rows)

def create_app() -> FastAPI:
    # Public /docs, /redoc, /openapi.json aid development but disclose the route surface in production.
    # Set EXPERTEASE_EXPOSE_OPENAPI=false (see docs/env.md) to disable; default true when unset for local DX.
    expose_openapi = _env_true("EXPERTEASE_EXPOSE_OPENAPI", default=True)
    app = FastAPI(
        title="aierex Web API",
        version="0.1.0",
        docs_url="/docs" if expose_openapi else None,
        redoc_url="/redoc" if expose_openapi else None,
        openapi_url="/openapi.json" if expose_openapi else None,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def _log_unhandled_exceptions(request: Request, call_next):
        try:
            return await call_next(request)
        except Exception:
            logger.exception("Unhandled error: %s %s", request.method, request.url.path)
            raise

    app.state.runtime = _build_service()

    def _public_user(user: Dict[str, Any]) -> Dict[str, Any]:
        return {
            "user_id": user["user_id"],
            "name": user["name"],
            "email": user["email"],
            "role": _canonical_role(str(user.get("role", "reader"))),
            "tenant_id": user.get("tenant_id", ""),
            "reputation_score": user.get("reputation_score", 50),
            "trust_tier": user.get("trust_tier", "provisional"),
            "bio": str(user.get("bio", "") or ""),
            "location": str(user.get("location", "") or ""),
            "author_opted_in": bool(user.get("author_opted_in", False)),
            "author_opted_in_at": str(user.get("author_opted_in_at", "") or ""),
            "created_at": str(user.get("created_at", "") or ""),
            "avatar_url": str(user.get("avatar_url", "") or ""),
            "reader_interests_narrative": str(user.get("reader_interests_narrative", "") or ""),
            "reader_platform_goals": str(user.get("reader_platform_goals", "") or ""),
            "reader_preferred_category_slugs": list(user.get("reader_preferred_category_slugs") or []),
            "reader_rag_preferences": dict(user.get("reader_rag_preferences") or {}),
        }

    def _public_memberships(runtime: WebApiState, user_id: str) -> List[Dict[str, Any]]:
        return [
            {
                "tenant_id": item.get("tenant_id", ""),
                "role": _canonical_role(str(item.get("role", "reader"))),
                "joined_at": item.get("joined_at", _now_iso()),
            }
            for item in _user_memberships(runtime, user_id)
        ]

    @app.post("/api/auth/signup")
    def signup(body: SignupBody) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        email = body.email.strip().lower()
        if any(u["email"].lower() == email for u in runtime.users.values()):
            raise HTTPException(status_code=409, detail="Email already exists")
        if len(body.password) < 8:
            raise HTTPException(status_code=400, detail="Password must be at least 8 characters")
        # New accounts are readers until they permanently opt in to authorship (Settings).
        role = "reader"
        user_id = f"u-{uuid4().hex[:8]}"
        tenant_id = user_id
        runtime.tenants[tenant_id] = {
            "tenant_id": tenant_id,
            "name": f"{body.name.strip()}'s channel",
            "domain": "",
            "plan": "starter",
        }
        user = {
            "user_id": user_id,
            "name": body.name.strip(),
            "email": email,
            "role": role,
            "tenant_id": tenant_id,
            "reputation_score": 50,
            "trust_tier": "provisional",
            "bio": "",
            "location": "",
            "author_opted_in": False,
            "author_opted_in_at": "",
            "password_hash": _hash_password(body.password),
            "created_at": _now_iso(),
            "avatar_url": "",
        }
        runtime.users[user_id] = user
        runtime.memberships[user_id] = [
            {
                "tenant_id": tenant_id,
                "role": role,
                "joined_at": _now_iso(),
            }
        ]
        _emit_analytics(
            runtime,
            event_type="auth.signup",
            tenant_id=tenant_id,
            actor_id=user_id,
            actor_role=role,
            metadata={"email_domain": email.split("@")[-1] if "@" in email else ""},
            source="auth",
        )
        _persist_runtime_state(runtime)
        token = _create_session(runtime, user_id=user_id, tenant_id=tenant_id, role=role)
        return {
            "access_token": token,
            "token_type": "bearer",
            "user": _public_user(user),
            "tenant": runtime.tenants[tenant_id],
            "memberships": _public_memberships(runtime, user_id),
        }

    @app.post("/api/auth/login")
    def login(body: LoginBody) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        email = body.email.strip().lower()
        user = next((u for u in runtime.users.values() if u["email"].lower() == email), None)
        if not user or not _verify_password(body.password, user["password_hash"]):
            raise HTTPException(status_code=401, detail="Invalid credentials")
        membership = _membership_for(
            runtime,
            user_id=user["user_id"],
            tenant_id=body.tenant_id or str(user.get("tenant_id", user["user_id"])),
        )
        if not membership:
            raise HTTPException(status_code=403, detail="Tenant membership not found")
        active_tenant = membership["tenant_id"]
        active_role = _canonical_role(str(membership["role"]))
        token = _create_session(
            runtime,
            user_id=user["user_id"],
            tenant_id=active_tenant,
            role=active_role,
        )
        _emit_analytics(
            runtime,
            event_type="auth.login",
            tenant_id=active_tenant,
            actor_id=str(user.get("user_id") or ""),
            actor_role=active_role,
            source="auth",
        )
        return {
            "access_token": token,
            "token_type": "bearer",
            "user": {
                **_public_user(user),
                "tenant_id": active_tenant,
                "role": _canonical_role(active_role),
            },
            "tenant": runtime.tenants.get(active_tenant, {"tenant_id": active_tenant}),
            "memberships": _public_memberships(runtime, user["user_id"]),
        }

    @app.post("/api/auth/logout")
    def logout(request: Request) -> Dict[str, str]:
        runtime: WebApiState = app.state.runtime
        auth = request.headers.get("authorization", "")
        if auth.lower().startswith("bearer "):
            token = auth.split(" ", 1)[1].strip()
            runtime.sessions.pop(token, None)
        return {"status": "ok"}

    @app.get("/api/auth/me")
    def me(request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _session_principal(runtime, request)
        if not principal:
            raise HTTPException(status_code=401, detail="Not authenticated")
        user = runtime.users.get(principal["user_id"])
        if not user:
            raise HTTPException(status_code=401, detail="Not authenticated")
        active_tenant = principal["tenant_id"]
        active_role = _canonical_role(str(principal["role"]))
        return {
            "user": {
                **_public_user(user),
                "tenant_id": active_tenant,
                "role": active_role,
            },
            "tenant": runtime.tenants.get(active_tenant, {"tenant_id": active_tenant}),
            "memberships": _public_memberships(runtime, user["user_id"]),
        }

    @app.patch("/api/auth/profile")
    def patch_profile(body: UpdateProfileBody, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _session_principal(runtime, request)
        if not principal:
            raise HTTPException(status_code=401, detail="Not authenticated")
        user = runtime.users.get(principal["user_id"])
        if not user:
            raise HTTPException(status_code=401, detail="Not authenticated")
        if body.name is not None:
            name = body.name.strip()
            if not name:
                raise HTTPException(status_code=400, detail="Display name cannot be empty")
            if len(name) > 120:
                raise HTTPException(status_code=400, detail="Display name is too long")
            user["name"] = name
        if body.bio is not None:
            bio = body.bio.strip()
            if len(bio) > 2000:
                raise HTTPException(status_code=400, detail="Bio is too long")
            user["bio"] = bio
        if body.location is not None:
            loc = body.location.strip()
            if len(loc) > 200:
                raise HTTPException(status_code=400, detail="Location is too long")
            user["location"] = loc
        if body.avatar_url is not None:
            user["avatar_url"] = _validate_public_image_url(body.avatar_url)
        if body.reader_interests_narrative is not None:
            nar = body.reader_interests_narrative.strip()
            if len(nar) > 8000:
                raise HTTPException(status_code=400, detail="Interests narrative is too long")
            user["reader_interests_narrative"] = nar
        if body.reader_platform_goals is not None:
            goals = body.reader_platform_goals.strip()
            if len(goals) > 4000:
                raise HTTPException(status_code=400, detail="Platform goals text is too long")
            user["reader_platform_goals"] = goals
        if body.reader_preferred_category_slugs is not None:
            raw_slugs = [slugify_category(str(s)) for s in body.reader_preferred_category_slugs if str(s).strip()]
            user["reader_preferred_category_slugs"] = list(dict.fromkeys(raw_slugs))[:24]
        if body.reader_rag_preferences is not None:
            pref = dict(user.get("reader_rag_preferences") or {})
            rm = body.reader_rag_preferences
            patch = rm.model_dump(exclude_unset=True) if hasattr(rm, "model_dump") else rm.dict(exclude_unset=True)
            for k, v in patch.items():
                if k == "tone" and (v is None or str(v).strip() == ""):
                    pref.pop("tone", None)
                    continue
                if v is None:
                    continue
                if k == "tone" and str(v) not in {"beginner", "concise", "expert"}:
                    raise HTTPException(status_code=400, detail="Invalid reader RAG tone")
                if k == "assistant_mode" and str(v).strip() and str(v) not in {
                    "core-rag",
                    "reader-personal",
                    "reader-guide",
                    "public-guide",
                }:
                    raise HTTPException(status_code=400, detail="Invalid reader assistant_mode default")
                pref[k] = v
            user["reader_rag_preferences"] = pref
        _persist_runtime_state(runtime)
        active_tenant = principal["tenant_id"]
        active_role = _canonical_role(str(principal["role"]))
        return {
            "user": {
                **_public_user(user),
                "tenant_id": active_tenant,
                "role": active_role,
            },
            "tenant": runtime.tenants.get(active_tenant, {"tenant_id": active_tenant}),
            "memberships": _public_memberships(runtime, user["user_id"]),
        }

    @app.post("/api/auth/profile/avatar")
    async def upload_profile_avatar(request: Request, file: UploadFile = File(...)) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _session_principal(runtime, request)
        if not principal:
            raise HTTPException(status_code=401, detail="Not authenticated")
        user = runtime.users.get(principal["user_id"])
        if not user:
            raise HTTPException(status_code=401, detail="Not authenticated")
        content = await file.read()
        root = _uploads_root()
        rel = _write_uploaded_image(
            content,
            file.content_type or "",
            root / "avatars",
            str(user.get("user_id", "")),
            "avatars",
        )
        user["avatar_url"] = rel
        _persist_runtime_state(runtime)
        active_tenant = principal["tenant_id"]
        active_role = _canonical_role(str(principal["role"]))
        return {
            "user": {
                **_public_user(user),
                "tenant_id": active_tenant,
                "role": active_role,
            },
            "tenant": runtime.tenants.get(active_tenant, {"tenant_id": active_tenant}),
            "memberships": _public_memberships(runtime, user["user_id"]),
        }

    @app.post("/api/auth/author-opt-in")
    def author_opt_in(request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _session_principal(runtime, request)
        if not principal:
            raise HTTPException(status_code=401, detail="Not authenticated")
        user = runtime.users.get(principal["user_id"])
        if not user:
            raise HTTPException(status_code=401, detail="Not authenticated")
        # Team accounts only: readers must complete the publisher questionnaire and admin approval.
        if not _principal_is_admin(principal):
            raise HTTPException(
                status_code=403,
                detail="Publisher access is granted after your application is approved. Submit the questionnaire from Apply to publish.",
            )
        if not user.get("author_opted_in"):
            user["author_opted_in"] = True
            user["author_opted_in_at"] = _now_iso()
            uid = str(user["user_id"])
            for m in runtime.memberships.get(uid, []):
                if _canonical_role(str(m.get("role", ""))) == "reader":
                    m["role"] = "author"
            if _canonical_role(str(user.get("role", ""))) == "reader":
                user["role"] = "author"
            token = _bearer_token(request)
            if token:
                sess = runtime.sessions.get(token)
                if sess:
                    mem = _membership_for(
                        runtime,
                        user_id=uid,
                        tenant_id=str(sess.get("tenant_id", "")),
                    )
                    if mem:
                        sess["role"] = _canonical_role(str(mem["role"]))
                        sess["expires_at"] = time.time() + 60 * 60 * 24
            _persist_runtime_state(runtime)
        token_out = _bearer_token(request)
        sess_out = runtime.sessions.get(token_out) if token_out else None
        active_tenant = str(sess_out["tenant_id"]) if sess_out else str(principal["tenant_id"])
        active_role = (
            _canonical_role(str(sess_out["role"]))
            if sess_out
            else _canonical_role(str(principal.get("role", "reader")))
        )
        return {
            "user": {
                **_public_user(user),
                "tenant_id": active_tenant,
                "role": active_role,
            },
            "tenant": runtime.tenants.get(active_tenant, {"tenant_id": active_tenant}),
            "memberships": _public_memberships(runtime, user["user_id"]),
        }

    @app.post("/api/publisher-applications")
    def submit_publisher_application(body: PublisherApplicationSubmitBody, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _session_principal(runtime, request)
        if not principal or principal.get("auth_type") != "user":
            raise HTTPException(status_code=401, detail="Not authenticated")
        uid = str(principal.get("user_id", "")).strip()
        user = runtime.users.get(uid)
        if not user:
            raise HTTPException(status_code=401, detail="Not authenticated")
        if bool(user.get("author_opted_in")):
            raise HTTPException(status_code=400, detail="You are already a publisher.")
        if _principal_is_admin(principal):
            raise HTTPException(status_code=400, detail="Administrator accounts already use Author Studio.")
        existing = _pubapp_get_by_user(runtime, uid)
        if existing and str(existing.get("status", "")) == "pending":
            raise HTTPException(status_code=409, detail="An application is already being reviewed.")
        answers = body.model_dump()
        aid = _pubapp_new_id()
        rec = _pubapp_upsert(
            runtime,
            application_id=aid,
            user_id=uid,
            tenant_id=str(principal.get("tenant_id", "")),
            status="pending",
            answers=answers,
            clear_review=True,
        )
        _emit_analytics(
            runtime,
            event_type="publisher.application.submit",
            tenant_id=str(principal.get("tenant_id", "")),
            actor_id=uid,
            actor_role=str(principal.get("role", "")),
            metadata={"application_id": aid},
            source="publisher-applications",
        )
        _persist_runtime_state(runtime)
        return rec

    @app.get("/api/publisher-applications/me")
    def publisher_application_me(request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _session_principal(runtime, request)
        if not principal or principal.get("auth_type") != "user":
            raise HTTPException(status_code=401, detail="Not authenticated")
        uid = str(principal.get("user_id", "")).strip()
        row = _pubapp_get_by_user(runtime, uid)
        if not row:
            return {"application": None}
        return {"application": row}

    @app.get("/api/admin/publisher-applications")
    def admin_list_publisher_applications(request: Request) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        principal = _session_principal(runtime, request)
        if not principal or principal.get("auth_type") != "user":
            raise HTTPException(status_code=401, detail="Not authenticated")
        if not _principal_is_admin(principal):
            raise HTTPException(status_code=403, detail="Admin only")
        rows = _pubapp_list_all(runtime, status=None)
        out: List[Dict[str, Any]] = []
        for row in rows:
            u = runtime.users.get(str(row.get("user_id", "")))
            out.append(
                {
                    **row,
                    "applicant_name": (u or {}).get("name"),
                    "applicant_email": (u or {}).get("email"),
                }
            )
        return out

    @app.patch("/api/admin/publisher-applications/{application_id}")
    def admin_review_publisher_application(
        application_id: str, body: PublisherApplicationReviewBody, request: Request
    ) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _session_principal(runtime, request)
        if not principal or principal.get("auth_type") != "user":
            raise HTTPException(status_code=401, detail="Not authenticated")
        if not _principal_is_admin(principal):
            raise HTTPException(status_code=403, detail="Admin only")
        action = str(body.action or "").strip().casefold()
        if action not in {"approve", "reject", "clarify"}:
            raise HTTPException(status_code=400, detail="action must be approve, reject, or clarify")
        row = _pubapp_get_by_app_id(runtime, application_id)
        if not row:
            raise HTTPException(status_code=404, detail="Application not found")
        reviewer = str(principal.get("user_id", "")).strip()
        if action == "approve":
            status = "approved"
        elif action == "reject":
            status = "rejected"
        else:
            status = "clarification_requested"
        ok = _pubapp_update_review(
            runtime,
            application_id=application_id,
            status=status,
            admin_remarks=str(body.remarks or "").strip() or None,
            reviewed_by_user_id=reviewer,
        )
        if not ok:
            raise HTTPException(status_code=500, detail="Failed to update application")
        applicant_uid = str(row.get("user_id", "")).strip()
        if action == "approve":
            _apply_author_publisher_opt_in(runtime, applicant_uid)
        _persist_runtime_state(runtime)
        _emit_publisher_application_review_notification(
            runtime,
            applicant_user_id=applicant_uid,
            action=action,
            remarks=str(body.remarks or "").strip() or None,
            application_id=application_id,
        )
        out = _pubapp_get_by_app_id(runtime, application_id)
        _emit_analytics(
            runtime,
            event_type="publisher.application.review",
            tenant_id=str(principal.get("tenant_id", "")),
            actor_id=reviewer,
            actor_role=str(principal.get("role", "")),
            metadata={"application_id": application_id, "action": action, "status": status},
            source="publisher-applications",
        )
        return out or {}

    @app.get("/api/auth/tenants")
    def tenants(request: Request) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        principal = _session_principal(runtime, request)
        if not principal:
            raise HTTPException(status_code=401, detail="Not authenticated")
        membership_tenants = [item.get("tenant_id", "") for item in _user_memberships(runtime, principal["user_id"])]
        return [item for item in runtime.tenants.values() if item.get("tenant_id") in membership_tenants]

    @app.post("/api/auth/switch-tenant")
    def switch_tenant(body: SwitchTenantBody, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        auth = request.headers.get("authorization", "")
        if not auth.lower().startswith("bearer "):
            raise HTTPException(status_code=401, detail="Not authenticated")
        token = auth.split(" ", 1)[1].strip()
        session = runtime.sessions.get(token)
        if not session:
            raise HTTPException(status_code=401, detail="Not authenticated")
        cid = str(session["user_id"])
        membership = _membership_for(runtime, user_id=session["user_id"], tenant_id=cid)
        if not membership:
            raise HTTPException(status_code=403, detail="Channel membership not found")
        if str(body.tenant_id) != cid:
            raise HTTPException(
                status_code=400,
                detail="Only your account channel exists; switching workspaces is not supported.",
            )
        session["tenant_id"] = cid
        session["role"] = _canonical_role(str(membership["role"]))
        session["expires_at"] = time.time() + 60 * 60 * 24
        user = runtime.users.get(session["user_id"])
        return {
            "tenant": runtime.tenants.get(session["tenant_id"], {"tenant_id": session["tenant_id"]}),
            "user": {
                **(_public_user(user) if user else {"user_id": session["user_id"], "name": "User", "email": ""}),
                "tenant_id": session["tenant_id"],
                "role": _canonical_role(str(session["role"])),
            },
            "memberships": _public_memberships(runtime, session["user_id"]),
        }

    @app.post("/api/auth/workspaces")
    def create_workspace(body: CreateWorkspaceBody, request: Request) -> Dict[str, Any]:
        raise HTTPException(
            status_code=400,
            detail="Extra workspaces are removed: your channel is your account. Use author opt-in to publish.",
        )

    @app.get("/api/subscriptions")
    def list_subscriptions(request: Request) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="kb.read")
        return _public_subscriptions(runtime, principal["user_id"])

    @app.post("/api/subscriptions/{author_id}")
    def subscribe_to_author(author_id: str, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="kb.write")
        uid = str(principal.get("user_id", "")).strip()
        aid = str(author_id).strip()
        if not uid or not aid:
            raise HTTPException(status_code=400, detail="Invalid subscription target")
        if aid == uid:
            raise HTTPException(status_code=400, detail="You cannot subscribe to yourself")
        author = runtime.users.get(aid)
        if not author:
            raise HTTPException(status_code=404, detail="Author not found")
        if not bool(author.get("author_opted_in", False)):
            # Admins are platform-side moderators by default and don't have a publisher
            # channel unless they explicitly opt in (`author_opted_in`). Surface that
            # nuance directly so a viewer who lands on an admin's profile understands
            # *why* the subscribe button is unavailable rather than seeing a generic
            # "user has not enabled a public author channel" line that reads as if
            # the target is a regular user yet to apply.
            if _canonical_role(str(author.get("role", ""))) == "admin":
                raise HTTPException(
                    status_code=400,
                    detail=(
                        "You cannot subscribe to an admin."
                    ),
                )
            raise HTTPException(
                status_code=400,
                detail="This user has not enabled a public author channel.",
            )
        rows = runtime.subscriptions.setdefault(uid, [])
        if not any(str(item.get("author_id", "")) == aid for item in rows):
            rows.append({"author_id": aid, "subscribed_at": _now_iso()})
        _emit_usage(
            runtime,
            event_type="subscription.create",
            tenant_id=uid,
            actor_id=uid,
            metadata={"subscribed_author_id": aid},
        )
        _persist_runtime_state(runtime)
        sub = next((x for x in _public_subscriptions(runtime, uid) if x.get("author_id") == aid), None)
        if not sub:
            raise HTTPException(status_code=500, detail="Subscription state inconsistent")
        return {"status": "subscribed", "subscription": sub}

    @app.delete("/api/subscriptions/{author_id}")
    def unsubscribe_from_author(author_id: str, request: Request) -> Dict[str, str]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="kb.write")
        uid = str(principal.get("user_id", "")).strip()
        aid = str(author_id).strip()
        rows = runtime.subscriptions.setdefault(uid, [])
        runtime.subscriptions[uid] = [item for item in rows if str(item.get("author_id", "")) != aid]
        _persist_runtime_state(runtime)
        return {"status": "unsubscribed"}

    def _list_liked_or_saved_kbs(
        runtime: "WebApiState",
        principal: Dict[str, str],
        kb_id_created_list: List[Dict[str, Any]],
    ) -> List[Dict[str, Any]]:
        result = []
        for item in kb_id_created_list:
            kb_id = str(item.get("kb_id", "")).strip()
            if not kb_id:
                continue
            kb = runtime.kb_records.get(kb_id)
            if not kb or not _kb_visible_to(runtime, principal, kb):
                continue
            result.append(_annotate_kb_for_reader(runtime, principal, kb))
        return result

    @app.get("/api/likes")
    def list_likes(request: Request) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="kb.read")
        rows = list(runtime.user_likes.get(principal["user_id"], []))
        rows.sort(key=lambda x: str(x.get("created_at", "")), reverse=True)
        return _list_liked_or_saved_kbs(runtime, principal, rows)

    @app.post("/api/likes/{kb_id}")
    def add_like(kb_id: str, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="kb.write")
        kb = runtime.kb_records.get(kb_id)
        if not kb:
            raise HTTPException(status_code=404, detail="Knowledge base not found")
        if not _kb_visible_to(runtime, principal, kb):
            raise HTTPException(status_code=403, detail="Not allowed to like this knowledge base")
        rows = runtime.user_likes.setdefault(principal["user_id"], [])
        if not any(str(item.get("kb_id", "")) == kb_id for item in rows):
            rows.append({"kb_id": kb_id, "created_at": _now_iso()})
            bump_activity_day(runtime.kb_activity_by_day, kb_id, _now_iso()[:10], "likes", 1)
        recompute_trust_and_reputation(runtime)
        _persist_runtime_state(runtime)
        return {"status": "liked", "kb_id": kb_id}

    @app.delete("/api/likes/{kb_id}")
    def remove_like(kb_id: str, request: Request) -> Dict[str, str]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="kb.write")
        rows = runtime.user_likes.setdefault(principal["user_id"], [])
        had = any(str(item.get("kb_id", "")) == kb_id for item in rows)
        runtime.user_likes[principal["user_id"]] = [
            item for item in rows if str(item.get("kb_id", "")) != kb_id
        ]
        if had:
            bump_activity_day(runtime.kb_activity_by_day, kb_id, _now_iso()[:10], "likes", -1)
        recompute_trust_and_reputation(runtime)
        _persist_runtime_state(runtime)
        return {"status": "unliked"}

    @app.get("/api/saved")
    def list_saved(request: Request) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="kb.read")
        rows = list(runtime.user_saved.get(principal["user_id"], []))
        rows.sort(key=lambda x: str(x.get("created_at", "")), reverse=True)
        return _list_liked_or_saved_kbs(runtime, principal, rows)

    @app.post("/api/saved/{kb_id}")
    def add_saved(kb_id: str, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="kb.write")
        kb = runtime.kb_records.get(kb_id)
        if not kb:
            raise HTTPException(status_code=404, detail="Knowledge base not found")
        if not _kb_visible_to(runtime, principal, kb):
            raise HTTPException(status_code=403, detail="Not allowed to save this knowledge base")
        rows = runtime.user_saved.setdefault(principal["user_id"], [])
        if not any(str(item.get("kb_id", "")) == kb_id for item in rows):
            rows.append({"kb_id": kb_id, "created_at": _now_iso()})
        _persist_runtime_state(runtime)
        return {"status": "saved", "kb_id": kb_id}

    @app.delete("/api/saved/{kb_id}")
    def remove_saved(kb_id: str, request: Request) -> Dict[str, str]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="kb.write")
        rows = runtime.user_saved.setdefault(principal["user_id"], [])
        runtime.user_saved[principal["user_id"]] = [
            item for item in rows if str(item.get("kb_id", "")) != kb_id
        ]
        _persist_runtime_state(runtime)
        return {"status": "removed"}

    @app.get("/api/health")
    def health() -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        return {
            "status": "ok",
            "service": "xpert-web-api",
            "time": _now_iso(),
            "core_store_configured": bool(runtime.core_store),
            "ingestion_queue_configured": bool(runtime.ingestion_queue),
        }

    @app.get("/api/health/live")
    def health_live() -> Dict[str, Any]:
        return {"status": "ok", "service": "xpert-web-api", "time": _now_iso()}

    @app.get("/api/health/ready")
    def health_ready() -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        checks: Dict[str, Dict[str, Any]] = {}

        core_ok = True
        core_reason = "not_configured"
        if runtime.core_store:
            core_ok = runtime.core_store.ping()
            core_reason = "ok" if core_ok else "unreachable"
        checks["postgres_core_store"] = {"ok": core_ok, "reason": core_reason}

        redis_ok = True
        redis_reason = "not_configured"
        if runtime.ingestion_queue:
            redis_ok = runtime.ingestion_queue.ping()
            redis_reason = "ok" if redis_ok else "unreachable"
        checks["redis_ingestion_queue"] = {"ok": redis_ok, "reason": redis_reason}

        trust_ok = bool(runtime.trust_store)
        checks["trust_store"] = {"ok": trust_ok, "reason": "ok" if trust_ok else "missing"}
        notif_ok = bool(runtime.notification_store)
        checks["notification_store"] = {"ok": notif_ok, "reason": "ok" if notif_ok else "missing"}

        ready = all(bool(item.get("ok")) for item in checks.values())
        status = "ready" if ready else "not_ready"
        return {"status": status, "ready": ready, "time": _now_iso(), "checks": checks}

    def _get_public_landing_data(runtime: WebApiState) -> Dict[str, Any]:
        public_kbs = [kb for kb in runtime.kb_records.values() if _kb_is_public(kb)]
        hot_kbs_raw = sorted(public_kbs, key=lambda item: int(item.get("query_count", 0)), reverse=True)[:8]
        author_stats: Dict[str, Dict[str, int]] = {}
        for kb in public_kbs:
            oid = str(kb.get("owner_id", "") or "").strip()
            if not oid:
                continue
            if oid not in author_stats:
                author_stats[oid] = {"desk_count": 0, "document_count": 0}
            author_stats[oid]["desk_count"] += 1
            author_stats[oid]["document_count"] += int(kb.get("doc_count", 0) or 0)

        hot_kbs: List[Dict[str, Any]] = []
        for kb in hot_kbs_raw:
            row = dict(kb)
            oid = str(kb.get("owner_id", "") or "").strip()
            owner = runtime.users.get(oid, {}) if oid else {}
            row["owner_avatar_url"] = str(owner.get("avatar_url", "") or "")
            ob = str(owner.get("bio", "") or "").strip()
            row["owner_bio"] = ob[:260] if ob else ""
            owner_name = str(owner.get("name", "") or "").strip()
            if owner_name:
                row["owner_name"] = owner_name
            hot_kbs.append(row)

        hot_authors: List[Dict[str, Any]] = []
        for kb in hot_kbs_raw:
            owner = runtime.users.get(str(kb.get("owner_id", "")), {})
            if not owner or not owner.get("author_opted_in"):
                continue
            uid = str(owner.get("user_id", "") or "")
            stats = author_stats.get(uid, {"desk_count": 0, "document_count": 0})
            hot_authors.append(
                {
                    "author_id": uid,
                    "name": owner.get("name", "Author"),
                    "trust_score": owner.get("reputation_score", 50),
                    "trust_tier": owner.get("trust_tier", "provisional"),
                    "avatar_url": str(owner.get("avatar_url", "") or ""),
                    "bio": (str(owner.get("bio", "") or "").strip())[:280],
                    "location": (str(owner.get("location", "") or "").strip())[:200],
                    "desk_count": int(stats.get("desk_count", 0)),
                    "document_count": int(stats.get("document_count", 0)),
                }
            )
        seen_author_ids = {str(x["author_id"]) for x in hot_authors}
        if len(hot_authors) < 8 and author_stats:
            extras: List[Tuple[int, str, Dict[str, Any]]] = []
            for uid, stats in author_stats.items():
                if uid in seen_author_ids:
                    continue
                if int(stats.get("desk_count", 0) or 0) < 1:
                    continue
                owner = runtime.users.get(uid)
                if not owner or not bool(owner.get("author_opted_in")):
                    continue
                rep = int(owner.get("reputation_score", 50) or 50)
                extras.append((rep, uid, owner))
            extras.sort(key=lambda item: item[0], reverse=True)
            for rep, uid, owner in extras:
                if len(hot_authors) >= 8:
                    break
                st = author_stats.get(uid, {"desk_count": 0, "document_count": 0})
                hot_authors.append(
                    {
                        "author_id": uid,
                        "name": owner.get("name", "Author"),
                        "trust_score": owner.get("reputation_score", 50),
                        "trust_tier": owner.get("trust_tier", "provisional"),
                        "avatar_url": str(owner.get("avatar_url", "") or ""),
                        "bio": (str(owner.get("bio", "") or "").strip())[:280],
                        "location": (str(owner.get("location", "") or "").strip())[:200],
                        "desk_count": int(st.get("desk_count", 0)),
                        "document_count": int(st.get("document_count", 0)),
                    }
                )
                seen_author_ids.add(uid)
        topics: Dict[str, int] = {}
        for kb in hot_kbs:
            for token in _tokenize(" ".join([str(kb.get("domain", "")), " ".join(kb.get("tags", []))])):
                if len(token) < 4:
                    continue
                topics[token] = int(topics.get(token, 0)) + 1
        return {
            "hot_kbs": hot_kbs,
            "hot_authors": list({item["author_id"]: item for item in hot_authors}.values())[:8],
            "discussion_topics": [{"topic": k, "score": v} for k, v in sorted(topics.items(), key=lambda item: item[1], reverse=True)[:12]],
        }

    @app.get("/api/public/landing")
    def public_landing() -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        return _get_public_landing_data(runtime)

    @app.get("/api/public/authors/{user_id}")
    def public_author_profile(user_id: str) -> Dict[str, Any]:
        """Platform-wide public author card (only users who opted into authorship)."""
        runtime: WebApiState = app.state.runtime
        recompute_trust_and_reputation(runtime)
        user = runtime.users.get(user_id)
        if not user or not user.get("author_opted_in"):
            raise HTTPException(status_code=404, detail="Author profile not found")
        kbs = [
            kb
            for kb in runtime.kb_records.values()
            if str(kb.get("owner_id", "")) == user_id and not bool(kb.get("platform_unlisted"))
        ]
        total_docs = sum(int(kb.get("doc_count", 0) or 0) for kb in kbs)
        total_queries = sum(int(kb.get("query_count", 0) or 0) for kb in kbs)
        subscribers = _subscriber_count_for_author(runtime, user_id)
        return {
            "user_id": user["user_id"],
            "name": user["name"],
            "bio": str(user.get("bio", "") or ""),
            "location": str(user.get("location", "") or ""),
            "trust_tier": user.get("trust_tier", "provisional"),
            "reputation_score": int(user.get("reputation_score", 50) or 50),
            "created_at": str(user.get("created_at", "") or ""),
            "author_opted_in": True,
            "avatar_url": str(user.get("avatar_url", "") or ""),
            "stats": {
                "knowledgebases": len(kbs),
                "documents": total_docs,
                "queries": total_queries,
                "subscribers": subscribers,
            },
        }

    @app.post("/api/public/knowledgebases/{kb_id}/view")
    def public_kb_view(kb_id: str, body: PublicKbViewBody, request: Request) -> Dict[str, Any]:
        """Record one deduplicated view for a **public** KB. Auth optional: session → ``uid:…``, else body.fingerprint → ``fp:…``."""
        runtime: WebApiState = app.state.runtime
        _apply_rate_limit(runtime, request, bucket="kb.read")
        principal = _session_principal(runtime, request)
        if principal:
            key = _viewer_key_for_authenticated_request(principal)
        else:
            try:
                key = fp_key_from_client_fingerprint(body.fingerprint)
            except ValueError as exc:
                raise HTTPException(status_code=400, detail=str(exc)) from exc
        kb = runtime.kb_records.get(kb_id)
        if not kb or not _kb_is_public(kb):
            raise HTTPException(status_code=404, detail="Knowledgebase not found")
        result = _record_kb_unique_view(runtime, kb_id, key)
        _persist_runtime_state(runtime)
        return result

    @app.get("/api/public/tenants")
    def public_tenants() -> List[Dict[str, Any]]:
        """Legacy listing keyed by internal channel id (``tenant_id`` == ``user_id``). Prefer ``GET /api/public/authors`` for UX."""
        runtime: WebApiState = app.state.runtime
        rows = []
        for tenant in runtime.tenants.values():
            tenant_id = str(tenant.get("tenant_id", ""))
            kb_count = len(
                [kb for kb in runtime.kb_records.values() if kb.get("tenant_id") == tenant_id and _kb_is_public(kb)]
            )
            rows.append({**tenant, "kb_count": kb_count})
        rows.sort(key=lambda item: int(item.get("kb_count", 0)), reverse=True)
        return rows

    @app.get("/api/public/authors")
    def public_authors() -> List[Dict[str, Any]]:
        """Discover opted-in authors with public KBs. Subscriptions and profile links use ``user_id``."""
        runtime: WebApiState = app.state.runtime
        rows: List[Dict[str, Any]] = []
        for uid, user in runtime.users.items():
            aid = str(uid).strip()
            if not aid or not user.get("author_opted_in"):
                continue
            kb_count = len(
                [
                    kb
                    for kb in runtime.kb_records.values()
                    if str(kb.get("owner_id", "")) == aid and _kb_is_public(kb)
                ]
            )
            rows.append(
                {
                    "user_id": aid,
                    "name": str(user.get("name", aid)),
                    "trust_tier": user.get("trust_tier", "provisional"),
                    "reputation_score": int(user.get("reputation_score", 50) or 50),
                    "kb_count": kb_count,
                    "avatar_url": str(user.get("avatar_url", "") or ""),
                    "bio": str(user.get("bio", "") or ""),
                }
            )
        rows.sort(key=lambda item: int(item.get("kb_count", 0)), reverse=True)
        return rows

    @app.get("/api/public/knowledgebases")
    def public_knowledgebases(q: str = "", limit: int = 30) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        query_tokens = set(_tokenize(q))
        rows: List[Dict[str, Any]] = []
        for kb in runtime.kb_records.values():
            if not _kb_is_public(kb):
                continue
            haystack = " ".join(
                [
                    str(kb.get("name", "")),
                    str(kb.get("description", "")),
                    str(kb.get("domain", "")),
                    " ".join(kb.get("tags", [])),
                ]
            )
            lexical_match = len(query_tokens.intersection(set(_tokenize(haystack)))) if query_tokens else 0
            if query_tokens and lexical_match == 0:
                continue
            score = _kb_discoverability_score(kb) + min(0.35, lexical_match * 0.08)
            rows.append({**_annotate_kb_for_reader(runtime, None, kb), "personalization_score": round(score, 3)})
        rows.sort(key=lambda item: float(item.get("personalization_score", 0.0)), reverse=True)
        return rows[: max(1, min(limit, 100))]

    @app.post("/api/public/assistant/ask")
    def public_assistant_ask(body: AskBody, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = request.app.state.runtime
        landing_data = _get_public_landing_data(runtime)
        context = get_public_guide_context(landing_data)
        result = public_guide_answer(body.query, context)
        return {
            "answer": result["answer"],
            "confidence": result["confidence"],
            "assistant_mode": result["assistant_mode"],
        }

    @app.post("/api/public/contact")
    def public_contact(body: ContactBody, request: Request) -> Dict[str, Any]:
        """Accepts contact submissions; sends via SMTP when configured (see ``EXPERTEASE_SMTP_*``)."""
        runtime: WebApiState = request.app.state.runtime
        _apply_rate_limit(runtime, request, bucket="public.contact")
        name = body.name.strip()
        email = body.email.strip()
        subject = body.subject.strip()
        content = body.content.strip()
        if not name or not email or not subject or not content:
            raise HTTPException(status_code=400, detail="All fields are required")
        if not _CONTACT_FORM_EMAIL_RE.match(email):
            raise HTTPException(status_code=400, detail="Invalid email address")
        result = send_contact_submission(name=name, email=email, subject=subject, content=content)
        return {"ok": result.ok, "message": result.message}

    @app.post("/api/assistant/reader/ask")
    def reader_assistant_ask(body: AskBody, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="query.ask")
        return _reader_guide_response(
            runtime,
            principal=principal,
            query=body.query,
            session_id=body.session_id,
        )

    @app.post("/api/assistant/reader/ask/stream")
    def reader_assistant_ask_stream(body: AskBody, request: Request) -> StreamingResponse:
        """SSE stream for the authenticated platform assistant (same final JSON as ``/api/assistant/reader/ask``)."""
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="query.ask")

        def sse_bytes(obj: Dict[str, Any]) -> bytes:
            return f"data: {json.dumps(obj, separators=(',', ':'), default=str)}\n\n".encode("utf-8")

        def event_generator() -> Iterator[bytes]:
            q: "queue.Queue[Tuple[str, Any]]" = queue.Queue()
            result_holder: Dict[str, Any] = {}
            exc_holder: List[BaseException] = []

            def emit_progress(ev: Dict[str, Any]) -> None:
                q.put(("progress", ev))

            def progress_cb(stage: str, message: str) -> None:
                emit_progress({"type": "progress", "stage": stage, "message": message, "ts": _now_iso()})

            def worker() -> None:
                try:
                    result_holder["payload"] = _reader_guide_response(
                        runtime,
                        principal=principal,
                        query=body.query,
                        session_id=body.session_id,
                        progress=progress_cb,
                    )
                except BaseException as exc:
                    exc_holder.append(exc)
                finally:
                    q.put(("done", None))

            threading.Thread(target=worker, daemon=True).start()
            while True:
                kind, payload = q.get()
                if kind == "progress":
                    yield sse_bytes(payload)
                elif kind == "done":
                    break
            if exc_holder:
                yield sse_bytes({"type": "error", "message": str(exc_holder[0])})
                return
            yield sse_bytes({"type": "result", "payload": result_holder.get("payload")})

        return StreamingResponse(
            event_generator(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "Connection": "keep-alive",
                "X-Accel-Buffering": "no",
            },
        )

    @app.post("/api/assistant/author/ask")
    def author_assistant_ask(body: AskBody, request: Request) -> Dict[str, Any]:
        """
        Legacy route: author/publisher “guide” assistant.

        Prefer ``POST /api/assistant/reader/ask`` (platform assistant); approved publishers
        receive the same workspace facts via the enriched context bundle there.
        """
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="query.ask")
        return _author_guide_response(
            runtime,
            principal=principal,
            query=body.query,
            session_id=body.session_id,
        )

    @app.post("/api/router/intent")
    def route_intent(body: IntentRouteBody, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        _ = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="query.read")
        return _classify_intent(body.text)

    @app.get("/api/search/knowledge")
    def search_knowledge(q: str, request: Request, limit: int = 20) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="kb.read")
        query_tokens = set(_tokenize(q))
        if not query_tokens:
            return []
        rows: List[Dict[str, Any]] = []
        for kb in runtime.kb_records.values():
            if not _kb_visible_to(runtime, principal, kb):
                continue
            text = " ".join([str(kb.get("name", "")), str(kb.get("description", "")), " ".join(kb.get("tags", []))])
            kb_tokens = set(_tokenize(text))
            score = len(query_tokens.intersection(kb_tokens))
            if score > 0:
                rows.append({"entity_type": "knowledgebase", "id": kb["kb_id"], "title": kb["name"], "score": score})
            for doc in runtime.documents.get(kb["kb_id"], []):
                doc_text = " ".join([str(doc.get("title", "")), str(doc.get("file_type", "")), " ".join(doc.get("tags", []))])
                doc_tokens = set(_tokenize(doc_text))
                doc_score = len(query_tokens.intersection(doc_tokens))
                if doc_score > 0:
                    rows.append(
                        {
                            "entity_type": "document",
                            "id": doc.get("doc_id"),
                            "title": doc.get("title", "Document"),
                            "kb_id": kb["kb_id"],
                            "score": doc_score,
                        }
                    )
        rows.sort(key=lambda item: int(item.get("score", 0)), reverse=True)
        return rows[: max(1, min(limit, 100))]

    @app.get("/api/knowledgebases")
    def list_kbs(request: Request, scope: str = "") -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="kb.read")
        # scope=owned: only KBs owned by the authenticated user (for Author Studio).
        if (scope or "").strip().lower() == "owned":
            principal_user_id = str(principal.get("user_id", "")).strip()
            if not principal_user_id:
                return []
            recompute_trust_and_reputation(runtime)
            rows = [
                item
                for item in runtime.kb_records.values()
                if str(item.get("owner_id", "")) == principal_user_id
            ]
            rows.sort(key=lambda kb: (kb.get("updated_at") or "", kb.get("kb_id", "")), reverse=True)
            interests = _extract_interests_from_usage(
                runtime.usage_events,
                user_id=principal_user_id,
                tenant_id=principal["tenant_id"],
            )
            return [_annotate_kb_for_reader(runtime, principal, item, interests=interests) for item in rows]
        tenant_rows = [item for item in runtime.kb_records.values() if item.get("tenant_id") == principal["tenant_id"]]
        # Admins are platform-wide moderators: surface every desk so they can link any desk in
        # cross-tenant flows (e.g. Community → Start discussion KB picker), not just their own
        # author tenant.
        if _principal_is_admin(principal):
            interests = _extract_interests_from_usage(
                runtime.usage_events,
                user_id=str(principal.get("user_id", "")),
                tenant_id=principal["tenant_id"],
            )
            rows = list(runtime.kb_records.values())
            rows.sort(
                key=lambda kb: (
                    1 if kb.get("tenant_id") == principal["tenant_id"] else 0,
                    _kb_discoverability_score(kb),
                ),
                reverse=True,
            )
            return [_annotate_kb_for_reader(runtime, principal, item, interests=interests) for item in rows]
        # Everyone else (readers AND non-admin publishers) gets the same unified
        # discovery list: their own tenant desks (so authors keep seeing their drafts /
        # unlisted desks even when those wouldn't pass the public visibility check) +
        # every other desk that passes `_kb_visible_to(...)`. Previously non-admin
        # authors were short-circuited to `tenant_rows` only, which meant a
        # publisher could not link an admin-curated desk or a peer publisher's desk
        # in the Community → Start discussion picker even though readers on the same
        # platform could. The merged path keeps draft visibility intact (drafts come
        # in via `tenant_rows`) and only widens cross-tenant reads to what is already
        # publicly visible — no new write permissions, no exposure of private drafts.
        merged: Dict[str, Dict[str, Any]] = {str(item.get("kb_id", "")): item for item in tenant_rows}
        for item in runtime.kb_records.values():
            kb_id = str(item.get("kb_id", ""))
            if kb_id in merged:
                continue
            if _kb_visible_to(runtime, principal, item):
                merged[kb_id] = item
        rows = list(merged.values())
        rows.sort(
            key=lambda kb: (
                1 if kb.get("tenant_id") == principal["tenant_id"] else 0,
                _kb_discoverability_score(kb),
            ),
            reverse=True,
        )
        interests = _extract_interests_from_usage(
            runtime.usage_events,
            user_id=str(principal.get("user_id", "")),
            tenant_id=principal["tenant_id"],
        )
        return [_annotate_kb_for_reader(runtime, principal, item, interests=interests) for item in rows]

    @app.post("/api/knowledgebases")
    def create_kb(body: CreateKbBody, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=True)
        _apply_rate_limit(runtime, request, bucket="kb.write")
        principal_user = runtime.users.get(principal.get("user_id", ""))
        owner_uid = str(principal.get("user_id", "")).strip() or "u-001"
        kb_id = f"kb-{uuid4().hex[:8]}"
        raw_kb_tags = _strip_non_admin_information_tags([str(t) for t in (body.tags or [])], principal)
        # Implicit Information tag for admin-created knowledge desks only (reserved tag for non-admins).
        if _principal_is_admin(principal):
            raw_kb_tags.append("information")
        norm_tags = normalize_tag_list(raw_kb_tags)
        payload = {
            "kb_id": kb_id,
            "name": body.name,
            "description": body.description,
            "owner_id": owner_uid,
            "owner_name": (principal_user["name"] if principal_user else "User"),
            "domain": body.domain,
            "status": "draft",
            "trust_score": 50,
            "trust_tier": "provisional",
            "trust_value": 0.5,
            "doc_count": 0,
            "query_count": 0,
            "tags": norm_tags,
            "is_public": True,
            "tenant_id": owner_uid,
            "created_at": _now_iso(),
            "updated_at": _now_iso(),
            "last_activity": _now_iso(),
            "thumbnail_url": "",
            "platform_unlisted": False,
        }
        runtime.kb_records[kb_id] = payload
        runtime.documents[kb_id] = []
        runtime.ingestion_events[kb_id] = []
        _register_new_kb_categories(runtime, norm_tags, str(body.domain or ""))
        _emit_usage(
            runtime,
            event_type="kb.create",
            tenant_id=principal["tenant_id"],
            actor_id="api-user",
            metadata={"kb_id": kb_id},
        )
        _record_trust_event(
            runtime,
            tenant_id=principal["tenant_id"],
            event_type="kb.created",
            entity_type="kb",
            entity_id=kb_id,
            payload={"name": body.name},
        )
        _persist_runtime_state(runtime)
        return payload

    @app.get("/api/knowledgebases/{kb_id}")
    def get_kb(kb_id: str, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="kb.read")
        kb = runtime.kb_records.get(kb_id)
        if not kb:
            raise HTTPException(status_code=404, detail="Knowledgebase not found")
        if not _kb_visible_to(runtime, principal, kb):
            raise HTTPException(status_code=403, detail="Knowledgebase is not accessible")
        return _annotate_kb_for_reader(runtime, principal, kb)

    @app.patch("/api/knowledgebases/{kb_id}")
    def patch_kb(kb_id: str, body: UpdateKbPatchBody, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=True)
        _apply_rate_limit(runtime, request, bucket="kb.write")
        kb = runtime.kb_records.get(kb_id)
        if not kb:
            raise HTTPException(status_code=404, detail="Knowledgebase not found")
        if not _kb_manageable_by(principal, kb):
            raise HTTPException(status_code=403, detail="You cannot edit this knowledgebase")
        if body.thumbnail_url is not None:
            kb["thumbnail_url"] = _validate_public_image_url(body.thumbnail_url)
        if body.platform_unlisted is not None:
            kb["platform_unlisted"] = bool(body.platform_unlisted)
        kb["updated_at"] = _now_iso()
        _persist_runtime_state(runtime)
        return _annotate_kb_for_reader(runtime, principal, kb)

    @app.post("/api/knowledgebases/{kb_id}/thumbnail")
    async def upload_kb_thumbnail(kb_id: str, request: Request, file: UploadFile = File(...)) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=True)
        _apply_rate_limit(runtime, request, bucket="kb.write")
        kb = runtime.kb_records.get(kb_id)
        if not kb:
            raise HTTPException(status_code=404, detail="Knowledgebase not found")
        if not _kb_manageable_by(principal, kb):
            raise HTTPException(status_code=403, detail="You cannot edit this knowledgebase")
        content = await file.read()
        root = _uploads_root()
        rel = _write_uploaded_image(
            content,
            file.content_type or "",
            root / "kb_thumbnails",
            kb_id,
            "kb_thumbnails",
        )
        kb["thumbnail_url"] = rel
        kb["updated_at"] = _now_iso()
        _persist_runtime_state(runtime)
        return _annotate_kb_for_reader(runtime, principal, kb)

    @app.post("/api/knowledgebases/{kb_id}/view")
    def record_kb_view(kb_id: str, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="kb.read")
        _ = _get_visible_kb(runtime, principal, kb_id)
        key = _viewer_key_for_authenticated_request(principal)
        result = _record_kb_unique_view(runtime, kb_id, key)
        _emit_analytics(
            runtime,
            event_type="traffic.kb.view",
            tenant_id=str(principal.get("tenant_id", "")),
            actor_id=str(principal.get("user_id") or key),
            actor_role=str(principal.get("role", "")),
            kb_id=kb_id,
            metadata={"viewer_key": key, "is_unique": bool(result.get("is_new"))},
            source="traffic",
        )
        _persist_runtime_state(runtime)
        return result

    @app.post("/api/knowledgebases/{kb_id}/vote")
    def vote_kb(kb_id: str, body: KbVoteBody, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="kb.write")
        _ = _get_visible_kb(runtime, principal, kb_id)
        if principal.get("auth_type") != "user":
            raise HTTPException(status_code=401, detail="Sign in to vote")
        uid = str(principal.get("user_id", "")).strip()
        if not uid:
            raise HTTPException(status_code=401, detail="Sign in to vote")
        out = _set_kb_vote(runtime, kb_id, uid, body.value)
        _persist_runtime_state(runtime)
        return out

    def _kb_document_from_core_row(row: Dict[str, Any]) -> Dict[str, Any]:
        """Public list API: description/summary + metadata; never `extracted_text` or `pageindex`."""
        doc = _core_store_row_to_runtime_document(row)
        if row.get("content_type") is not None and str(row.get("content_type")).strip():
            doc["content_type"] = row.get("content_type")
        return _public_kb_document_list_item(doc)

    @app.get("/api/knowledgebases/{kb_id}/documents")
    def get_kb_docs(kb_id: str, request: Request) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="kb.read")
        _ = _get_visible_kb(runtime, principal, kb_id)
        if runtime.core_store:
            _merge_postgres_documents_into_runtime(runtime, [kb_id])
            try:
                rows = runtime.core_store.list_documents(kb_id)
                return [_kb_document_from_core_row(row) for row in rows]
            except Exception:
                logger.exception("Failed to read documents from core store; falling back to runtime state")
        result = []
        for item in runtime.documents.get(kb_id, []):
            result.append(_public_kb_document_list_item(dict(item)))
        return result

    @app.get("/api/knowledgebases/{kb_id}/documents/{doc_id}")
    def get_kb_document_detail(kb_id: str, doc_id: str, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="kb.read")
        kb = _get_visible_kb(runtime, principal, kb_id)
        owner_id = str((kb or {}).get("owner_id") or "").strip()
        principal_user_id = str(principal.get("user_id") or "").strip()
        if not owner_id or principal_user_id != owner_id:
            raise HTTPException(status_code=403, detail="Only the desk owner can view this document page")
        if runtime.core_store:
            _merge_postgres_documents_into_runtime(runtime, [kb_id])
        wanted = str(doc_id).strip()
        doc = next((x for x in runtime.documents.get(kb_id, []) if str(x.get("doc_id")) == wanted), None)
        if not doc:
            raise HTTPException(status_code=404, detail="Document not found")
        kb_record = runtime.kb_records.get(kb_id) or {}
        row_ct: Optional[str] = None
        row_ca = ""
        row_ua = ""
        if runtime.core_store:
            try:
                for row in runtime.core_store.list_documents(kb_id):
                    if str(row.get("doc_id")) == wanted:
                        row_ct = str(row.get("content_type") or "") or None
                        row_ca = str(row.get("created_at") or "")
                        row_ua = str(row.get("updated_at") or "")
                        break
            except Exception:
                logger.exception("Failed to read document row for detail kb_id=%s doc_id=%s", kb_id, doc_id)
        return _kb_document_detail_payload(doc, kb_record, content_type=row_ct, created_at=row_ca, updated_at=row_ua)

    @app.delete("/api/knowledgebases/{kb_id}/documents/{doc_id}")
    def delete_kb_document(kb_id: str, doc_id: str, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=True)
        _apply_rate_limit(runtime, request, bucket="kb.write")
        kb = runtime.kb_records.get(kb_id)
        if not kb:
            raise HTTPException(status_code=404, detail="Knowledgebase not found")
        if not _kb_manageable_by(principal, kb):
            raise HTTPException(status_code=403, detail="You cannot delete documents from this knowledgebase")
        wanted = str(doc_id).strip()
        if runtime.core_store:
            _merge_postgres_documents_into_runtime(runtime, [kb_id])
        docs_list = list(runtime.documents.get(kb_id, []))
        if not any(str(x.get("doc_id")) == wanted for x in docs_list):
            raise HTTPException(status_code=404, detail="Document not found")
        if runtime.core_store:
            try:
                runtime.core_store.delete_kb_document_cascade(kb_id=kb_id, doc_id=wanted)
            except Exception:
                logger.exception("delete_kb_document: postgres cascade failed kb_id=%s doc_id=%s", kb_id, wanted)
                raise HTTPException(status_code=500, detail="Could not delete document from storage")
        runtime.documents[kb_id] = [x for x in docs_list if str(x.get("doc_id")) != wanted]
        kb["doc_count"] = len(runtime.documents[kb_id])
        kb["updated_at"] = _now_iso()
        kb["last_activity"] = _now_iso()
        evs = runtime.ingestion_events.get(kb_id, [])
        runtime.ingestion_events[kb_id] = [e for e in evs if str(e.get("doc_id", "")).strip() != wanted]
        _purge_kb_document_from_index(runtime, kb_id, wanted)
        _emit_usage(
            runtime,
            event_type="kb.document.deleted",
            tenant_id=principal["tenant_id"],
            actor_id=str(principal.get("user_id", "") or "api-user"),
            metadata={"kb_id": kb_id, "doc_id": wanted},
        )
        _persist_runtime_state(runtime)
        return {"ok": True, "doc_id": wanted, "kb_id": kb_id}

    @app.get("/api/knowledgebases/{kb_id}/documents/{doc_id}/diagnostics")
    def get_kb_doc_diagnostics(kb_id: str, doc_id: str, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="kb.read")
        kb = _get_visible_kb(runtime, principal, kb_id)
        owner_id = str((kb or {}).get("owner_id") or "").strip()
        principal_user_id = str(principal.get("user_id") or "").strip()
        if not owner_id or principal_user_id != owner_id:
            raise HTTPException(status_code=403, detail="Only the desk owner can view this document page")
        doc = next((item for item in runtime.documents.get(kb_id, []) if str(item.get("doc_id")) == doc_id), None)
        if not doc and runtime.core_store:
            _merge_postgres_documents_into_runtime(runtime, [kb_id])
            doc = next((item for item in runtime.documents.get(kb_id, []) if str(item.get("doc_id")) == doc_id), None)
        if not doc:
            raise HTTPException(status_code=404, detail="Document not found")
        extracted_text = str(doc.get("extracted_text", "") or "")
        fallback_marker = "text extraction unavailable"
        contains_fallback_marker = fallback_marker in extracted_text.lower()
        extraction_status = str(doc.get("extraction_status", "")).strip()
        if not extraction_status:
            extraction_status = "fallback_no_text" if contains_fallback_marker else ("ok" if extracted_text.strip() else "empty")
        extracted_char_count = int(doc.get("extracted_char_count") or len(extracted_text))
        pageindex = _ensure_pageindex_artifact(kb_id, doc)
        sections = list(pageindex.get("sections", []) or [])
        retrieval_readiness = (
            "low"
            if extraction_status == "fallback_no_text" or contains_fallback_marker or extracted_char_count < 200
            else "ready"
        )
        return {
            "kb_id": kb_id,
            "doc_id": doc_id,
            "title": doc.get("title", doc_id),
            "status": doc.get("status", "indexed"),
            "extraction_status": extraction_status,
            "extracted_char_count": extracted_char_count,
            "index_warning": doc.get("index_warning"),
            "retrieval_readiness": retrieval_readiness,
            "contains_fallback_marker": contains_fallback_marker,
            "pageindex_available": bool(pageindex),
            "pageindex_doc_summary": str(pageindex.get("doc_summary", "")),
            "pageindex_doc_description": str(pageindex.get("doc_description", "")),
            "pageindex_catalog_char_count": len(str(pageindex.get("catalog_text", ""))),
            "pageindex_section_count": len(sections),
            "pageindex_section_preview": sections[:3],
            "text_preview": extracted_text[:500],
        }

    @app.get("/api/knowledgebases/{kb_id}/ingestion")
    def get_kb_ingestion(kb_id: str, request: Request) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="kb.read")
        kb = _get_visible_kb(runtime, principal, kb_id)
        if not _kb_manageable_by(principal, kb):
            raise HTTPException(status_code=403, detail="Knowledgebase ingestion is private to the owner")
        # Worker updates Postgres only; runtime.ingestion_events would stay "queued" forever.
        if runtime.core_store:
            try:
                rows = runtime.core_store.list_ingestion_jobs_for_kb(kb_id)
                if rows:
                    return [_ingestion_event_from_job_row(r) for r in rows]
            except Exception:
                logger.exception("list_ingestion_jobs_for_kb failed kb_id=%s", kb_id)
        return runtime.ingestion_events.get(kb_id, [])

    @app.get("/api/ingestion/jobs/{job_id}")
    def get_ingestion_job_status(job_id: str, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="kb.read")
        if not runtime.core_store:
            raise HTTPException(status_code=404, detail="Ingestion job store is not configured")
        rec = runtime.core_store.get_ingestion_job(job_id)
        if not rec:
            raise HTTPException(status_code=404, detail="Ingestion job not found")
        if rec.tenant_id != principal["tenant_id"]:
            raise HTTPException(status_code=403, detail="Ingestion job is not accessible")
        return {
            "job_id": rec.job_id,
            "kb_id": rec.kb_id,
            "tenant_id": rec.tenant_id,
            "status": rec.status,
            "attempts": rec.attempts,
            "last_error": rec.last_error,
            "created_at": rec.created_at,
            "updated_at": rec.updated_at,
        }

    @app.get("/api/knowledgebases/{kb_id}/authors")
    def get_kb_authors(kb_id: str, request: Request) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="kb.read")
        kb = runtime.kb_records.get(kb_id)
        if not kb:
            raise HTTPException(status_code=404, detail="Knowledgebase not found")
        if not _kb_visible_to(runtime, principal, kb):
            raise HTTPException(status_code=403, detail="Knowledgebase is not accessible")
        owner = runtime.users.get(str(kb.get("owner_id", "")), {})
        if not owner:
            return []
        return [
            {
                "author_id": owner.get("user_id", ""),
                "name": owner.get("name", "Author"),
                "domain": kb.get("domain", "General"),
                "trust_score": int(owner.get("reputation_score", 50)),
                "trust_tier": owner.get("trust_tier", "provisional"),
                "doc_count": len(runtime.documents.get(kb_id, [])),
                "last_active": kb.get("last_activity", _now_iso()),
            }
        ]

    @app.get("/api/knowledgebases/{kb_id}/trust-signals")
    def get_kb_trust_signals(kb_id: str, request: Request) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="kb.read")
        kb = runtime.kb_records.get(kb_id)
        if not kb:
            raise HTTPException(status_code=404, detail="Knowledgebase not found")
        if not _kb_visible_to(runtime, principal, kb):
            raise HTTPException(status_code=403, detail="Knowledgebase is not accessible")
        signals: List[Dict[str, Any]] = []
        store = runtime.trust_store
        if store:
            events = store.list_rows("trust_events", str(kb.get("tenant_id", principal["tenant_id"])), order_by="created_at DESC")
            for event in events[:20]:
                if str(event.get("entity_id", "")) != kb_id and str(event.get("payload", {})).find(kb_id) < 0:
                    continue
                signals.append(
                    {
                        "signal_id": event.get("event_id", f"ts-{uuid4().hex[:8]}"),
                        "signal_type": str(event.get("event_type", "validation")).split(".")[0],
                        "description": f"Event {event.get('event_type', 'update')} observed for this KB.",
                        "impact": 0.06 if "accepted" in str(event.get("event_type", "")) else 0.02,
                        "created_at": event.get("created_at", _now_iso()),
                        "actor_name": "System",
                    }
                )
        return signals[:8]

    @app.post("/api/knowledgebases/{kb_id}/documents")
    async def upload_doc(kb_id: str, request: Request, file: UploadFile = File(...)) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        if kb_id not in runtime.kb_records:
            raise HTTPException(status_code=404, detail="Knowledgebase not found")
        principal = _authorize(
            request,
            tenant_id=runtime.kb_records[kb_id]["tenant_id"],
            require_write=True,
        )
        _apply_rate_limit(runtime, request, bucket="kb.write")
        raw = await file.read()
        doc_id = f"d-{uuid4().hex[:8]}"
        tenant_id = runtime.kb_records[kb_id]["tenant_id"]
        idempotency_key = (
            request.headers.get("Idempotency-Key")
            or request.headers.get("X-Idempotency-Key")
            or f"{kb_id}:{file.filename}:{len(raw)}"
        )
        if runtime.core_store and idempotency_key:
            existing = runtime.core_store.try_get_job_by_idempotency(
                tenant_id=tenant_id,
                idempotency_key=idempotency_key,
            )
            if existing:
                return {
                    "doc_id": doc_id,
                    "kb_id": kb_id,
                    "status": existing.status,
                    "job_id": existing.job_id,
                    "message": "Duplicate upload request accepted; returning existing ingestion job.",
                }

        use_deferred_worker_pipeline = bool(
            runtime.core_store and _async_ingestion_enabled() and runtime.ingestion_queue
        )
        if use_deferred_worker_pipeline:
            ingested_at = _now_iso()
            title = (file.filename or "uploaded").rsplit(".", 1)[0]
            file_type = (file.filename or "txt").split(".")[-1]
            file_size_kb = max(1, len(raw) // 1024)
            bg_notice = "Extraction and indexing are running in the background."
            job_id = f"job-{uuid4().hex[:12]}"
            job_payload: Dict[str, Any] = {
                "deferred_extraction": True,
                "doc_id": doc_id,
                "kb_id": kb_id,
                "tenant_id": tenant_id,
                "filename": str(file.filename or "uploaded"),
                "content_type": file.content_type,
                "source": f"kb:{kb_id};doc:{doc_id}",
                "title": title,
                "file_type": file_type,
                "file_size_kb": file_size_kb,
                "uploaded_at": ingested_at,
            }
            runtime.ingestion_events[kb_id].append(
                {
                    "event_id": f"e-{uuid4().hex[:8]}",
                    "kb_id": kb_id,
                    "doc_id": doc_id,
                    "event_type": "queued",
                    "message": f"Queued {file.filename} (deferred extraction; awaiting worker)",
                    "created_at": _now_iso(),
                }
            )
            runtime.core_store.upsert_document(
                doc_id=doc_id,
                kb_id=kb_id,
                tenant_id=tenant_id,
                filename=str(file.filename or "uploaded"),
                content_type=file.content_type,
                status="queued",
                metadata={
                    "title": title,
                    "description": "",
                    "summary": "",
                    "file_type": file_type,
                    "file_size_kb": file_size_kb,
                    "uploaded_at": ingested_at,
                },
                extraction={
                    "status": "pending",
                    "char_count": 0,
                    "warning": bg_notice,
                    "extracted_text": "",
                },
                pageindex={},
            )
            runtime.core_store.set_document_pending_raw(doc_id=doc_id, raw=raw)
            runtime.core_store.insert_ingestion_job(
                job_id=job_id,
                kb_id=kb_id,
                tenant_id=tenant_id,
                payload=job_payload,
                status="queued",
                idempotency_key=idempotency_key,
            )
            runtime.ingestion_queue.enqueue(
                Job(
                    job_id=job_id,
                    payload=job_payload,
                    idempotency_key=idempotency_key,
                )
            )
            payload_out: Dict[str, Any] = {
                "doc_id": doc_id,
                "kb_id": kb_id,
                "title": title,
                "file_type": file_type,
                "file_size_kb": file_size_kb,
                "status": "queued",
                "tags": [],
                "ingested_at": ingested_at,
                "extracted_text": "",
                "extraction_status": "pending",
                "extracted_char_count": 0,
                "index_warning": bg_notice,
                "pageindex": {},
            }
            runtime.documents[kb_id].append({**payload_out, "status": "queued", "job_id": job_id})
            _emit_usage(
                runtime,
                event_type="ingest.document",
                tenant_id=principal["tenant_id"],
                actor_id="api-user",
                metadata={"kb_id": kb_id, "doc_id": doc_id, "deferred_extraction": True},
            )
            _persist_runtime_state(runtime)
            return {**payload_out, "job_id": job_id, "ingestion_mode": "async", "extraction_deferred": True}

        ocr_provider = build_ocr_provider()
        text = extract_upload_text(file.filename, raw, content_type=file.content_type, ocr_provider=ocr_provider)
        extraction_status = "ok"
        extracted_char_count = len(text or "")
        if not text.strip():
            text = f"Uploaded file {file.filename} (text extraction unavailable)."
            extraction_status = "fallback_no_text"
            extracted_char_count = 0
        runtime.ingestion_events[kb_id].append(
            {
                "event_id": f"e-{uuid4().hex[:8]}",
                "kb_id": kb_id,
                "doc_id": doc_id,
                "event_type": "queued" if runtime.ingestion_queue else "indexing",
                "message": f"Queued {file.filename} ({extraction_status}, chars={extracted_char_count})"
                if runtime.ingestion_queue
                else f"Indexing {file.filename} ({extraction_status}, chars={extracted_char_count})",
                "created_at": _now_iso(),
            }
        )
        pageindex_artifact = _PAGEINDEX_ADAPTER.build_artifact(
            doc_id=doc_id,
            title=(file.filename or "uploaded").rsplit(".", 1)[0],
            text=text,
            source=f"kb:{kb_id};doc:{doc_id}",
        )
        payload = {
            "doc_id": doc_id,
            "kb_id": kb_id,
            "title": (file.filename or "uploaded").rsplit(".", 1)[0],
            "file_type": (file.filename or "txt").split(".")[-1],
            "file_size_kb": max(1, len(raw) // 1024),
            "status": "indexed",
            "tags": [],
            "ingested_at": _now_iso(),
            "extracted_text": text,
            "extraction_status": extraction_status,
            "extracted_char_count": extracted_char_count,
            "index_warning": (
                "No extractable text found in uploaded file. Retrieval quality will be low until OCR/text source is provided."
                if extraction_status == "fallback_no_text"
                else None
            ),
            "pageindex": pageindex_artifact,
        }
        job_id = f"job-{uuid4().hex[:12]}"
        if runtime.core_store:
            runtime.core_store.upsert_document(
                doc_id=doc_id,
                kb_id=kb_id,
                tenant_id=tenant_id,
                filename=str(file.filename or "uploaded"),
                content_type=file.content_type,
                status="queued" if runtime.ingestion_queue else "indexed",
                metadata={
                    "title": payload["title"],
                    "description": pageindex_artifact.get("doc_description", ""),
                    "summary": pageindex_artifact.get("doc_summary", ""),
                    "file_type": payload["file_type"],
                    "file_size_kb": payload["file_size_kb"],
                    "uploaded_at": payload["ingested_at"],
                },
                extraction={
                    "status": extraction_status,
                    "char_count": extracted_char_count,
                    "warning": payload["index_warning"],
                    # Persist full text so the API process can hydrate its in-memory index after async worker ingest.
                    "extracted_text": text,
                },
                pageindex=pageindex_artifact,
            )
            runtime.core_store.insert_ingestion_job(
                job_id=job_id,
                kb_id=kb_id,
                tenant_id=tenant_id,
                payload={
                    "doc_id": doc_id,
                    "kb_id": kb_id,
                    "tenant_id": tenant_id,
                    "title": payload["title"],
                    "filename": file.filename,
                    "content_type": file.content_type,
                    "documents": [text],
                    "source": f"kb:{kb_id};doc:{doc_id}",
                    "metadata": payload,
                },
                status="queued" if runtime.ingestion_queue else "indexed",
                idempotency_key=idempotency_key,
            )
        if _async_ingestion_enabled() and runtime.ingestion_queue:
            runtime.ingestion_queue.enqueue(
                Job(
                    job_id=job_id,
                    payload={
                        "documents": [text],
                        "source": f"kb:{kb_id};doc:{doc_id}",
                        "tenant_id": tenant_id,
                        "doc_id": doc_id,
                        "kb_id": kb_id,
                    },
                    idempotency_key=idempotency_key,
                )
            )
            runtime.documents[kb_id].append({**payload, "status": "queued", "job_id": job_id})
            _persist_runtime_state(runtime)
            return {**payload, "status": "queued", "job_id": job_id, "ingestion_mode": "async"}

        runtime.service.ingest(
            IngestRequest(
                documents=[text],
                source=f"kb:{kb_id};doc:{doc_id}",
                tenant_id=tenant_id,
            )
        )
        runtime.documents[kb_id].append(payload)
        metadata_store = getattr(runtime.service.kb, "metadata_store", None)
        if metadata_store:
            metadata_store.put_document(
                doc_id,
                {
                    "kb_id": kb_id,
                    "source": f"kb:{kb_id};doc:{doc_id}",
                    "title": payload["title"],
                    "file_type": payload["file_type"],
                    "tenant_id": runtime.kb_records[kb_id]["tenant_id"],
                    "metadata": {
                        "pageindex": pageindex_artifact,
                        "extraction_status": extraction_status,
                        "extracted_char_count": extracted_char_count,
                        "uploaded_at": payload["ingested_at"],
                    },
                },
            )
        runtime.ingestion_events[kb_id].append(
            {
                "event_id": f"e-{uuid4().hex[:8]}",
                "kb_id": kb_id,
                "doc_id": doc_id,
                "event_type": "completed",
                "message": f"Indexed {file.filename} ({extraction_status}, chars={extracted_char_count})",
                "created_at": _now_iso(),
            }
        )
        runtime.kb_records[kb_id]["doc_count"] = len(runtime.documents[kb_id])
        runtime.kb_records[kb_id]["status"] = "active"
        runtime.kb_records[kb_id]["updated_at"] = _now_iso()
        runtime.kb_records[kb_id]["last_activity"] = _now_iso()
        owner_uid = str(runtime.kb_records[kb_id].get("owner_id", "") or principal.get("user_id", "") or "").strip()
        if owner_uid:
            _emit_document_indexed_notification(
                runtime,
                kb_id=kb_id,
                doc_id=doc_id,
                doc_title=str(payload["title"]),
                owner_id=owner_uid,
                extraction_status=extraction_status,
            )
        _emit_usage(
            runtime,
            event_type="ingest.document",
            tenant_id=principal["tenant_id"],
            actor_id="api-user",
            metadata={"kb_id": kb_id, "doc_id": doc_id},
        )
        _persist_runtime_state(runtime)
        return {**payload, "ingestion_mode": "sync"}

    @app.post("/api/knowledgebases/{kb_id}/documents/bundle")
    async def upload_doc_bundle(
        kb_id: str,
        request: Request,
        files: List[UploadFile] = File(...),
    ) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        if kb_id not in runtime.kb_records:
            raise HTTPException(status_code=404, detail="Knowledgebase not found")
        principal = _authorize(
            request,
            tenant_id=runtime.kb_records[kb_id]["tenant_id"],
            require_write=True,
        )
        _apply_rate_limit(runtime, request, bucket="kb.write")
        if not files:
            raise HTTPException(status_code=400, detail="At least one file is required")
        uploaded: List[Dict[str, Any]] = []
        for file in files[:50]:
            try:
                uploaded.append(await upload_doc(kb_id=kb_id, request=request, file=file))
            except HTTPException as exc:
                uploaded.append(
                    {
                        "filename": file.filename,
                        "status": "failed",
                        "error": exc.detail,
                    }
                )
        queued = sum(1 for item in uploaded if str(item.get("status", "")).strip() == "queued")
        indexed = sum(1 for item in uploaded if str(item.get("status", "")).strip() == "indexed")
        failed = sum(1 for item in uploaded if str(item.get("status", "")).strip() == "failed")
        _emit_usage(
            runtime,
            event_type="ingest.bundle",
            tenant_id=principal["tenant_id"],
            actor_id=principal.get("user_id", "api-user"),
            metadata={"kb_id": kb_id, "total_files": len(uploaded), "queued": queued, "indexed": indexed, "failed": failed},
        )
        return {
            "kb_id": kb_id,
            "total_files": len(uploaded),
            "queued": queued,
            "indexed": indexed,
            "failed": failed,
            "items": uploaded,
        }

    def _chat_visible_to(principal: Dict[str, str], chat: Dict[str, Any]) -> bool:
        return chat.get("tenant_id") == principal["tenant_id"] and chat.get("user_id") == principal.get("user_id")

    def _chat_payload(runtime: WebApiState, chat: Dict[str, Any]) -> Dict[str, Any]:
        kb_id = str(chat.get("kb_id", "") or "")
        doc_title_map = _doc_title_map(runtime, kb_ids=[kb_id] if kb_id else [])
        return {
            **chat,
            "kb_name": runtime.kb_records.get(kb_id, {}).get("name") if kb_id else None,
            "doc_titles": [doc_title_map.get(str(doc_id), str(doc_id)) for doc_id in chat.get("doc_ids", []) or []],
            "message_count": len(runtime.chat_messages.get(chat["chat_id"], [])),
        }

    @app.get("/api/chats")
    def list_chats(request: Request, kb_id: Optional[str] = None) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="query.read")
        rooms = []
        for chat in runtime.chat_rooms.values():
            if not _chat_visible_to(principal, chat):
                continue
            if kb_id and chat.get("kb_id") != kb_id:
                continue
            rooms.append(_chat_payload(runtime, chat))
        rooms.sort(key=lambda item: item.get("updated_at", ""), reverse=True)
        return rooms

    @app.post("/api/chats")
    def create_chat(body: ChatCreateBody, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="query.write")
        chat_id = f"chat-{uuid4().hex[:10]}"
        kb_id = body.kb_id
        if not kb_id:
            raise HTTPException(status_code=400, detail="Chat must be created for a specific knowledgebase")
        kb = _get_queryable_kb(runtime, principal, kb_id)
        doc_scope = "specific" if body.doc_scope == "specific" else "all"
        doc_ids = [item.strip() for item in (body.doc_ids or []) if item and item.strip()]
        if doc_scope == "specific":
            if not kb_id:
                raise HTTPException(status_code=400, detail="Specific doc scope requires a knowledgebase")
            kb_docs = {str(item.get("doc_id")) for item in runtime.documents.get(kb_id, [])}
            if not doc_ids:
                raise HTTPException(status_code=400, detail="Select at least one document for specific scope")
            if any(doc_id not in kb_docs for doc_id in doc_ids):
                raise HTTPException(status_code=400, detail="One or more selected documents do not belong to the target KB")
        chat = {
            "chat_id": chat_id,
            "tenant_id": principal["tenant_id"],
            "owner_tenant_id": kb.get("tenant_id", principal["tenant_id"]),
            "user_id": principal.get("user_id", ""),
            "kb_id": kb_id,
            "doc_scope": doc_scope,
            "doc_ids": doc_ids,
            "title": body.title or ("New chat" if not kb_id else f"Chat for {runtime.kb_records[kb_id]['name']}"),
            "created_at": _now_iso(),
            "updated_at": _now_iso(),
        }
        runtime.chat_rooms[chat_id] = chat
        runtime.chat_messages[chat_id] = []
        _emit_usage(
            runtime,
            event_type="chat.create",
            tenant_id=principal["tenant_id"],
            actor_id=principal.get("user_id", "api-user"),
            metadata={"chat_id": chat_id, "kb_id": kb_id},
        )
        _persist_runtime_state(runtime)
        return _chat_payload(runtime, chat)

    @app.get("/api/chats/{chat_id}")
    def get_chat(chat_id: str, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="query.read")
        chat = runtime.chat_rooms.get(chat_id)
        if not chat or not _chat_visible_to(principal, chat):
            raise HTTPException(status_code=404, detail="Chat not found")
        return _chat_payload(runtime, chat)

    @app.patch("/api/chats/{chat_id}")
    def update_chat(chat_id: str, body: ChatUpdateBody, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="query.write")
        chat = runtime.chat_rooms.get(chat_id)
        if not chat or not _chat_visible_to(principal, chat):
            raise HTTPException(status_code=404, detail="Chat not found")
        chat["title"] = body.title.strip() or chat["title"]
        chat["updated_at"] = _now_iso()
        _persist_runtime_state(runtime)
        return {**chat, "message_count": len(runtime.chat_messages.get(chat_id, []))}

    @app.delete("/api/chats/{chat_id}")
    def delete_chat(chat_id: str, request: Request) -> Dict[str, str]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="query.write")
        chat = runtime.chat_rooms.get(chat_id)
        if not chat or not _chat_visible_to(principal, chat):
            raise HTTPException(status_code=404, detail="Chat not found")
        runtime.chat_rooms.pop(chat_id, None)
        runtime.chat_messages.pop(chat_id, None)
        _persist_runtime_state(runtime)
        return {"status": "ok"}

    @app.get("/api/chats/{chat_id}/messages")
    def get_chat_messages(chat_id: str, request: Request) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="query.read")
        chat = runtime.chat_rooms.get(chat_id)
        if not chat or not _chat_visible_to(principal, chat):
            raise HTTPException(status_code=404, detail="Chat not found")
        return runtime.chat_messages.get(chat_id, [])

    @app.get("/api/chats/{chat_id}/memory")
    def get_chat_memory(chat_id: str, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="query.read")
        chat = runtime.chat_rooms.get(chat_id)
        if not chat or not _chat_visible_to(principal, chat):
            raise HTTPException(status_code=404, detail="Chat not found")
        mem = _MEMORY_MANAGER.load_per_chat_memory(chat_id=chat_id)
        return {
            "chat_id": chat_id,
            "token_estimate": mem.token_estimate,
            "last_followup_text": mem.last_followup_text,
            "memory_chunk_text": mem.chunk_text,
            "version": mem.version,
        }

    @app.get("/api/users/{user_id}/cross-chat-memory")
    def get_user_cross_chat_memory(user_id: str, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="query.read")
        if str(principal.get("user_id", "")) != str(user_id):
            raise HTTPException(status_code=403, detail="Cross-chat memory is private to the user")
        mem = _MEMORY_MANAGER.load_cross_chat_memory(user_id=user_id)
        return {
            "user_id": user_id,
            "source_chat_count": mem.source_chat_count,
            "stale_after": mem.stale_after,
            "cross_chat_chunk_text": mem.chunk_text,
            "version": mem.version,
        }

    @app.get("/api/categories")
    def list_categories(request: Request) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="kb.read")
        seed_builtin_registry(runtime.category_registry)
        return list_categories_public(runtime.category_registry)

    @app.get("/api/categories/trending")
    def list_trending_categories(
        request: Request,
        limit: int = Query(8, ge=1, le=24),
    ) -> List[Dict[str, Any]]:
        """
        Return platform categories ranked by *real* trending signal.

        Ranking is derived from the same `feed_trending_snapshot` that powers the
        "Trending today" KB badges and the Home feed boosts: for each KB the
        snapshot exposes a normalized trend boost in [0, 1]; we sum those boosts
        across visible KBs grouped by category slug. Categories with no trending
        KBs (boost 0) are excluded so the right rail never advertises a category
        that has nothing actually trending.

        Visibility honors the same `_kb_visible_to(...)` filter the feeds use, so
        an unauthenticated viewer never sees private/draft desks influencing the
        rank, and authors see their own drafts contribute consistently with the
        rest of the platform.

        Falls back gracefully: when the snapshot is empty (e.g. cold start with
        no KBs yet) we return the registry order from `list_categories_public`
        truncated to `limit`, so the rail keeps something sensible to show.
        """
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="kb.read")
        seed_builtin_registry(runtime.category_registry)

        runtime.feed_trending_snapshot = ensure_trend_snapshot(
            runtime.feed_trending_snapshot,
            runtime.kb_records,
            runtime.user_likes,
            runtime.user_saved,
        )
        snap = runtime.feed_trending_snapshot or {}
        registry = runtime.category_registry or {}
        # Only KBs that crossed the daily trend threshold (top ~15% as defined
        # by `compute_platform_trend_snapshot`) feed the rail — that's the same
        # set that earns the "Trending today" badge in feeds, so the rail and
        # the badge are guaranteed to agree.
        trending_ids = {str(x) for x in (snap.get("trending_ids") or [])}

        slug_score: Dict[str, float] = {}
        for kid in trending_ids:
            kb = runtime.kb_records.get(kid)
            if not kb:
                continue
            if not _kb_visible_to(runtime, principal, kb):
                continue
            _, boost = trend_rank_and_boost(kid, snap)
            if boost <= 0:
                continue
            slugs: List[str] = []
            dom = str(kb.get("domain", "") or "").strip()
            if dom:
                slugs.append(slugify_category(dom))
            for tag in kb.get("tags") or []:
                s = slugify_category(str(tag))
                if s and s != "general":
                    slugs.append(s)
            for s in {s for s in slugs if s}:
                if s not in registry:
                    continue
                slug_score[s] = round(slug_score.get(s, 0.0) + float(boost), 6)

        ordered = sorted(
            slug_score.items(),
            key=lambda kv: (-kv[1], registry.get(kv[0], kv[0]).casefold()),
        )
        rows: List[Dict[str, Any]] = [
            {
                "slug": slug,
                "label": registry.get(slug, slug),
                "score": score,
            }
            for slug, score in ordered[: max(1, min(int(limit), 24))]
        ]
        if rows:
            return rows
        # Cold-start fallback: surface the registry order so the UI never blanks.
        return [
            {"slug": str(c["slug"]), "label": str(c["label"]), "score": 0.0}
            for c in list_categories_public(runtime.category_registry)[: max(1, min(int(limit), 24))]
        ]

    @app.get("/api/feed/knowledgebases")
    def feed_knowledgebases(
        request: Request,
        limit: int = 20,
        category: Optional[str] = Query(None, description="Category slug (from GET /api/categories); omit for all"),
    ) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="kb.read")
        interests = _extract_interests_from_usage(
            runtime.usage_events,
            user_id=str(principal.get("user_id", "")),
            tenant_id=principal["tenant_id"],
        )
        cat_slug = (category or "").strip().casefold()
        if cat_slug in {"", "all"}:
            cat_slug = ""
        runtime.feed_trending_snapshot = ensure_trend_snapshot(
            runtime.feed_trending_snapshot,
            runtime.kb_records,
            runtime.user_likes,
            runtime.user_saved,
        )
        snap = runtime.feed_trending_snapshot
        trending_ids = set(str(x) for x in (snap.get("trending_ids") or []))
        uid = str(principal.get("user_id", "")).strip()
        user_row = runtime.users.get(uid) or {}
        affinity_slugs = compute_reader_category_affinity(
            user=user_row,
            category_registry=runtime.category_registry,
            liked_kb_ids=_user_liked_kb_ids(runtime, uid),
            saved_kb_ids=_user_saved_kb_ids(runtime, uid),
            kb_records=runtime.kb_records,
        )
        rows = []
        for kb in runtime.kb_records.values():
            if not _kb_visible_to(runtime, principal, kb):
                continue
            if cat_slug and not kb_matches_category_slug(
                list(kb.get("tags") or []),
                str(kb.get("domain") or "") or None,
                cat_slug,
            ):
                continue
            kid = str(kb.get("kb_id", "")).strip()
            aff = kb_affinity_match(kb, affinity_slugs)
            _, tboost = trend_rank_and_boost(kid, snap)
            trust = float(kb.get("trust_score", 50) or 50)
            disc = _kb_discoverability_score(kb)
            sub = _kb_subscription_score(runtime, uid, kb) if uid else 0.0
            is_trend = kid in trending_ids
            if cat_slug:
                score = personalization_score_category_feed(
                    trust_score=trust,
                    affinity_match=aff,
                    trend_boost=tboost,
                    discoverability=disc,
                )
                sk = sort_key_all(score, trust, aff, kid)
            else:
                score = personalization_score_all_feed(
                    trust_score=trust,
                    affinity_match=aff,
                    trend_boost=tboost,
                    subscribed_boost=sub,
                    self_penalty=0.0,
                    discoverability=disc,
                )
                sk = sort_key_all(score, trust, aff, kid)
            row = {
                **_annotate_kb_for_reader(
                    runtime,
                    principal,
                    kb,
                    interests=interests,
                    affinity_match=aff,
                    is_platform_trending=is_trend,
                ),
                "personalization_score": score,
                "is_platform_trending": is_trend,
                "_sort": sk,
            }
            rows.append(row)
        rows.sort(key=lambda item: item.get("_sort") or (0.0, 0.0, 0.0, ""))
        for r in rows:
            r.pop("_sort", None)
        return rows[: max(1, min(limit, 100))]

    @app.get("/api/feed/threads")
    def feed_threads(
        request: Request,
        limit: int = 20,
        category: Optional[str] = Query(None, description="Category slug; omit for all"),
        view: str = Query(
            "explore",
            description="explore = not yet participated; social = participated; author = linked to your KBs/chats; my_ideas = your thread posts",
        ),
    ) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="community.read")
        cat_slug = (category or "").strip().casefold()
        if cat_slug in {"", "all"}:
            cat_slug = ""
        v = (view or "explore").strip().casefold()
        if v not in {"explore", "social", "author", "my_ideas"}:
            raise HTTPException(status_code=400, detail="Invalid view; use explore, social, author, or my_ideas")
        rows = _list_threads_for(principal, runtime)
        filtered: List[Dict[str, Any]] = []
        for r in rows:
            tid = str(r.get("thread_id", ""))
            meta = runtime.thread_meta.get(tid, {})
            participates = bool(r.get("user_participates"))
            is_author_work = bool(r.get("linked_author_work"))
            src = str(meta.get("discussion_source", "community") or "community")
            if v == "explore" and participates:
                continue
            if v == "social" and not participates:
                continue
            if v == "author" and not is_author_work:
                continue
            if v == "my_ideas" and (src != "idea_post" or str(meta.get("created_by", "")).strip() != str(principal.get("user_id", "")).strip()):
                continue
            filtered.append(r)
        if cat_slug:
            filtered = [r for r in filtered if thread_matches_category_slug(list(r.get("tags") or []), cat_slug)]
        filtered.sort(
            key=lambda item: (
                int(item.get("message_count", 0)),
                int(item.get("validation_count", 0)) - int(item.get("rejection_count", 0)),
                str(item.get("updated_at", "")),
            ),
            reverse=True,
        )
        return filtered[: max(1, min(limit, 100))]

    def _run_query_ask_pipeline(
        runtime: WebApiState,
        body: AskBody,
        principal: Dict[str, str],
    ) -> Dict[str, Any]:
        chat = None
        if body.chat_id:
            chat = runtime.chat_rooms.get(body.chat_id)
            if not chat or not _chat_visible_to(principal, chat):
                raise HTTPException(status_code=404, detail="Chat not found")
        text = body.query
        user_for_prefs = runtime.users.get(str(principal.get("user_id", "")).strip()) or {}
        options = merge_reader_rag_options(body.options or {}, user_for_prefs)
        assistant_mode = str(options.get("assistant_mode", "core-rag")).strip() or "core-rag"
        _emit_core_query_progress(
            assistant_mode=assistant_mode,
            stage="starting",
            message="Starting your request",
        )
        if options.get("opposing_views"):
            text += " opposing views"
        if options.get("step_by_step"):
            text += " step by step"
        tone = options.get("tone")
        if tone == "beginner":
            text += " beginner"
        elif tone == "expert":
            text += " expert level"
        for author in options.get("scope_author_ids", []) or []:
            text += f" [author: {author}]"
        if options.get("time_range"):
            text += f" {options.get('time_range')}"
        scoped_kbs = list(options.get("scope_kb_ids", []) or [])
        scoped_docs = list(options.get("scope_doc_ids", []) or [])
        if chat and chat.get("doc_scope") == "specific":
            scoped_docs = [str(item) for item in chat.get("doc_ids", []) if str(item).strip()]
        if chat and chat.get("kb_id"):
            scoped_kbs = [str(chat["kb_id"])]
        recent_turns = _recent_turn_payload(
            runtime,
            chat_id=str(chat.get("chat_id")) if chat else None,
            max_turns=4,
        )
        scoped_kbs = _resolve_queryable_scope_kbs(
            runtime,
            principal,
            body.query,
            requested_kb_ids=scoped_kbs,
        )
        if runtime.core_store and scoped_kbs:
            _merge_postgres_documents_into_runtime(runtime, scoped_kbs)
            _ensure_scoped_documents_ingested_into_kb(runtime, scoped_kbs)

        ref_thread_id = str(chat.get("chat_id")) if chat else ""
        ref_messages_list = list(runtime.chat_messages.get(ref_thread_id, []) if ref_thread_id else [])
        last_turn_user, last_turn_assistant = last_turn_pair_from_messages(ref_messages_list)
        _ref: Any = None
        refinement_meta: Dict[str, Any] = {
            "used_llm": False,
            "model": "xpert-core",
            "skipped_reason": "pending",
            "refined_query": (body.query or "").strip(),
        }
        if assistant_mode == "core-rag":
            _ref = refine_query_for_retrieval(
                current_user_message=body.query or "",
                last_user_message=last_turn_user,
                last_assistant_message=last_turn_assistant,
            )
            _rq = _ref.refined_query.strip() or (body.query or "").strip()
            _bq = body.query or ""
            if _bq and text.startswith(_bq):
                text = _rq + text[len(_bq) :]
            refinement_meta = {
                "used_llm": _ref.used_llm,
                "model": _ref.model,
                "skipped_reason": _ref.skipped_reason,
                "refined_query": _rq,
                "api_usage": _ref.api_usage,
            }
            _emit_core_query_progress(
                assistant_mode=assistant_mode,
                stage="understanding",
                message="Understanding your query",
            )
        else:
            refinement_meta["skipped_reason"] = "assistant_mode_not_core_rag"
            refinement_meta["refined_query"] = (body.query or "").strip()

        pageindex_selected_docs: List[str] = []
        pageindex_selected_sections: List[Dict[str, Any]] = []
        pageindex_ranked_docs: List[Dict[str, Any]] = []
        pageindex_reason = "mode_off_or_not_core_rag"
        if assistant_mode == "core-rag" and _pageindex_retrieval_enabled() and scoped_kbs:
            _emit_core_query_progress(
                assistant_mode=assistant_mode,
                stage="matching_documents",
                message="Matching documents to your question",
            )
            pageindex_reason = "enabled"
            if not scoped_docs:
                pageindex_ranked_docs = _pageindex_stage1_rank_docs(
                    runtime,
                    kb_ids=scoped_kbs,
                    query_text=text,
                    limit=3,
                )
                pageindex_selected_docs = [
                    str(item.get("doc_id", "")).strip()
                    for item in pageindex_ranked_docs
                    if str(item.get("doc_id", "")).strip()
                ]
                if pageindex_selected_docs:
                    scoped_docs = pageindex_selected_docs
                    pageindex_reason = "stage1_selected_docs"
                else:
                    pageindex_reason = "stage1_no_overlap"
            else:
                pageindex_selected_docs = [str(item) for item in scoped_docs if str(item).strip()]
                pageindex_reason = "using_existing_doc_scope"
            if pageindex_selected_docs:
                pageindex_selected_sections = _pageindex_stage2_select_sections(
                    runtime,
                    kb_ids=scoped_kbs,
                    doc_ids=pageindex_selected_docs,
                    query_text=text,
                    per_doc_limit=2,
                )
                text = _inject_pageindex_hints(text, pageindex_selected_sections)
                if not pageindex_selected_sections:
                    pageindex_reason = "stage2_no_section_overlap"
                else:
                    pageindex_reason = "stage2_selected_sections"
                _emit_core_query_progress(
                    assistant_mode=assistant_mode,
                    stage="sections",
                    message="Scoring relevant sections",
                )
        if not scoped_docs and chat and chat.get("doc_scope") == "all" and scoped_kbs:
            scoped_docs = _auto_scope_docs(runtime, kb_ids=scoped_kbs, query_text=text)
        allowed_doc_ids = {
            str(doc.get("doc_id", ""))
            for kb_id in scoped_kbs
            for doc in runtime.documents.get(kb_id, [])
        }
        scoped_docs = [doc_id for doc_id in scoped_docs if doc_id in allowed_doc_ids]
        candidate_docs: List[Dict[str, Any]] = []
        for kb_id in scoped_kbs:
            for doc in runtime.documents.get(kb_id, []):
                candidate_docs.append(
                    {
                        "doc_id": str(doc.get("doc_id", "")),
                        "kb_id": kb_id,
                        "title": str(doc.get("title", "")),
                        "filename": str(doc.get("title", "")),
                        "description": str((doc.get("pageindex") or {}).get("doc_description", "")),
                        "summary": str((doc.get("pageindex") or {}).get("doc_summary", "")),
                        "metadata": {
                            "description": str((doc.get("pageindex") or {}).get("doc_description", "")),
                            "summary": str((doc.get("pageindex") or {}).get("doc_summary", "")),
                        },
                        "pageindex": dict(doc.get("pageindex") or {}),
                    }
                )
        # Per-chat rolling memory: always load for synthesis when we have a chat (not gated on agentic flag).
        per_chat_memory = (
            _MEMORY_MANAGER.load_per_chat_memory(chat_id=str(chat.get("chat_id")))
            if chat
            else None
        )
        cross_chat_memory = None
        cross_chat_triggered = False
        cross_chat_trigger_reason = "not_requested"
        if chat and _memory_agentic_core_enabled():
            ref_hit, ref_reason = detect_cross_chat_reference(body.query)
            if ref_hit:
                cross_chat_triggered = True
                cross_chat_trigger_reason = ref_reason
            else:
                llm_hit, llm_reason = classify_cross_chat_with_llm(body.query)
                if llm_hit:
                    cross_chat_triggered = True
                    cross_chat_trigger_reason = llm_reason
            if cross_chat_triggered:
                user_id_for_cross_chat = str(principal.get("user_id", "") or "")
                if user_id_for_cross_chat:
                    user_chats = [
                        c for c in runtime.chat_rooms.values() if str(c.get("user_id", "")) == user_id_for_cross_chat
                    ]
                    chat_summaries: List[Dict[str, Any]] = []
                    for c in user_chats:
                        cid = str(c.get("chat_id", ""))
                        msgs = runtime.chat_messages.get(cid, [])
                        last_assistant = next((m for m in reversed(msgs) if str(m.get("role", "")) == "assistant"), None)
                        chat_summaries.append(
                            {
                                "chat_id": cid,
                                "title": str(c.get("title", "")),
                                "kb_id": str(c.get("kb_id", "")),
                                "summary": str((last_assistant or {}).get("content", ""))[:1200],
                            }
                        )
                    cross_chat_memory = _MEMORY_MANAGER.rebuild_cross_chat_memory(
                        tenant_id=str(principal["tenant_id"]),
                        user_id=user_id_for_cross_chat,
                        chat_summaries=chat_summaries,
                        reason=cross_chat_trigger_reason,
                    )
                else:
                    cross_chat_triggered = False
                    cross_chat_trigger_reason = "missing_user_id"

        routed_query = None
        if _query_router_special_flows_enabled():
            _emit_core_query_progress(
                assistant_mode=assistant_mode,
                stage="routing",
                message="Choosing the best workflow",
            )
            # Use refined retrieval surface (same as PageIndex/vector) so intents align with expanded follow-ups.
            routed_query = _QUERY_ROUTER.route(
                query_text=text,
                intent_query_text=body.query or text,
                docs=candidate_docs,
                explicit_doc_ids=scoped_docs,
                recent_messages=runtime.chat_messages.get(str(chat.get("chat_id", "")), []) if chat else None,
            )
        if routed_query and routed_query.route in {"docs_metadata_listing"}:
            _emit_core_query_progress(
                assistant_mode=assistant_mode,
                stage="listing_documents",
                message="Listing documents",
            )
            docs_payload = list(routed_query.payload.get("documents", []) or [])
            if docs_payload:
                lines = [
                    f"- {str(d.get('title') or d.get('doc_id') or 'Document')} (`{d.get('doc_id', '')}`)"
                    for d in docs_payload
                    if str(d.get("doc_id", "")).strip() or str(d.get("title", "")).strip()
                ]
                answer_text = (
                    "Here are the documents in this knowledge base:\n" + "\n".join(lines)
                    if lines
                    else "No documents are registered for this knowledge base yet."
                )
                conf = 0.88 if lines else 0.35
                conf_lvl = "high" if lines else "low"
            else:
                answer_text = "No documents are indexed for this knowledge base yet. Upload files from the knowledge base manage page."
                conf = 0.35
                conf_lvl = "low"
            response_payload = {
                "query_id": f"q-{uuid4().hex[:10]}",
                "action": "answer",
                "answer": answer_text,
                "confidence": conf,
                "confidence_level": conf_lvl,
                "citations": [],
                "evidence_bundle": {"evidence": [], "contradictions": [], "metadata": {"total_sources": 0, "kb_ids": scoped_kbs}},
                "related_thread_ids": [],
                "human_in_loop": [],
                "validation_summary": {"total_validators": 0, "accepted": 0, "rejected": 0, "pending": 0},
                "metadata": {
                    "model": "xpert-core-router",
                    "kb_ids": scoped_kbs,
                    "doc_ids": scoped_docs,
                    "query_router_route": routed_query.route,
                    "documents": docs_payload,
                    "generated_at": _now_iso(),
                },
            }
            if chat:
                messages = runtime.chat_messages.setdefault(chat["chat_id"], [])
                messages.append(
                    {
                        "message_id": f"m-{uuid4().hex[:8]}",
                        "chat_id": chat["chat_id"],
                        "role": "user",
                        "content": body.query,
                        "created_at": _now_iso(),
                    }
                )
                messages.append(
                    {
                        "message_id": f"m-{uuid4().hex[:8]}",
                        "chat_id": chat["chat_id"],
                        "role": "assistant",
                        "content": response_payload["answer"],
                        "query_response": response_payload,
                        "related_thread_ids": response_payload.get("related_thread_ids", []),
                        "created_at": _now_iso(),
                    }
                )
                if chat.get("title", "New chat") == "New chat":
                    chat["title"] = body.query[:60]
                chat["updated_at"] = _now_iso()
                _update_chat_memory_summary(
                    runtime,
                    principal=principal,
                    session_id=body.session_id or str(chat.get("chat_id")),
                    query=body.query,
                    answer=response_payload["answer"],
                )
                _persist_runtime_state(runtime)
            return response_payload
        if routed_query and routed_query.route in {"full_doc_summarize", "full_doc_rewrite", "doc_compare"}:
            for doc_id in list(routed_query.payload.get("selected_doc_ids", []) or []):
                if doc_id in allowed_doc_ids and doc_id not in scoped_docs:
                    scoped_docs.append(doc_id)
            if routed_query.route in {"full_doc_summarize", "full_doc_rewrite"}:
                selected_ids = set(routed_query.payload.get("selected_doc_ids", []) or [])
                full_doc_contexts: List[str] = []
                for kb_id in scoped_kbs:
                    for doc in runtime.documents.get(kb_id, []):
                        doc_id = str(doc.get("doc_id", ""))
                        if doc_id not in selected_ids:
                            continue
                        title = str(doc.get("title", doc_id))
                        text_blob = str(doc.get("extracted_text", "") or "")
                        if text_blob.strip():
                            full_doc_contexts.append(f"[full-doc:{doc_id}:{title}]\n{text_blob[:50000]}")
                if full_doc_contexts:
                    text += "\n\n" + "\n\n".join(full_doc_contexts[:2])
                text += f"\n\n[query-router:{routed_query.route}] {str(routed_query.payload.get('instructions', '')).strip()}"
        if routed_query and routed_query.route in {"default_rag", "memory_plus_retrieve"}:
            pay = routed_query.payload
            for doc_id in list(pay.get("selected_doc_ids", []) or []):
                did = str(doc_id).strip()
                if did and did in allowed_doc_ids and did not in scoped_docs:
                    scoped_docs.append(did)
        if routed_query and routed_query.route in {"default_rag", "memory_plus_retrieve", "doc_compare"}:
            rsecs = list(routed_query.payload.get("selected_sections", []) or [])
            if rsecs:
                enriched = _enrich_pageindex_sections_with_spans(runtime, scoped_kbs, rsecs)
                pageindex_selected_sections = _merge_pageindex_section_lists(
                    pageindex_selected_sections,
                    enriched,
                )
        if _memory_agentic_core_enabled() and routed_query and routed_query.route == "memory_only_rethink":
            _emit_core_query_progress(
                assistant_mode=assistant_mode,
                stage="memory",
                message="Reviewing this chat",
            )
            mem_block = build_memory_prompt_block(
                per_chat_recap=(per_chat_memory.chunk_text if per_chat_memory else ""),
                cross_chat_recap=(cross_chat_memory.chunk_text if cross_chat_memory else ""),
                include_cross_chat=bool(cross_chat_triggered and cross_chat_memory),
            )
            response_payload = {
                "query_id": f"q-{uuid4().hex[:10]}",
                "action": "answer",
                "answer": (
                    "I've walked back through what we've covered in this chat. "
                    "If you want this pinned to specific language in your documents, point me at the doc or run a normal KB question and I'll pull citations."
                ),
                "confidence": 0.74,
                "confidence_level": "medium",
                "citations": [],
                "evidence_bundle": {"evidence": [], "contradictions": [], "metadata": {"total_sources": 0, "kb_ids": scoped_kbs}},
                "related_thread_ids": [],
                "human_in_loop": [],
                "validation_summary": {"total_validators": 0, "accepted": 0, "rejected": 0, "pending": 0},
                "metadata": {
                    "model": "xpert-memory-core",
                    "kb_ids": scoped_kbs,
                    "doc_ids": scoped_docs,
                    "memory_route": "memory_only_rethink",
                    "per_chat_memory_used": bool(per_chat_memory and per_chat_memory.chunk_text),
                    "cross_chat_memory_used": bool(
                        cross_chat_triggered and cross_chat_memory and cross_chat_memory.chunk_text
                    ),
                    "cross_chat_trigger_reason": cross_chat_trigger_reason,
                    "retriever_called": False,
                    "memory_prompt": mem_block[:3000],
                    "generated_at": _now_iso(),
                },
            }
            if chat:
                messages = runtime.chat_messages.setdefault(chat["chat_id"], [])
                messages.append({"message_id": f"m-{uuid4().hex[:8]}", "chat_id": chat["chat_id"], "role": "user", "content": body.query, "created_at": _now_iso()})
                messages.append({"message_id": f"m-{uuid4().hex[:8]}", "chat_id": chat["chat_id"], "role": "assistant", "content": response_payload["answer"], "query_response": response_payload, "related_thread_ids": [], "created_at": _now_iso()})
                chat["updated_at"] = _now_iso()
                _persist_runtime_state(runtime)
                _MEMORY_MANAGER.append_successful_turn(
                    chat_id=str(chat["chat_id"]),
                    tenant_id=str(principal["tenant_id"]),
                    user_id=str(principal.get("user_id", "")),
                    turn=TurnPair(user_query=body.query, assistant_answer=response_payload["answer"]),
                )
            return response_payload
        usage_meter: Optional[RequestUsageMeter] = None
        if assistant_mode == "core-rag" and _ref is not None:
            usage_meter = RequestUsageMeter()
            if _ref.api_usage:
                usage_meter.add_responses_usage_dict(
                    component="query_refinement",
                    model=_ref.model,
                    usage=_ref.api_usage,
                )
            elif _ref.used_llm:
                usage_meter.add_estimated_chat_tokens(
                    component="query_refinement_estimated",
                    model=_ref.model,
                    input_tokens=min(3600, 900 + approx_tokens_from_text(body.query or "")),
                    output_tokens=380,
                )
        for kb_id in scoped_kbs:
            if f"[kb: {kb_id}]" not in text:
                text += f" [kb: {kb_id}]"
        for doc_id in scoped_docs:
            if f"[doc: {doc_id}]" not in text:
                text += f" [doc: {doc_id}]"
        # Per-chat and cross-chat memory are injected at final inference only (_build_chat_context_block),
        # not into the retrieval query string (keeps embeddings/PageIndex aligned with this KB turn).

        resolved_session_id = body.session_id or (str(chat.get("chat_id")) if chat else None)
        owner_tenant_ids = list(
            dict.fromkeys(
                str(runtime.kb_records.get(kb_id, {}).get("tenant_id", principal["tenant_id"])) for kb_id in scoped_kbs
            )
        )
        embed_model = (os.getenv("EXPERTEASE_OPENAI_EMBED_MODEL") or "text-embedding-3-small").strip() or "text-embedding-3-small"
        if usage_meter is not None:
            usage_meter.add_embedding_text_estimate(
                component="retrieval_embedding",
                embed_model=embed_model,
                query_text=text,
            )
        query_request = QueryRequest(
            text=text,
            user_id=body.user_id or principal.get("user_id") or "u-001",
            session_id=resolved_session_id,
            tenant_id=None,
            metadata={
                "recent_turns": recent_turns,
                "query_refinement": refinement_meta,
                "query_router_route": str(routed_query.route) if routed_query else None,
                "pageindex": {
                    "mode": _pageindex_mode(),
                    "selected_docs": pageindex_selected_docs,
                    "selected_sections": pageindex_selected_sections,
                },
            },
        )
        query_id = f"q-{uuid4().hex[:10]}"
        readiness = _billing_query_readiness(
            runtime,
            principal=principal,
            chat_id=(str(chat.get("chat_id")) if chat else None),
            scoped_kbs=scoped_kbs,
            query_text=text,
        )
        if readiness.get("enforced") and not readiness.get("can_send", True):
            raise HTTPException(status_code=402, detail=str(readiness.get("message") or "Insufficient credits for this request."))
        _emit_core_query_progress(
            assistant_mode=assistant_mode,
            stage="planning",
            message="Planning retrieval",
        )
        plan = runtime.service.plan(query_request).plan
        _emit_core_query_progress(
            assistant_mode=assistant_mode,
            stage="retrieving",
            message="Retrieving context from your knowledge bases",
        )
        runtime.query_cache_keys[query_id] = plan.cache_key
        runtime.query_contexts[query_id] = {
            "actor_id": query_request.user_id or principal.get("user_id") or "u-001",
            "consumer_tenant_id": principal["tenant_id"],
            "owner_tenant_ids": owner_tenant_ids,
            "kb_ids": scoped_kbs,
            "doc_ids": scoped_docs,
            "pageindex": {
                "mode": _pageindex_mode(),
                "selected_docs": pageindex_selected_docs,
                "selected_sections": pageindex_selected_sections,
            },
            "created_at": _now_iso(),
        }
        bundle = runtime.service.retrieve(query_request).bundle
        answer = runtime.service.answer_from_plan_bundle(
            request=query_request,
            plan=plan,
            bundle=bundle,
        ).response
        _emit_core_query_progress(
            assistant_mode=assistant_mode,
            stage="analyzing",
            message="Checking evidence and citations",
        )
        runtime.audit_log.append(
            {
                "log_id": f"al-{uuid4().hex[:8]}",
                "action": "query.answer",
                "actor_id": query_request.user_id or "u-001",
                "actor_name": (
                    runtime.users.get(query_request.user_id or "", {}).get("name")
                    or runtime.users.get(principal.get("user_id", ""), {}).get("name")
                    or "User"
                ),
                "target_type": "query",
                "target_id": query_id,
                "details": f"Asked: {body.query[:80]}",
                "ip_address": "127.0.0.1",
                "created_at": _now_iso(),
            }
        )
        _emit_usage(
            runtime,
            event_type="query.ask",
            tenant_id=owner_tenant_ids[0] if owner_tenant_ids else principal["tenant_id"],
            actor_id=query_request.user_id or principal.get("user_id") or "u-001",
            metadata={
                "query_id": query_id,
                "chars": len(text),
                "kb_ids": scoped_kbs,
                "doc_ids": scoped_docs,
                "consumer_tenant_id": principal["tenant_id"],
            },
        )
        for owner_tenant_id in owner_tenant_ids[1:]:
            _emit_usage(
                runtime,
                event_type="query.ask",
                tenant_id=owner_tenant_id,
                actor_id=query_request.user_id or principal.get("user_id") or "u-001",
                metadata={
                    "query_id": query_id,
                    "chars": len(text),
                    "kb_ids": scoped_kbs,
                    "doc_ids": scoped_docs,
                    "consumer_tenant_id": principal["tenant_id"],
                },
            )
        confidence = float(answer.get("confidence", 0.0))
        level = "high" if confidence >= 0.75 else ("medium" if confidence >= 0.45 else "low")
        doc_titles = _doc_title_map(runtime, kb_ids=scoped_kbs)
        sources = answer.get("citations", [])
        raw_citation_sources = [str(s) for s in sources]
        citations = []
        for idx, source in enumerate(raw_citation_sources, start=1):
            source_title = _humanize_source_label(runtime, str(source))
            kb_part, _doc_part = _parse_kb_doc_from_source(str(source))
            citations.append(
                {
                    "citation_id": f"c-{idx}",
                    "source_title": source_title,
                    "source_type": "document",
                    "author": None,
                    "kb_id": kb_part,
                    "relevance_score": max(0.2, min(1.0, confidence)),
                    "excerpt": source_title,
                    "created_at": _now_iso(),
                }
            )
        evidence_items = []
        for item in bundle.get("evidence", []):
            raw_src = str(item.get("source", "xpert"))
            evidence_items.append(
                {
                    "evidence_id": item.get("id"),
                    "atom_id": item.get("id"),
                    "claim": item.get("content", ""),
                    "support_type": "neutral",
                    "citations": citations[:1],
                    "confidence": item.get("score", confidence),
                    "source_kb": _humanize_source_label(runtime, raw_src),
                    "source_ref": raw_src,
                }
            )
        citation_excerpt_block = _build_synthesis_citation_excerpt_block(
            runtime,
            raw_citation_sources=raw_citation_sources,
            evidence_items=evidence_items,
        )
        citation_retrieval = _build_citation_retrieval_scoped(
            runtime,
            raw_citation_sources=raw_citation_sources,
            evidence_items=evidence_items,
            kb_ids=scoped_kbs,
        )
        contradiction_clusters = []
        clusters = bundle.get("metadata", {}).get("conflict_clusters", [])
        for idx, cluster in enumerate(clusters, start=1):
            contradiction_clusters.append(
                {
                    "cluster_id": f"cc-{idx}",
                    "summary": "Conflicting evidence cluster",
                    "conflicting_claims": cluster,
                    "severity": "medium",
                    "resolution_status": "unresolved",
                    "related_thread_ids": [],
                }
            )
        validation_summary = answer.get("metadata", {}).get("validation_summary", {})
        total_accepted = sum(v.get("accepted", 0) for v in validation_summary.values())
        total_rejected = sum(v.get("rejected", 0) for v in validation_summary.values())
        related_threads: List[str] = []
        thread_meta = answer.get("metadata", {}).get("threads", {})
        if isinstance(thread_meta, dict):
            for values in thread_meta.values():
                if isinstance(values, list):
                    related_threads.extend(values)
        related_threads = list(dict.fromkeys(related_threads))
        human_in_loop = []
        raw_hil = answer.get("metadata", {}).get("human_in_loop", {})
        if isinstance(raw_hil, dict):
            for expert in raw_hil.get("experts", []):
                human_in_loop.append(
                    {
                        "type": "expert",
                        "label": expert,
                        "description": "Expert review recommended by policy layer.",
                        "urgency": "medium",
                    }
                )
            for thread_id in raw_hil.get("threads", []):
                human_in_loop.append(
                    {
                        "type": "thread",
                        "label": f"Review {thread_id}",
                        "description": "Related community discussion available.",
                        "target_id": thread_id,
                        "urgency": "low",
                    }
                )

        kb_ids = scoped_kbs
        response_payload = {
            "query_id": query_id,
            "action": answer.get("action", "answer"),
            "answer": _replace_doc_ids_with_titles(_sanitize_answer_text(answer.get("answer", "")), doc_titles),
            "confidence": confidence,
            "confidence_level": level,
            "citations": citations,
            "evidence_bundle": {
                "evidence": evidence_items,
                "contradictions": contradiction_clusters,
                "metadata": {
                    "total_sources": len(citations),
                    "kb_ids": kb_ids,
                    "time_range": options.get("time_range"),
                    "generated_at": _now_iso(),
                },
            },
            "related_thread_ids": related_threads,
            "human_in_loop": human_in_loop,
            "validation_summary": {
                "total_validators": total_accepted + total_rejected,
                "accepted": total_accepted,
                "rejected": total_rejected,
                "pending": 0,
            },
            "metadata": {
                "model": "xpert-core",
                "kb_ids": kb_ids,
                "doc_ids": scoped_docs,
                "query_time_ms": 120,
                "generated_at": _now_iso(),
                "tone": tone or "default",
                "tokens_used": 0,
                "assistant_mode": assistant_mode,
                "memory_route": (
                    str(routed_query.route)
                    if routed_query and routed_query.route in {"memory_plus_retrieve", "retrieve_only", "default_rag", "full_doc_summarize", "full_doc_rewrite", "doc_compare"}
                    else "retrieve_only"
                ),
                "per_chat_memory_used": bool(per_chat_memory and per_chat_memory.chunk_text.strip()),
                "cross_chat_memory_used": bool(
                    cross_chat_triggered and cross_chat_memory and cross_chat_memory.chunk_text.strip()
                ),
                "cross_chat_trigger_reason": cross_chat_trigger_reason,
                "retriever_called": True,
                "query_router_route": str(routed_query.route) if routed_query else "none",
                "doc_titles": [doc_titles.get(doc_id, doc_id) for doc_id in scoped_docs],
                "retrieval_mode": _pageindex_mode() if pageindex_selected_docs else "baseline",
                "pageindex_selected_docs": pageindex_selected_docs,
                "pageindex_selected_sections": pageindex_selected_sections,
                "pageindex_debug": {
                    "enabled": _pageindex_retrieval_enabled(),
                    "mode": _pageindex_mode(),
                    "reason": pageindex_reason,
                    "ranked_docs": pageindex_ranked_docs,
                    "selected_docs_count": len(pageindex_selected_docs),
                    "selected_sections_count": len(pageindex_selected_sections),
                    "chat_doc_scope": str(chat.get("doc_scope", "")) if chat else None,
                    "requested_scope_doc_ids": list(options.get("scope_doc_ids", []) or []),
                    "resolved_scope_doc_ids": list(scoped_docs),
                },
                "query_refinement": refinement_meta,
                "citation_retrieval": citation_retrieval,
            },
        }
        per_chat_mem = (per_chat_memory.chunk_text or "").strip() if (chat and per_chat_memory) else ""
        cross_mem = (
            (cross_chat_memory.chunk_text or "").strip()
            if (_memory_agentic_core_enabled() and cross_chat_triggered and cross_chat_memory)
            else ""
        )
        context_block = _build_chat_context_block(
            runtime,
            principal=principal,
            query=body.query,
            session_id=resolved_session_id,
            chat=chat,
            policy_hints={
                "tone": tone or "default",
                "step_by_step": bool(options.get("step_by_step")),
                "opposing_views": bool(options.get("opposing_views")),
                "assistant_mode": assistant_mode,
                "query_router_route": str(routed_query.route) if routed_query else None,
            },
            per_chat_memory_chunk=per_chat_mem,
            last_user_message=last_turn_user,
            last_assistant_message=last_turn_assistant,
            cross_chat_memory_chunk=cross_mem,
        )
        _emit_core_query_progress(
            assistant_mode=assistant_mode,
            stage="synthesizing",
            message="Synthesizing your response",
        )
        redirect_detected = bool(refinement_meta.get("skipped_reason") == "redirect_detected")
        synthesis = _synthesize_with_openai(
            query=body.query,
            evidence_items=evidence_items,
            fallback_answer=response_payload["answer"],
            context_block=context_block,
            router_route=str(routed_query.route) if routed_query else None,
            citation_excerpt_block=citation_excerpt_block,
            refined_query=str(refinement_meta.get("refined_query", "") or ""),
            redirect_detected=redirect_detected,
        )
        response_payload["answer"] = _replace_doc_ids_with_titles(str(synthesis["answer"]), doc_titles)
        response_payload["metadata"]["model"] = synthesis["model"]
        response_payload["metadata"]["llm_synthesis_used"] = bool(synthesis["used"])
        # Surface synthesis robustness telemetry for observability + frontend
        # diagnostics. Field is opt-in: callers that don't expect it just ignore it.
        synth_telemetry = synthesis.get("telemetry") or {}
        if isinstance(synth_telemetry, dict) and synth_telemetry:
            response_payload["metadata"]["llm_synthesis_attempts"] = int(synth_telemetry.get("attempts", 0) or 0)
            response_payload["metadata"]["llm_synthesis_elapsed_ms"] = int(synth_telemetry.get("elapsed_ms", 0) or 0)
            last_err = str(synth_telemetry.get("last_error", "") or "")
            if last_err:
                response_payload["metadata"]["llm_synthesis_last_error"] = last_err
        response_payload["metadata"]["refinement_redirect_detected"] = redirect_detected
        response_payload["metadata"]["llm_context_tokens_used"] = int(context_block.get("context_tokens_used", 0))
        response_payload["metadata"]["llm_context_budget_tokens"] = int(context_block.get("context_budget_tokens", 0))
        response_payload["metadata"]["llm_context_recent_turns"] = int(context_block.get("recent_turns_included", 0))
        response_payload["metadata"]["llm_context_cross_chat_items"] = int(context_block.get("cross_chat_items", 0))
        response_payload["metadata"]["llm_context_per_chat_memory_chars"] = int(
            context_block.get("per_chat_memory_chars", 0)
        )
        response_payload["metadata"]["llm_context_cross_chat_memory_chars"] = int(
            context_block.get("cross_chat_memory_chars", 0)
        )
        synth_model = str(synthesis.get("model") or "").strip() or (
            (os.getenv("EXPERTEASE_OPENAI_MODEL") or "gpt-4.1-mini").strip() or "gpt-4.1-mini"
        )
        billing_meter_summary: Optional[Dict[str, Any]] = None
        if usage_meter is not None:
            if synthesis.get("usage"):
                usage_meter.add_responses_usage_dict(
                    component="llm_synthesis",
                    model=synth_model,
                    usage=synthesis.get("usage"),
                )
            elif synthesis.get("used"):
                usage_meter.add_estimated_chat_tokens(
                    component="llm_synthesis_estimated",
                    model=synth_model,
                    input_tokens=max(
                        1400,
                        int(context_block.get("context_tokens_used") or 0) + len(evidence_items) * 120,
                    ),
                    output_tokens=950,
                )
            billing_meter_summary = metering_summary_to_ledger_dict(usage_meter.finalize())
        elif assistant_mode == "core-rag":
            cr, usd_e = preflight_estimated_credits(
                query_text=text,
                refinement_model=synth_model,
                synthesis_model=synth_model,
                embed_model=embed_model,
            )
            billing_meter_summary = {
                "credits": cr,
                "total_usd": str(usd_e),
                "usd_per_credit": str(reference_usd_per_credit()),
                "total_input_tokens": 0,
                "total_output_tokens": 0,
                "components": [{"component": "metering_fallback_preflight", "model": "n/a", "kind": "chat", "usd": str(usd_e)}],
            }
        if billing_meter_summary:
            tin = int(billing_meter_summary.get("total_input_tokens") or 0)
            tout = int(billing_meter_summary.get("total_output_tokens") or 0)
            response_payload["metadata"]["tokens_used"] = max(0, tin + tout)
            response_payload["metadata"]["billing_meter"] = billing_meter_summary
        billed_debit = _apply_billing_debit_for_query(
            runtime,
            principal=principal,
            query_id=query_id,
            chat_id=(str(chat.get("chat_id")) if chat else None),
            scoped_kbs=scoped_kbs,
            metering_summary=billing_meter_summary
            or {
                "credits": 1,
                "total_usd": "0",
                "usd_per_credit": str(reference_usd_per_credit()),
                "total_input_tokens": 0,
                "total_output_tokens": 0,
                "components": [],
            },
        )
        if billed_debit:
            response_payload["metadata"]["billing"] = {
                "debit_credits": int(billed_debit.get("debit_credits") or 0),
                "debit_source": str(billed_debit.get("debit_source") or ""),
                "remaining_wallet_snapshot": dict((billed_debit.get("metadata") or {})),
            }
        if chat:
            messages = runtime.chat_messages.setdefault(chat["chat_id"], [])
            messages.append(
                {
                    "message_id": f"m-{uuid4().hex[:8]}",
                    "chat_id": chat["chat_id"],
                    "role": "user",
                    "content": body.query,
                    "created_at": _now_iso(),
                }
            )
            messages.append(
                {
                    "message_id": f"m-{uuid4().hex[:8]}",
                    "chat_id": chat["chat_id"],
                    "role": "assistant",
                    "content": response_payload["answer"],
                    "query_response": response_payload,
                    "related_thread_ids": response_payload.get("related_thread_ids", []),
                    "created_at": _now_iso(),
                }
            )
            if chat.get("title", "New chat") == "New chat":
                chat["title"] = body.query[:60]
            chat["updated_at"] = _now_iso()
            _update_chat_memory_summary(
                runtime,
                principal=principal,
                session_id=resolved_session_id,
                query=body.query,
                answer=response_payload["answer"],
            )
            if _memory_agentic_core_enabled():
                _MEMORY_MANAGER.append_successful_turn(
                    chat_id=str(chat["chat_id"]),
                    tenant_id=str(principal["tenant_id"]),
                    user_id=str(principal.get("user_id", "")),
                    turn=TurnPair(
                        user_query=body.query,
                        assistant_answer=response_payload["answer"],
                    ),
                )
            _persist_runtime_state(runtime)
        if runtime.core_store:
            try:
                runtime.core_store.record_query_trace(
                    query_id=query_id,
                    tenant_id=str(principal["tenant_id"]),
                    user_id=str(query_request.user_id or principal.get("user_id") or "u-001"),
                    session_id=resolved_session_id,
                    request_payload={"query": body.query, "options": dict(body.options or {})},
                    plan_payload={"cache_key": str(plan.cache_key), "intent": str(plan.intent.value), "scope": dict(plan.scope)},
                    retrieval_payload={"bundle_meta": dict(bundle.get("metadata") or {})},
                    response_payload=response_payload,
                )
                if scoped_kbs:
                    runtime.core_store.record_retrieval_artifact(
                        artifact_id=f"ra-{uuid4().hex[:10]}",
                        query_id=query_id,
                        tenant_id=str(principal["tenant_id"]),
                        kb_id=str(scoped_kbs[0]),
                        doc_ids=scoped_docs,
                        sections=list(pageindex_selected_sections),
                        stats={
                            "retrieval_mode": response_payload.get("metadata", {}).get("retrieval_mode"),
                            "confidence": response_payload.get("confidence"),
                            "memory_route": response_payload.get("metadata", {}).get("memory_route"),
                            "query_router_route": response_payload.get("metadata", {}).get("query_router_route"),
                            "citation_retrieval_version": (
                                (response_payload.get("metadata", {}).get("citation_retrieval") or {}).get("version")
                            ),
                            "citation_retrieval_citations": len(
                                ((response_payload.get("metadata", {}).get("citation_retrieval") or {}).get("by_citation_id") or {})
                            ),
                            "evidence_ids": [
                                str(e.get("evidence_id") or e.get("atom_id") or "")
                                for e in response_payload.get("evidence_bundle", {}).get("evidence", [])
                            ],
                            "evidence_char_total": sum(
                                len(str(e.get("claim") or ""))
                                for e in response_payload.get("evidence_bundle", {}).get("evidence", [])
                            ),
                        },
                    )
            except Exception:
                logger.exception("Failed writing query trace/retrieval artifact to core store")

        _ev_ids = [
            str(e.get("evidence_id") or e.get("atom_id") or "")
            for e in response_payload.get("evidence_bundle", {}).get("evidence", [])
        ]
        _ev_chars = sum(
            len(str(e.get("claim") or ""))
            for e in response_payload.get("evidence_bundle", {}).get("evidence", [])
        )
        _md = response_payload.get("metadata", {}) or {}
        logger.info(
            "core_query_observability query_id=%s query_router_route=%s memory_route=%s confidence=%.4f "
            "evidence_count=%d evidence_char_total=%d evidence_ids=%s "
            "llm_synthesis_used=%s synthesis_attempts=%s synthesis_elapsed_ms=%s synthesis_last_error=%s "
            "refinement_redirect_detected=%s refinement_skipped_reason=%s",
            query_id,
            _md.get("query_router_route"),
            _md.get("memory_route"),
            float(response_payload.get("confidence", 0.0)),
            len(_ev_ids),
            _ev_chars,
            _ev_ids[:24],
            _md.get("llm_synthesis_used"),
            _md.get("llm_synthesis_attempts"),
            _md.get("llm_synthesis_elapsed_ms"),
            _md.get("llm_synthesis_last_error", ""),
            _md.get("refinement_redirect_detected"),
            (_md.get("query_refinement") or {}).get("skipped_reason"),
        )
        return response_payload

    @app.post("/api/query/ask")
    def ask(body: AskBody, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="query.ask")
        return _run_query_ask_pipeline(runtime, body, principal)

    @app.post("/api/query/ask/stream")
    def ask_stream(body: AskBody, request: Request) -> StreamingResponse:
        """SSE stream: ``progress`` JSON lines then a single ``result`` with the same payload as ``/api/query/ask``."""
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="query.ask")
        user_for_prefs = runtime.users.get(str(principal.get("user_id", "")).strip()) or {}
        merged_opts = merge_reader_rag_options(body.options or {}, user_for_prefs)
        if str(merged_opts.get("assistant_mode", "core-rag")).strip() != "core-rag":
            raise HTTPException(
                status_code=400,
                detail="Streaming progress is only available for the KB assistant (assistant_mode: core-rag).",
            )

        def sse_bytes(obj: Dict[str, Any]) -> bytes:
            return f"data: {json.dumps(obj, separators=(',', ':'), default=str)}\n\n".encode("utf-8")

        def event_generator() -> Iterator[bytes]:
            q: "queue.Queue[Tuple[str, Any]]" = queue.Queue()
            result_holder: Dict[str, Any] = {}
            exc_holder: List[BaseException] = []

            def emit_progress(ev: Dict[str, Any]) -> None:
                q.put(("progress", ev))

            def emit_delta(text: str) -> None:
                # Empty deltas are silently dropped so the wire stays tidy even
                # if upstream produces zero-length frames.
                if not text:
                    return
                q.put(("delta", text))

            def emit_delta_reset() -> None:
                # Tells the client to discard whatever it accumulated for the
                # current draft before the synthesizer's retry begins.
                q.put(("delta_reset", None))

            def worker() -> None:
                progress_token = _QUERY_ASK_PROGRESS_EMIT.set(emit_progress)
                delta_token = _QUERY_ASK_DELTA_EMIT.set(emit_delta)
                reset_token = _QUERY_ASK_DELTA_RESET.set(emit_delta_reset)
                try:
                    result_holder["payload"] = _run_query_ask_pipeline(runtime, body, principal)
                except BaseException as exc:
                    exc_holder.append(exc)
                finally:
                    _QUERY_ASK_DELTA_RESET.reset(reset_token)
                    _QUERY_ASK_DELTA_EMIT.reset(delta_token)
                    _QUERY_ASK_PROGRESS_EMIT.reset(progress_token)
                    q.put(("done", None))

            threading.Thread(target=worker, daemon=True).start()
            # Heartbeat tunable: SSE comment frames sent during silent windows
            # so production proxies (nginx, ALB, Cloudflare) don't terminate
            # the connection while the synthesizer is still working. Comments
            # are spec-defined no-ops on the client side: any line starting
            # with ``:`` is dropped by the EventSource parser, so existing
            # clients ignore them safely. We only emit a heartbeat when the
            # queue has been quiet for ``heartbeat_interval_sec``.
            heartbeat_interval_sec = float(
                os.getenv("EXPERTEASE_LLM_SYNTH_KEEPALIVE_SEC", "15") or "15"
            )
            heartbeat_interval_sec = max(5.0, min(45.0, heartbeat_interval_sec))
            while True:
                try:
                    kind, payload = q.get(timeout=heartbeat_interval_sec)
                except queue.Empty:
                    yield b": keepalive\n\n"
                    continue
                if kind == "progress":
                    yield sse_bytes(payload)
                elif kind == "delta":
                    # ``payload`` is the raw delta text; wrap into a tiny JSON frame
                    # the frontend appends to its draft buffer in order.
                    yield sse_bytes({"type": "delta", "text": str(payload)})
                elif kind == "delta_reset":
                    yield sse_bytes({"type": "delta_reset"})
                elif kind == "done":
                    break
            if exc_holder:
                # Log the full exception server-side for observability, but
                # surface only a short, sanitized message to the client. Raw
                # ``str(exc)`` historically leaked internal details (file paths,
                # SQL fragments, library tracebacks) into user-visible errors.
                exc = exc_holder[0]
                logger.exception("query_ask_stream worker raised", exc_info=exc)
                client_message: str
                if isinstance(exc, HTTPException):
                    # FastAPI HTTPException carries a user-safe ``detail``.
                    detail = getattr(exc, "detail", None)
                    if isinstance(detail, str) and detail.strip():
                        client_message = detail
                    elif detail is not None:
                        try:
                            client_message = json.dumps(detail, default=str)
                        except Exception:
                            client_message = "Request rejected."
                    else:
                        client_message = "Request rejected."
                else:
                    client_message = "Something went wrong while preparing your reply. Please try again."
                yield sse_bytes({"type": "error", "message": client_message})
                return
            yield sse_bytes({"type": "result", "payload": result_holder.get("payload")})

        return StreamingResponse(
            event_generator(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "Connection": "keep-alive",
                "X-Accel-Buffering": "no",
            },
        )

    @app.post("/api/query/feedback")
    def feedback(body: FeedbackBody, request: Request) -> Dict[str, str]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="query.feedback")
        cache_key = runtime.query_cache_keys.get(body.query_id)
        query_context = runtime.query_contexts.get(body.query_id, {})
        if cache_key:
            runtime.service.feedback_request(
                FeedbackRequest(
                    cache_key=cache_key,
                    satisfaction=max(0.0, min(1.0, body.score / 5.0)),
                    corrections=[body.correction] if body.correction else [],
                )
            )
            _emit_usage(
                runtime,
                event_type="query.feedback",
                tenant_id=(query_context.get("owner_tenant_ids") or [principal["tenant_id"]])[0],
                actor_id=principal.get("user_id", "api-user"),
                metadata={
                    "query_id": body.query_id,
                    "score": body.score,
                    "kb_ids": query_context.get("kb_ids", []),
                    "consumer_tenant_id": principal["tenant_id"],
                },
            )
            _record_trust_event(
                runtime,
                tenant_id=(query_context.get("owner_tenant_ids") or [principal["tenant_id"]])[0],
                event_type="validation.submitted",
                entity_type="query",
                entity_id=body.query_id,
                payload={
                    "score": body.score,
                    "kb_ids": query_context.get("kb_ids", []),
                    "consumer_tenant_id": principal["tenant_id"],
                },
            )
            _emit_webhook_event(
                runtime,
                event_type="validation.updated",
                tenant_id=(query_context.get("owner_tenant_ids") or [principal["tenant_id"]])[0],
                payload={
                    "query_id": body.query_id,
                    "score": body.score,
                    "kb_ids": query_context.get("kb_ids", []),
                    "consumer_tenant_id": principal["tenant_id"],
                },
            )
        return {"status": "ok"}

    def _list_threads_for(principal: Dict[str, str], runtime: WebApiState) -> List[Dict[str, Any]]:
        store = getattr(runtime.service.community, "store", None)
        values = list(getattr(store, "_threads", {}).values()) if store else []
        result = []
        for thread in values:
            meta = runtime.thread_meta.get(thread.thread_id, {})
            messages = runtime.thread_messages.get(thread.thread_id, [])
            if not _thread_visible_to(principal, runtime, meta):
                continue
            tid = thread.thread_id
            kb_ids = [str(x) for x in (meta.get("kb_ids") or []) if str(x).strip()]
            participants = _thread_participant_ids(runtime, tid, meta)
            updated_at = _thread_updated_at_iso(runtime, tid, meta)
            result.append(
                {
                    "thread_id": tid,
                    "title": thread.title,
                    "status": "resolved" if thread.metadata.get("resolved") else thread.status.value,
                    "atom_ids": thread.atom_ids,
                    "kb_ids": kb_ids,
                    "tags": thread.tags,
                    "created_by": meta.get("created_by", "u-001"),
                    "created_by_name": meta.get("created_by_name", "User"),
                    "created_at": meta.get("created_at", _now_iso()),
                    "updated_at": updated_at,
                    "discussion_source": str(meta.get("discussion_source", "community") or "community"),
                    "body_preview": _thread_body_preview(runtime, tid),
                    "user_participates": _user_participates_in_thread(runtime, principal, tid, meta),
                    "linked_author_work": _thread_linked_author_work(runtime, principal, meta),
                    "is_public": bool(meta.get("is_public", True)),
                    "can_resolve": _thread_manageable_by(principal, runtime, tid),
                    "message_count": len(messages),
                    "participant_count": max(1, len(participants)),
                    "validation_count": 0,
                    "rejection_count": 0,
                    "linked_claims": [a for a in thread.atom_ids[:2]],
                    "resolution_note": (meta.get("resolution_remark") or thread.metadata.get("resolution_note")),
                    "resolution_closed_by_name": meta.get("resolution_closed_by_name"),
                    "resolution_closed_by_user_id": meta.get("resolution_closed_by_user_id"),
                    "resolution_closed_at": meta.get("resolution_closed_at"),
                    "resolution_closed_by_role": meta.get("resolution_closed_by_role"),
                    "metadata": {
                        "priority": thread.metadata.get("priority", "medium"),
                        "references": meta.get("references", {}),
                    },
                }
            )
        return result

    @app.get("/api/threads")
    def list_threads(request: Request) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="threads.read")
        return _list_threads_for(principal, runtime)

    @app.post("/api/threads")
    def create_thread(body: CreateThreadBody, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="threads.write")
        if body.kb_ids:
            for kb_id in body.kb_ids:
                _ = _get_visible_kb(runtime, principal, kb_id)
        if body.referenced_doc_ids:
            doc_pool = {
                str(doc.get("doc_id"))
                for kb_id in body.kb_ids
                for doc in runtime.documents.get(kb_id, [])
            }
            if any(doc_id not in doc_pool for doc_id in body.referenced_doc_ids):
                raise HTTPException(status_code=400, detail="Referenced documents must belong to selected KBs")
        src = str(body.discussion_source or "community").strip().casefold()
        if src not in {"community", "idea_post"}:
            raise HTTPException(status_code=400, detail="discussion_source must be community or idea_post")
        if src == "idea_post" and not str(body.content or "").strip():
            raise HTTPException(status_code=400, detail="Thread posts (idea_post) require non-empty content")
        if src == "idea_post" and body.kb_ids:
            raise HTTPException(status_code=400, detail="Thread posts cannot be tied to knowledge bases; omit kb_ids")
        principal_user = runtime.users.get(principal.get("user_id", ""))
        created_by = (
            str(principal_user.get("user_id", "")).strip()
            if isinstance(principal_user, dict)
            else ""
        ) or str(body.created_by).strip()
        created_by_name = (
            str(principal_user.get("name", "")).strip()
            if isinstance(principal_user, dict)
            else ""
        ) or str(body.created_by_name).strip()
        thread_id = f"th-{uuid4().hex[:8]}"
        raw_thread_tags = _strip_non_admin_information_tags([str(t) for t in (body.tags or [])], principal)
        if _principal_is_admin(principal):
            raw_thread_tags.append("information")
        norm_thread_tags = normalize_tag_list(raw_thread_tags)
        runtime.service.create_thread(
            ThreadRequest(
                thread_id=thread_id,
                atom_ids=body.atom_ids,
                title=body.title,
                tags=norm_thread_tags,
            )
        )
        _register_new_kb_categories(runtime, norm_thread_tags, "")
        now = _now_iso()
        otids = (
            list(
                dict.fromkeys(
                    str(runtime.kb_records.get(str(kb_id), {}).get("tenant_id", principal["tenant_id"]))
                    for kb_id in body.kb_ids
                    if str(kb_id).strip()
                )
            )
            if body.kb_ids
            else [principal["tenant_id"]]
        )
        ref_payload: Dict[str, Any] = {
            "kb_author_id": body.kb_author_id,
            "chat_id": body.chat_id,
            "chat_message_id": body.chat_message_id,
            "referenced_doc_ids": body.referenced_doc_ids,
            "reference_note": body.reference_note,
        }
        _ac = str(body.assistant_context or "").strip()
        if _ac:
            ref_payload["assistant_context"] = _ac
        runtime.thread_meta[thread_id] = {
            "kb_ids": list(body.kb_ids or []),
            "created_by": created_by,
            "created_by_name": created_by_name,
            "tenant_id": principal["tenant_id"],
            "owner_tenant_ids": otids,
            "is_public": True,
            "created_at": now,
            "updated_at": now,
            "discussion_source": src,
            "participant_ids": [created_by],
            "references": ref_payload,
        }
        initial_msgs: List[Dict[str, Any]] = []
        if src == "idea_post":
            initial_msgs.append(
                {
                    "message_id": f"m-{uuid4().hex[:8]}",
                    "thread_id": thread_id,
                    "author_id": created_by,
                    "author_name": created_by_name,
                    "author_trust": _thread_message_author_trust(runtime, created_by),
                    "content": str(body.content or "").strip(),
                    "message_type": "comment",
                    "created_at": now,
                    "upvotes": 0,
                }
            )
        runtime.thread_messages[thread_id] = initial_msgs
        _emit_usage(
            runtime,
            event_type="thread.create",
            tenant_id=principal["tenant_id"],
            actor_id=created_by,
            metadata={"thread_id": thread_id},
        )
        _record_trust_event(
            runtime,
            tenant_id=principal["tenant_id"],
            event_type="thread.created",
            entity_type="thread",
            entity_id=thread_id,
            payload={"title": body.title},
        )
        _persist_runtime_state(runtime)
        items = _list_threads_for(principal, runtime)
        return next(item for item in items if item["thread_id"] == thread_id)

    @app.get("/api/threads/{thread_id}")
    def get_thread(thread_id: str, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="threads.read")
        for item in _list_threads_for(principal, runtime):
            if item["thread_id"] == thread_id:
                return item
        raise HTTPException(status_code=404, detail="Thread not found")

    @app.get("/api/threads/{thread_id}/messages")
    def get_messages(thread_id: str, request: Request) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="threads.read")
        _ = _visible_thread_meta(runtime, principal, thread_id)
        raw = runtime.thread_messages.get(thread_id, [])
        return [_thread_message_with_resolved_trust(runtime, m) for m in raw]

    @app.post("/api/threads/{thread_id}/resolve")
    def resolve_thread(thread_id: str, body: ResolveThreadBody, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="threads.write")
        if not _thread_manageable_by(principal, runtime, thread_id):
            raise HTTPException(status_code=403, detail="Only the author owner or thread creator can resolve this thread")
        principal_user = runtime.users.get(principal.get("user_id", ""))
        runtime.service.resolve_thread(ThreadResolveRequest(thread_id=thread_id))
        thread = getattr(runtime.service.community, "store", None).get_thread(thread_id)
        note_clean = str(body.note).strip()
        if thread:
            thread.metadata["resolution_note"] = note_clean
        res_now = _now_iso()
        res_author = (
            str(principal_user.get("user_id", "")).strip()
            if isinstance(principal_user, dict)
            else ""
        ) or "u-001"
        res_name = (
            str(principal_user.get("name", "")).strip()
            if isinstance(principal_user, dict)
            else ""
        ) or "Moderator"
        meta_res = runtime.thread_meta.setdefault(thread_id, {})
        meta_res["resolution_remark"] = note_clean
        meta_res["resolution_closed_by_user_id"] = res_author
        meta_res["resolution_closed_by_name"] = res_name
        meta_res["resolution_closed_at"] = res_now
        meta_res["resolution_closed_by_role"] = _thread_resolver_role_label(runtime, meta_res, res_author)
        runtime.thread_messages.setdefault(thread_id, []).append(
            {
                "message_id": f"m-{uuid4().hex[:8]}",
                "thread_id": thread_id,
                "author_id": res_author,
                "author_name": res_name,
                "author_trust": _thread_message_author_trust(runtime, res_author),
                "content": f"Resolution: {note_clean}",
                "message_type": "resolution",
                "created_at": res_now,
                "upvotes": 0,
            }
        )
        prev_pr = [str(x).strip() for x in (meta_res.get("participant_ids") or []) if str(x).strip()]
        meta_res["participant_ids"] = list(dict.fromkeys([*prev_pr, res_author]))
        meta_res["updated_at"] = res_now
        _emit_discussion_notifications(
            runtime,
            thread_id=thread_id,
            meta=meta_res,
            actor_id=res_author,
            actor_name=res_name,
            content=f"Resolution: {note_clean}",
            kind="discussion_resolution",
        )
        _emit_usage(
            runtime,
            event_type="thread.resolve",
            tenant_id=principal["tenant_id"],
            actor_id=principal.get("user_id", "api-user"),
            metadata={"thread_id": thread_id},
        )
        _record_trust_event(
            runtime,
            tenant_id=principal["tenant_id"],
            event_type="thread.resolved",
            entity_type="thread",
            entity_id=thread_id,
            payload={"note": body.note},
        )
        _emit_webhook_event(
            runtime,
            event_type="thread.resolved",
            tenant_id=principal["tenant_id"],
            payload={"thread_id": thread_id, "note": body.note},
        )
        _persist_runtime_state(runtime)
        return get_thread(thread_id, request)

    @app.post("/api/threads/{thread_id}/messages")
    def post_message(thread_id: str, body: PostMessageBody, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="threads.write")
        meta = _visible_thread_meta(runtime, principal, thread_id)
        principal_user = runtime.users.get(principal.get("user_id", ""))
        author_id = (
            str(principal_user.get("user_id", "")).strip()
            if isinstance(principal_user, dict)
            else ""
        ) or str(body.author_id).strip()
        author_name = (
            str(principal_user.get("name", "")).strip()
            if isinstance(principal_user, dict)
            else ""
        ) or str(body.author_name).strip()
        now = _now_iso()
        poster_id = str(author_id or body.author_id).strip()
        message = {
            "message_id": f"m-{uuid4().hex[:8]}",
            "thread_id": thread_id,
            "author_id": author_id or body.author_id,
            "author_name": author_name or body.author_name,
            "author_trust": _thread_message_author_trust(runtime, poster_id),
            "content": body.content,
            "message_type": "comment",
            "created_at": now,
            "upvotes": 0,
        }
        runtime.thread_messages.setdefault(thread_id, []).append(message)
        uid = str(message["author_id"]).strip()
        prev_p = [str(x).strip() for x in (meta.get("participant_ids") or []) if str(x).strip()]
        meta["participant_ids"] = list(dict.fromkeys([*prev_p, uid]))
        meta["updated_at"] = now
        if discussion_triggered(body.content):
            try:
                xpert_reply, xpert_meta = reply_discussion_xpert(
                    runtime=runtime,
                    thread_id=thread_id,
                    meta=meta,
                    trigger_text=body.content,
                )
            except Exception:
                logger.exception("reply_discussion_xpert failed thread_id=%s", thread_id)
                xpert_reply = (
                    "### Xpert\n\n"
                    "Something went wrong while generating a reply. **Your message was saved.**\n\n"
                    "Try again in a moment, or post without `@xpert` if the issue continues."
                )
                xpert_meta = {"llm_used": False, "model": "xpert-core", "error": True}
            assistant = {
                "message_id": f"m-{uuid4().hex[:8]}",
                "thread_id": thread_id,
                "author_id": ASSISTANT_USER_ID,
                "author_name": ASSISTANT_DISPLAY_NAME,
                "author_trust": _thread_message_author_trust(runtime, ASSISTANT_USER_ID),
                "content": xpert_reply,
                "message_type": "comment",
                "created_at": _now_iso(),
                "upvotes": 0,
                "xpert_metadata": xpert_meta,
            }
            runtime.thread_messages.setdefault(thread_id, []).append(assistant)
        _emit_discussion_notifications(
            runtime,
            thread_id=thread_id,
            meta=meta,
            actor_id=str(message["author_id"]),
            actor_name=str(message.get("author_name") or "Someone"),
            content=str(message.get("content") or ""),
        )
        usage_tid = _thread_usage_tenant_id(meta, principal)
        _emit_usage(
            runtime,
            event_type="thread.message",
            tenant_id=usage_tid,
            actor_id=author_id or str(body.author_id),
            metadata={"thread_id": thread_id, "consumer_tenant_id": principal["tenant_id"]},
        )
        _record_trust_event(
            runtime,
            tenant_id=usage_tid,
            event_type="thread.contested",
            entity_type="thread",
            entity_id=thread_id,
            payload={"message_id": message["message_id"]},
        )
        _persist_runtime_state(runtime)
        return _thread_message_with_resolved_trust(runtime, message)

    @app.get("/api/notifications")
    def list_notifications(
        request: Request,
        limit: int = Query(40, ge=1, le=200),
        unread_only: bool = Query(False),
    ) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="notifications.read")
        ns = runtime.notification_store
        if not ns:
            return []
        uid = str(principal.get("user_id", "")).strip()
        return ns.list_for_user(uid, limit=limit, unread_only=unread_only)

    @app.get("/api/notifications/unread-count")
    def notifications_unread_count(request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="notifications.read")
        ns = runtime.notification_store
        uid = str(principal.get("user_id", "")).strip()
        n = ns.unread_count(uid) if ns else 0
        return {"unread_count": n}

    @app.patch("/api/notifications/{notification_id}")
    def patch_notification(notification_id: str, body: NotificationReadBody, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="notifications.write")
        ns = runtime.notification_store
        if not ns:
            raise HTTPException(status_code=503, detail="Notifications unavailable")
        uid = str(principal.get("user_id", "")).strip()
        if body.read:
            ok = ns.mark_read(uid, notification_id)
            return {"updated": ok}
        return {"updated": False}

    @app.post("/api/notifications/read-all")
    def notifications_read_all(request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="notifications.write")
        ns = runtime.notification_store
        if not ns:
            raise HTTPException(status_code=503, detail="Notifications unavailable")
        uid = str(principal.get("user_id", "")).strip()
        n = ns.mark_all_read(uid)
        return {"marked": n}

    @app.get("/api/trust/authors")
    def trust_authors(
        request: Request,
        discovery: bool = Query(
            False,
            description="If true, return all tenant authors (Home / benchmarks). If false, authors see only themselves in Author Studio.",
        ),
    ) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="trust.read")
        if discovery:
            return _trust_discovery_author_rows(runtime)
        _project_trust_views(runtime, principal["tenant_id"])
        store = runtime.trust_store
        if not store:
            return []
        rows = store.list_rows("trust_authors", principal["tenant_id"], order_by="trust_score DESC")
        if not discovery and _author_trust_views_personalized(principal):
            uid = str(principal.get("user_id", "")).strip()
            if uid:
                rows = [r for r in rows if str(r.get("author_id", "")).strip() == uid]
        return rows

    @app.get("/api/trust/kbs")
    def trust_kbs(request: Request) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="trust.read")
        _project_trust_views(runtime, principal["tenant_id"])
        store = runtime.trust_store
        if not store:
            return []
        rows = store.list_rows("trust_kbs", principal["tenant_id"], order_by="trust_score DESC")
        if _author_trust_views_personalized(principal):
            manageable_kb_ids = set(_manageable_kb_ids_for(principal, runtime))
            rows = [row for row in rows if str(row.get("kb_id", "")) in manageable_kb_ids]
        return rows

    @app.get("/api/trust/users")
    def trust_users(
        request: Request,
        discovery: bool = Query(
            False,
            description="If true, return all tenant user reputation rows (e.g. dashboard benchmarks). If false, authors see only their own row in Author Studio.",
        ),
    ) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="trust.read")
        if discovery:
            return _trust_discovery_user_rows(runtime)
        _project_trust_views(runtime, principal["tenant_id"])
        store = runtime.trust_store
        if not store:
            return []
        rows = store.list_rows("trust_users", principal["tenant_id"], order_by="score DESC")
        if not discovery and _author_trust_views_personalized(principal):
            uid = str(principal.get("user_id", "")).strip()
            if uid:
                rows = [r for r in rows if str(r.get("user_id", "")).strip() == uid]
        return rows

    @app.get("/api/trust/author-analytics")
    def trust_author_analytics(request: Request) -> Dict[str, Any]:
        """Rich analytics for the signed-in author (owned KBs only): trust/reputation time series + activity."""
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="trust.read")
        if _canonical_role(str(principal.get("role", ""))) not in {"author", "admin"}:
            raise HTTPException(status_code=403, detail="Author or admin access required")
        uid = str(principal.get("user_id", "")).strip()
        if not uid:
            raise HTTPException(status_code=401, detail="Not authenticated")
        recompute_trust_and_reputation(runtime)
        user = runtime.users.get(uid, {})
        owned = [kb for kb in runtime.kb_records.values() if str(kb.get("owner_id", "")) == uid]
        owned.sort(key=lambda k: (str(k.get("updated_at", "")), str(k.get("kb_id", ""))), reverse=True)
        rep_hist = [
            {
                "date": str(h.get("date", "")),
                "reputation": float(h.get("value", 0.5)),
                "score": int(round(float(h.get("value", 0.5)) * 100)),
            }
            for h in runtime.author_reputation_history.get(uid, [])[-120:]
        ]
        merged_activity: Dict[str, Dict[str, int]] = {}
        for kb in owned:
            kb_id = str(kb.get("kb_id", ""))
            for day, bucket in (runtime.kb_activity_by_day.get(kb_id) or {}).items():
                acc = merged_activity.setdefault(
                    str(day), {"views": 0, "upvotes": 0, "downvotes": 0, "likes": 0}
                )
                acc["views"] += int(bucket.get("views", 0))
                acc["upvotes"] += int(bucket.get("upvotes", 0))
                acc["downvotes"] += int(bucket.get("downvotes", 0))
                acc["likes"] += int(bucket.get("likes", 0))
        activity_total = [
            {"date": d, **merged_activity[d]}
            for d in sorted(merged_activity.keys())
        ][-120:]

        kbs_payload: List[Dict[str, Any]] = []
        for kb in owned:
            kb_id = str(kb.get("kb_id", ""))
            hist = [
                {
                    "date": str(h.get("date", "")),
                    "trust": float(h.get("value", 0.5)),
                    "score": int(round(float(h.get("value", 0.5)) * 100)),
                }
                for h in runtime.kb_trust_history.get(kb_id, [])[-120:]
            ]
            per_day = runtime.kb_activity_by_day.get(kb_id) or {}
            act_rows = [{"date": str(d), **per_day[d]} for d in sorted(per_day.keys())][-120:]
            kbs_payload.append(
                {
                    "kb_id": kb_id,
                    "name": kb.get("name", kb_id),
                    "domain": kb.get("domain", ""),
                    "trust": float(kb.get("trust_value", 0.5)),
                    "trust_score": int(kb.get("trust_score", 50)),
                    "trust_tier": str(kb.get("trust_tier", "provisional")),
                    "upvotes": int(kb.get("upvote_count", 0)),
                    "downvotes": int(kb.get("downvote_count", 0)),
                    "likes": int(kb.get("like_count", 0)),
                    "unique_views": int(kb.get("unique_view_count", 0)),
                    "doc_count": int(kb.get("doc_count", 0)),
                    "query_count": int(kb.get("query_count", 0)),
                    "trust_history": hist,
                    "activity_by_day": act_rows,
                }
            )

        return {
            "algorithm_version": 1,
            "subscriber_count": _subscriber_count_for_author(runtime, uid),
            "reputation": {
                "value": float(user.get("reputation_score", 50)) / 100.0,
                "score": int(user.get("reputation_score", 50)),
                "tier": str(user.get("trust_tier", "provisional")),
                "history": rep_hist,
            },
            "knowledgebases": kbs_payload,
            "activity_total_by_day": activity_total,
        }

    @app.get("/api/trust/drift-alerts")
    def drift_alerts(request: Request) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="trust.read")
        store = runtime.trust_store
        if not store:
            return []
        rows = store.list_rows("drift_alerts", principal["tenant_id"], order_by="detected_at DESC")
        if _author_trust_views_personalized(principal):
            manageable_kb_ids = set(_manageable_kb_ids_for(principal, runtime))
            rows = [row for row in rows if str(row.get("kb_id", "")) in manageable_kb_ids]
        return rows

    @app.post("/api/trust/drift-alerts/{alert_id}/ack")
    def ack_alert(alert_id: str, request: Request) -> Dict[str, str]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=True)
        _apply_rate_limit(runtime, request, bucket="trust.write")
        store = runtime.trust_store
        if store:
            rows = store.list_rows("drift_alerts", principal["tenant_id"])
            for item in rows:
                if item["alert_id"] != alert_id:
                    continue
                if _author_trust_views_personalized(principal):
                    kb = runtime.kb_records.get(str(item.get("kb_id", "")))
                    if not kb or not _kb_manageable_by(principal, kb):
                        raise HTTPException(status_code=403, detail="Drift alert is not manageable")
                item["status"] = "acknowledged"
                item["updated_at"] = _now_iso()
                item["related_thread_ids"] = json.dumps(item.get("related_thread_ids", []))
                store.upsert_row("drift_alerts", item)
                _emit_webhook_event(
                    runtime,
                    event_type="drift.acknowledged",
                    tenant_id=principal["tenant_id"],
                    payload={"alert_id": alert_id},
                )
                _record_trust_event(
                    runtime,
                    tenant_id=principal["tenant_id"],
                    event_type="drift.acknowledged",
                    entity_type="drift_alert",
                    entity_id=alert_id,
                    payload={},
                )
                break
        _emit_usage(
            runtime,
            event_type="drift.ack",
            tenant_id=principal["tenant_id"],
            actor_id=principal.get("user_id", "api-user"),
            metadata={"alert_id": alert_id},
        )
        return {"status": "ok"}

    @app.get("/api/trust/disputes")
    def disputes(request: Request) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="trust.read")
        store = runtime.trust_store
        if not store:
            return []
        rows = store.list_rows("disputes", principal["tenant_id"], order_by="updated_at DESC")
        if _author_trust_views_personalized(principal):
            manageable_kb_ids = set(_manageable_kb_ids_for(principal, runtime))
            rows = [
                row
                for row in rows
                if any(
                    str(kb_id) in manageable_kb_ids
                    for kb_id in runtime.thread_meta.get(str(row.get("thread_id", "")), {}).get("kb_ids", [])
                )
            ]
        return rows

    @app.get("/api/trust/audit-log")
    def audit_log(request: Request) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        _ = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="trust.read")
        return runtime.audit_log

    @app.get("/api/trust/dashboard/kpis")
    def dashboard_kpis(request: Request) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="trust.read")
        _project_trust_views(runtime, principal["tenant_id"])
        store = runtime.trust_store
        if not store:
            return []
        rows = store.list_rows("dashboard_kpis", principal["tenant_id"], order_by="label ASC")
        result: List[Dict[str, Any]] = []
        for r in rows:
            trend = str(r["trend"])
            delta = 1 if trend == "up" else (-1 if trend == "down" else 0)
            result.append(
                {
                    "label": r["label"],
                    "value": r["value"],
                    "trend": trend,
                    "icon": r["icon"],
                    "delta": delta,
                    "delta_label": "vs last week",
                }
            )
        if _author_trust_views_personalized(principal):
            tid = str(principal.get("tenant_id", ""))
            mgr = set(_manageable_kb_ids_for(principal, runtime))
            dis = store.list_rows("disputes", tid)
            dis_f = [
                row
                for row in dis
                if any(
                    str(kb_id) in mgr
                    for kb_id in runtime.thread_meta.get(str(row.get("thread_id", "")), {}).get("kb_ids", [])
                )
            ]
            drift_f = [
                row
                for row in store.list_rows("drift_alerts", tid)
                if str(row.get("kb_id", "")) in mgr
            ]
            answers = 0
            for item in runtime.usage_events:
                if str(item.get("tenant_id", "")) != tid or str(item.get("event_type", "")) != "query.ask":
                    continue
                meta = item.get("metadata") or {}
                kb_ids = meta.get("kb_ids") or []
                if mgr.intersection({str(x) for x in kb_ids if str(x)}):
                    answers += 1
            for item in result:
                lab = str(item.get("label", ""))
                if lab == "Active KBs":
                    item["value"] = len(mgr)
                elif lab == "Contested Threads":
                    item["value"] = len(dis_f)
                elif lab == "Drift Alerts":
                    item["value"] = len(drift_f)
                elif lab == "Answers Today":
                    item["value"] = answers
        return result

    def _dashboard_activity_rows(runtime: WebApiState, principal: Dict[str, str]) -> List[Dict[str, Any]]:
        prefix = "/author" if str(principal.get("role", "")) in {"author", "admin"} else "/reader"
        rows: List[Dict[str, Any]] = []
        user_id = str(principal.get("user_id", ""))
        user_name = runtime.users.get(user_id, {}).get("name", "You")
        is_author = prefix == "/author"

        if is_author:
            owned_kbs = [
                kb for kb in runtime.kb_records.values() if _kb_manageable_by(principal, kb)
            ]
            owned_kb_ids = {str(kb.get("kb_id", "")) for kb in owned_kbs}
            for kb in owned_kbs:
                kb_path = f"/author/knowledgebases/{kb.get('kb_id')}"
                rows.append(
                    {
                        "activity_id": f"kb-{kb.get('kb_id')}",
                        "type": "upload",
                        "description": f"KB active: {kb.get('name', 'Knowledgebase')}",
                        "actor_name": kb.get("owner_name", user_name),
                        "created_at": kb.get("updated_at", kb.get("created_at", _now_iso())),
                        "metadata": {"path": kb_path, "label": "Open KB", "kb_id": kb.get("kb_id")},
                    }
                )
                recent_events = sorted(
                    runtime.ingestion_events.get(str(kb.get("kb_id", "")), []),
                    key=lambda item: str(item.get("created_at", "")),
                    reverse=True,
                )[:2]
                for event in recent_events:
                    doc_id = str(event.get("doc_id", ""))
                    doc_title = next(
                        (
                            str(doc.get("title", "document"))
                            for doc in runtime.documents.get(str(kb.get("kb_id", "")), [])
                            if str(doc.get("doc_id", "")) == doc_id
                        ),
                        "document",
                    )
                    rows.append(
                        {
                            "activity_id": f"ingest-{event.get('event_id')}",
                            "type": "upload",
                            "description": f"Document {str(event.get('event_type', 'updated')).capitalize()}: {doc_title}",
                            "actor_name": user_name,
                            "created_at": event.get("created_at", _now_iso()),
                            "metadata": {"path": kb_path, "label": "Review KB", "kb_id": kb.get("kb_id")},
                        }
                    )

            for thread in _list_threads_for(principal, runtime):
                if not (
                    thread.get("created_by") == user_id
                    or any(str(kb_id) in owned_kb_ids for kb_id in thread.get("kb_ids", []))
                ):
                    continue
                thread_path = f"/author/community/{thread['thread_id']}"
                rows.append(
                    {
                        "activity_id": f"thread-{thread['thread_id']}",
                        "type": "thread",
                        "description": f"Discussion active around owned work: {thread['title']}",
                        "actor_name": thread.get("created_by_name", user_name),
                        "created_at": thread.get("updated_at", thread.get("created_at", _now_iso())),
                        "metadata": {"path": thread_path, "label": "Open discussion", "thread_id": thread["thread_id"]},
                    }
                )
                for msg in runtime.thread_messages.get(thread["thread_id"], [])[-3:]:
                    if msg.get("message_type") == "resolution":
                        rows.append(
                            {
                                "activity_id": f"resolution-{msg.get('message_id')}",
                                "type": "resolution",
                                "description": f"Thread resolved: {thread['title']}",
                                "actor_name": msg.get("author_name", "Moderator"),
                                "created_at": msg.get("created_at", _now_iso()),
                                "metadata": {"path": thread_path, "label": "View resolution", "thread_id": thread["thread_id"]},
                            }
                        )
                    elif msg.get("message_type") == "comment" and msg.get("author_id") != user_id:
                        rows.append(
                            {
                                "activity_id": f"comment-{msg.get('message_id')}",
                                "type": "thread",
                                "description": f"New reply on owned-work thread: {thread['title']}",
                                "actor_name": msg.get("author_name", "Participant"),
                                "created_at": msg.get("created_at", _now_iso()),
                                "metadata": {"path": thread_path, "label": "Open thread", "thread_id": thread["thread_id"]},
                            }
                        )

            for alert in runtime.drift_alerts:
                kb_id = str(alert.get("kb_id", ""))
                if kb_id and kb_id in owned_kb_ids:
                    rows.append(
                        {
                            "activity_id": f"alert-{alert.get('alert_id')}",
                            "type": "dispute",
                            "description": f"Drift alert needs review: {alert.get('kb_name', kb_id)}",
                            "actor_name": "Xpert",
                            "created_at": alert.get("detected_at", _now_iso()),
                            "metadata": {"path": f"/author/knowledgebases/{kb_id}", "label": "Review desk trust", "kb_id": kb_id},
                        }
                    )

            for dispute in runtime.disputes:
                thread_id = str(dispute.get("thread_id", ""))
                meta = runtime.thread_meta.get(thread_id, {})
                if any(str(kb_id) in owned_kb_ids for kb_id in meta.get("kb_ids", [])):
                    rows.append(
                        {
                            "activity_id": f"dispute-{dispute.get('dispute_id')}",
                            "type": "dispute",
                            "description": f"Dispute raised: {dispute.get('title', 'Discussion dispute')}",
                            "actor_name": dispute.get("raised_by_name", "Participant"),
                            "created_at": dispute.get("updated_at", dispute.get("created_at", _now_iso())),
                            "metadata": {"path": f"/author/community/{thread_id}", "label": "Review dispute", "thread_id": thread_id},
                        }
                    )

            rows.sort(key=lambda item: str(item.get("created_at", "")), reverse=True)
            return rows

        for sub in runtime.subscriptions.get(user_id, []):
            aid = str(sub.get("author_id", "")).strip()
            if not aid:
                continue
            aname = runtime.users.get(aid, {}).get("name", aid)
            rows.append(
                {
                    "activity_id": f"sub-{aid}-{sub.get('subscribed_at', '')}",
                    "type": "query",
                    "description": f"Subscribed to publisher: {aname}",
                    "actor_name": user_name,
                    "created_at": sub.get("subscribed_at", _now_iso()),
                    "metadata": {"path": f"/public/authors/{aid}", "label": "View site", "author_id": aid},
                }
            )

        for chat in runtime.chat_rooms.values():
            if not _chat_visible_to(principal, chat):
                continue
            kb_id = str(chat.get("kb_id", "") or "")
            kb_name = str(runtime.kb_records.get(kb_id, {}).get("name", kb_id or "Desk"))
            chat_path = f"{prefix}/query/chats/{chat.get('chat_id')}"
            rows.append(
                {
                    "activity_id": f"chat-{chat.get('chat_id')}",
                    "type": "query",
                    "description": f"New chat created: {chat.get('title', 'New chat')}",
                    "actor_name": user_name,
                    "created_at": chat.get("created_at", _now_iso()),
                    "metadata": {"path": chat_path, "label": "Open chat", "chat_id": chat.get("chat_id"), "kb_id": kb_id},
                }
            )
            assistant_messages = [msg for msg in runtime.chat_messages.get(str(chat.get("chat_id", "")), []) if msg.get("role") == "assistant"]
            if assistant_messages:
                latest = assistant_messages[-1]
                rows.append(
                    {
                        "activity_id": f"answer-{latest.get('message_id')}",
                        "type": "query",
                        "description": f"Query answered in {kb_name}",
                        "actor_name": "Xpert",
                        "created_at": latest.get("created_at", _now_iso()),
                        "metadata": {"path": chat_path, "label": "Review answer", "chat_id": chat.get("chat_id"), "kb_id": kb_id},
                    }
                )

        for thread in _list_threads_for(principal, runtime):
            thread_path = f"{prefix}/community/{thread['thread_id']}"
            if thread.get("created_by") == user_id:
                rows.append(
                    {
                        "activity_id": f"thread-{thread['thread_id']}",
                        "type": "thread",
                        "description": f"Thread created: {thread['title']}",
                        "actor_name": thread.get("created_by_name", user_name),
                        "created_at": thread.get("created_at", _now_iso()),
                        "metadata": {"path": thread_path, "label": "Open thread", "thread_id": thread["thread_id"]},
                    }
                )
            for msg in runtime.thread_messages.get(thread["thread_id"], []):
                if msg.get("message_type") == "resolution":
                    rows.append(
                        {
                            "activity_id": f"resolution-{msg.get('message_id')}",
                            "type": "resolution",
                            "description": f"Thread resolved by {msg.get('author_name', 'Moderator')}: {thread['title']}",
                            "actor_name": msg.get("author_name", "Moderator"),
                            "created_at": msg.get("created_at", _now_iso()),
                            "metadata": {"path": thread_path, "label": "View resolution", "thread_id": thread["thread_id"]},
                        }
                    )
                elif msg.get("author_id") == user_id and msg.get("message_type") == "comment":
                    rows.append(
                        {
                            "activity_id": f"reply-{msg.get('message_id')}",
                            "type": "thread",
                            "description": f"Reply added in {thread['title']}",
                            "actor_name": msg.get("author_name", user_name),
                            "created_at": msg.get("created_at", _now_iso()),
                            "metadata": {"path": thread_path, "label": "Open discussion", "thread_id": thread["thread_id"]},
                        }
                    )

        rows.sort(key=lambda item: str(item.get("created_at", "")), reverse=True)
        return rows

    def _admin_analytics_payload(runtime: WebApiState, *, days: int) -> Dict[str, Any]:
        window = max(1, min(int(days or 30), 365))
        cache_key = f"admin.analytics:{window}"
        now_ts = time.time()
        cached = runtime.analytics_cache.get(cache_key)
        if cached and float(cached.get("expires_at", 0.0)) > now_ts:
            return dict(cached.get("payload") or {})
        payload = _admin_compute_analytics(runtime, days=window)
        runtime.analytics_cache[cache_key] = {
            "expires_at": now_ts + 30.0,
            "payload": payload,
        }
        return payload

    @app.get("/api/admin/analytics/overview")
    def admin_analytics_overview(request: Request, days: int = Query(default=30, ge=1, le=365)) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _session_principal(runtime, request)
        if not principal or principal.get("auth_type") != "user":
            raise HTTPException(status_code=401, detail="Not authenticated")
        if not _principal_is_admin(principal):
            raise HTTPException(status_code=403, detail="Admin only")
        _apply_rate_limit(runtime, request, bucket="admin.read")
        payload = _admin_analytics_payload(runtime, days=days)
        return {"window_days": payload.get("window_days"), "generated_at": payload.get("generated_at"), "overview": payload.get("overview")}

    @app.get("/api/admin/analytics/traffic")
    def admin_analytics_traffic(request: Request, days: int = Query(default=30, ge=1, le=365)) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _session_principal(runtime, request)
        if not principal or principal.get("auth_type") != "user":
            raise HTTPException(status_code=401, detail="Not authenticated")
        if not _principal_is_admin(principal):
            raise HTTPException(status_code=403, detail="Admin only")
        _apply_rate_limit(runtime, request, bucket="admin.read")
        payload = _admin_analytics_payload(runtime, days=days)
        return {"window_days": payload.get("window_days"), "generated_at": payload.get("generated_at"), "traffic": payload.get("traffic")}

    @app.get("/api/admin/analytics/users")
    def admin_analytics_users(request: Request, days: int = Query(default=30, ge=1, le=365)) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _session_principal(runtime, request)
        if not principal or principal.get("auth_type") != "user":
            raise HTTPException(status_code=401, detail="Not authenticated")
        if not _principal_is_admin(principal):
            raise HTTPException(status_code=403, detail="Admin only")
        _apply_rate_limit(runtime, request, bucket="admin.read")
        payload = _admin_analytics_payload(runtime, days=days)
        return {"window_days": payload.get("window_days"), "generated_at": payload.get("generated_at"), "users": payload.get("users")}

    @app.get("/api/admin/analytics/content")
    def admin_analytics_content(request: Request, days: int = Query(default=30, ge=1, le=365)) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _session_principal(runtime, request)
        if not principal or principal.get("auth_type") != "user":
            raise HTTPException(status_code=401, detail="Not authenticated")
        if not _principal_is_admin(principal):
            raise HTTPException(status_code=403, detail="Admin only")
        _apply_rate_limit(runtime, request, bucket="admin.read")
        payload = _admin_analytics_payload(runtime, days=days)
        return {"window_days": payload.get("window_days"), "generated_at": payload.get("generated_at"), "content": payload.get("content")}

    @app.get("/api/admin/analytics/assistant")
    def admin_analytics_assistant(request: Request, days: int = Query(default=30, ge=1, le=365)) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _session_principal(runtime, request)
        if not principal or principal.get("auth_type") != "user":
            raise HTTPException(status_code=401, detail="Not authenticated")
        if not _principal_is_admin(principal):
            raise HTTPException(status_code=403, detail="Admin only")
        _apply_rate_limit(runtime, request, bucket="admin.read")
        payload = _admin_analytics_payload(runtime, days=days)
        return {"window_days": payload.get("window_days"), "generated_at": payload.get("generated_at"), "assistant": payload.get("assistant")}

    @app.get("/api/admin/analytics/revenue")
    def admin_analytics_revenue(request: Request, days: int = Query(default=30, ge=1, le=365)) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _session_principal(runtime, request)
        if not principal or principal.get("auth_type") != "user":
            raise HTTPException(status_code=401, detail="Not authenticated")
        if not _principal_is_admin(principal):
            raise HTTPException(status_code=403, detail="Admin only")
        _apply_rate_limit(runtime, request, bucket="admin.read")
        payload = _admin_analytics_payload(runtime, days=days)
        return {"window_days": payload.get("window_days"), "generated_at": payload.get("generated_at"), "revenue": payload.get("revenue")}

    @app.get("/api/admin/analytics/funnels")
    def admin_analytics_funnels(request: Request, days: int = Query(default=30, ge=1, le=365)) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _session_principal(runtime, request)
        if not principal or principal.get("auth_type") != "user":
            raise HTTPException(status_code=401, detail="Not authenticated")
        if not _principal_is_admin(principal):
            raise HTTPException(status_code=403, detail="Admin only")
        _apply_rate_limit(runtime, request, bucket="admin.read")
        payload = _admin_analytics_payload(runtime, days=days)
        return {"window_days": payload.get("window_days"), "generated_at": payload.get("generated_at"), "funnels": payload.get("funnels")}

    @app.get("/api/trust/dashboard/activity")
    def dashboard_activity(request: Request) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="trust.read")
        return _dashboard_activity_rows(runtime, principal)[:12]

    @app.get("/api/billing/plans")
    def billing_plans(request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        _ = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="billing.read")
        return {
            "plans": [
                {
                    "plan_id": "credits-flex",
                    "name": "AI Credits (Flex)",
                    "credits_per_usd": _billing_credits_per_usd(),
                    "description": "Buy credits in any quantity. Credits are spent only on desk-linked assistant chat requests.",
                    "included_features": [
                        "Desk-scoped assistant chat",
                        "Usage and monitoring dashboard",
                        "Publisher-attributed spend tracking",
                    ],
                }
            ],
            "spend_rules_public": {
                "paid_surface": "knowledge_desk_chat_only",
                "experience_desks_paid": False,
                "trial_information_desks_daily_credits": _billing_trial_daily_credits(),
                "tokens_per_credit": _billing_tokens_per_credit(),
                "reference_usd_per_credit": str(reference_usd_per_credit()),
                "metering_model": "openai_list_price_to_credits",
            },
            "checkout": {"status": "coming_soon", "message": "Payment gateway integration is not connected yet."},
            "billing_mode": {
                "enforcement_enabled": _billing_enforce_chat_credits(),
                "simulation_mode": _billing_simulation_mode(),
            },
        }

    @app.get("/api/billing/credits")
    def billing_credits(request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="billing.read")
        uid = str(principal.get("user_id", ""))
        wallet = _billing_get_wallet(runtime, uid)
        lots = _billing_list_purchase_lots(runtime, uid, limit=120)
        return {
            "wallet": {
                "purchased_total": wallet.purchased_credits,
                "purchased_used": wallet.purchased_credits_used,
                "purchased_available": wallet.purchased_credits_available,
                "trial_daily": wallet.trial_credits_daily,
                "trial_used_today": wallet.trial_credits_used_today,
                "trial_available_today": wallet.trial_credits_available_today,
                "trial_reset_date": wallet.trial_credits_reset_date,
                "updated_at": wallet.updated_at,
            },
            "purchase_lots": lots,
            "checkout": {"status": "coming_soon"},
            "display": {
                "show_infinite_credits": _billing_simulation_mode(),
                "beta_message": (
                    "Beta simulation mode: credits are shown as unlimited so everyone can explore the platform. "
                    "Usage debits are recorded with full metering metadata; publisher earnings accrual is skipped "
                    "until enforcement is enabled (live revenue mode)."
                ),
            },
        }

    @app.post("/api/billing/query-readiness")
    def billing_query_readiness(body: BillingQueryReadinessBody, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="billing.read")
        chat = runtime.chat_rooms.get(body.chat_id)
        if not chat or not _chat_visible_to(principal, chat):
            raise HTTPException(status_code=404, detail="Chat not found")
        scoped_kbs = [str(chat.get("kb_id", "")).strip()] if str(chat.get("kb_id", "")).strip() else []
        out = _billing_query_readiness(
            runtime,
            principal=principal,
            chat_id=str(chat.get("chat_id", "")),
            scoped_kbs=scoped_kbs,
            query_text=body.query,
        )
        out["chat_id"] = str(chat.get("chat_id", ""))
        return out

    @app.post("/api/billing/credits/quote")
    def billing_quote(body: BillingQuoteBody, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        _ = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="billing.read")
        return _billing_quote_for_credits(credits=body.credits, region_code=body.region_code)

    @app.post("/api/billing/credits/purchase-intent")
    def billing_purchase_intent(body: BillingPurchaseIntentBody, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="billing.write")
        quote = _billing_quote_for_credits(credits=body.credits, region_code=body.region_code)
        lot = _billing_create_purchase_lot(
            runtime,
            user_id=str(principal.get("user_id", "")),
            credits_added=int(quote["credits"]),
            unit_price_usd=Decimal(str(quote["unit_price_usd"])),
            tax_rate_pct=Decimal(str(quote["tax_rate_pct"])),
            gateway_fee_rate_pct=Decimal(str(quote["gateway_rate_pct"])),
            gateway_fee_fixed_usd=Decimal(str(quote["gateway_fixed_usd"])),
            currency=str(quote["currency"]),
            region_code=str(quote["region_code"]),
            status="pending_checkout",
            payment_provider="coming_soon",
            metadata={"checkout_status": "placeholder"},
        )
        _emit_analytics(
            runtime,
            event_type="billing.purchase.intent",
            tenant_id=str(principal.get("tenant_id", "")),
            actor_id=str(principal.get("user_id", "")),
            actor_role=str(principal.get("role", "")),
            metadata={
                "lot_id": lot.lot_id,
                "credits": int(quote["credits"]),
                "total_cents": int(quote["total_cents"]),
                "region_code": str(quote["region_code"]),
            },
            source="billing",
        )
        _persist_runtime_state(runtime)
        return {
            "lot_id": lot.lot_id,
            "status": "coming_soon",
            "message": "Checkout is coming soon. A placeholder purchase intent has been recorded.",
            "quote": quote,
        }

    @app.get("/api/billing/usage")
    def billing_usage(request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="billing.read")
        uid = str(principal.get("user_id", ""))
        wallet = _billing_get_wallet(runtime, uid)
        debits = _billing_list_usage_debits(runtime, user_id=uid, limit=2000)
        total_spent = sum(int(item.get("debit_credits") or 0) for item in debits)
        simulation_mode = _billing_simulation_mode()
        denominator = max(1, int(wallet.purchased_credits or 0))
        usage_pct = round(min(100.0, (float(wallet.purchased_credits_used) / float(denominator)) * 100.0), 2)
        by_publisher: Dict[str, Dict[str, Any]] = {}
        by_kb: Dict[str, Dict[str, Any]] = {}
        for item in debits:
            pub_id = str(item.get("owner_user_id") or "unknown")
            credits = int(item.get("debit_credits") or 0)
            pub = by_publisher.setdefault(pub_id, {"publisher_user_id": pub_id, "publisher_name": "Publisher", "credits": 0})
            pub_user = runtime.users.get(pub_id, {})
            pub["publisher_name"] = str(pub_user.get("name", "Publisher"))
            pub["credits"] += credits
            kb_id = str(item.get("kb_id") or "")
            if kb_id:
                kb = by_kb.setdefault(kb_id, {"kb_id": kb_id, "kb_name": kb_id, "credits": 0, "publisher_user_id": pub_id})
                kb_rec = runtime.kb_records.get(kb_id, {})
                kb["kb_name"] = str(kb_rec.get("name", kb_id))
                kb["credits"] += credits
        top_publishers = sorted(by_publisher.values(), key=lambda r: int(r.get("credits", 0)), reverse=True)
        top_kbs = sorted(by_kb.values(), key=lambda r: int(r.get("credits", 0)), reverse=True)
        purchased_total = int(wallet.purchased_credits or 0)
        purchased_used = int(wallet.purchased_credits_used or 0)
        return {
            "progress": {
                "usage_percent": usage_pct,
                # Purchased-pool progress (matches usage_percent = purchased_used / max(1, purchased_total)).
                "purchased_credits_used": purchased_used,
                "spent_credits": total_spent,
                "total_purchased_credits": purchased_total,
                "simulation_mode": simulation_mode,
                "display_total": ("∞" if simulation_mode else str(purchased_total)),
            },
            "by_publisher": top_publishers[:20],
            "by_content": top_kbs[:40],
            "recent_debits": debits[:120],
        }

    @app.get("/api/publisher/earnings")
    def publisher_earnings(request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="billing.read")
        role = _canonical_role(str(principal.get("role", "")))
        if role not in {"author", "admin"}:
            raise HTTPException(status_code=403, detail="Publisher earnings are available for approved publishers only.")
        uid = str(principal.get("user_id", ""))
        rows = _billing_list_publisher_earnings(runtime, publisher_user_id=uid, limit=5000)
        total_cents = sum(int(r.get("payout_cents") or 0) for r in rows)
        gross_cents = sum(int(r.get("gross_cents") or 0) for r in rows)
        by_consumer: Dict[str, int] = {}
        for r in rows:
            cid = str(r.get("consumer_user_id") or "")
            by_consumer[cid] = by_consumer.get(cid, 0) + int(r.get("payout_cents") or 0)
        daily_rows = _aggregate_publisher_earnings_by_calendar_day(rows, max_days=120)
        return {
            "summary": {
                "dummy_total_usd": round(total_cents / 100.0, 2),
                "dummy_gross_usd": round(gross_cents / 100.0, 2),
                "consumer_count": len([k for k in by_consumer.keys() if k]),
            },
            "rows": daily_rows,
            "beta_notice": (
                "Earnings shown are dummy during beta to showcase the future payout model. "
                "When the platform launches, you will begin earning in this or a better model, "
                "and 10-20% of your final beta dummy earnings may be awarded as a launch reward."
            ),
            "simulation_mode": _billing_simulation_mode(),
        }

    @app.get("/api/publisher/payout-profile")
    def publisher_payout_profile(request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="billing.read")
        role = _canonical_role(str(principal.get("role", "")))
        if role not in {"author", "admin"}:
            raise HTTPException(status_code=403, detail="Bank account setup is available for approved publishers only.")
        uid = str(principal.get("user_id", ""))
        row = _billing_get_payout_profile(runtime, publisher_user_id=uid)
        return row or {
            "publisher_user_id": uid,
            "account_holder_name": "",
            "bank_name": "",
            "account_last4": "",
            "ifsc_or_routing_hint": "",
            "country_code": "IN",
            "verification_status": "pending",
            "notes": "",
            "updated_at": _now_iso(),
        }

    @app.patch("/api/publisher/payout-profile")
    def patch_publisher_payout_profile(body: BillingPayoutProfileBody, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="billing.write")
        role = _canonical_role(str(principal.get("role", "")))
        if role not in {"author", "admin"}:
            raise HTTPException(status_code=403, detail="Bank account setup is available for approved publishers only.")
        uid = str(principal.get("user_id", ""))
        payload = {
            "account_holder_name": body.account_holder_name.strip(),
            "bank_name": body.bank_name.strip(),
            "account_last4": body.account_last4.strip()[-4:],
            "ifsc_or_routing_hint": body.ifsc_or_routing_hint.strip(),
            "country_code": body.country_code.strip().upper() or "IN",
            "verification_status": "pending",
            "notes": body.notes.strip(),
        }
        row = _billing_upsert_payout_profile(runtime, publisher_user_id=uid, payload=payload)
        _persist_runtime_state(runtime)
        return row

    @app.get("/api/publisher/withdrawals")
    def publisher_withdrawals(request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="billing.read")
        role = _canonical_role(str(principal.get("role", "")))
        if role not in {"author", "admin"}:
            raise HTTPException(status_code=403, detail="Withdrawal history is available for approved publishers only.")
        uid = str(principal.get("user_id", ""))
        rows = list(runtime.billing_publisher_withdrawals.get(uid, []))
        rows.sort(key=lambda r: str(r.get("requested_at", "")), reverse=True)
        total_cents = sum(int(r.get("amount_cents") or 0) for r in rows if str(r.get("status", "")).lower() in {"processing", "paid"})
        return {
            "summary": {
                "total_withdrawn_usd": round(total_cents / 100.0, 2),
                "request_count": len(rows),
            },
            "rows": rows[:200],
            "status": "coming_soon",
            "message": "Withdrawals history integration is in progress. Live rail settlement will appear here.",
        }

    @app.get("/api/admin/billing/reconcile/{consumer_user_id}")
    def admin_reconcile_billing(consumer_user_id: str, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="billing.read")
        if not _principal_is_admin(principal):
            raise HTTPException(status_code=403, detail="Admin only")
        uid = str(consumer_user_id).strip()
        debits = _billing_list_usage_debits(runtime, user_id=uid, limit=5000)
        lots = _billing_list_purchase_lots(runtime, uid, limit=1)
        lot = lots[0] if lots else None
        if not lot:
            return {"consumer_user_id": uid, "rows": [], "undistributed_cents": 0, "message": "No purchase lots found"}
        pseudo_lot = PurchaseLot(
            lot_id=str(lot.get("lot_id", "")),
            user_id=uid,
            credits_added=max(1, int(lot.get("credits_added") or 1)),
            unit_price_cents=int(lot.get("unit_price_cents") or 0),
            subtotal_cents=int(lot.get("subtotal_cents") or 0),
            tax_cents=int(lot.get("tax_cents") or 0),
            gateway_fee_cents=int(lot.get("gateway_fee_cents") or 0),
            total_cents=int(lot.get("total_cents") or 0),
            currency=str(lot.get("currency") or "USD"),
            region_code=str(lot.get("region_code") or "GLOBAL"),
            status=str(lot.get("status") or "pending"),
            payment_provider=str(lot.get("payment_provider") or "coming_soon"),
            created_at=str(lot.get("created_at") or _billing_now_iso()),
            updated_at=str(lot.get("updated_at") or _billing_now_iso()),
            metadata=dict(lot.get("metadata") or {}),
        )
        debit_rows: List[UsageDebit] = []
        for d in debits:
            debit_rows.append(
                UsageDebit(
                    debit_id=str(d.get("debit_id") or ""),
                    user_id=uid,
                    tenant_id=str(d.get("tenant_id") or ""),
                    query_id=str(d.get("query_id") or ""),
                    chat_id=str(d.get("chat_id") or "") or None,
                    kb_id=str(d.get("kb_id") or "") or None,
                    owner_user_id=str(d.get("owner_user_id") or "") or None,
                    debit_credits=int(d.get("debit_credits") or 0),
                    debit_source=str(d.get("debit_source") or ""),
                    input_tokens=int(d.get("input_tokens") or 0),
                    output_tokens=int(d.get("output_tokens") or 0),
                    total_tokens=int(d.get("total_tokens") or 0),
                    idempotency_key=str(d.get("idempotency_key") or ""),
                    created_at=str(d.get("created_at") or _billing_now_iso()),
                    metadata=dict(d.get("metadata") or {}),
                )
            )
        trust_map: Dict[str, int] = {}
        for d in debits:
            kid = str(d.get("kb_id") or "").strip()
            if kid:
                trust_map[kid] = _trust_payout_pct_for_kb(runtime, kid)
        rows, undistributed = settle_consumer_usage_to_publishers(
            purchase_lot=pseudo_lot,
            debits=debit_rows,
            views_by_kb={str(k): int((runtime.kb_records.get(str(k), {}) or {}).get("unique_view_count") or 0) for k in runtime.kb_records.keys()},
            view_threshold_start=_billing_view_threshold_start(),
            threshold_step=_billing_view_threshold_step(),
            trust_payout_pct_by_kb=trust_map,
            use_view_based_payout=_billing_use_view_based_payout(),
        )
        total_payout = sum(int(r.get("payout_cents") or 0) for r in rows)
        if total_payout + int(undistributed) > int(pseudo_lot.subtotal_cents):
            raise HTTPException(status_code=500, detail="Invariant violation: payout exceeded lot subtotal")
        return {
            "consumer_user_id": uid,
            "lot_id": pseudo_lot.lot_id,
            "rows": rows,
            "undistributed_cents": int(undistributed),
            "subtotal_cents": int(pseudo_lot.subtotal_cents),
            "total_payout_cents": int(total_payout),
        }

    @app.get("/api/metering/usage")
    def usage_events(request: Request) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="metering.read")
        return [item for item in runtime.usage_events if item.get("tenant_id") == principal["tenant_id"]]

    @app.get("/api/webhooks/events")
    def webhook_events(request: Request) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="webhook.read")
        return [item for item in runtime.webhook_events if item.get("tenant_id") == principal["tenant_id"]]

    _ensure_upload_dirs()
    app.mount("/api/uploads", StaticFiles(directory=str(_uploads_root())), name="user_uploads")

    return app


app = create_app()
