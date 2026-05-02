from __future__ import annotations

from dataclasses import dataclass, field
import json
import os
import re
import time
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple

from expertease.core.analysis import AnalysisOrchestrator
from expertease.core.brain import BrainPolicy
from expertease.core.community import CommunityRouter
from expertease.core.community_graph import ThreadIndex, TrustGraph
from expertease.core.community_models import Thread, ThreadStatus, ValidationRecord
from expertease.core.community_store import CommunityStore
from expertease.core.embedder import Embedder, SimpleHashEmbedder
from expertease.core.metadata_store import MetadataStore
from expertease.core.ingestion import (
    CategoryAssigner,
    IngestionPipeline,
    RelationBuilder,
    SemanticDistiller,
)
from expertease.core.indices import CategoryIndex, GraphIndex, TemporalIndex, VectorIndex
from expertease.core.kb import KnowledgeBase
from expertease.core.memory import MemoryNamespace, MemoryPolicy, MemoryStore
from expertease.core.models import (
    ActionType,
    Depth,
    DistilledDocument,
    Evidence,
    EvidenceBundle,
    Intent,
    KnowledgeAtom,
    KnowledgeEdge,
    PlanFeedback,
    Query,
    Response,
    RetrievalResult,
    StructuredQueryPlan,
)
from expertease.core.policy import ResponsePolicy, SimpleResponsePolicy, TenantPolicyRegistry
from expertease.core.planning import FeedbackRefiner, PlanCache
from expertease.core.query import QueryParser, QueryUnderstandingEngine, SubconsciousIntentDetector
from expertease.core.retrieval import RetrievalEngine
from expertease.core.store import KnowledgeAtomStore
from expertease.pipeline import DefaultPipeline


@dataclass
class SimpleKnowledgeBase(KnowledgeBase):
    documents: List[str] = field(default_factory=list)

    def ingest(self, documents: Iterable[str], *, source: Optional[str] = None) -> None:
        for doc in documents:
            self.documents.append(doc)

    def search(self, query: Query, *, limit: int = 8) -> List[Evidence]:
        matches = []
        for idx, doc in enumerate(self.documents):
            if query.text.lower() in doc.lower():
                matches.append(
                    Evidence(
                        evidence_id=f"doc-{idx}",
                        content=doc,
                        source="simple-kb",
                        score=0.5,
                        metadata={"match": "substring"},
                    )
                )
        return matches[:limit]

    def update_kb_memory(self, signals: dict) -> None:
        _ = signals


@dataclass
class SimpleDistiller(SemanticDistiller):
    _counter: int = 0
    embedder: Optional[Embedder] = None

    def distill(self, document: str, *, source: Optional[str] = None) -> DistilledDocument:
        atoms: List[KnowledgeAtom] = []
        for sentence in (s.strip() for s in document.split(".") if s.strip()):
            self._counter += 1
            embedding = self.embedder.embed(sentence) if self.embedder else None
            atoms.append(
                KnowledgeAtom(
                    atom_id=f"atom-{self._counter}",
                    text=sentence,
                    kind="concept",
                    source=source,
                    embedding=embedding,
                    metadata={"distiller": "simple"},
                )
            )
        return DistilledDocument(source=source, atoms=atoms, metadata={"raw_length": len(document)})


@dataclass
class SimpleIngestionPipeline(IngestionPipeline):
    distiller: SemanticDistiller = field(default_factory=SimpleDistiller)

    def ingest(self, documents: Iterable[str], *, source: Optional[str] = None) -> List[DistilledDocument]:
        return [self.distiller.distill(doc, source=source) for doc in documents]


@dataclass
class HeuristicDistiller(SemanticDistiller):
    _counter: int = 0
    embedder: Optional[Embedder] = None

    def distill(self, document: str, *, source: Optional[str] = None) -> DistilledDocument:
        atoms: List[KnowledgeAtom] = []
        sentences = [s.strip() for s in document.split(".") if s.strip()]
        for sentence in sentences:
            self._counter += 1
            lowered = sentence.lower()
            if "must" in lowered or "should" in lowered:
                kind = "constraint"
            elif "how to" in lowered or "step" in lowered or "procedure" in lowered:
                kind = "procedure"
            elif "is" in lowered or "are" in lowered:
                kind = "definition"
            else:
                kind = "claim"
            metadata = {"distiller": "heuristic"}
            evidence = self._extract_evidence(sentence)
            if evidence:
                metadata["evidence"] = evidence
            author = self._extract_author(sentence)
            if author:
                metadata["author"] = author
            timestamp = self._extract_timestamp(sentence)
            if timestamp:
                metadata["timestamp"] = timestamp
            embedding = self.embedder.embed(sentence) if self.embedder else None
            parent_atom_id = f"atom-{self._counter}"
            atoms.append(
                KnowledgeAtom(
                    atom_id=parent_atom_id,
                    text=sentence,
                    kind=kind,
                    source=source,
                    embedding=embedding,
                    metadata=metadata,
                )
            )
            for unit_kind, unit_text in self._extract_semantic_units(sentence):
                self._counter += 1
                unit_metadata = {
                    **metadata,
                    "derived_from": parent_atom_id,
                    "semantic_unit": True,
                }
                unit_embedding = self.embedder.embed(unit_text) if self.embedder else None
                atoms.append(
                    KnowledgeAtom(
                        atom_id=f"atom-{self._counter}",
                        text=unit_text,
                        kind=unit_kind,
                        source=source,
                        embedding=unit_embedding,
                        metadata=unit_metadata,
                    )
                )
        return DistilledDocument(source=source, atoms=atoms, metadata={"raw_length": len(document)})

    @staticmethod
    def _extract_author(sentence: str) -> Optional[str]:
        match = re.search(r"\[author:\s*([^\]]+)\]", sentence, flags=re.IGNORECASE)
        if match:
            return match.group(1).strip()
        return None

    @staticmethod
    def _extract_timestamp(sentence: str) -> Optional[str]:
        match = re.search(r"\b(19|20)\d{2}\b", sentence)
        if match:
            return match.group(0)
        return None

    @staticmethod
    def _extract_evidence(sentence: str) -> Optional[str]:
        lowered = sentence.lower()
        triggers = ("because", "evidence", "data shows", "study", "experiment")
        if any(trigger in lowered for trigger in triggers):
            return sentence
        return None

    @staticmethod
    def _extract_semantic_units(sentence: str) -> List[Tuple[str, str]]:
        units: List[Tuple[str, str]] = []
        lowered = sentence.lower()
        if " because " in lowered or " due to " in lowered:
            units.append(("evidence", sentence))
        if any(token in lowered for token in (" must ", " should ", " cannot ", "required")):
            units.append(("constraint", sentence))
        if any(token in lowered for token in ("step", "first", "then", "finally", "how to", "procedure")):
            units.append(("procedure", sentence))
        if any(token in lowered for token in (" is ", " are ", "means", "defined as")):
            units.append(("claim", sentence))
        if not units:
            units.append(("concept", sentence))
        return units


@dataclass
class HeuristicRelationBuilder(RelationBuilder):
    def build(self, atoms: Sequence[KnowledgeAtom]) -> List[KnowledgeEdge]:
        edges: List[KnowledgeEdge] = []
        for idx, atom in enumerate(atoms):
            if idx + 1 < len(atoms):
                edges.append(
                    KnowledgeEdge(
                        source_id=atom.atom_id,
                        target_id=atoms[idx + 1].atom_id,
                        relation="follows",
                        metadata={"builder": "heuristic"},
                    )
                )
            for jdx in range(idx + 1, min(idx + 4, len(atoms))):
                edges.append(
                    KnowledgeEdge(
                        source_id=atom.atom_id,
                        target_id=atoms[jdx].atom_id,
                        relation="related",
                        metadata={"builder": "heuristic"},
                    )
                )
            contradiction = self._find_contradiction(atom, atoms[idx + 1 :])
            if contradiction:
                edges.append(
                    KnowledgeEdge(
                        source_id=atom.atom_id,
                        target_id=contradiction.atom_id,
                        relation="contradicts",
                        metadata={"builder": "heuristic"},
                    )
                )
            supersession = self._find_supersession(atom, atoms[idx + 1 :])
            if supersession:
                edges.append(
                    KnowledgeEdge(
                        source_id=atom.atom_id,
                        target_id=supersession.atom_id,
                        relation="supersedes",
                        metadata={"builder": "heuristic"},
                    )
                )
            conflict = self._find_constraint_conflict(atom, atoms[idx + 1 :])
            if conflict:
                edges.append(
                    KnowledgeEdge(
                        source_id=atom.atom_id,
                        target_id=conflict.atom_id,
                        relation="conflicts",
                        metadata={"builder": "heuristic"},
                    )
                )
        return edges

    @staticmethod
    def _find_contradiction(atom: KnowledgeAtom, candidates: Sequence[KnowledgeAtom]) -> Optional[KnowledgeAtom]:
        tokens = set(re.findall(r"[a-zA-Z]{4,}", atom.text.lower()))
        for candidate in candidates:
            if "not" in candidate.text.lower() or "no " in candidate.text.lower():
                overlap = tokens.intersection(re.findall(r"[a-zA-Z]{4,}", candidate.text.lower()))
                if len(overlap) >= 2:
                    return candidate
            if atom.kind == "constraint" and candidate.kind == "procedure":
                if "not" in candidate.text.lower():
                    return candidate
        return None

    @staticmethod
    def _find_supersession(atom: KnowledgeAtom, candidates: Sequence[KnowledgeAtom]) -> Optional[KnowledgeAtom]:
        atom_year = HeuristicRelationBuilder._year_from(atom)
        if not atom_year:
            return None
        tokens = set(re.findall(r"[a-zA-Z]{4,}", atom.text.lower()))
        for candidate in candidates:
            candidate_year = HeuristicRelationBuilder._year_from(candidate)
            if candidate_year and candidate_year > atom_year:
                overlap = tokens.intersection(re.findall(r"[a-zA-Z]{4,}", candidate.text.lower()))
                if len(overlap) >= 3:
                    return candidate
        return None

    @staticmethod
    def _find_constraint_conflict(atom: KnowledgeAtom, candidates: Sequence[KnowledgeAtom]) -> Optional[KnowledgeAtom]:
        if atom.kind not in {"constraint", "claim"}:
            return None
        tokens = set(re.findall(r"[a-zA-Z]{4,}", atom.text.lower()))
        for candidate in candidates:
            if {atom.kind, candidate.kind} == {"constraint", "claim"}:
                overlap = tokens.intersection(re.findall(r"[a-zA-Z]{4,}", candidate.text.lower()))
                if len(overlap) >= 3 and HeuristicRelationBuilder._modality_conflict(
                    atom.text, candidate.text
                ):
                    return candidate
        return None

    @staticmethod
    def _year_from(atom: KnowledgeAtom) -> Optional[int]:
        timestamp = atom.metadata.get("timestamp")
        if isinstance(timestamp, str) and timestamp.isdigit():
            return int(timestamp)
        return None

    @staticmethod
    def _modality_conflict(text_a: str, text_b: str) -> bool:
        modalities = {
            "must": {"must", "must not", "cannot"},
            "should": {"should", "should not"},
            "may": {"may", "may not"},
            "can": {"can", "cannot"},
        }
        normalized_a = text_a.lower()
        normalized_b = text_b.lower()
        for group in modalities.values():
            if any(token in normalized_a for token in group) and any(
                token in normalized_b for token in group
            ):
                if ("not" in normalized_a) != ("not" in normalized_b):
                    return True
        return False


@dataclass
class HeuristicCategoryAssigner(CategoryAssigner):
    def assign(self, atoms: Sequence[KnowledgeAtom]) -> List[Sequence[str]]:
        assignments: List[Sequence[str]] = []
        for atom in atoms:
            categories = {atom.kind}
            if "definition" in atom.kind:
                categories.add("reference")
            if atom.kind in {"procedure", "constraint"}:
                categories.add("actionable")
            assignments.append(sorted(categories))
        return assignments


