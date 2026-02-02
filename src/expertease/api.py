from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable, List, Optional

from expertease.core.models import PlanFeedback, Query, Response, StructuredQueryPlan
from expertease.serialization import serialize_bundle, serialize_plan, serialize_response
from expertease.impl.simple import apply_validation_signal
from expertease.core.query import QueryUnderstandingEngine
from expertease.core.retrieval import RetrievalEngine
from expertease.core.kb import KnowledgeBase
from expertease.core.analysis import AnalysisOrchestrator
from expertease.core.brain import BrainPolicy
from expertease.core.community import CommunityRouter


@dataclass
class IngestRequest:
    documents: List[str]
    source: Optional[str] = None


@dataclass
class QueryRequest:
    text: str
    user_id: Optional[str] = None
    session_id: Optional[str] = None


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

    def ingest(self, request: IngestRequest) -> None:
        self.kb.ingest(request.documents, source=request.source)

    def plan(self, request: QueryRequest) -> PlanResponse:
        query = Query(text=request.text, user_id=request.user_id, session_id=request.session_id)
        plan = self.query_engine.plan(query)
        return PlanResponse(plan=plan)

    def retrieve(self, request: QueryRequest) -> RetrievalResponse:
        query = Query(text=request.text, user_id=request.user_id, session_id=request.session_id)
        plan = self.query_engine.plan(query)
        result = self.retrieval_engine.retrieve(plan)
        return RetrievalResponse(bundle=serialize_bundle(result.bundle))

    def answer(self, request: QueryRequest) -> AnswerResponse:
        query = Query(text=request.text, user_id=request.user_id, session_id=request.session_id)
        plan = self.query_engine.plan(query)
        result = self.retrieval_engine.retrieve(plan)
        response = self.analysis_engine.evaluate(plan, result)
        response = self.brain.adapt(query, response)
        response = self.community.route(response)
        return AnswerResponse(response=serialize_response(response))

    def plan_serialized(self, request: QueryRequest) -> dict:
        query = Query(text=request.text, user_id=request.user_id, session_id=request.session_id)
        plan = self.query_engine.plan(query)
        return serialize_plan(plan)

    def feedback(self, feedback: PlanFeedback) -> None:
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
            apply_validation_signal(self.kb, request.atom_id, accepted=request.accepted)
        trust_graph = getattr(self.community, "trust_graph", None)
        if trust_graph and request.user_id:
            score = 0.2 if request.accepted else -0.2
            trust_graph.update_trust(request.user_id, request.atom_id, score)
