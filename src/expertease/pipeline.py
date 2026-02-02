from __future__ import annotations

from dataclasses import dataclass

from expertease.core.analysis import AnalysisOrchestrator
from expertease.core.brain import BrainPolicy
from expertease.core.community import CommunityRouter
from expertease.core.models import Query, Response
from expertease.core.query import QueryUnderstandingEngine
from expertease.core.retrieval import RetrievalEngine


@dataclass
class DefaultPipeline:
    query_engine: QueryUnderstandingEngine
    retrieval_engine: RetrievalEngine
    analysis_engine: AnalysisOrchestrator
    brain: BrainPolicy
    community: CommunityRouter

    def run(self, query: Query) -> Response:
        plan = self.query_engine.plan(query)
        retrieval_result = self.retrieval_engine.retrieve(plan)
        response = self.analysis_engine.evaluate(plan, retrieval_result)
        response = self.brain.adapt(query, response)
        response = self.community.route(response)
        return response