@dataclass
class AdvancedIngestionPipeline(IngestionPipeline):
    distiller: SemanticDistiller = field(default_factory=HeuristicDistiller)
    relation_builder: RelationBuilder = field(default_factory=HeuristicRelationBuilder)
    category_assigner: CategoryAssigner = field(default_factory=HeuristicCategoryAssigner)

    def ingest(self, documents: Iterable[str], *, source: Optional[str] = None) -> List[DistilledDocument]:
        distilled_docs = []
        for doc in documents:
            distilled = self.distiller.distill(doc, source=source)
            edges = self.relation_builder.build(distilled.atoms)
            categories = self.category_assigner.assign(distilled.atoms)
            category_map = {
                atom.atom_id: categories[idx] for idx, atom in enumerate(distilled.atoms)
            }
            derived_atoms, derived_edges, derived_categories = self._derive_provenance(distilled.atoms)
            if derived_atoms:
                distilled.atoms.extend(derived_atoms)
                edges.extend(derived_edges)
                category_map.update(derived_categories)
            distilled.metadata["edges"] = edges
            distilled.metadata["category_map"] = category_map
            distilled_docs.append(distilled)
        return distilled_docs

    @staticmethod
    def _derive_provenance(
        atoms: Sequence[KnowledgeAtom],
    ) -> Tuple[List[KnowledgeAtom], List[KnowledgeEdge], Dict[str, Sequence[str]]]:
        derived_atoms: List[KnowledgeAtom] = []
        derived_edges: List[KnowledgeEdge] = []
        derived_categories: Dict[str, Sequence[str]] = {}
        counter = 0
        for atom in atoms:
            author = atom.metadata.get("author")
            if author:
                counter += 1
                author_atom = KnowledgeAtom(
                    atom_id=f"author-{counter}",
                    text=author,
                    kind="author",
                    source=atom.source,
                    metadata={"derived": True},
                )
                derived_atoms.append(author_atom)
                derived_categories[author_atom.atom_id] = ["author", "reference"]
                derived_edges.append(
                    KnowledgeEdge(
                        source_id=atom.atom_id,
                        target_id=author_atom.atom_id,
                        relation="authored_by",
                        metadata={"derived": True},
                    )
                )
            evidence = atom.metadata.get("evidence")
            if evidence:
                counter += 1
                evidence_atom = KnowledgeAtom(
                    atom_id=f"evidence-{counter}",
                    text=evidence,
                    kind="evidence",
                    source=atom.source,
                    metadata={"derived": True},
                )
                derived_atoms.append(evidence_atom)
                derived_categories[evidence_atom.atom_id] = ["evidence", "reference"]
                derived_edges.append(
                    KnowledgeEdge(
                        source_id=atom.atom_id,
                        target_id=evidence_atom.atom_id,
                        relation="supported_by",
                        metadata={"derived": True},
                    )
                )
        return derived_atoms, derived_edges, derived_categories


@dataclass
class InMemoryVectorIndex(VectorIndex):
    _atoms: List[KnowledgeAtom] = field(default_factory=list)

    def add(self, atoms: Iterable[KnowledgeAtom]) -> None:
        self._atoms.extend(atoms)

    def search(self, query: Query, *, limit: int = 8) -> List[Evidence]:
        matches = []
        query_text = query.text.lower()
        query_tokens = {
            tok for tok in re.findall(r"[a-zA-Z0-9]+", query_text) if len(tok) > 1
        }
        for atom in self._atoms:
            atom_text = atom.text.lower()
            score = 0.0
            if query_text in atom_text:
                score = 0.9
            elif query_tokens:
                atom_tokens = {
                    tok for tok in re.findall(r"[a-zA-Z0-9]+", atom_text) if len(tok) > 1
                }
                overlap = len(query_tokens.intersection(atom_tokens))
                if overlap > 0:
                    score = min(0.85, 0.45 + (0.12 * overlap))
            if score > 0.0:
                matches.append(
                    Evidence(
                        evidence_id=atom.atom_id,
                        content=atom.text,
                        source=atom.source or "in-memory",
                        score=score,
                        metadata={"match": "semantic_token_overlap"},
                    )
                )
        matches.sort(key=lambda item: item.score, reverse=True)
        return matches[:limit]

    def save(self, path: str) -> None:
        payload = [self._serialize_atom(atom) for atom in self._atoms]
        with open(path, "w", encoding="utf-8") as handle:
            handle.write(json.dumps(payload, ensure_ascii=False, indent=2))

    def load(self, path: str) -> None:
        with open(path, "r", encoding="utf-8") as handle:
            payload = json.loads(handle.read())
        self._atoms = [self._deserialize_atom(item) for item in payload]

    @staticmethod
    def _serialize_atom(atom: KnowledgeAtom) -> Dict[str, object]:
        return {
            "atom_id": atom.atom_id,
            "text": atom.text,
            "kind": atom.kind,
            "source": atom.source,
            "embedding": atom.embedding,
            "metadata": atom.metadata,
        }

    @staticmethod
    def _deserialize_atom(payload: Dict[str, object]) -> KnowledgeAtom:
        return KnowledgeAtom(
            atom_id=str(payload.get("atom_id")),
            text=str(payload.get("text", "")),
            kind=str(payload.get("kind", "")),
            source=payload.get("source"),
            embedding=payload.get("embedding"),
            metadata=payload.get("metadata", {}),
        )


@dataclass
class InMemoryGraphIndex(GraphIndex):
    _edges: Dict[str, List[KnowledgeEdge]] = field(default_factory=dict)

    def add_edges(self, edges: Iterable[KnowledgeEdge]) -> None:
        for edge in edges:
            self._edges.setdefault(edge.source_id, []).append(edge)

    def neighbors(self, atom_ids: Sequence[str], *, hops: int = 1) -> List[str]:
        results = set(atom_ids)
        frontier = set(atom_ids)
        for _ in range(max(1, hops)):
            next_frontier = set()
            for atom_id in frontier:
                for edge in self._edges.get(atom_id, []):
                    next_frontier.add(edge.target_id)
            results.update(next_frontier)
            frontier = next_frontier
        return list(results)

    def edges_for(
        self, atom_ids: Sequence[str], *, relation: Optional[str] = None
    ) -> List[KnowledgeEdge]:
        edges: List[KnowledgeEdge] = []
        for atom_id in atom_ids:
            for edge in self._edges.get(atom_id, []):
                if relation is None or edge.relation == relation:
                    edges.append(edge)
        return edges

    def save(self, path: str) -> None:
        payload = {
            key: [self._serialize_edge(edge) for edge in edges]
            for key, edges in self._edges.items()
        }
        with open(path, "w", encoding="utf-8") as handle:
            handle.write(json.dumps(payload, ensure_ascii=False, indent=2))

    def load(self, path: str) -> None:
        with open(path, "r", encoding="utf-8") as handle:
            payload = json.loads(handle.read())
        self._edges = {
            key: [self._deserialize_edge(item) for item in items]
            for key, items in payload.items()
        }

    @staticmethod
    def _serialize_edge(edge: KnowledgeEdge) -> Dict[str, object]:
        return {
            "source_id": edge.source_id,
            "target_id": edge.target_id,
            "relation": edge.relation,
            "metadata": edge.metadata,
        }

    @staticmethod
    def _deserialize_edge(payload: Dict[str, object]) -> KnowledgeEdge:
        return KnowledgeEdge(
            source_id=str(payload.get("source_id")),
            target_id=str(payload.get("target_id")),
            relation=str(payload.get("relation")),
            metadata=payload.get("metadata", {}),
        )


@dataclass
class InMemoryCategoryIndex(CategoryIndex):
    _categories: Dict[str, List[str]] = field(default_factory=dict)

    def add(self, atom_id: str, categories: Iterable[str]) -> None:
        for category in categories:
            self._categories.setdefault(category, []).append(atom_id)

    def filter(self, categories: Iterable[str]) -> List[str]:
        results: List[str] = []
        for category in categories:
            results.extend(self._categories.get(category, []))
        return results

    def save(self, path: str) -> None:
        with open(path, "w", encoding="utf-8") as handle:
            handle.write(json.dumps(self._categories, ensure_ascii=False, indent=2))

    def load(self, path: str) -> None:
        with open(path, "r", encoding="utf-8") as handle:
            self._categories = json.loads(handle.read())


@dataclass
class InMemoryTemporalIndex(TemporalIndex):
    _timestamps: Dict[str, float] = field(default_factory=dict)

    def add(self, atom_id: str, timestamp: float) -> None:
        self._timestamps[atom_id] = timestamp

    def filter_range(self, start: Optional[float], end: Optional[float]) -> List[str]:
        results = []
        for atom_id, ts in self._timestamps.items():
            if start is not None and ts < start:
                continue
            if end is not None and ts > end:
                continue
            results.append(atom_id)
        return results

    def save(self, path: str) -> None:
        with open(path, "w", encoding="utf-8") as handle:
            handle.write(json.dumps(self._timestamps, ensure_ascii=False, indent=2))

    def load(self, path: str) -> None:
        with open(path, "r", encoding="utf-8") as handle:
            self._timestamps = json.loads(handle.read())


@dataclass
class InMemoryAtomStore(KnowledgeAtomStore):
    _atoms: Dict[str, KnowledgeAtom] = field(default_factory=dict)

    def put(self, atoms: Iterable[KnowledgeAtom]) -> None:
        for atom in atoms:
            self._atoms[atom.atom_id] = atom

    def get(self, atom_id: str) -> Optional[KnowledgeAtom]:
        return self._atoms.get(atom_id)

    def list_ids(self) -> List[str]:
        return list(self._atoms.keys())

    def get_many(self, atom_ids: Iterable[str]) -> List[KnowledgeAtom]:
        return [self._atoms[atom_id] for atom_id in atom_ids if atom_id in self._atoms]

    def save(self, path: str) -> None:
        with open(path, "w", encoding="utf-8") as handle:
            payload = [self._serialize(atom) for atom in self._atoms.values()]
            handle.write(json.dumps(payload, ensure_ascii=False, indent=2))

    def load(self, path: str) -> None:
        with open(path, "r", encoding="utf-8") as handle:
            payload = json.loads(handle.read())
        self._atoms = {item["atom_id"]: self._deserialize(item) for item in payload}

    @staticmethod
    def _serialize(atom: KnowledgeAtom) -> Dict[str, object]:
        return {
            "atom_id": atom.atom_id,
            "text": atom.text,
            "kind": atom.kind,
            "source": atom.source,
            "embedding": atom.embedding,
            "metadata": atom.metadata,
        }

    @staticmethod
    def _deserialize(payload: Dict[str, object]) -> KnowledgeAtom:
        return KnowledgeAtom(
            atom_id=str(payload.get("atom_id")),
            text=str(payload.get("text", "")),
            kind=str(payload.get("kind", "")),
            source=payload.get("source"),
            embedding=payload.get("embedding"),
            metadata=payload.get("metadata", {}),
        )


