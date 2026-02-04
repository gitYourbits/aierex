from __future__ import annotations

from dataclasses import dataclass
import json
from pathlib import Path
from typing import Dict, Optional

from expertease.impl.simple import (
    InMemoryAtomStore,
    InMemoryCategoryIndex,
    InMemoryCommunityStore,
    InMemoryGraphIndex,
    InMemoryMetadataStore,
    InMemoryTemporalIndex,
    InMemoryThreadIndex,
    InMemoryTrustGraph,
    InMemoryVectorIndex,
)


@dataclass
class StorageManager:
    base_path: Path
    atom_store: Optional[InMemoryAtomStore] = None
    vector_index: Optional[InMemoryVectorIndex] = None
    graph_index: Optional[InMemoryGraphIndex] = None
    category_index: Optional[InMemoryCategoryIndex] = None
    temporal_index: Optional[InMemoryTemporalIndex] = None
    trust_scores: Optional[Dict[str, float]] = None
    thread_index: Optional[InMemoryThreadIndex] = None
    trust_graph: Optional[InMemoryTrustGraph] = None
    community_store: Optional[InMemoryCommunityStore] = None
    metadata_store: Optional[InMemoryMetadataStore] = None

    def save_all(self) -> None:
        self.base_path.mkdir(parents=True, exist_ok=True)
        if self.atom_store:
            self.atom_store.save(str(self.base_path / "atoms.json"))
        if self.vector_index:
            self.vector_index.save(str(self.base_path / "vectors.json"))
        if self.graph_index:
            self.graph_index.save(str(self.base_path / "graph.json"))
        if self.category_index:
            self.category_index.save(str(self.base_path / "categories.json"))
        if self.temporal_index:
            self.temporal_index.save(str(self.base_path / "temporal.json"))
        if self.trust_scores is not None:
            self._save_json(self.base_path / "trust.json", self.trust_scores)
        if self.thread_index:
            self.thread_index.save(str(self.base_path / "threads.json"))
        if self.trust_graph:
            self.trust_graph.save(str(self.base_path / "trust_graph.json"))
        if self.community_store:
            self.community_store.save(str(self.base_path / "community.json"))
        if self.metadata_store:
            self.metadata_store.save(str(self.base_path / "metadata.json"))

    def load_all(self) -> None:
        if self.atom_store:
            self._load_if_exists(self.atom_store, "atoms.json")
        if self.vector_index:
            self._load_if_exists(self.vector_index, "vectors.json")
        if self.graph_index:
            self._load_if_exists(self.graph_index, "graph.json")
        if self.category_index:
            self._load_if_exists(self.category_index, "categories.json")
        if self.temporal_index:
            self._load_if_exists(self.temporal_index, "temporal.json")
        if self.trust_scores is not None:
            self._load_json_into(self.base_path / "trust.json", self.trust_scores)
        if self.thread_index:
            self._load_if_exists(self.thread_index, "threads.json")
        if self.trust_graph:
            self._load_if_exists(self.trust_graph, "trust_graph.json")
        if self.community_store:
            self._load_if_exists(self.community_store, "community.json")
        if self.metadata_store:
            self._load_if_exists(self.metadata_store, "metadata.json")

    def _load_if_exists(self, store: object, filename: str) -> None:
        target = self.base_path / filename
        if target.exists():
            store.load(str(target))

    def _save_json(self, path: Path, payload: Dict[str, float]) -> None:
        path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

    def _load_json_into(self, path: Path, target: Dict[str, float]) -> None:
        if path.exists():
            payload = json.loads(path.read_text(encoding="utf-8"))
            target.clear()
            target.update({str(key): float(value) for key, value in payload.items()})
