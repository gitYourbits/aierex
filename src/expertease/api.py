from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, Iterable, List, Optional

from expertease.core.models import Evidence, EvidenceBundle, PlanFeedback, Query, Response, StructuredQueryPlan
from expertease.serialization import serialize_bundle, serialize_plan, serialize_response
from expertease.impl.simple import apply_validation_signal
from expertease.core.community_models import Thread, ThreadStatus, ValidationRecord
from expertease.core.query import QueryUnderstandingEngine
from expertease.core.retrieval import RetrievalEngine
from expertease.core.kb import KnowledgeBase
from expertease.core.memory import MemoryNamespace, MemoryStore
from expertease.core.analysis import AnalysisOrchestrator
from expertease.core.brain import BrainPolicy
from expertease.core.community import CommunityRouter
from expertease.core.models import RetrievalResult


@dataclass
class IngestRequest:
    documents: List[str]
    source: Optional[str] = None
    tenant_id: Optional[str] = None


@dataclass
class QueryRequest:
    text: str
    user_id: Optional[str] = None
    session_id: Optional[str] = None
    tenant_id: Optional[str] = None
    metadata: Dict[str, Any] = field(default_factory=dict)


@dataclass
class FeedbackRequest:
    cache_key: str
    satisfaction: Optional[float] = None
    corrections: Optional[List[str]] = None
    follow_up: bool = False


@dataclass
class ValidationRequest:
    atom_id: str
    accepted: bool
    user_id: Optional[str] = None
    reason: Optional[str] = None


@dataclass
class ThreadRequest:
    thread_id: str
    atom_ids: List[str]
    title: str
    tags: Optional[List[str]] = None


@dataclass
class ThreadUpdateRequest:
    thread_id: str
    title: Optional[str] = None
    status: Optional[str] = None
    tags: Optional[List[str]] = None


@dataclass
class ThreadMergeRequest:
    target_thread_id: str
    source_thread_id: str


@dataclass
class ThreadResolveRequest:
    thread_id: str


@dataclass
class PlanResponse:
    plan: StructuredQueryPlan


@dataclass
class RetrievalResponse:
    bundle: dict


@dataclass
class AnswerResponse:
    response: dict