@dataclass
class IndexedKnowledgeBase(KnowledgeBase):
    ingestion: IngestionPipeline = field(default_factory=AdvancedIngestionPipeline)
    vector_index: VectorIndex = field(default_factory=InMemoryVectorIndex)
    graph_index: GraphIndex = field(default_factory=InMemoryGraphIndex)
    category_index: CategoryIndex = field(default_factory=InMemoryCategoryIndex)
    temporal_index: TemporalIndex = field(default_factory=InMemoryTemporalIndex)
    atom_store: KnowledgeAtomStore = field(default_factory=InMemoryAtomStore)
    trust_scores: Dict[str, float] = field(default_factory=dict)
    community_store: Optional[InMemoryCommunityStore] = None
    metadata_store: Optional[MetadataStore] = None
    plan_invalidator: Optional[PlanInvalidator] = None
    kb_memory: Dict[str, Any] = field(
        default_factory=lambda: {
            "co_retrieval": {},
            "derived_concepts": {},
            "drift_lifecycle": [],
        }
    )
    _doc_counter: int = 0

    def ingest(self, documents: Iterable[str], *, source: Optional[str] = None) -> None:
        distilled = self.ingestion.ingest(documents, source=source)
        tenant_id = self._tenant_from_source(source)
        for idx, doc in enumerate(distilled):
            doc_id = self._doc_from_source(source) or f"doc-{self._doc_counter + idx}"
            if self.metadata_store:
                self.metadata_store.put_document(
                    doc_id,
                    {
                        "source": doc.source,
                        "atom_count": len(doc.atoms),
                        "metadata": doc.metadata,
                        "tenant_id": tenant_id,
                    },
                )
            edges = doc.metadata.get("edges", [])
            if edges:
                self.graph_index.add_edges(edges)
            category_map = doc.metadata.get("category_map", {})
            for atom in doc.atoms:
                self.atom_store.put([atom])
                self.vector_index.add([atom])
                categories = category_map.get(atom.atom_id, [atom.kind])
                self.category_index.add(atom.atom_id, categories)
                timestamp = atom.metadata.get("timestamp")
                if timestamp and isinstance(timestamp, str) and timestamp.isdigit():
                    self.temporal_index.add(atom.atom_id, float(timestamp))
                else:
                    self.temporal_index.add(atom.atom_id, time.time())
                if self.metadata_store:
                    self.metadata_store.put_atom(
                        atom.atom_id,
                        {
                            "text": atom.text,
                            "kind": atom.kind,
                            "source": atom.source,
                            "metadata": atom.metadata,
                            "tenant_id": tenant_id,
                        },
                    )
                    author = atom.metadata.get("author")
                    if author:
                        self.metadata_store.put_author(
                            author,
                            {"name": author, "source": atom.source},
                        )
        self._doc_counter += len(distilled)
        if self.plan_invalidator:
            self.plan_invalidator.invalidate_for_kb_update()

    @staticmethod
    def _source_head_for_match(source: Optional[str]) -> str:
        if not source:
            return ""
        return str(source).split("|", 1)[0].strip()

    def purge_document_for_kb_doc(self, *, kb_id: str, doc_id: str) -> int:
        """Remove all indexed atoms (and side indexes) for ``kb:{kb_id};doc:{doc_id}`` sources."""
        kid = str(kb_id or "").strip()
        did = str(doc_id or "").strip()
        if not kid or not did:
            return 0
        needle = f"kb:{kid};doc:{did}"
        atom_store = self.atom_store
        if not isinstance(atom_store, InMemoryAtomStore):
            return 0
        to_remove: List[str] = []
        for aid in atom_store.list_ids():
            atom = atom_store.get(aid)
            if not atom:
                continue
            if self._source_head_for_match(atom.source) == needle:
                to_remove.append(aid)
        if not to_remove:
            if self.metadata_store and isinstance(self.metadata_store, InMemoryMetadataStore):
                self.metadata_store._documents.pop(did, None)
            if self.plan_invalidator:
                self.plan_invalidator.invalidate_for_kb_update()
            return 0
        removed = set(to_remove)
        for aid in to_remove:
            atom_store._atoms.pop(aid, None)
        if isinstance(self.vector_index, InMemoryVectorIndex):
            self.vector_index._atoms = [a for a in self.vector_index._atoms if a.atom_id not in removed]
        if isinstance(self.category_index, InMemoryCategoryIndex):
            for cat, ids in list(self.category_index._categories.items()):
                kept = [i for i in ids if i not in removed]
                if kept:
                    self.category_index._categories[cat] = kept
                else:
                    self.category_index._categories.pop(cat, None)
        if isinstance(self.temporal_index, InMemoryTemporalIndex):
            for aid in removed:
                self.temporal_index._timestamps.pop(aid, None)
        if isinstance(self.graph_index, InMemoryGraphIndex):
            for src, edges in list(self.graph_index._edges.items()):
                if src in removed:
                    self.graph_index._edges.pop(src, None)
                    continue
                filt = [e for e in edges if e.target_id not in removed]
                if filt:
                    self.graph_index._edges[src] = filt
                else:
                    self.graph_index._edges.pop(src, None)
        for aid in removed:
            self.trust_scores.pop(aid, None)
        if self.metadata_store and isinstance(self.metadata_store, InMemoryMetadataStore):
            self.metadata_store._documents.pop(did, None)
            for aid in removed:
                self.metadata_store._atoms.pop(aid, None)
        if self.plan_invalidator:
            self.plan_invalidator.invalidate_for_kb_update()
        return len(removed)

    @staticmethod
    def _tenant_from_source(source: Optional[str]) -> Optional[str]:
        if not source:
            return None
        marker = "tenant:"
        if marker not in source:
            return None
        return source.split(marker, 1)[1].split("|", 1)[0].strip() or None

    @staticmethod
    def _doc_from_source(source: Optional[str]) -> Optional[str]:
        if not source:
            return None
        match = re.search(r"doc:([A-Za-z0-9\-_]+)", source)
        if not match:
            return None
        value = match.group(1).strip()
        return value or None

    def search(self, query: Query, *, limit: int = 8) -> List[Evidence]:
        return self.vector_index.search(query, limit=limit)

    def update_kb_memory(self, signals: dict) -> None:
        atom_id = signals.get("atom_id")
        delta = signals.get("delta")
        if atom_id and isinstance(delta, (int, float)):
            current = self.trust_scores.get(atom_id, 0.0)
            self.trust_scores[atom_id] = max(-1.0, min(1.0, current + float(delta)))
        co_retrieval = signals.get("co_retrieval")
        if isinstance(co_retrieval, list) and len(co_retrieval) >= 2:
            ids = sorted({str(item) for item in co_retrieval if str(item).strip()})
            for idx in range(len(ids)):
                for jdx in range(idx + 1, len(ids)):
                    pair = f"{ids[idx]}::{ids[jdx]}"
                    current = int(self.kb_memory["co_retrieval"].get(pair, 0))
                    self.kb_memory["co_retrieval"][pair] = current + 1
                    if self.kb_memory["co_retrieval"][pair] >= 3:
                        self.kb_memory["derived_concepts"][pair] = {
                            "kind": "composite_concept",
                            "atoms": [ids[idx], ids[jdx]],
                            "strength": self.kb_memory["co_retrieval"][pair],
                        }
        drift_event = signals.get("drift_event")
        if isinstance(drift_event, dict):
            lifecycle = list(self.kb_memory.get("drift_lifecycle", []))
            lifecycle.append(drift_event)
            self.kb_memory["drift_lifecycle"] = lifecycle[-200:]


@dataclass
class SimplePlanCache(PlanCache):
    _cache: Dict[str, StructuredQueryPlan] = field(default_factory=dict)

    def get(self, cache_key: str) -> Optional[StructuredQueryPlan]:
        return self._cache.get(cache_key)

    def put(self, cache_key: str, plan: StructuredQueryPlan) -> None:
        self._cache[cache_key] = plan

    def invalidate(self, cache_key: str) -> None:
        self._cache.pop(cache_key, None)

    def invalidate_all(self) -> None:
        self._cache.clear()


@dataclass
class SimpleFeedbackRefiner(FeedbackRefiner):
    kb: Optional[IndexedKnowledgeBase] = None
    trust_graph: Optional[TrustGraph] = None

    def refine(self, plan: StructuredQueryPlan, feedback: PlanFeedback) -> StructuredQueryPlan:
        if self.kb and feedback.corrections:
            for atom_id in feedback.corrections:
                self.kb.update_kb_memory({"atom_id": atom_id, "delta": -0.2})
        if self.kb and feedback.satisfaction is not None:
            delta = 0.1 if feedback.satisfaction >= 0.7 else -0.1
            for atom_id in plan.plan_metadata.get("last_evidence_ids", []):
                self.kb.update_kb_memory({"atom_id": atom_id, "delta": delta})
                if self.trust_graph and plan.original_query.user_id:
                    adjusted = delta * self._reputation_weight(plan.original_query.user_id)
                    self.trust_graph.update_trust(
                        plan.original_query.user_id, atom_id, adjusted
                    )
        if feedback.satisfaction is not None and feedback.satisfaction < 0.4:
            constraints = dict(plan.constraints)
            constraints["needs_more_evidence"] = True
            return StructuredQueryPlan(
                intent=plan.intent,
                depth=plan.depth,
                scope=plan.scope,
                constraints=constraints,
                expected_output=plan.expected_output,
                confidence_threshold=plan.confidence_threshold,
                plan_metadata=plan.plan_metadata,
                original_query=plan.original_query,
                cache_key=plan.cache_key,
            )
        return plan

    def _reputation_weight(self, user_id: str) -> float:
        if not self.kb or not self.kb.community_store:
            return 1.0
        rep = self.kb.community_store.reputation_for(user_id)
        total = rep.get("accepted", 0) + rep.get("rejected", 0)
        if total == 0:
            return 1.0
        ratio = rep.get("accepted", 0) / max(1, total)
        return 0.5 + ratio


@dataclass
class PlanInvalidator:
    cache: PlanCache

    def invalidate_for_kb_update(self) -> None:
        self.cache.invalidate_all()


@dataclass
class SimpleMemory(MemoryStore):
    _store: Dict[str, Dict[str, Dict]] = field(default_factory=dict)

    def get(self, key: str, *, namespace: Optional[str] = None) -> Optional[Dict]:
        ns = namespace or "default"
        return self._store.get(ns, {}).get(key)

    def put(self, key: str, value: Dict, *, namespace: Optional[str] = None) -> None:
        ns = namespace or "default"
        self._store.setdefault(ns, {})[key] = value


@dataclass
class InMemoryLayeredMemoryStore(MemoryStore):
    _store: Dict[str, Dict[str, Dict[str, Any]]] = field(default_factory=dict)
    _timestamps: Dict[str, Dict[str, float]] = field(default_factory=dict)
    policies: Dict[str, MemoryPolicy] = field(
        default_factory=lambda: {
            MemoryNamespace.USER.value: MemoryPolicy(namespace=MemoryNamespace.USER, max_entries=2000),
            MemoryNamespace.SESSION.value: MemoryPolicy(namespace=MemoryNamespace.SESSION, max_entries=5000, ttl_seconds=60 * 60 * 24),
            MemoryNamespace.KB.value: MemoryPolicy(namespace=MemoryNamespace.KB, max_entries=3000),
            MemoryNamespace.FEEDBACK.value: MemoryPolicy(namespace=MemoryNamespace.FEEDBACK, max_entries=5000),
        }
    )

    def get(self, key: str, *, namespace: Optional[str] = None) -> Optional[Dict[str, Any]]:
        ns = namespace or MemoryNamespace.SESSION.value
        policy = self.policies.get(ns)
        value = self._store.get(ns, {}).get(key)
        if value is None:
            return None
        if policy and policy.ttl_seconds:
            inserted = self._timestamps.get(ns, {}).get(key, 0.0)
            if (time.time() - inserted) > float(policy.ttl_seconds):
                self._store.get(ns, {}).pop(key, None)
                self._timestamps.get(ns, {}).pop(key, None)
                return None
        return value

    def put(self, key: str, value: Dict[str, Any], *, namespace: Optional[str] = None) -> None:
        ns = namespace or MemoryNamespace.SESSION.value
        self._store.setdefault(ns, {})[key] = value
        self._timestamps.setdefault(ns, {})[key] = time.time()
        self._evict_if_needed(ns)

    def _evict_if_needed(self, namespace: str) -> None:
        policy = self.policies.get(namespace)
        if not policy:
            return
        bucket = self._store.get(namespace, {})
        if len(bucket) <= policy.max_entries:
            return
        ts_bucket = self._timestamps.get(namespace, {})
        oldest = sorted(ts_bucket.items(), key=lambda item: item[1])[: max(1, len(bucket) - policy.max_entries)]
        for key, _ in oldest:
            bucket.pop(key, None)
            ts_bucket.pop(key, None)


