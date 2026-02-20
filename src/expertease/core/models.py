from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Dict, List, Optional


class Intent(str, Enum):
    LEARNING = "learning"
    VALIDATION = "validation"
    COMPARISON = "comparison"
    DECISION = "decision"
    TROUBLESHOOTING = "troubleshooting"
    EXPLORATION = "exploration"


class Depth(str, Enum):
    SHALLOW = "shallow"
    DEEP = "deep"
    EXPERT = "expert"


class ActionType(str, Enum):
    ANSWER = "answer"
    CLARIFY = "clarify"
    DEFER = "defer"
    ESCALATE = "escalate"


@dataclass(frozen=True)
class KnowledgeAtom:
    atom_id: str
    text: str
    kind: str
    source: Optional[str] = None
    embedding: Optional[List[float]] = None
    metadata: Dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class KnowledgeEdge:
    source_id: str
    target_id: str
    relation: str
    metadata: Dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class DistilledDocument:
    source: Optional[str]
    atoms: List[KnowledgeAtom]
    metadata: Dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class Query:
    text: str
    user_id: Optional[str] = None
    session_id: Optional[str] = None
    metadata: Dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class StructuredQueryPlan:
    intent: Intent
    depth: Depth
    scope: Dict[str, Any]
    constraints: Dict[str, Any]
    expected_output: str
    confidence_threshold: float
    original_query: Query
    cache_key: str
    plan_metadata: Dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class Evidence:
    evidence_id: str
    content: str
    source: str
    score: float
    metadata: Dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class PlanFeedback:
    cache_key: str
    satisfaction: Optional[float] = None
    corrections: List[str] = field(default_factory=list)
    follow_up: bool = False
    metadata: Dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class EvidenceBundle:
    evidence: List[Evidence]
    graph_refs: List[str] = field(default_factory=list)
    contradictions: List[str] = field(default_factory=list)
    confidence: float = 0.0
    metadata: Dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class RetrievalResult:
    bundle: EvidenceBundle
    notes: Dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class Response:
    action: ActionType
    answer: str
    confidence: float
    citations: List[str] = field(default_factory=list)
    metadata: Dict[str, Any] = field(default_factory=dict)
