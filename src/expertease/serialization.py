from __future__ import annotations

from dataclasses import asdict
from typing import Any, Dict

from expertease.core.models import Response, StructuredQueryPlan
from expertease.core.models import EvidenceBundle


def serialize_plan(plan: StructuredQueryPlan) -> Dict[str, Any]:
    data = asdict(plan)
    data["intent"] = plan.intent.value
    data["depth"] = plan.depth.value
    data["original_query"] = {
        "text": plan.original_query.text,
        "user_id": plan.original_query.user_id,
        "session_id": plan.original_query.session_id,
        "metadata": plan.original_query.metadata,
    }
    return data


def serialize_response(response: Response) -> Dict[str, Any]:
    data = asdict(response)
    data["action"] = response.action.value
    return data


def serialize_bundle(bundle: EvidenceBundle | Dict[str, Any]) -> Dict[str, Any]:
    if isinstance(bundle, dict):
        return bundle
    return {
        "evidence": [
            {
                "id": item.evidence_id,
                "content": item.content,
                "source": item.source,
                "score": item.score,
                "metadata": item.metadata,
            }
            for item in bundle.evidence
        ],
        "graph_refs": bundle.graph_refs,
        "contradictions": bundle.contradictions,
        "confidence": bundle.confidence,
        "metadata": bundle.metadata,
    }