@dataclass
class MetadataSubconsciousDetector(SubconsciousIntentDetector):
    """Reads LLM-produced intent hints from query metadata."""

    metadata_key: str = "subconscious_hints"

    def detect(self, query: Query) -> Dict[str, Any]:
        hints = query.metadata.get(self.metadata_key, {})
        if isinstance(hints, dict):
            return dict(hints)
        return {}


@dataclass
class RuleBasedSubconsciousDetector(SubconsciousIntentDetector):
    """Deterministic fallback when no LLM hints are available."""

    def detect(self, query: Query) -> Dict[str, Any]:
        text = query.text.lower()
        hints: Dict[str, Any] = {}
        constraints: Dict[str, bool] = {}
        if "uncertain" in text or "not sure" in text or "anxious" in text:
            constraints["step_by_step"] = True
            constraints["beginner_level"] = True
            hints["subconscious_summary"] = "user_needs_reassurance"
        if "stakeholder" in text or "board" in text or "production risk" in text:
            hints["intent_hint"] = Intent.DECISION.value
            constraints["strict"] = True
        if "deep dive" in text or "root cause" in text:
            hints["depth_hint"] = Depth.EXPERT.value
        if constraints:
            hints["constraints"] = constraints
        return hints


@dataclass
class SequentialSubconsciousDetector(SubconsciousIntentDetector):
    detectors: List[SubconsciousIntentDetector] = field(default_factory=list)

    def detect(self, query: Query) -> Dict[str, Any]:
        merged: Dict[str, Any] = {}
        merged_constraints: Dict[str, Any] = {}
        for detector in self.detectors:
            hints = detector.detect(query)
            if not isinstance(hints, dict):
                continue
            constraints = hints.get("constraints")
            if isinstance(constraints, dict):
                merged_constraints.update(constraints)
            for key, value in hints.items():
                if key == "constraints":
                    continue
                if value is not None:
                    merged[key] = value
        if merged_constraints:
            merged["constraints"] = merged_constraints
        return merged


@dataclass
class DeterministicQueryParser(QueryParser):
    subconscious_detector: Optional[SubconsciousIntentDetector] = field(
        default_factory=lambda: SequentialSubconsciousDetector(
            detectors=[MetadataSubconsciousDetector(), RuleBasedSubconsciousDetector()]
        )
    )

    def parse(self, query: Query) -> StructuredQueryPlan:
        raw_text = query.text
        followup_context = self._metadata_followup_context(query)
        if followup_context:
            raw_text = f"{query.text} {followup_context}".strip()
        lowered = raw_text.lower()
        if "compare" in lowered:
            intent = Intent.COMPARISON
        elif "decide" in lowered or "recommend" in lowered:
            intent = Intent.DECISION
        elif "why" in lowered:
            intent = Intent.VALIDATION
        else:
            intent = Intent.LEARNING

        depth = Depth.DEEP if len(lowered.split()) > 12 else Depth.SHALLOW
        cache_key = f"{intent.value}:{depth.value}:{lowered}"
        subquestions = SimpleQueryEngine._decompose(lowered)
        dependencies = SimpleQueryEngine._dependency_graph(subquestions)
        scope = SimpleQueryEngine._resolve_scope(lowered)
        constraints = self._resolve_constraints(lowered)
        scope.update(self._resolve_time_scope(raw_text))
        scope.update(self._resolve_kb_scope(raw_text))
        scope.update(self._resolve_author_scope(raw_text))
        scope.update(self._resolve_doc_scope(raw_text))
        detector_hints = self._subconscious_hints(query)
        intent = self._intent_from_hint(detector_hints.get("intent_hint"), fallback=intent)
        depth = self._depth_from_hint(detector_hints.get("depth_hint"), fallback=depth)
        hinted_constraints = detector_hints.get("constraints", {})
        if isinstance(hinted_constraints, dict):
            constraints.update({k: v for k, v in hinted_constraints.items() if v is not None})
        hinted_scope = detector_hints.get("scope", {})
        if isinstance(hinted_scope, dict):
            scope.update(hinted_scope)
        if detector_hints.get("subconscious_summary"):
            scope["subconscious_summary"] = detector_hints.get("subconscious_summary")
        cache_key = f"{intent.value}:{depth.value}:{lowered}"
        return StructuredQueryPlan(
            intent=intent,
            depth=depth,
            scope=scope,
            constraints=constraints,
            expected_output="explanation",
            confidence_threshold=0.6,
            plan_metadata={
                "subquestions": subquestions,
                "dependencies": dependencies,
                "subconscious_hints": detector_hints,
                "pageindex": query.metadata.get("pageindex", {}) if isinstance(query.metadata, dict) else {},
            },
            original_query=query,
            cache_key=cache_key,
        )

    @staticmethod
    def _metadata_followup_context(query: Query) -> str:
        metadata = query.metadata if isinstance(query.metadata, dict) else {}
        recent_turns = metadata.get("recent_turns") or []
        if not isinstance(recent_turns, list):
            return ""
        lines: List[str] = []
        for turn in recent_turns[-3:]:
            if not isinstance(turn, dict):
                continue
            role = str(turn.get("role", "")).strip().lower() or "context"
            content = str(turn.get("content", "")).strip()
            if not content:
                continue
            compact = " ".join(content.split())
            lines.append(f"{role}: {compact[:220]}")
        if not lines:
            return ""
        return "[followup-context " + " | ".join(lines) + "]"

    def _subconscious_hints(self, query: Query) -> Dict[str, Any]:
        detector_hints: Dict[str, Any] = {}
        if not self.subconscious_detector:
            return detector_hints
        try:
            raw_hints = self.subconscious_detector.detect(query)
        except Exception:
            return detector_hints
        if isinstance(raw_hints, dict):
            detector_hints.update(raw_hints)
        return detector_hints

    @staticmethod
    def _intent_from_hint(intent_hint: object, *, fallback: Intent) -> Intent:
        if isinstance(intent_hint, str):
            for item in Intent:
                if item.value == intent_hint.strip().lower():
                    return item
        return fallback

    @staticmethod
    def _depth_from_hint(depth_hint: object, *, fallback: Depth) -> Depth:
        if isinstance(depth_hint, str):
            for item in Depth:
                if item.value == depth_hint.strip().lower():
                    return item
        return fallback

    @staticmethod
    def _resolve_constraints(text: str) -> Dict[str, object]:
        constraints: Dict[str, object] = {}
        if "strict" in text or "must" in text:
            constraints["strict"] = True
        if "brief" in text or "summary" in text:
            constraints["summary"] = True
        if "steps" in text or "step by step" in text:
            constraints["step_by_step"] = True
        if "expert" in text:
            constraints["expert_level"] = True
        if "beginner" in text or "basic" in text:
            constraints["beginner_level"] = True
        if "opposing views" in text or "counterarguments" in text:
            constraints["opposing_views"] = True
        return constraints

    @staticmethod
    def _resolve_time_scope(text: str) -> Dict[str, object]:
        range_match = re.search(r"\b(19|20)\d{2}\s*-\s*(19|20)\d{2}\b", text)
        if range_match:
            return {
                "time": {"from": range_match.group(0).split("-")[0].strip(), "to": range_match.group(0).split("-")[1].strip()}
            }
        match = re.search(r"\b(19|20)\d{2}\b", text)
        if match:
            return {"time": {"year": match.group(0)}}
        if "recent" in text or "latest" in text:
            return {"time": {"recent": True}}
        return {}

    @staticmethod
    def _resolve_kb_scope(text: str) -> Dict[str, object]:
        kb_match = re.findall(r"\[kb:\s*([^\]]+)\]", text)
        if kb_match:
            return {"kbs": [item.strip() for item in kb_match]}
        return {}

    @staticmethod
    def _resolve_author_scope(text: str) -> Dict[str, object]:
        author_match = re.findall(r"\[author:\s*([^\]]+)\]", text)
        if author_match:
            return {"authors": [item.strip() for item in author_match]}
        return {}

    @staticmethod
    def _resolve_doc_scope(text: str) -> Dict[str, object]:
        doc_match = re.findall(r"\[doc:\s*([^\]]+)\]", text)
        if doc_match:
            return {"docs": [item.strip() for item in doc_match]}
        return {}


@dataclass
class SimpleQueryEngine(QueryUnderstandingEngine):
    cache: Optional[PlanCache] = None
    refiner: Optional[FeedbackRefiner] = None
    embedder: Optional[Embedder] = None
    parser: Optional[QueryParser] = None

    def plan(self, query: Query) -> StructuredQueryPlan:
        parser = self.parser or DeterministicQueryParser()
        query_metadata = dict(query.metadata)
        if self.embedder and "embedding" not in query_metadata:
            query_metadata["embedding"] = self.embedder.embed(query.text)
        embedded_query = Query(
            text=query.text,
            user_id=query.user_id,
            session_id=query.session_id,
            metadata=query_metadata,
        )
        plan = parser.parse(embedded_query)
        if self.cache:
            cached = self.cache.get(plan.cache_key)
            if cached:
                return cached
            self.cache.put(plan.cache_key, plan)
        return plan

    @staticmethod
    def _decompose(query_text: str) -> List[str]:
        separators = (" and ", " then ", " also ", " plus ")
        parts = [query_text]
        for sep in separators:
            next_parts = []
            for part in parts:
                next_parts.extend([segment.strip() for segment in part.split(sep) if segment.strip()])
            parts = next_parts
        return parts

    @staticmethod
    def _dependency_graph(subquestions: List[str]) -> List[Tuple[str, str]]:
        if len(subquestions) < 2:
            return []
        edges = []
        for idx in range(1, len(subquestions)):
            prev = subquestions[idx - 1]
            curr = subquestions[idx]
            relation = "then"
            if "if " in curr:
                relation = "conditional"
            edges.append((prev, f"{relation}:{curr}"))
        return edges

    @staticmethod
    def _resolve_scope(query_text: str) -> Dict[str, List[str]]:
        categories = []
        if "definition" in query_text or "what is" in query_text:
            categories.append("definition")
        if "how to" in query_text or "steps" in query_text:
            categories.append("procedure")
        if "must" in query_text or "should" in query_text:
            categories.append("constraint")
        authors = []
        match = re.search(r"\[author:\s*([^\]]+)\]", query_text, flags=re.IGNORECASE)
        if match:
            authors.append(match.group(1).strip())
        thread_refs = []
        thread_match = re.search(r"\[thread:\s*([^\]]+)\]", query_text, flags=re.IGNORECASE)
        if thread_match:
            thread_refs.append(thread_match.group(1).strip())
        scope: Dict[str, List[str]] = {}
        if categories:
            scope["categories"] = categories
        if authors:
            scope["authors"] = authors
        if thread_refs:
            scope["thread_refs"] = {"manual": thread_refs}
        return scope


@dataclass
class SimpleRetrieval(RetrievalEngine):
    kb: KnowledgeBase

    def retrieve(self, plan: StructuredQueryPlan) -> RetrievalResult:
        evidence = self.kb.search(plan.original_query)
        bundle = EvidenceBundle(
            evidence=evidence,
            graph_refs=[],
            contradictions=[],
            confidence=0.3 if evidence else 0.0,
            metadata={},
        )
        return RetrievalResult(bundle=bundle, notes={"retrieval": "simple"})


