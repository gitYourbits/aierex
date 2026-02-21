from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
import hashlib
import hmac
import json
import os
import secrets
import time
from typing import Any, Dict, List, Optional
from uuid import uuid4

from fastapi import FastAPI, File, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from expertease.api import (
    ExperteaseService,
    FeedbackRequest,
    IngestRequest,
    QueryRequest,
    ThreadRequest,
    ThreadResolveRequest,
)
from expertease.impl import (
    InMemoryCommunityStore,
    InMemoryMetadataStore,
    InMemoryThreadIndex,
    InMemoryTrustGraph,
    IndexedKnowledgeBase,
    build_indexed_pipeline,
)
from expertease.trust_store import SqliteTrustStore


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _env_true(name: str, default: bool = False) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _hash_password(password: str, *, salt: Optional[str] = None) -> str:
    salt = salt or secrets.token_hex(16)
    digest = hashlib.sha256(f"{salt}:{password}".encode("utf-8")).hexdigest()
    return f"{salt}${digest}"


def _verify_password(password: str, password_hash: str) -> bool:
    if "$" not in password_hash:
        return False
    salt, expected = password_hash.split("$", 1)
    actual = hashlib.sha256(f"{salt}:{password}".encode("utf-8")).hexdigest()
    return hmac.compare_digest(actual, expected)


def _create_session(state: "WebApiState", user: Dict[str, Any]) -> str:
    token = secrets.token_urlsafe(32)
    state.sessions[token] = {
        "user_id": user["user_id"],
        "tenant_id": user["tenant_id"],
        "role": user["role"],
        "expires_at": time.time() + 60 * 60 * 24,
    }
    return token


def _seed_auth(state: "WebApiState") -> None:
    state.tenants = {
        "t-001": {
            "tenant_id": "t-001",
            "name": "Expertease Labs",
            "domain": "expertease.ai",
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
            "email": "aisha@expertease.ai",
            "tenant_id": "t-001",
            "role": "admin",
            "reputation_score": 94,
            "trust_tier": "verified",
        },
        {
            "user_id": "u-002",
            "name": "Marcus Chen",
            "email": "marcus@expertease.ai",
            "tenant_id": "t-001",
            "role": "expert",
            "reputation_score": 82,
            "trust_tier": "trusted",
        },
    ]
    for item in seed_users:
        state.users[item["user_id"]] = {
            **item,
            "password_hash": _hash_password("demo12345"),
            "created_at": _now_iso(),
        }


class AskBody(BaseModel):
    query: str
    options: Dict[str, Any] = Field(default_factory=dict)
    user_id: Optional[str] = None
    session_id: Optional[str] = None
    tenant_id: str = "t-001"


class FeedbackBody(BaseModel):
    query_id: str
    score: float
    correction: Optional[str] = None


class SignupBody(BaseModel):
    name: str
    email: str
    password: str
    tenant_id: str = "t-001"
    role: str = "member"


class LoginBody(BaseModel):
    email: str
    password: str
    tenant_id: Optional[str] = None


class CreateKbBody(BaseModel):
    name: str
    description: str = ""
    domain: str = "General"
    tags: List[str] = Field(default_factory=list)
    tenant_id: str = "t-001"


class CreateThreadBody(BaseModel):
    title: str
    kb_ids: List[str] = Field(default_factory=list)
    atom_ids: List[str] = Field(default_factory=list)
    tags: List[str] = Field(default_factory=list)
    created_by: str = "u-001"
    created_by_name: str = "User"


class ResolveThreadBody(BaseModel):
    note: str = "Resolved by reviewer."


class PostMessageBody(BaseModel):
    content: str
    author_id: str = "u-001"
    author_name: str = "User"


