from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Iterable, List, Optional, Sequence

from expertease.core.models import DistilledDocument, KnowledgeAtom, KnowledgeEdge


class SemanticDistiller(ABC):
    """Transforms raw content into structured knowledge atoms."""

    @abstractmethod
    def distill(self, document: str, *, source: Optional[str] = None) -> DistilledDocument:
        raise NotImplementedError


class RelationBuilder(ABC):
    """Builds graph relations between knowledge atoms."""

    @abstractmethod
    def build(self, atoms: Sequence[KnowledgeAtom]) -> List[KnowledgeEdge]:
        raise NotImplementedError


class CategoryAssigner(ABC):
    """Assigns categories/taxonomy labels to knowledge atoms."""

    @abstractmethod
    def assign(self, atoms: Sequence[KnowledgeAtom]) -> List[Sequence[str]]:
        raise NotImplementedError


class IngestionPipeline(ABC):
    """Runs precomputation and semantic distillation for ingestion."""

    @abstractmethod
    def ingest(self, documents: Iterable[str], *, source: Optional[str] = None) -> List[DistilledDocument]:
        raise NotImplementedError