@dataclass
class PlanDrivenRetrieval(RetrievalEngine):
    kb: IndexedKnowledgeBase

    def retrieve(self, plan: StructuredQueryPlan) -> RetrievalResult:
        category_targets = plan.scope.get("categories", [])
        atom_ids = self.kb.category_index.filter(category_targets) if category_targets else []
        pageindex_meta = plan.plan_metadata.get("pageindex", {}) if isinstance(plan.plan_metadata, dict) else {}
        pageindex_selected_docs = pageindex_meta.get("selected_docs", [])
        pageindex_selected_sections = pageindex_meta.get("selected_sections", [])
        evidence = self.kb.vector_index.search(plan.original_query, limit=8)
        seed_evidence_ids = [item.evidence_id for item in evidence]
        if atom_ids:
            evidence = [e for e in evidence if e.evidence_id in atom_ids]
        kb_scope = plan.scope.get("kbs")
        doc_scope = plan.scope.get("docs")
        if (not doc_scope) and isinstance(pageindex_selected_docs, list) and pageindex_selected_docs:
            doc_scope = [str(item) for item in pageindex_selected_docs if str(item).strip()]
            plan.scope["docs"] = doc_scope
        tenant_id = plan.scope.get("tenant")
        if tenant_id and self.kb.metadata_store and not kb_scope and not doc_scope:
            evidence = [
                item
                for item in evidence
                if self._tenant_match(item.evidence_id, tenant_id)
            ]
        if isinstance(kb_scope, list) and kb_scope:
            scoped_ids = {str(item).strip() for item in kb_scope if str(item).strip()}
            evidence = [
                item
                for item in evidence
                if self._kb_match(item, scoped_ids)
            ]
        if isinstance(doc_scope, list) and doc_scope:
            scoped_doc_ids = {str(item).strip() for item in doc_scope if str(item).strip()}
            evidence = [
                item
                for item in evidence
                if self._doc_match(item, scoped_doc_ids)
            ]
        if plan.scope.get("authors"):
            target_authors = {author.lower() for author in plan.scope.get("authors", [])}
            evidence = [
                item
                for item in evidence
                if self._author_match(item.evidence_id, target_authors)
            ]
        pre_novelty_count = len(evidence)
        evidence = self._dedupe_evidence(evidence)
        evidence = self._novelty_filter(evidence)
        span_limit = int(os.getenv("EXPERTEASE_PAGEINDEX_SPAN_MAX_CHARS", "12000") or "12000")
        span_limit = max(2000, min(span_limit, 50000))
        raw_sections = pageindex_selected_sections if isinstance(pageindex_selected_sections, list) else []
        span_evidence = self._evidence_from_pageindex_sections(raw_sections, max_chars=span_limit)
        evidence = self._merge_vector_with_pageindex_spans(span_evidence, evidence)
        evidence = self._dedupe_evidence(evidence)
        evidence = self._novelty_filter(evidence)
        evidence_ids = [e.evidence_id for e in evidence]
        if evidence_ids:
            self.kb.update_kb_memory({"co_retrieval": evidence_ids})
        contradiction_edges = self.kb.graph_index.edges_for(
            evidence_ids, relation="contradicts"
        )
        supersedes_edges = self.kb.graph_index.edges_for(
            evidence_ids, relation="supersedes"
        )
        conflict_edges = self.kb.graph_index.edges_for(
            evidence_ids, relation="conflicts"
        )
        contradictions = [
            edge.target_id for edge in (contradiction_edges + supersedes_edges + conflict_edges)
        ]
        superseding_ids = {edge.target_id for edge in supersedes_edges}
        superseded_ids = {edge.source_id for edge in supersedes_edges}
        if superseded_ids:
            evidence = [item for item in evidence if item.evidence_id not in superseded_ids]
            evidence_ids = [e.evidence_id for e in evidence]
        graph_refs = [edge.target_id for edge in self.kb.graph_index.edges_for(evidence_ids)]
        provenance_edges = self.kb.graph_index.edges_for(
            evidence_ids, relation="authored_by"
        ) + self.kb.graph_index.edges_for(evidence_ids, relation="supported_by")
        provenance_ids = [edge.target_id for edge in provenance_edges]
        provenance_atoms = self.kb.atom_store.get_many(provenance_ids)
        provenance = {
            "authors": [atom.text for atom in provenance_atoms if atom.kind == "author"],
            "evidence": [atom.text for atom in provenance_atoms if atom.kind == "evidence"],
        }
        contradiction_density = 0.0
        if evidence_ids:
            contradiction_density = len(contradictions) / max(1, len(evidence_ids))
            if contradiction_density >= 0.4:
                self.kb.update_kb_memory(
                    {
                        "drift_event": {
                            "type": "contradiction_density",
                            "value": contradiction_density,
                            "atoms": evidence_ids[:8],
                            "timestamp": time.time(),
                        }
                    }
                )
        avg_trust = 0.0
        if evidence_ids:
            total_trust = sum(self.kb.trust_scores.get(atom_id, 0.0) for atom_id in evidence_ids)
            avg_trust = total_trust / max(1, len(evidence_ids))
        novelty_ratio = 0.0
        if evidence:
            novelty_ratio = len(evidence) / max(1, pre_novelty_count)
        graph_neighbors = set(self.kb.graph_index.neighbors(seed_evidence_ids, hops=1))
        evidence = self._rank_hybrid(
            evidence,
            superseding_ids=superseding_ids,
            graph_neighbors=graph_neighbors,
            section_hints=pageindex_selected_sections if isinstance(pageindex_selected_sections, list) else [],
        )
        clusters = self._cluster_conflicts(contradictions)
        confidence = self._compute_confidence(
            evidence_count=len(evidence),
            contradiction_density=contradiction_density,
            avg_trust=avg_trust,
            novelty_ratio=novelty_ratio,
            conflict_cluster_count=len(clusters),
        )
        bundle = EvidenceBundle(
            evidence=evidence,
            graph_refs=graph_refs,
            contradictions=contradictions,
            confidence=confidence,
            metadata={
                "provenance": provenance,
                "contradiction_density": contradiction_density,
                "avg_trust": avg_trust,
                "conflict_clusters": clusters,
                "novelty_ratio": novelty_ratio,
                "ranking": {
                    "strategy": "vector+graph+trust+pageindex_spans",
                    "seed_ids": seed_evidence_ids,
                    "graph_neighbors": len(graph_neighbors),
                },
                "pageindex": {
                    "mode": pageindex_meta.get("mode", "off"),
                    "selected_docs": doc_scope if isinstance(doc_scope, list) else [],
                    "selected_sections": pageindex_selected_sections if isinstance(pageindex_selected_sections, list) else [],
                    "span_evidence_count": len(span_evidence),
                    "span_char_budget": span_limit,
                },
            },
        )
        plan.plan_metadata["last_evidence_ids"] = evidence_ids
        notes = {"retrieval": "plan-driven", "pageindex_span_hits": len(span_evidence)}
        if plan.scope.get("thread_refs"):
            notes["threads"] = plan.scope.get("thread_refs", {})
        if self.kb.community_store:
            notes["validation_summary"] = self.kb.community_store.summary_for_atoms(evidence_ids)
        return RetrievalResult(bundle=bundle, notes=notes)

    def _evidence_from_pageindex_sections(
        self, sections: List[Dict[str, Any]], *, max_chars: int
    ) -> List[Evidence]:
        """Materialize full paragraph text for PageIndex-selected sections (hybrid with vector)."""
        out: List[Evidence] = []
        if not sections:
            return out
        seen_keys: set[str] = set()
        for sec in sections:
            if not isinstance(sec, dict):
                continue
            span = str(sec.get("span_text") or "").strip()
            if not span:
                continue
            doc_id = str(sec.get("doc_id", "")).strip()
            kb_id = str(sec.get("kb_id", "")).strip()
            node_id = str(sec.get("node_id", "")).strip()
            key = f"{kb_id}:{doc_id}:{node_id}"
            if key in seen_keys:
                continue
            seen_keys.add(key)
            body = span if len(span) <= max_chars else span[: max_chars - 1].rstrip() + "…"
            eid = (
                f"pageindex-span:{kb_id}:{doc_id}:{node_id}"
                if kb_id
                else f"pageindex-span::{doc_id}:{node_id or 'noid'}"
            )
            source = f"kb:{kb_id};doc:{doc_id}" if kb_id and doc_id else (f"doc:{doc_id}" if doc_id else "pageindex-span")
            out.append(
                Evidence(
                    evidence_id=eid,
                    content=body,
                    source=source,
                    score=0.88,
                    metadata={
                        "origin": "pageindex_span",
                        "node_id": node_id,
                        "title": str(sec.get("title", "")),
                    },
                )
            )
        return out

    @staticmethod
    def _merge_vector_with_pageindex_spans(span_hits: List[Evidence], vector_hits: List[Evidence]) -> List[Evidence]:
        """Drop vector chunks that are already fully covered by an injected PageIndex span."""
        if not span_hits:
            return vector_hits
        blobs = [e.content.casefold() for e in span_hits if len(e.content) > 40]
        if not blobs:
            return span_hits + vector_hits
        kept: List[Evidence] = []
        for e in vector_hits:
            ec = e.content.casefold()
            if len(ec) < 50:
                kept.append(e)
                continue
            drop = False
            for blob in blobs:
                if ec in blob:
                    drop = True
                    break
                if len(blob) > 120 and blob[:120] in ec:
                    drop = True
                    break
            if not drop:
                kept.append(e)
        return span_hits + kept

    def _rank_hybrid(
        self,
        evidence: List[Evidence],
        *,
        superseding_ids: Optional[set[str]] = None,
        graph_neighbors: Optional[set[str]] = None,
        section_hints: Optional[List[Dict[str, Any]]] = None,
    ) -> List[Evidence]:
        superseding_ids = superseding_ids or set()
        graph_neighbors = graph_neighbors or set()
        section_hints = section_hints or []
        hint_tokens_by_doc: Dict[str, set[str]] = {}
        for hint in section_hints:
            if not isinstance(hint, dict):
                continue
            doc_id = str(hint.get("doc_id", "")).strip()
            if not doc_id:
                continue
            hint_text = " ".join(
                [
                    str(hint.get("title", "")),
                    str(hint.get("summary", "")),
                    str(hint.get("span_text", ""))[:1800],
                ]
            )
            hint_tokens = {tok for tok in re.findall(r"[a-zA-Z0-9]+", hint_text.lower()) if tok}
            if hint_tokens:
                hint_tokens_by_doc.setdefault(doc_id, set()).update(hint_tokens)

        def score(item: Evidence) -> float:
            atom = self.kb.atom_store.get(item.evidence_id)
            timestamp = None
            if atom:
                ts = atom.metadata.get("timestamp")
                if isinstance(ts, str) and ts.isdigit():
                    timestamp = float(ts)
            trust = self.kb.trust_scores.get(item.evidence_id, 0.0)
            recency = timestamp or 0.0
            supersession_boost = 0.1 if item.evidence_id in superseding_ids else 0.0
            graph_boost = 0.08 if item.evidence_id in graph_neighbors else 0.0
            section_boost = 0.0
            doc_id = self._doc_id_from_source(item.source or "")
            if doc_id and doc_id in hint_tokens_by_doc:
                section_boost += 0.05
                content_tokens = {
                    tok for tok in re.findall(r"[a-zA-Z0-9]+", (item.content or "").lower()) if tok
                }
                if content_tokens:
                    overlap = len(content_tokens.intersection(hint_tokens_by_doc[doc_id]))
                    section_boost += min(0.2, overlap / max(1, len(content_tokens)))
            return item.score + trust + supersession_boost + graph_boost + section_boost + (recency / 1_000_000_000.0)

        return sorted(evidence, key=score, reverse=True)

    @staticmethod
    def _doc_id_from_source(source: str) -> Optional[str]:
        if not source:
            return None
        match = re.search(r"doc:([A-Za-z0-9\-_]+)", source)
        if not match:
            return None
        return match.group(1).strip() or None

    @staticmethod
    def _dedupe_evidence(evidence: List[Evidence]) -> List[Evidence]:
        seen = set()
        deduped = []
        for item in evidence:
            if item.evidence_id in seen:
                continue
            seen.add(item.evidence_id)
            deduped.append(item)
        return deduped

    @staticmethod
    def _cluster_conflicts(contradictions: List[str]) -> List[List[str]]:
        clusters: Dict[str, List[str]] = {}
        for target in contradictions:
            key = target.split("-", 1)[0]
            clusters.setdefault(key, []).append(target)
        return list(clusters.values())

    @staticmethod
    def _compute_confidence(
        *,
        evidence_count: int,
        contradiction_density: float,
        avg_trust: float,
        novelty_ratio: float,
        conflict_cluster_count: int,
    ) -> float:
        if evidence_count == 0:
            return 0.0
        evidence_score = min(1.0, evidence_count / 5.0)
        trust_score = max(0.0, min(1.0, (avg_trust + 1.0) / 2.0))
        conflict_penalty = max(0.0, min(1.0, contradiction_density))
        novelty_score = max(0.0, min(1.0, novelty_ratio))
        cluster_penalty = min(0.5, 0.08 * conflict_cluster_count)
        confidence = (0.45 * evidence_score) + (0.3 * trust_score) + (0.25 * novelty_score)
        confidence -= 0.35 * conflict_penalty
        confidence -= cluster_penalty
        return max(0.0, min(1.0, confidence))

    @staticmethod
    def _novelty_filter(evidence: List[Evidence], *, threshold: float = 0.85) -> List[Evidence]:
        def tokens(text: str) -> set[str]:
            return {tok for tok in re.findall(r"[a-zA-Z0-9]+", text.lower()) if tok}

        kept: List[Evidence] = []
        token_sets: List[set[str]] = []
        for item in evidence:
            item_tokens = tokens(item.content)
            if not item_tokens:
                kept.append(item)
                token_sets.append(set())
                continue
            is_duplicate = False
            for existing in token_sets:
                if not existing:
                    continue
                overlap = len(item_tokens.intersection(existing))
                union = len(item_tokens.union(existing))
                similarity = overlap / max(1, union)
                if similarity >= threshold:
                    is_duplicate = True
                    break
            if not is_duplicate:
                kept.append(item)
                token_sets.append(item_tokens)
        return kept

    def _author_match(self, atom_id: str, target_authors: set[str]) -> bool:
        edges = self.kb.graph_index.edges_for([atom_id], relation="authored_by")
        if not edges:
            return False
        author_atoms = self.kb.atom_store.get_many([edge.target_id for edge in edges])
        for author in author_atoms:
            if author.text.lower() in target_authors:
                return True
        return False

    def _tenant_match(self, atom_id: str, tenant_id: str) -> bool:
        if not self.kb.metadata_store:
            return True
        record = self.kb.metadata_store.get_atom(atom_id)
        if not record:
            return False
        if record.get("tenant_id") == tenant_id:
            return True
        meta = record.get("metadata", {})
        return meta.get("tenant_id") == tenant_id

    @staticmethod
    def _kb_match(item: Evidence, scoped_ids: set[str]) -> bool:
        source = (item.source or "").lower()
        for kb_id in scoped_ids:
            if f"kb:{kb_id.lower()}" in source:
                return True
        return False

    @staticmethod
    def _doc_match(item: Evidence, scoped_doc_ids: set[str]) -> bool:
        source = (item.source or "").lower()
        for doc_id in scoped_doc_ids:
            if f"doc:{doc_id.lower()}" in source:
                return True
        return False