@dataclass
class WebApiState:
    service: ExperteaseService
    kb_records: Dict[str, Dict[str, Any]] = field(default_factory=dict)
    documents: Dict[str, List[Dict[str, Any]]] = field(default_factory=dict)
    ingestion_events: Dict[str, List[Dict[str, Any]]] = field(default_factory=dict)
    query_cache_keys: Dict[str, str] = field(default_factory=dict)
    thread_messages: Dict[str, List[Dict[str, Any]]] = field(default_factory=dict)
    thread_meta: Dict[str, Dict[str, Any]] = field(default_factory=dict)
    drift_alerts: List[Dict[str, Any]] = field(default_factory=list)
    disputes: List[Dict[str, Any]] = field(default_factory=list)
    audit_log: List[Dict[str, Any]] = field(default_factory=list)
    usage_events: List[Dict[str, Any]] = field(default_factory=list)
    webhook_events: List[Dict[str, Any]] = field(default_factory=list)
    rate_limit_windows: Dict[str, Dict[str, float]] = field(default_factory=dict)
    users: Dict[str, Dict[str, Any]] = field(default_factory=dict)
    sessions: Dict[str, Dict[str, Any]] = field(default_factory=dict)
    tenants: Dict[str, Dict[str, Any]] = field(default_factory=dict)
    trust_store: Optional[SqliteTrustStore] = None


def _build_service() -> WebApiState:
    kb = IndexedKnowledgeBase()
    thread_index = InMemoryThreadIndex()
    trust_graph = InMemoryTrustGraph()
    community_store = InMemoryCommunityStore()
    metadata_store = InMemoryMetadataStore()
    pipeline = build_indexed_pipeline(
        kb=kb,
        thread_index=thread_index,
        trust_graph=trust_graph,
        community_store=community_store,
        metadata_store=metadata_store,
    )
    service = ExperteaseService(
        kb=kb,
        query_engine=pipeline.query_engine,
        retrieval_engine=pipeline.retrieval_engine,
        analysis_engine=pipeline.analysis_engine,
        brain=pipeline.brain,
        community=pipeline.community,
    )
    state = WebApiState(service=service)
    trust_db_path = os.getenv("EXPERTEASE_TRUST_DB_PATH", ".tmp/expertease_trust.db")
    state.trust_store = SqliteTrustStore(trust_db_path)
    if _env_true("EXPERTEASE_SEED_AUTH_DEMO", default=True):
        _seed_auth(state)
    if _env_true("EXPERTEASE_SEED_DEMO_DATA", default=True):
        _seed_data(state)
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
            "tenant_id": "t-001",
            "created_at": _now_iso(),
            "updated_at": _now_iso(),
            "last_activity": _now_iso(),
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
    return {
        "tenant_id": str(user["tenant_id"]),
        "role": str(user["role"]),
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
                "role": keys[api_key]["role"],
                "user_id": "api-key",
                "auth_type": "api_key",
            }
        else:
            principal = {
                "tenant_id": request.headers.get("x-tenant-id", "t-001"),
                "role": request.headers.get("x-role", "admin"),
                "user_id": request.headers.get("x-user-id", "u-001"),
                "auth_type": "dev_header",
            }
    if tenant_id and principal["tenant_id"] != tenant_id:
        raise HTTPException(status_code=403, detail="Tenant mismatch")
    if require_write and principal["role"] not in {"writer", "admin", "expert", "member"}:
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
    state.usage_events.append(
        {
            "event_id": f"u-{uuid4().hex[:10]}",
            "event_type": event_type,
            "tenant_id": tenant_id,
            "actor_id": actor_id,
            "metadata": metadata or {},
            "created_at": _now_iso(),
        }
    )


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


