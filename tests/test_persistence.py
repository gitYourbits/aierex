import json
import os
import tempfile

from expertease.impl import (
    InMemoryAtomStore,
    InMemoryCategoryIndex,
    InMemoryGraphIndex,
    InMemoryTemporalIndex,
    InMemoryVectorIndex,
)
from expertease.core.models import KnowledgeAtom, KnowledgeEdge, Query


def test_atom_store_save_load_roundtrip() -> None:
    store = InMemoryAtomStore()
    store.put(
        [
            KnowledgeAtom(atom_id="a1", text="alpha", kind="claim", source="test"),
            KnowledgeAtom(atom_id="a2", text="beta", kind="definition", source="test"),
        ]
    )
    with tempfile.TemporaryDirectory() as tmpdir:
        path = os.path.join(tmpdir, "atoms.json")
        store.save(path)
        reloaded = InMemoryAtomStore()
        reloaded.load(path)
        assert reloaded.get("a1").text == "alpha"
        assert reloaded.get("a2").kind == "definition"


def test_graph_index_save_load_roundtrip() -> None:
    graph = InMemoryGraphIndex()
    graph.add_edges(
        [
            KnowledgeEdge(source_id="a1", target_id="a2", relation="related"),
            KnowledgeEdge(source_id="a2", target_id="a3", relation="contradicts"),
        ]
    )
    with tempfile.TemporaryDirectory() as tmpdir:
        path = os.path.join(tmpdir, "graph.json")
        graph.save(path)
        reloaded = InMemoryGraphIndex()
        reloaded.load(path)
        edges = reloaded.edges_for(["a1"])
        assert len(edges) == 1
        assert edges[0].target_id == "a2"


def test_indices_save_load_roundtrip() -> None:
    vector = InMemoryVectorIndex()
    vector.add([KnowledgeAtom(atom_id="a1", text="alpha", kind="claim", source="test")])
    category = InMemoryCategoryIndex()
    category.add("a1", ["claim"])
    temporal = InMemoryTemporalIndex()
    temporal.add("a1", 2024.0)

    with tempfile.TemporaryDirectory() as tmpdir:
        vector_path = os.path.join(tmpdir, "vectors.json")
        category_path = os.path.join(tmpdir, "categories.json")
        temporal_path = os.path.join(tmpdir, "temporal.json")
        vector.save(vector_path)
        category.save(category_path)
        temporal.save(temporal_path)

        vector_loaded = InMemoryVectorIndex()
        category_loaded = InMemoryCategoryIndex()
        temporal_loaded = InMemoryTemporalIndex()
        vector_loaded.load(vector_path)
        category_loaded.load(category_path)
        temporal_loaded.load(temporal_path)

        evidence = vector_loaded.search(Query(text="alpha"))
        assert evidence
        assert "a1" in category_loaded.filter(["claim"])
        assert "a1" in temporal_loaded.filter_range(2020.0, 2025.0)