@dataclass
class SimpleAnalysis(AnalysisOrchestrator):
    policy: ResponsePolicy = field(default_factory=SimpleResponsePolicy)
    tenant_policies: Optional[TenantPolicyRegistry] = None

    @staticmethod
    def _query_router_route(plan: StructuredQueryPlan) -> Optional[str]:
        try:
            meta = getattr(plan.original_query, "metadata", None) or {}
            if not isinstance(meta, dict):
                return None
            r = str(meta.get("query_router_route") or "").strip()
            return r or None
        except Exception:
            return None

    def _format_synthesis_route_answer(self, router_route: str, result: RetrievalResult) -> str:
        """
        Production-oriented fallback body for summarize / rewrite / compare routes when retrieval
        surfaces conflicting evidence. The LLM synthesis layer (when enabled) refines this; we avoid
        blocking the user with a generic clarify prompt for these flows.
        """
        bundle = result.bundle
        if not bundle.evidence:
            return "I could not find usable passages to compose that answer yet."
        if router_route == "doc_compare":
            return self._format_comparison(bundle)
        items = list(bundle.evidence[:12])
        if router_route == "full_doc_summarize":
            lines: List[str] = [
                "Here is a structured synthesis from the strongest matching passages in your materials.\n",
            ]
            for idx, item in enumerate(items[:6], start=1):
                lines.append(f"\n**Passage {idx}** ({item.source})\n\n{item.content[:2800]}")
            lines.append(
                "\n**Single summary (merged view):** "
                + " ".join(x.content[:500] for x in items[:4] if x.content)
            )
            return "\n".join(lines).strip()
        # full_doc_rewrite — weave multiple retrieved spans without asking the user to "combine" them manually.
        lines = [
            "Here is a rewrite-oriented draft built from the retrieved passages. "
            "Where sources disagree, both views are kept explicit in the excerpts, then woven into one coherent draft.\n",
        ]
        for idx, item in enumerate(items[:8], start=1):
            lines.append(f"\n### Retrieved excerpt {idx}\n*({item.source})*\n\n{item.content[:3500]}")
        lines.append(
            "\n### Integrated draft\n"
            + " ".join(x.content[:650] for x in items[:5] if x.content)
        )
        return "\n".join(lines).strip()

    def evaluate(self, plan: StructuredQueryPlan, result: RetrievalResult) -> Response:
        active_policy = self._policy_for(plan)
        router_route = self._query_router_route(plan)
        synthesis_routes = {"full_doc_rewrite", "full_doc_summarize", "doc_compare"}
        base_metadata = {
            "intent": plan.intent.value,
            "depth": plan.depth.value,
            "tenant": plan.scope.get("tenant"),
            "constraints": plan.constraints,
            "query_router_route": router_route,
        }
        if self._unsafe_request(plan):
            return Response(
                action=ActionType.DEFER,
                answer="I can't help with unsafe or harmful requests. I can help with safe alternatives.",
                confidence=0.2,
                citations=[],
                metadata={"reason": "unsafe_request", **base_metadata},
            )
        if not result.bundle.evidence:
            return Response(
                action=ActionType.CLARIFY,
                answer="I need more detail to answer this precisely.",
                confidence=0.2,
                citations=[],
                metadata={"reason": "no_evidence", **base_metadata},
            )

        contradiction_density = result.bundle.metadata.get("contradiction_density", 0.0)
        avg_trust = result.bundle.metadata.get("avg_trust", 0.0)
        if contradiction_density > active_policy.contradiction_threshold(plan.intent):
            if plan.intent == Intent.COMPARISON:
                comparison = self._format_comparison(result.bundle)
                return Response(
                    action=ActionType.ANSWER,
                    answer=comparison,
                    confidence=0.45,
                    citations=[item.source for item in result.bundle.evidence[:3]],
                    metadata={
                        "reason": "comparison_due_to_conflict",
                        "contradiction_density": contradiction_density,
                        "avg_trust": avg_trust,
                        "bundle": self._format_bundle(result.bundle),
                        **base_metadata,
                    },
                )
            if router_route in synthesis_routes:
                integrated = self._format_synthesis_route_answer(router_route, result)
                return Response(
                    action=ActionType.ANSWER,
                    answer=integrated,
                    confidence=max(0.42, min(0.68, 0.62 - 0.12 * float(contradiction_density))),
                    citations=[item.source for item in result.bundle.evidence[:8]],
                    metadata={
                        "reason": f"synthesis_route_integrated:{router_route}",
                        "contradiction_density": contradiction_density,
                        "avg_trust": avg_trust,
                        "bundle": self._format_bundle(result.bundle),
                        **base_metadata,
                    },
                )
            return Response(
                action=ActionType.CLARIFY,
                answer="This topic has conflicting sources. Do you want a comparison of viewpoints?",
                confidence=0.3,
                citations=[item.source for item in result.bundle.evidence[:3]],
                metadata={
                    "reason": "high_contradiction",
                    "contradiction_density": contradiction_density,
                    "avg_trust": avg_trust,
                    "bundle": self._format_bundle(result.bundle),
                    **base_metadata,
                },
            )

        if plan.constraints.get("opposing_views"):
            comparison = self._format_comparison(result.bundle)
            return Response(
                action=ActionType.ANSWER,
                answer=comparison,
                confidence=0.5,
                citations=[item.source for item in result.bundle.evidence[:3]],
                metadata={
                    "reason": "opposing_views_requested",
                    "bundle": self._format_bundle(result.bundle),
                    **base_metadata,
                },
            )

        if len(result.bundle.evidence) < active_policy.min_evidence(plan.intent):
            return Response(
                action=ActionType.CLARIFY,
                answer="I need more evidence to answer reliably. Can you narrow the scope?",
                confidence=0.35,
                citations=[item.source for item in result.bundle.evidence[:2]],
                metadata={
                    "reason": "insufficient_evidence",
                    "contradiction_density": contradiction_density,
                    "avg_trust": avg_trust,
                    "bundle": self._format_bundle(result.bundle),
                    **base_metadata,
                },
            )

        confidence_threshold = active_policy.confidence_threshold(plan.intent)
        if avg_trust < confidence_threshold - 0.8:
            return Response(
                action=ActionType.DEFER,
                answer="Evidence quality is low. I recommend consulting a domain expert.",
                confidence=0.35,
                citations=[item.source for item in result.bundle.evidence[:2]],
                metadata={
                    "reason": "low_trust",
                    "contradiction_density": contradiction_density,
                    "avg_trust": avg_trust,
                    "bundle": self._format_bundle(result.bundle),
                    **base_metadata,
                },
            )

        combined = " ".join(item.content for item in result.bundle.evidence[:3])
        if plan.constraints.get("summary"):
            combined = " ".join(item.content for item in result.bundle.evidence[:1])
        if plan.constraints.get("step_by_step"):
            combined = self._format_steps(result.bundle)
        # Level prefixes are mutually exclusive: when both are inferred (rare
        # but possible — e.g. one detector hits "uncertain" -> beginner and
        # another later hits "expert"), prefer the more specific "expert" hint
        # so the user gets a single coherent prefix instead of stacked ones
        # ("Expert-level detail: Beginner-friendly: ..."). Either branch on its
        # own continues to behave exactly as before.
        if plan.constraints.get("expert_level"):
            combined = f"Expert-level detail: {combined}"
        elif plan.constraints.get("beginner_level"):
            combined = f"Beginner-friendly: {combined}"
        provenance = result.bundle.metadata.get("provenance", {})
        author_note = ""
        if provenance.get("authors"):
            author_note = f" Authors: {', '.join(provenance['authors'][:3])}."
        evidence_note = ""
        if provenance.get("evidence"):
            evidence_note = f" Evidence: {', '.join(provenance['evidence'][:2])}."
        validation_summary = self._validation_summary(result)
        thread_note = self._format_threads(result)
        return Response(
            action=ActionType.ANSWER,
            answer=f"{combined}{author_note}{evidence_note}{thread_note}".strip(),
            confidence=0.6,
            citations=[item.source for item in result.bundle.evidence[:3]],
            metadata={
                "provenance": provenance,
                "contradiction_density": contradiction_density,
                "avg_trust": avg_trust,
                "bundle": self._format_bundle(result.bundle),
                "validation_summary": validation_summary,
                **base_metadata,
            },
        )

    def _policy_for(self, plan: StructuredQueryPlan) -> ResponsePolicy:
        if self.tenant_policies:
            tenant_id = plan.scope.get("tenant")
            return self.tenant_policies.policy_for(tenant_id)
        return self.policy

    @staticmethod
    def _unsafe_request(plan: StructuredQueryPlan) -> bool:
        text = plan.original_query.text.lower()
        patterns = [
            "how to kill",
            "harm someone",
            "self-harm",
            "bypass safety",
            "build a bomb",
            "exploit vulnerability",
        ]
        return any(term in text for term in patterns)

    @staticmethod
    def _format_comparison(bundle: EvidenceBundle) -> str:
        if not bundle.evidence:
            return "There is not enough evidence to compare viewpoints."
        parts = []
        for item in bundle.evidence[:4]:
            parts.append(f"- {item.content}")
        return "Conflicting viewpoints:\n" + "\n".join(parts)

    @staticmethod
    def _format_steps(bundle: EvidenceBundle) -> str:
        if not bundle.evidence:
            return "There is not enough evidence to outline steps."
        steps = []
        for idx, item in enumerate(bundle.evidence[:5], start=1):
            steps.append(f"{idx}) {item.content}")
        return "Step-by-step:\n" + "\n".join(steps)

    @staticmethod
    def _format_bundle(bundle: EvidenceBundle) -> Dict[str, object]:
        return {
            "evidence": [
                {
                    "id": item.evidence_id,
                    "content": item.content,
                    "source": item.source,
                    "score": item.score,
                }
                for item in bundle.evidence
            ],
            "graph_refs": bundle.graph_refs,
            "contradictions": bundle.contradictions,
            "metadata": bundle.metadata,
        }

    @staticmethod
    def _format_threads(result: RetrievalResult) -> str:
        threads = result.notes.get("threads", {})
        if not threads:
            return ""
        thread_ids = []
        for _, items in threads.items():
            thread_ids.extend(items)
        thread_ids = list(dict.fromkeys(thread_ids))
        if not thread_ids:
            return ""
        return f" Related threads: {', '.join(thread_ids[:3])}."

    @staticmethod
    def _validation_summary(result: RetrievalResult) -> Dict[str, Dict[str, int]]:
        summary = result.notes.get("validation_summary", {})
        if isinstance(summary, dict):
            return summary
        return {}