def _project_trust_views(state: WebApiState, tenant_id: str) -> None:
    store = state.trust_store
    if not store:
        return
    now = _now_iso()

    drift_rows = store.list_rows("drift_alerts", tenant_id)
    dispute_rows = store.list_rows("disputes", tenant_id)
    drift_count = len(drift_rows)
    dispute_count = len(dispute_rows)

    author_rows: List[Dict[str, Any]] = []
    for user in state.users.values():
        if user.get("tenant_id") != tenant_id:
            continue
        if user.get("role") not in {"expert", "admin"}:
            continue
        rep = state.service.reputation(user["user_id"])
        score = int(user.get("reputation_score", 50))
        author_rows.append(
            {
                "tenant_id": tenant_id,
                "author_id": user["user_id"],
                "name": user["name"],
                "trust_score": score,
                "trust_tier": user.get("trust_tier", "provisional"),
                "domain": "General",
                "doc_count": len(
                    [
                        kb
                        for kb in state.kb_records.values()
                        if kb.get("owner_id") == user["user_id"] and kb.get("tenant_id") == tenant_id
                    ]
                ),
                "validated_claims": int(rep.get("accepted", 0)),
                "contested_claims": int(rep.get("rejected", 0)),
                "trend": 0,
                "score_history": json.dumps(
                    [
                        {"date": "W1", "score": max(1, score - 2)},
                        {"date": "W2", "score": score},
                    ]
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
        score = int(kb.get("trust_score", 50))
        kb_rows.append(
            {
                "tenant_id": tenant_id,
                "kb_id": kb["kb_id"],
                "kb_name": kb["name"],
                "trust_score": score,
                "trust_tier": kb.get("trust_tier", "provisional"),
                "doc_count": int(kb.get("doc_count", 0)),
                "contested_count": dispute_count,
                "drift_alerts": drift_count,
                "trend": 0,
                "score_history": json.dumps(
                    [
                        {"date": "W1", "score": max(1, score - 3)},
                        {"date": "W2", "score": score},
                    ]
                ),
                "created_at": kb.get("created_at", now),
                "updated_at": now,
            }
        )
    store.replace_rows("trust_kbs", tenant_id, kb_rows)

    user_rows: List[Dict[str, Any]] = []
    for user in state.users.values():
        if user.get("tenant_id") != tenant_id:
            continue
        rep = state.service.reputation(user["user_id"])
        accepted = int(rep.get("accepted", 0))
        rejected = int(rep.get("rejected", 0))
        user_rows.append(
            {
                "tenant_id": tenant_id,
                "user_id": user["user_id"],
                "name": user["name"],
                "role": user.get("role", "member"),
                "trust_tier": user.get("trust_tier", "provisional"),
                "score": int(user.get("reputation_score", 50)),
                "trend": 0,
                "accepted": accepted,
                "rejected": rejected,
                "total_validations": accepted + rejected,
                "expertise_domains": json.dumps(["General"]),
                "last_active": user.get("created_at", now),
                "created_at": user.get("created_at", now),
                "updated_at": now,
            }
        )
    store.replace_rows("trust_users", tenant_id, user_rows)

    kpi_rows = [
        {
            "tenant_id": tenant_id,
            "label": "Active KBs",
            "value": len(kb_rows),
            "trend": "up",
            "icon": "database",
            "created_at": now,
            "updated_at": now,
        },
        {
            "tenant_id": tenant_id,
            "label": "Contested Threads",
            "value": dispute_count,
            "trend": "stable",
            "icon": "alert-triangle",
            "created_at": now,
            "updated_at": now,
        },
        {
            "tenant_id": tenant_id,
            "label": "Drift Alerts",
            "value": drift_count,
            "trend": "up",
            "icon": "activity",
            "created_at": now,
            "updated_at": now,
        },
        {
            "tenant_id": tenant_id,
            "label": "Answers Today",
            "value": len(state.query_cache_keys),
            "trend": "up",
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
    app = FastAPI(title="Expertease Web API", version="0.1.0")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.state.runtime = _build_service()

    def _public_user(user: Dict[str, Any]) -> Dict[str, Any]:
        return {
            "user_id": user["user_id"],
            "name": user["name"],
            "email": user["email"],
            "role": user["role"],
            "tenant_id": user["tenant_id"],
            "reputation_score": user.get("reputation_score", 50),
            "trust_tier": user.get("trust_tier", "provisional"),
        }

    @app.post("/api/auth/signup")
    def signup(body: SignupBody) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        email = body.email.strip().lower()
        if any(u["email"].lower() == email for u in runtime.users.values()):
            raise HTTPException(status_code=409, detail="Email already exists")
        if len(body.password) < 8:
            raise HTTPException(status_code=400, detail="Password must be at least 8 characters")
        if body.tenant_id not in runtime.tenants:
            runtime.tenants[body.tenant_id] = {
                "tenant_id": body.tenant_id,
                "name": body.tenant_id,
                "domain": "",
                "plan": "starter",
            }
        user_id = f"u-{uuid4().hex[:8]}"
        role = body.role if body.role in {"member", "expert", "admin"} else "member"
        user = {
            "user_id": user_id,
            "name": body.name.strip(),
            "email": email,
            "role": role,
            "tenant_id": body.tenant_id,
            "reputation_score": 50,
            "trust_tier": "provisional",
            "password_hash": _hash_password(body.password),
            "created_at": _now_iso(),
        }
        runtime.users[user_id] = user
        token = _create_session(runtime, user)
        return {
            "access_token": token,
            "token_type": "bearer",
            "user": _public_user(user),
            "tenant": runtime.tenants[user["tenant_id"]],
        }

    @app.post("/api/auth/login")
    def login(body: LoginBody) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        email = body.email.strip().lower()
        user = next((u for u in runtime.users.values() if u["email"].lower() == email), None)
        if not user or not _verify_password(body.password, user["password_hash"]):
            raise HTTPException(status_code=401, detail="Invalid credentials")
        if body.tenant_id and user["tenant_id"] != body.tenant_id:
            raise HTTPException(status_code=403, detail="Tenant mismatch")
        token = _create_session(runtime, user)
        return {
            "access_token": token,
            "token_type": "bearer",
            "user": _public_user(user),
            "tenant": runtime.tenants.get(user["tenant_id"], {"tenant_id": user["tenant_id"]}),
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
        return {
            "user": _public_user(user),
            "tenant": runtime.tenants.get(user["tenant_id"], {"tenant_id": user["tenant_id"]}),
        }

    @app.get("/api/auth/tenants")
    def tenants() -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        return list(runtime.tenants.values())

    @app.get("/api/health")
    def health() -> Dict[str, str]:
        return {"status": "ok"}

    @app.get("/api/knowledgebases")
    def list_kbs(request: Request) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="kb.read")
        return [item for item in runtime.kb_records.values() if item.get("tenant_id") == principal["tenant_id"]]

    @app.post("/api/knowledgebases")
    def create_kb(body: CreateKbBody, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=body.tenant_id, require_write=True)
        _apply_rate_limit(runtime, request, bucket="kb.write")
        principal_user = runtime.users.get(principal.get("user_id", ""))
        kb_id = f"kb-{uuid4().hex[:8]}"
        payload = {
            "kb_id": kb_id,
            "name": body.name,
            "description": body.description,
            "owner_id": principal.get("user_id", "u-001"),
            "owner_name": (principal_user["name"] if principal_user else "User"),
            "domain": body.domain,
            "status": "draft",
            "trust_score": 50,
            "trust_tier": "provisional",
            "doc_count": 0,
            "query_count": 0,
            "tags": body.tags,
            "tenant_id": principal["tenant_id"],
            "created_at": _now_iso(),
            "updated_at": _now_iso(),
            "last_activity": _now_iso(),
        }
        runtime.kb_records[kb_id] = payload
        runtime.documents[kb_id] = []
        runtime.ingestion_events[kb_id] = []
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
        return payload

    @app.get("/api/knowledgebases/{kb_id}")
    def get_kb(kb_id: str, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="kb.read")
        kb = runtime.kb_records.get(kb_id)
        if not kb:
            raise HTTPException(status_code=404, detail="Knowledgebase not found")
        if kb.get("tenant_id") != principal["tenant_id"]:
            raise HTTPException(status_code=403, detail="Tenant mismatch")
        return kb

    @app.get("/api/knowledgebases/{kb_id}/documents")
    def get_kb_docs(kb_id: str, request: Request) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        _ = _authorize(request, tenant_id=runtime.kb_records.get(kb_id, {}).get("tenant_id"), require_write=False)
        _apply_rate_limit(runtime, request, bucket="kb.read")
        return runtime.documents.get(kb_id, [])

    @app.get("/api/knowledgebases/{kb_id}/ingestion")
    def get_kb_ingestion(kb_id: str, request: Request) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        _ = _authorize(request, tenant_id=runtime.kb_records.get(kb_id, {}).get("tenant_id"), require_write=False)
        _apply_rate_limit(runtime, request, bucket="kb.read")
        return runtime.ingestion_events.get(kb_id, [])

    @app.get("/api/knowledgebases/{kb_id}/authors")
    def get_kb_authors(kb_id: str, request: Request) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        _ = _authorize(request, tenant_id=runtime.kb_records.get(kb_id, {}).get("tenant_id"), require_write=False)
        _apply_rate_limit(runtime, request, bucket="kb.read")
        return [
            {
                "author_id": "a-001",
                "name": "Dr. Sarah Johnson",
                "domain": "Oncology",
                "trust_score": 92,
                "trust_tier": "verified",
                "doc_count": 16,
                "last_active": _now_iso(),
            }
        ]

    @app.get("/api/knowledgebases/{kb_id}/trust-signals")
    def get_kb_trust_signals(kb_id: str, request: Request) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        _ = _authorize(request, tenant_id=runtime.kb_records.get(kb_id, {}).get("tenant_id"), require_write=False)
        _apply_rate_limit(runtime, request, bucket="kb.read")
        return [
            {
                "signal_id": f"ts-{kb_id}",
                "signal_type": "validation",
                "description": "Community validations continue to improve confidence.",
                "impact": 0.08,
                "created_at": _now_iso(),
                "actor_name": "Expert Panel",
            }
        ]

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
        text = raw.decode("utf-8", errors="ignore") if raw else ""
        if not text.strip():
            text = f"Uploaded binary file {file.filename}"
        doc_id = f"d-{uuid4().hex[:8]}"
        runtime.service.ingest(
            IngestRequest(
                documents=[text],
                source=f"kb:{kb_id};doc:{doc_id}",
                tenant_id=runtime.kb_records[kb_id]["tenant_id"],
            )
        )
        payload = {
            "doc_id": doc_id,
            "kb_id": kb_id,
            "title": (file.filename or "uploaded").rsplit(".", 1)[0],
            "file_type": (file.filename or "txt").split(".")[-1],
            "file_size_kb": max(1, len(raw) // 1024),
            "status": "indexing",
            "tags": [],
            "ingested_at": _now_iso(),
        }
        runtime.documents[kb_id].append(payload)
        runtime.ingestion_events[kb_id].append(
            {
                "event_id": f"e-{uuid4().hex[:8]}",
                "kb_id": kb_id,
                "doc_id": doc_id,
                "event_type": "completed",
                "message": f"Indexed {file.filename}",
                "created_at": _now_iso(),
            }
        )
        runtime.kb_records[kb_id]["doc_count"] = len(runtime.documents[kb_id])
        runtime.kb_records[kb_id]["updated_at"] = _now_iso()
        _emit_usage(
            runtime,
            event_type="ingest.document",
            tenant_id=principal["tenant_id"],
            actor_id="api-user",
            metadata={"kb_id": kb_id, "doc_id": doc_id},
        )
        return payload

    @app.post("/api/query/ask")
    def ask(body: AskBody, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=body.tenant_id, require_write=False)
        _apply_rate_limit(runtime, request, bucket="query.ask")
        text = body.query
        options = body.options or {}
        if options.get("opposing_views"):
            text += " opposing views"
        if options.get("step_by_step"):
            text += " step by step"
        tone = options.get("tone")
        if tone == "beginner":
            text += " beginner"
        elif tone == "expert":
            text += " expert level"
        for kb_id in options.get("scope_kb_ids", []) or []:
            text += f" [kb: {kb_id}]"
        for author in options.get("scope_author_ids", []) or []:
            text += f" [author: {author}]"
        if options.get("time_range"):
            text += f" {options.get('time_range')}"

        query_request = QueryRequest(
            text=text,
            user_id=body.user_id or principal.get("user_id") or "u-001",
            session_id=body.session_id,
            tenant_id=principal["tenant_id"],
        )
        query_id = f"q-{uuid4().hex[:10]}"
        plan = runtime.service.plan(query_request).plan
        runtime.query_cache_keys[query_id] = plan.cache_key
        bundle = runtime.service.retrieve(query_request).bundle
        answer = runtime.service.answer(query_request).response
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
            tenant_id=principal["tenant_id"],
            actor_id=query_request.user_id or principal.get("user_id") or "u-001",
            metadata={"query_id": query_id, "chars": len(text)},
        )
        confidence = float(answer.get("confidence", 0.0))
        level = "high" if confidence >= 0.75 else ("medium" if confidence >= 0.45 else "low")
        sources = answer.get("citations", [])
        citations = []
        for idx, source in enumerate(sources, start=1):
            citations.append(
                {
                    "citation_id": f"c-{idx}",
                    "source_title": source,
                    "source_type": "document",
                    "author": None,
                    "kb_id": None,
                    "relevance_score": max(0.2, min(1.0, confidence)),
                    "excerpt": source,
                    "created_at": _now_iso(),
                }
            )
        evidence_items = []
        for item in bundle.get("evidence", []):
            evidence_items.append(
                {
                    "evidence_id": item.get("id"),
                    "atom_id": item.get("id"),
                    "claim": item.get("content", ""),
                    "support_type": "neutral",
                    "citations": citations[:1],
                    "confidence": item.get("score", confidence),
                    "source_kb": item.get("source", "expertease"),
                }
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

        kb_ids = options.get("scope_kb_ids", []) or []
        return {
            "query_id": query_id,
            "action": answer.get("action", "answer"),
            "answer": answer.get("answer", ""),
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
                "model": "expertease-core",
                "kb_ids": kb_ids,
                "query_time_ms": 120,
                "generated_at": _now_iso(),
                "tone": tone or "default",
                "tokens_used": max(120, len(text.split()) * 4),
            },
        }

    @app.post("/api/query/feedback")
    def feedback(body: FeedbackBody, request: Request) -> Dict[str, str]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="query.feedback")
        cache_key = runtime.query_cache_keys.get(body.query_id)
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
                tenant_id=principal["tenant_id"],
                actor_id="api-user",
                metadata={"query_id": body.query_id, "score": body.score},
            )
            _record_trust_event(
                runtime,
                tenant_id=principal["tenant_id"],
                event_type="validation.submitted",
                entity_type="query",
                entity_id=body.query_id,
                payload={"score": body.score},
            )
            _emit_webhook_event(
                runtime,
                event_type="validation.updated",
                tenant_id=principal["tenant_id"],
                payload={"query_id": body.query_id, "score": body.score},
            )
        return {"status": "ok"}

    def _list_threads_for(principal: Dict[str, str], runtime: WebApiState) -> List[Dict[str, Any]]:
        store = getattr(runtime.service.community, "store", None)
        values = list(getattr(store, "_threads", {}).values()) if store else []
        result = []
        for thread in values:
            meta = runtime.thread_meta.get(thread.thread_id, {})
            messages = runtime.thread_messages.get(thread.thread_id, [])
            if meta.get("tenant_id", "t-001") != principal["tenant_id"]:
                continue
            result.append(
                {
                    "thread_id": thread.thread_id,
                    "title": thread.title,
                    "status": "resolved" if thread.metadata.get("resolved") else thread.status.value,
                    "atom_ids": thread.atom_ids,
                    "kb_ids": meta.get("kb_ids", ["kb-001"]),
                    "tags": thread.tags,
                    "created_by": meta.get("created_by", "u-001"),
                    "created_by_name": meta.get("created_by_name", "User"),
                    "created_at": meta.get("created_at", _now_iso()),
                    "updated_at": _now_iso(),
                    "message_count": len(messages),
                    "participant_count": max(1, len({m["author_id"] for m in messages}) if messages else 1),
                    "validation_count": 0,
                    "rejection_count": 0,
                    "linked_claims": [a for a in thread.atom_ids[:2]],
                    "resolution_note": thread.metadata.get("resolution_note"),
                    "metadata": {
                        "priority": thread.metadata.get("priority", "medium"),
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
        principal = _authorize(request, tenant_id=None, require_write=True)
        _apply_rate_limit(runtime, request, bucket="threads.write")
        principal_user = runtime.users.get(principal.get("user_id", ""))
        created_by = principal_user["user_id"] if principal_user else body.created_by
        created_by_name = principal_user["name"] if principal_user else body.created_by_name
        thread_id = f"th-{uuid4().hex[:8]}"
        runtime.service.create_thread(
            ThreadRequest(
                thread_id=thread_id,
                atom_ids=body.atom_ids,
                title=body.title,
                tags=body.tags,
            )
        )
        runtime.thread_messages[thread_id] = []
        runtime.thread_meta[thread_id] = {
            "kb_ids": body.kb_ids,
            "created_by": created_by,
            "created_by_name": created_by_name,
            "tenant_id": principal["tenant_id"],
            "created_at": _now_iso(),
        }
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
        _ = _authorize(request, tenant_id=runtime.thread_meta.get(thread_id, {}).get("tenant_id", "t-001"), require_write=False)
        _apply_rate_limit(runtime, request, bucket="threads.read")
        return runtime.thread_messages.get(thread_id, [])

    @app.post("/api/threads/{thread_id}/resolve")
    def resolve_thread(thread_id: str, body: ResolveThreadBody, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=True)
        _apply_rate_limit(runtime, request, bucket="threads.write")
        principal_user = runtime.users.get(principal.get("user_id", ""))
        runtime.service.resolve_thread(ThreadResolveRequest(thread_id=thread_id))
        thread = getattr(runtime.service.community, "store", None).get_thread(thread_id)
        if thread:
            thread.metadata["resolution_note"] = body.note
        runtime.thread_messages.setdefault(thread_id, []).append(
            {
                "message_id": f"m-{uuid4().hex[:8]}",
                "thread_id": thread_id,
                "author_id": principal_user["user_id"] if principal_user else "u-001",
                "author_name": principal_user["name"] if principal_user else "Moderator",
                "author_trust": "verified",
                "content": f"Resolution: {body.note}",
                "message_type": "resolution",
                "created_at": _now_iso(),
                "upvotes": 0,
            }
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
        return get_thread(thread_id, request)

    @app.post("/api/threads/{thread_id}/messages")
    def post_message(thread_id: str, body: PostMessageBody, request: Request) -> Dict[str, Any]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=True)
        _apply_rate_limit(runtime, request, bucket="threads.write")
        principal_user = runtime.users.get(principal.get("user_id", ""))
        message = {
            "message_id": f"m-{uuid4().hex[:8]}",
            "thread_id": thread_id,
            "author_id": principal_user["user_id"] if principal_user else body.author_id,
            "author_name": principal_user["name"] if principal_user else body.author_name,
            "author_trust": "trusted",
            "content": body.content,
            "message_type": "comment",
            "created_at": _now_iso(),
            "upvotes": 0,
        }
        runtime.thread_messages.setdefault(thread_id, []).append(message)
        _emit_usage(
            runtime,
            event_type="thread.message",
            tenant_id=principal["tenant_id"],
            actor_id=(principal_user["user_id"] if principal_user else body.author_id),
            metadata={"thread_id": thread_id},
        )
        _record_trust_event(
            runtime,
            tenant_id=principal["tenant_id"],
            event_type="thread.contested",
            entity_type="thread",
            entity_id=thread_id,
            payload={"message_id": message["message_id"]},
        )
        return message

    @app.get("/api/trust/authors")
    def trust_authors(request: Request) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="trust.read")
        _project_trust_views(runtime, principal["tenant_id"])
        store = runtime.trust_store
        if not store:
            return []
        return store.list_rows("trust_authors", principal["tenant_id"], order_by="trust_score DESC")

    @app.get("/api/trust/kbs")
    def trust_kbs(request: Request) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="trust.read")
        _project_trust_views(runtime, principal["tenant_id"])
        store = runtime.trust_store
        if not store:
            return []
        return store.list_rows("trust_kbs", principal["tenant_id"], order_by="trust_score DESC")

    @app.get("/api/trust/users")
    def trust_users(request: Request) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="trust.read")
        _project_trust_views(runtime, principal["tenant_id"])
        store = runtime.trust_store
        if not store:
            return []
        return store.list_rows("trust_users", principal["tenant_id"], order_by="score DESC")

    @app.get("/api/trust/drift-alerts")
    def drift_alerts(request: Request) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="trust.read")
        store = runtime.trust_store
        if not store:
            return []
        rows = store.list_rows("drift_alerts", principal["tenant_id"], order_by="detected_at DESC")
        if not rows and not _env_true("EXPERTEASE_STRICT_TRUST_READS", default=False):
            tenant_kb = next(
                (kb for kb in runtime.kb_records.values() if kb.get("tenant_id") == principal["tenant_id"]),
                None,
            )
            row = {
                "tenant_id": principal["tenant_id"],
                "alert_id": f"da-{uuid4().hex[:8]}",
                "kb_id": (tenant_kb or {}).get("kb_id", "kb-unknown"),
                "kb_name": (tenant_kb or {}).get("name", "Knowledge Base"),
                "claim_summary": "Drift detected from contested community signal.",
                "drift_type": "contradiction",
                "severity": "medium",
                "detected_at": _now_iso(),
                "status": "active",
                "confidence_delta": -0.1,
                "related_thread_ids": json.dumps([]),
                "created_at": _now_iso(),
                "updated_at": _now_iso(),
            }
            store.upsert_row("drift_alerts", row)
            _record_trust_event(
                runtime,
                tenant_id=principal["tenant_id"],
                event_type="drift.detected",
                entity_type="drift_alert",
                entity_id=row["alert_id"],
                payload={"kb_id": row["kb_id"]},
            )
            rows = store.list_rows("drift_alerts", principal["tenant_id"], order_by="detected_at DESC")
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
        if not rows and not _env_true("EXPERTEASE_STRICT_TRUST_READS", default=False):
            tenant_user = next(
                (u for u in runtime.users.values() if u.get("tenant_id") == principal["tenant_id"] and u.get("role") == "expert"),
                None,
            )
            admin_user = next(
                (u for u in runtime.users.values() if u.get("tenant_id") == principal["tenant_id"] and u.get("role") == "admin"),
                None,
            )
            row = {
                "tenant_id": principal["tenant_id"],
                "dispute_id": f"dp-{uuid4().hex[:8]}",
                "thread_id": "th-unknown",
                "title": "Community dispute requires moderator review",
                "status": "open",
                "severity": "medium",
                "raised_by": (tenant_user or {}).get("user_id", "u-unknown"),
                "raised_by_name": (tenant_user or {}).get("name", "Expert"),
                "assigned_to": (admin_user or {}).get("user_id", "u-unknown"),
                "description": "Automatically raised from contested trust signal.",
                "tags": json.dumps(["trust"]),
                "created_at": _now_iso(),
                "updated_at": _now_iso(),
            }
            store.upsert_row("disputes", row)
            _record_trust_event(
                runtime,
                tenant_id=principal["tenant_id"],
                event_type="dispute.raised",
                entity_type="dispute",
                entity_id=row["dispute_id"],
                payload={"thread_id": row["thread_id"]},
            )
            rows = store.list_rows("disputes", principal["tenant_id"], order_by="updated_at DESC")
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
        return [{"label": r["label"], "value": r["value"], "trend": r["trend"], "icon": r["icon"]} for r in rows]

    @app.get("/api/trust/dashboard/activity")
    def dashboard_activity(request: Request) -> List[Dict[str, Any]]:
        runtime: WebApiState = app.state.runtime
        principal = _authorize(request, tenant_id=None, require_write=False)
        _apply_rate_limit(runtime, request, bucket="trust.read")
        _project_trust_views(runtime, principal["tenant_id"])
        store = runtime.trust_store
        if not store:
            return []
        rows = store.list_rows("dashboard_activity", principal["tenant_id"], order_by="created_at DESC")
        return [
            {
                "activity_id": row["activity_id"],
                "type": row["type"],
                "description": row["description"],
                "actor_name": row["actor_name"],
                "created_at": row["created_at"],
            }
            for row in rows[:10]
        ]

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

    return app


app = create_app()
