from __future__ import annotations

from typing import Iterable, List, Optional, Sequence

from expertease.core.indices import GraphIndex
from expertease.core.models import KnowledgeEdge


class Neo4jGraphIndex(GraphIndex):
    """Neo4j-backed graph traversal (requires neo4j)."""

    def __init__(self, uri: str, user: str, password: str) -> None:
        try:
            from neo4j import GraphDatabase
        except ImportError as exc:
            raise ImportError("neo4j is required for Neo4jGraphIndex.") from exc
        self._driver = GraphDatabase.driver(uri, auth=(user, password))
        self._init_schema()

    def add_edges(self, edges: Iterable[KnowledgeEdge]) -> None:
        with self._driver.session() as session:
            for edge in edges:
                session.run(
                    "MERGE (s:Atom {id: $source}) "
                    "MERGE (t:Atom {id: $target}) "
                    "MERGE (s)-[r:REL {type: $relation}]->(t)",
                    source=edge.source_id,
                    target=edge.target_id,
                    relation=edge.relation,
                )

    def neighbors(self, atom_ids: Sequence[str], *, hops: int = 1) -> List[str]:
        bounded_hops = max(1, int(hops))
        query = (
            "MATCH (a:Atom)-[r:REL*1.."
            + str(bounded_hops)
            + "]->(b:Atom) WHERE a.id IN $ids RETURN DISTINCT b.id AS id"
        )
        with self._driver.session() as session:
            result = session.run(query, ids=list(atom_ids))
            return [row["id"] for row in result]

    def edges_for(
        self, atom_ids: Sequence[str], *, relation: Optional[str] = None
    ) -> List[KnowledgeEdge]:
        query = (
            "MATCH (a:Atom)-[r:REL]->(b:Atom) WHERE a.id IN $ids "
            "RETURN a.id AS source, b.id AS target, r.type AS relation"
        )
        params = {"ids": list(atom_ids)}
        if relation:
            query = (
                "MATCH (a:Atom)-[r:REL]->(b:Atom) WHERE a.id IN $ids AND r.type = $rel "
                "RETURN a.id AS source, b.id AS target, r.type AS relation"
            )
            params["rel"] = relation
        with self._driver.session() as session:
            result = session.run(query, **params)
            return [
                KnowledgeEdge(
                    source_id=row["source"],
                    target_id=row["target"],
                    relation=row["relation"],
                    metadata={},
                )
                for row in result
            ]

    def save(self, path: str) -> None:
        _ = path

    def load(self, path: str) -> None:
        _ = path

    def _init_schema(self) -> None:
        with self._driver.session() as session:
            session.run("CREATE CONSTRAINT IF NOT EXISTS FOR (a:Atom) REQUIRE a.id IS UNIQUE")