@dataclass
class ExperteaseService:
    kb: KnowledgeBase
    query_engine: QueryUnderstandingEngine
    retrieval_engine: RetrievalEngine
    analysis_engine: AnalysisOrchestrator
    brain: BrainPolicy
    community: CommunityRouter
    allowed_tenants: Optional[List[str]] = None
    memory_store: Optional[MemoryStore] = None

    def ingest(self, request: IngestRequest) -> None:
        self._guard_tenant(request.tenant_id)
        source = request.source
        if request.tenant_id:
            source = f"{source or ''}tenant:{request.tenant_id}"
        self.kb.ingest(request.documents, source=source)

    def plan(self, request: QueryRequest) -> PlanResponse:
        self._guard_tenant(request.tenant_id)
        metadata = {"memory_context": self._memory_context(request)}
        metadata.update(request.metadata or {})
        query = Query(
            text=request.text,
            user_id=request.user_id,
            session_id=request.session_id,
            metadata=metadata,
        )
        plan = self.query_engine.plan(query)
        if request.tenant_id:
            plan.scope.setdefault("tenant", request.tenant_id)
        return PlanResponse(plan=plan)

    def retrieve(self, request: QueryRequest) -> RetrievalResponse:
        self._guard_tenant(request.tenant_id)
        metadata = {"memory_context": self._memory_context(request)}
        metadata.update(request.metadata or {})
        query = Query(
            text=request.text,
            user_id=request.user_id,
            session_id=request.session_id,
            metadata=metadata,
        )
        plan = self.query_engine.plan(query)
        if request.tenant_id:
            plan.scope.setdefault("tenant", request.tenant_id)
        result = self.retrieval_engine.retrieve(plan)
        return RetrievalResponse(bundle=serialize_bundle(result.bundle))

    def answer(self, request: QueryRequest) -> AnswerResponse:
        self._guard_tenant(request.tenant_id)
        metadata = {"memory_context": self._memory_context(request)}
        metadata.update(request.metadata or {})
        query = Query(
            text=request.text,
            user_id=request.user_id,
            session_id=request.session_id,
            metadata=metadata,
        )
        plan = self.query_engine.plan(query)
        if request.tenant_id:
            plan.scope.setdefault("tenant", request.tenant_id)
        result = self.retrieval_engine.retrieve(plan)
        response = self.analysis_engine.evaluate(plan, result)
        response = self.brain.adapt(query, response)
        response = self.community.route(response)
        self._store_interaction(request, plan, response)
        return AnswerResponse(response=serialize_response(response))

    def answer_from_plan_bundle(
        self,
        *,
        request: QueryRequest,
        plan: StructuredQueryPlan,
        bundle: dict,
    ) -> AnswerResponse:
        self._guard_tenant(request.tenant_id)
        evidence_rows = list(bundle.get("evidence", [])) if isinstance(bundle, dict) else []
        evidence = [
            Evidence(
                evidence_id=str(item.get("id", "")),
                content=str(item.get("content", "")),
                source=str(item.get("source", "")),
                score=float(item.get("score", 0.0) or 0.0),
                metadata=dict(item.get("metadata") or {}),
            )
            for item in evidence_rows
        ]
        hydrated_bundle = EvidenceBundle(
            evidence=evidence,
            graph_refs=list(bundle.get("graph_refs", [])) if isinstance(bundle, dict) else [],
            contradictions=list(bundle.get("contradictions", [])) if isinstance(bundle, dict) else [],
            confidence=float(bundle.get("confidence", 0.0) or 0.0) if isinstance(bundle, dict) else 0.0,
            metadata=dict(bundle.get("metadata") or {}) if isinstance(bundle, dict) else {},
        )
        result = RetrievalResult(bundle=hydrated_bundle)
        metadata = {"memory_context": self._memory_context(request)}
        metadata.update(request.metadata or {})
        query = Query(
            text=request.text,
            user_id=request.user_id,
            session_id=request.session_id,
            metadata=metadata,
        )
        response = self.analysis_engine.evaluate(plan, result)
        response = self.brain.adapt(query, response)
        response = self.community.route(response)
        self._store_interaction(request, plan, response)
        return AnswerResponse(response=serialize_response(response))

    def plan_serialized(self, request: QueryRequest) -> dict:
        self._guard_tenant(request.tenant_id)
        query = Query(text=request.text, user_id=request.user_id, session_id=request.session_id)
        plan = self.query_engine.plan(query)
        if request.tenant_id:
            plan.scope.setdefault("tenant", request.tenant_id)
        return serialize_plan(plan)

    def feedback(self, feedback: PlanFeedback) -> None:
        if self.memory_store:
            self.memory_store.put(
                feedback.cache_key,
                {
                    "satisfaction": feedback.satisfaction,
                    "corrections": list(feedback.corrections),
                    "follow_up": feedback.follow_up,
                    "metadata": dict(feedback.metadata),
                },
                namespace=MemoryNamespace.FEEDBACK.value,
            )
        if hasattr(self.query_engine, "refiner") and self.query_engine.refiner:
            plan = self.query_engine.cache.get(feedback.cache_key) if self.query_engine.cache else None
            if plan:
                self.query_engine.refiner.refine(plan, feedback)

    def feedback_request(self, request: FeedbackRequest) -> None:
        feedback = PlanFeedback(
            cache_key=request.cache_key,
            satisfaction=request.satisfaction,
            corrections=request.corrections or [],
            follow_up=request.follow_up,
        )
        self.feedback(feedback)

    def validate(self, request: ValidationRequest) -> None:
        if hasattr(self.kb, "update_kb_memory"):
            weight = 1.0
            store = getattr(self.community, "store", None)
            if store and request.user_id:
                rep = store.reputation_for(request.user_id)
                total = rep.get("accepted", 0) + rep.get("rejected", 0)
                if total > 0:
                    weight = 0.5 + (rep.get("accepted", 0) / max(1, total))
            delta = 0.2 * weight if request.accepted else -0.2 * weight
            self.kb.update_kb_memory({"atom_id": request.atom_id, "delta": delta})
        trust_graph = getattr(self.community, "trust_graph", None)
        if trust_graph and request.user_id:
            score = 0.2 * weight if request.accepted else -0.2 * weight
            trust_graph.update_trust(request.user_id, request.atom_id, score)
        store = getattr(self.community, "store", None)
        if store:
            record = ValidationRecord(
                record_id=f"{request.atom_id}:{request.user_id}:{request.accepted}",
                atom_id=request.atom_id,
                user_id=request.user_id,
                accepted=request.accepted,
                reason=request.reason,
            )
            store.add_validation(record)

    def create_thread(self, request: ThreadRequest) -> None:
        store = getattr(self.community, "store", None)
        if store:
            store.create_thread(
                Thread(
                    thread_id=request.thread_id,
                    atom_ids=request.atom_ids,
                    title=request.title,
                    status=ThreadStatus.OPEN,
                    tags=request.tags or [],
                )
            )

    def update_thread(self, request: ThreadUpdateRequest) -> None:
        store = getattr(self.community, "store", None)
        if store:
            store.update_thread(
                request.thread_id,
                title=request.title,
                status=request.status,
                tags=request.tags,
            )

    def merge_threads(self, request: ThreadMergeRequest) -> None:
        store = getattr(self.community, "store", None)
        if store:
            store.merge_threads(request.target_thread_id, request.source_thread_id)

    def reputation(self, user_id: str) -> dict:
        store = getattr(self.community, "store", None)
        if store:
            return store.reputation_for(user_id)
        return {"accepted": 0, "rejected": 0}

    def resolve_thread(self, request: ThreadResolveRequest) -> None:
        store = getattr(self.community, "store", None)
        if store:
            store.resolve_thread(request.thread_id)

    def _guard_tenant(self, tenant_id: Optional[str]) -> None:
        if self.allowed_tenants is None:
            return
        if tenant_id is None or tenant_id not in self.allowed_tenants:
            raise PermissionError("Tenant access denied")

    def _memory_context(self, request: QueryRequest) -> dict:
        if not self.memory_store:
            return {}
        user_key = request.user_id or "anonymous"
        session_key = request.session_id or "default-session"
        tenant_key = request.tenant_id or "default-tenant"
        return {
            "user": self.memory_store.get(user_key, namespace=MemoryNamespace.USER.value) or {},
            "session": self.memory_store.get(session_key, namespace=MemoryNamespace.SESSION.value) or {},
            "kb": self.memory_store.get(tenant_key, namespace=MemoryNamespace.KB.value) or {},
        }

    def _store_interaction(self, request: QueryRequest, plan: StructuredQueryPlan, response: Response) -> None:
        if not self.memory_store:
            return
        now_payload = {
            "last_query": request.text,
            "last_intent": plan.intent.value,
            "last_action": response.action.value,
            "confidence": response.confidence,
            "timestamp_hint": "latest",
        }
        if request.user_id:
            self.memory_store.put(request.user_id, now_payload, namespace=MemoryNamespace.USER.value)
        if request.session_id:
            self.memory_store.put(request.session_id, now_payload, namespace=MemoryNamespace.SESSION.value)
        if request.tenant_id:
            tenant_memory = self.memory_store.get(request.tenant_id, namespace=MemoryNamespace.KB.value) or {}
            recent = list(tenant_memory.get("recent_queries", []))
            recent.append(request.text)
            self.memory_store.put(
                request.tenant_id,
                {**tenant_memory, "recent_queries": recent[-50:]},
                namespace=MemoryNamespace.KB.value,
            )