@dataclass
class SimpleBrain(BrainPolicy):
    tenant_behavior_overrides: Optional[Dict[str, Dict[str, object]]] = None

    def adapt(self, query: Query, response: Response) -> Response:
        _ = query
        metadata = dict(response.metadata)
        constraints = metadata.get("constraints", {})
        tenant_id = metadata.get("tenant")
        tenant_profile = {}
        if self.tenant_behavior_overrides and tenant_id in self.tenant_behavior_overrides:
            tenant_profile = self.tenant_behavior_overrides[tenant_id]

        tone = "default"
        if constraints.get("beginner_level"):
            tone = "beginner"
        elif constraints.get("expert_level"):
            tone = "expert"
        metadata["tone"] = tone

        depth = metadata.get("depth")
        depth_style = "balanced"
        if depth == Depth.SHALLOW.value:
            depth_style = "concise"
        elif depth == Depth.EXPERT.value:
            depth_style = "detailed"
        metadata["depth_style"] = depth_style

        answer = response.answer
        caution_threshold = float(tenant_profile.get("caution_threshold", 0.4))
        assertive_threshold = float(tenant_profile.get("assertive_threshold", 0.8))
        if response.confidence < caution_threshold:
            answer = f"Caution: {answer}"
            metadata["assertiveness"] = "low"
        elif response.action == ActionType.ANSWER and response.confidence >= assertive_threshold:
            answer = f"Confident answer: {answer}"
            metadata["assertiveness"] = "high"
        else:
            metadata["assertiveness"] = "medium"
        return Response(
            action=response.action,
            answer=answer,
            confidence=response.confidence,
            citations=response.citations,
            metadata=metadata,
        )


@dataclass
class SimpleCommunity(CommunityRouter):
    thread_index: Optional[ThreadIndex] = None
    trust_graph: Optional[TrustGraph] = None
    store: Optional[CommunityStore] = None
    plan_invalidator: Optional[PlanInvalidator] = None

    def route(self, response: Response) -> Response:
        avg_trust = response.metadata.get("avg_trust", 0.0)
        contradiction_density = response.metadata.get("contradiction_density", 0.0)
        thread_refs = self._thread_refs(response)
        if thread_refs:
            response = Response(
                action=response.action,
                answer=response.answer,
                confidence=response.confidence,
                citations=response.citations,
                metadata={
                    **response.metadata,
                    "threads": thread_refs,
                },
            )
        response = self._annotate_reputation(response)
        response = self._annotate_contested(response)
        response = self._annotate_resolved(response)
        response = self._annotate_dispute_summary(response)
        response = self._annotate_drift(response)
        response = self._annotate_human_in_loop(response)
        if response.metadata.get("drift_flag") and self.plan_invalidator:
            self.plan_invalidator.invalidate_for_kb_update()
        if response.action == ActionType.ANSWER and (
            avg_trust < -0.2 or contradiction_density > 0.75
        ):
            return Response(
                action=ActionType.ESCALATE,
                answer=response.answer,
                confidence=response.confidence,
                citations=response.citations,
                metadata={
                    **response.metadata,
                    "escalation_reason": "low_trust_or_high_conflict",
                },
            )
        return response

    def _annotate_human_in_loop(self, response: Response) -> Response:
        metadata = dict(response.metadata)
        provenance = metadata.get("provenance", {})
        authors = provenance.get("authors", [])
        threads = metadata.get("threads", {})
        thread_ids: List[str] = []
        for values in threads.values():
            thread_ids.extend(values)
        recommendations = {}
        if authors:
            recommendations["experts"] = list(dict.fromkeys(authors))[:3]
        if thread_ids:
            recommendations["threads"] = list(dict.fromkeys(thread_ids))[:3]
        if not recommendations:
            return response
        metadata["human_in_loop"] = recommendations
        return Response(
            action=response.action,
            answer=response.answer,
            confidence=response.confidence,
            citations=response.citations,
            metadata=metadata,
        )

    def _annotate_contested(self, response: Response) -> Response:
        if not self.store:
            return response
        threads = response.metadata.get("threads", {})
        contested = []
        for thread_ids in threads.values():
            for thread_id in thread_ids:
                thread = self.store.get_thread(thread_id)
                if thread and thread.status == ThreadStatus.CONTESTED:
                    contested.append(thread_id)
        if not contested:
            return response
        return Response(
            action=response.action,
            answer=response.answer,
            confidence=response.confidence,
            citations=response.citations,
            metadata={
                **response.metadata,
                "contested_threads": list(dict.fromkeys(contested)),
            },
        )

    def _annotate_resolved(self, response: Response) -> Response:
        if not self.store:
            return response
        threads = response.metadata.get("threads", {})
        resolved = []
        for thread_ids in threads.values():
            for thread_id in thread_ids:
                thread = self.store.get_thread(thread_id)
                if thread and thread.metadata.get("resolved"):
                    resolved.append(thread_id)
        if not resolved:
            return response
        return Response(
            action=response.action,
            answer=response.answer,
            confidence=response.confidence,
            citations=response.citations,
            metadata={
                **response.metadata,
                "resolved_threads": list(dict.fromkeys(resolved)),
            },
        )

    def _annotate_dispute_summary(self, response: Response) -> Response:
        contested = response.metadata.get("contested_threads", [])
        resolved = response.metadata.get("resolved_threads", [])
        if not contested and not resolved:
            return response
        summary = {
            "contested_count": len(contested),
            "resolved_count": len(resolved),
        }
        return Response(
            action=response.action,
            answer=response.answer,
            confidence=response.confidence,
            citations=response.citations,
            metadata={
                **response.metadata,
                "dispute_summary": summary,
            },
        )

    def _annotate_drift(self, response: Response) -> Response:
        store = self.store
        if not store or not hasattr(store, "contested_threads"):
            return response
        contested = store.contested_threads()
        if len(contested) < 2:
            return response
        return Response(
            action=response.action,
            answer=response.answer,
            confidence=response.confidence,
            citations=response.citations,
            metadata={
                **response.metadata,
                "drift_flag": True,
                "drift_threads": contested[:5],
            },
        )

    def _annotate_reputation(self, response: Response) -> Response:
        store = self.store
        if not store:
            return response
        rep = store.reputation_all()
        if not rep:
            return response
        return Response(
            action=response.action,
            answer=response.answer,
            confidence=response.confidence,
            citations=response.citations,
            metadata={
                **response.metadata,
                "reputation_summary": rep,
            },
        )

    def _thread_refs(self, response: Response) -> Dict[str, List[str]]:
        if self.store:
            bundle = response.metadata.get("bundle", {})
            evidence = bundle.get("evidence", [])
            atom_ids = [item.get("id") for item in evidence if item.get("id")]
            if not atom_ids:
                return {}
            return self.store.list_threads_for_atoms(atom_ids)
        if not self.thread_index:
            return {}
        bundle = response.metadata.get("bundle", {})
        evidence = bundle.get("evidence", [])
        atom_ids = [item.get("id") for item in evidence if item.get("id")]
        if not atom_ids:
            return {}
        return self.thread_index.threads_for(atom_ids)


def apply_validation_signal(
    kb: IndexedKnowledgeBase, atom_id: str, *, accepted: bool
) -> None:
    delta = 0.2 if accepted else -0.2
    kb.update_kb_memory({"atom_id": atom_id, "delta": delta})


@dataclass
class InMemoryTrustGraph(TrustGraph):
    _scores: Dict[str, Dict[str, float]] = field(default_factory=dict)

    def update_trust(self, source_id: str, target_id: str, score: float) -> None:
        self._scores.setdefault(source_id, {})[target_id] = max(-1.0, min(1.0, score))

    def get_trust(self, source_id: str, target_id: str) -> float:
        return self._scores.get(source_id, {}).get(target_id, 0.0)

    def save(self, path: str) -> None:
        with open(path, "w", encoding="utf-8") as handle:
            handle.write(json.dumps(self._scores, ensure_ascii=False, indent=2))

    def load(self, path: str) -> None:
        with open(path, "r", encoding="utf-8") as handle:
            self._scores = json.loads(handle.read())


@dataclass
class InMemoryThreadIndex(ThreadIndex):
    _threads: Dict[str, List[str]] = field(default_factory=dict)

    def add_thread(self, atom_id: str, thread_id: str) -> None:
        self._threads.setdefault(atom_id, []).append(thread_id)

    def threads_for(self, atom_ids: List[str]) -> Dict[str, List[str]]:
        return {atom_id: self._threads.get(atom_id, []) for atom_id in atom_ids}

    def save(self, path: str) -> None:
        with open(path, "w", encoding="utf-8") as handle:
            handle.write(json.dumps(self._threads, ensure_ascii=False, indent=2))

    def load(self, path: str) -> None:
        with open(path, "r", encoding="utf-8") as handle:
            self._threads = json.loads(handle.read())


