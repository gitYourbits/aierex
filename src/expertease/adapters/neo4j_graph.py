from __future__ import annotations

from typing import Iterable, List, Optional, Sequence

from expertease.core.indices import GraphIndex
from expertease.core.models import KnowledgeEdge


class Neo4jGraphIndex(GraphIndex):
    """Placeholder adapter for Neo4j-backed graph traversal."""

    def __init__(self, uri: str, user: str, password: str) -> None:
        self._uri = uri
        self._user = user
        self._password = password
        raise NotImplementedError("Neo4jGraphIndex requires a real implementation.")

    def add_edges(self, edges: Iterable[KnowledgeEdge]) -> None:
        raise NotImplementedError

    def neighbors(self, atom_ids: Sequence[str], *, hops: int = 1) -> List[str]:
        raise NotImplementedError

    def edges_for(
        self, atom_ids: Sequence[str], *, relation: Optional[str] = None
    ) -> List[KnowledgeEdge]:
        raise NotImplementedError

    def save(self, path: str) -> None:
        raise NotImplementedError

    def load(self, path: str) -> None:
        raise NotImplementedError