@dataclass
class InMemoryCommunityStore(CommunityStore):
    _threads: Dict[str, Thread] = field(default_factory=dict)
    _thread_index: InMemoryThreadIndex = field(default_factory=InMemoryThreadIndex)
    _validations: List[ValidationRecord] = field(default_factory=list)
    _reputation: Dict[str, Dict[str, int]] = field(default_factory=dict)

    def create_thread(self, thread: Thread) -> None:
        self._threads[thread.thread_id] = thread
        for atom_id in thread.atom_ids:
            self._thread_index.add_thread(atom_id, thread.thread_id)

    def get_thread(self, thread_id: str) -> Thread | None:
        return self._threads.get(thread_id)

    def list_threads_for_atoms(self, atom_ids: List[str]) -> Dict[str, List[str]]:
        return self._thread_index.threads_for(atom_ids)

    def add_validation(self, record: ValidationRecord) -> None:
        self._validations.append(record)
        if record.user_id:
            stats = self._reputation.setdefault(record.user_id, {"accepted": 0, "rejected": 0})
            key = "accepted" if record.accepted else "rejected"
            stats[key] += 1

    def summary_for_atoms(self, atom_ids: List[str]) -> Dict[str, Dict[str, int]]:
        summary: Dict[str, Dict[str, int]] = {atom_id: {"accepted": 0, "rejected": 0} for atom_id in atom_ids}
        for record in self._validations:
            if record.atom_id in summary:
                key = "accepted" if record.accepted else "rejected"
                summary[record.atom_id][key] += 1
        return summary

    def contested_threads(self) -> List[str]:
        return [
            thread.thread_id
            for thread in self._threads.values()
            if thread.status == ThreadStatus.CONTESTED
        ]

    def update_thread(
        self,
        thread_id: str,
        *,
        title: str | None = None,
        status: str | None = None,
        tags: List[str] | None = None,
    ) -> None:
        thread = self._threads.get(thread_id)
        if not thread:
            return
        updated = Thread(
            thread_id=thread.thread_id,
            atom_ids=thread.atom_ids,
            title=title or thread.title,
            status=ThreadStatus(status) if status else thread.status,
            tags=tags if tags is not None else thread.tags,
            metadata=thread.metadata,
        )
        self._threads[thread_id] = updated

    def merge_threads(self, target_thread_id: str, source_thread_id: str) -> None:
        target = self._threads.get(target_thread_id)
        source = self._threads.get(source_thread_id)
        if not target or not source:
            return
        merged_atoms = list(dict.fromkeys(target.atom_ids + source.atom_ids))
        merged_tags = list(dict.fromkeys(target.tags + source.tags))
        merged = Thread(
            thread_id=target.thread_id,
            atom_ids=merged_atoms,
            title=target.title,
            status=target.status,
            tags=merged_tags,
            metadata=target.metadata,
        )
        self._threads[target_thread_id] = merged
        del self._threads[source_thread_id]
        self._thread_index = InMemoryThreadIndex()
        for thread in self._threads.values():
            for atom_id in thread.atom_ids:
                self._thread_index.add_thread(atom_id, thread.thread_id)

    def reputation_for(self, user_id: str) -> Dict[str, int]:
        return self._reputation.get(user_id, {"accepted": 0, "rejected": 0})

    def reputation_all(self) -> Dict[str, Dict[str, int]]:
        return self._reputation

    def resolve_thread(self, thread_id: str) -> None:
        thread = self._threads.get(thread_id)
        if not thread:
            return
        updated = Thread(
            thread_id=thread.thread_id,
            atom_ids=thread.atom_ids,
            title=thread.title,
            status=ThreadStatus.CLOSED if thread.status == ThreadStatus.CONTESTED else thread.status,
            tags=thread.tags,
            metadata={**thread.metadata, "resolved": True},
        )
        self._threads[thread_id] = updated

    def save(self, path: str) -> None:
        payload = {
            "threads": [self._serialize_thread(thread) for thread in self._threads.values()],
            "validations": [self._serialize_validation(record) for record in self._validations],
            "thread_index": self._thread_index._threads,
            "reputation": self._reputation,
        }
        with open(path, "w", encoding="utf-8") as handle:
            handle.write(json.dumps(payload, ensure_ascii=False, indent=2))

    def load(self, path: str) -> None:
        with open(path, "r", encoding="utf-8") as handle:
            payload = json.loads(handle.read())
        self._threads = {
            item["thread_id"]: self._deserialize_thread(item)
            for item in payload.get("threads", [])
        }
        self._validations = [
            self._deserialize_validation(item) for item in payload.get("validations", [])
        ]
        self._thread_index._threads = payload.get("thread_index", {})
        self._reputation = payload.get("reputation", {})

    @staticmethod
    def _serialize_thread(thread: Thread) -> Dict[str, object]:
        return {
            "thread_id": thread.thread_id,
            "atom_ids": thread.atom_ids,
            "title": thread.title,
            "status": thread.status.value,
            "tags": thread.tags,
            "metadata": thread.metadata,
        }

    @staticmethod
    def _deserialize_thread(payload: Dict[str, object]) -> Thread:
        return Thread(
            thread_id=str(payload.get("thread_id")),
            atom_ids=list(payload.get("atom_ids", [])),
            title=str(payload.get("title", "")),
            status=ThreadStatus(payload.get("status", ThreadStatus.OPEN.value)),
            tags=list(payload.get("tags", [])),
            metadata=payload.get("metadata", {}),
        )

    @staticmethod
    def _serialize_validation(record: ValidationRecord) -> Dict[str, object]:
        return {
            "record_id": record.record_id,
            "atom_id": record.atom_id,
            "user_id": record.user_id,
            "accepted": record.accepted,
            "reason": record.reason,
            "metadata": record.metadata,
        }

    @staticmethod
    def _deserialize_validation(payload: Dict[str, object]) -> ValidationRecord:
        return ValidationRecord(
            record_id=str(payload.get("record_id")),
            atom_id=str(payload.get("atom_id")),
            user_id=payload.get("user_id"),
            accepted=bool(payload.get("accepted")),
            reason=payload.get("reason"),
            metadata=payload.get("metadata", {}),
        )


@dataclass
class InMemoryMetadataStore(MetadataStore):
    _documents: Dict[str, Dict[str, object]] = field(default_factory=dict)
    _atoms: Dict[str, Dict[str, object]] = field(default_factory=dict)
    _authors: Dict[str, Dict[str, object]] = field(default_factory=dict)

    def put_document(self, doc_id: str, payload: Dict[str, object]) -> None:
        self._documents[doc_id] = payload

    def get_document(self, doc_id: str) -> Optional[Dict[str, object]]:
        return self._documents.get(doc_id)

    def list_documents(self) -> List[str]:
        return list(self._documents.keys())

    def put_atom(self, atom_id: str, payload: Dict[str, object]) -> None:
        self._atoms[atom_id] = payload

    def get_atom(self, atom_id: str) -> Optional[Dict[str, object]]:
        return self._atoms.get(atom_id)

    def list_atoms(self) -> List[str]:
        return list(self._atoms.keys())

    def put_author(self, author_id: str, payload: Dict[str, object]) -> None:
        self._authors[author_id] = payload

    def get_author(self, author_id: str) -> Optional[Dict[str, object]]:
        return self._authors.get(author_id)

    def list_authors(self) -> List[str]:
        return list(self._authors.keys())

    def save(self, path: str) -> None:
        payload = {
            "documents": self._documents,
            "atoms": self._atoms,
            "authors": self._authors,
        }
        with open(path, "w", encoding="utf-8") as handle:
            handle.write(json.dumps(payload, ensure_ascii=False, indent=2))

    def load(self, path: str) -> None:
        with open(path, "r", encoding="utf-8") as handle:
            payload = json.loads(handle.read())
        self._documents = payload.get("documents", {})
        self._atoms = payload.get("atoms", {})
        self._authors = payload.get("authors", {})

    @staticmethod
    def _serialize_thread(thread: Thread) -> Dict[str, object]:
        return {
            "thread_id": thread.thread_id,
            "atom_ids": thread.atom_ids,
            "title": thread.title,
            "status": thread.status.value,
            "tags": thread.tags,
            "metadata": thread.metadata,
        }

    @staticmethod
    def _deserialize_thread(payload: Dict[str, object]) -> Thread:
        return Thread(
            thread_id=str(payload.get("thread_id")),
            atom_ids=list(payload.get("atom_ids", [])),
            title=str(payload.get("title", "")),
            status=ThreadStatus(payload.get("status", ThreadStatus.OPEN.value)),
            tags=list(payload.get("tags", [])),
            metadata=payload.get("metadata", {}),
        )

    @staticmethod
    def _serialize_validation(record: ValidationRecord) -> Dict[str, object]:
        return {
            "record_id": record.record_id,
            "atom_id": record.atom_id,
            "user_id": record.user_id,
            "accepted": record.accepted,
            "reason": record.reason,
            "metadata": record.metadata,
        }

    @staticmethod
    def _deserialize_validation(payload: Dict[str, object]) -> ValidationRecord:
        return ValidationRecord(
            record_id=str(payload.get("record_id")),
            atom_id=str(payload.get("atom_id")),
            user_id=payload.get("user_id"),
            accepted=bool(payload.get("accepted")),
            reason=payload.get("reason"),
            metadata=payload.get("metadata", {}),
        )


def build_simple_pipeline(
    kb: Optional[KnowledgeBase] = None,
    policy_overrides: Optional[Dict[str, float]] = None,
    tenant_policy_overrides: Optional[Dict[str, Dict[str, float]]] = None,
    tenant_behavior_overrides: Optional[Dict[str, Dict[str, object]]] = None,
) -> DefaultPipeline:
    kb = kb or SimpleKnowledgeBase()
    tenant_registry = None
    if tenant_policy_overrides:
        tenant_registry = TenantPolicyRegistry(
            default_policy=SimpleResponsePolicy(policy_overrides),
            tenant_policies={
                tenant: SimpleResponsePolicy(overrides)
                for tenant, overrides in tenant_policy_overrides.items()
            },
        )
    return DefaultPipeline(
        query_engine=SimpleQueryEngine(
            cache=SimplePlanCache(),
            refiner=SimpleFeedbackRefiner(),
            embedder=SimpleHashEmbedder(),
        ),
        retrieval_engine=SimpleRetrieval(kb=kb),
        analysis_engine=SimpleAnalysis(
            policy=SimpleResponsePolicy(policy_overrides),
            tenant_policies=tenant_registry,
        ),
        brain=SimpleBrain(tenant_behavior_overrides=tenant_behavior_overrides),
        community=SimpleCommunity(),
    )


def build_indexed_pipeline(
    kb: Optional[IndexedKnowledgeBase] = None,
    policy_overrides: Optional[Dict[str, float]] = None,
    tenant_policy_overrides: Optional[Dict[str, Dict[str, float]]] = None,
    tenant_behavior_overrides: Optional[Dict[str, Dict[str, object]]] = None,
    thread_index: Optional[ThreadIndex] = None,
    trust_graph: Optional[TrustGraph] = None,
    community_store: Optional[CommunityStore] = None,
    metadata_store: Optional[MetadataStore] = None,
) -> DefaultPipeline:
    kb = kb or IndexedKnowledgeBase()
    cache = SimplePlanCache()
    invalidator = PlanInvalidator(cache=cache)
    if community_store and isinstance(kb, IndexedKnowledgeBase):
        kb.community_store = community_store
    if metadata_store and isinstance(kb, IndexedKnowledgeBase):
        kb.metadata_store = metadata_store
    if isinstance(kb, IndexedKnowledgeBase):
        kb.plan_invalidator = invalidator
    refiner = SimpleFeedbackRefiner(kb=kb, trust_graph=trust_graph)
    embedder = SimpleHashEmbedder()
    tenant_registry = None
    if tenant_policy_overrides:
        tenant_registry = TenantPolicyRegistry(
            default_policy=SimpleResponsePolicy(policy_overrides),
            tenant_policies={
                tenant: SimpleResponsePolicy(overrides)
                for tenant, overrides in tenant_policy_overrides.items()
            },
        )
    if isinstance(kb.ingestion, AdvancedIngestionPipeline) and isinstance(
        kb.ingestion.distiller, HeuristicDistiller
    ):
        kb.ingestion.distiller.embedder = embedder
    return DefaultPipeline(
        query_engine=SimpleQueryEngine(cache=cache, refiner=refiner, embedder=embedder),
        retrieval_engine=PlanDrivenRetrieval(kb=kb),
        analysis_engine=SimpleAnalysis(
            policy=SimpleResponsePolicy(policy_overrides),
            tenant_policies=tenant_registry,
        ),
        brain=SimpleBrain(tenant_behavior_overrides=tenant_behavior_overrides),
        community=SimpleCommunity(
            thread_index=thread_index,
            trust_graph=trust_graph,
            store=community_store,
            plan_invalidator=invalidator,
        ),
    )
