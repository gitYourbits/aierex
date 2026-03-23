from expertease.core.query_router import DeterministicQueryRouter


def test_route_list_docs() -> None:
    router = DeterministicQueryRouter()
    routed = router.route(
        query_text="list all docs and descriptions in this kb",
        docs=[
            {"doc_id": "d1", "title": "Doc One", "metadata": {"description": "Alpha", "summary": "S1"}},
            {"doc_id": "d2", "title": "Doc Two", "metadata": {"description": "Beta", "summary": "S2"}},
        ],
        explicit_doc_ids=None,
    )
    assert routed.route == "docs_metadata_listing"
    assert len(routed.payload.get("documents", [])) == 2


def test_route_default_rag_selects_docs() -> None:
    router = DeterministicQueryRouter()
    routed = router.route(
        query_text="what does the alpha rollout architecture say",
        docs=[
            {"doc_id": "d1", "title": "Alpha Architecture", "metadata": {"description": "alpha rollout"}},
            {"doc_id": "d2", "title": "Finance", "metadata": {"description": "quarterly numbers"}},
        ],
        explicit_doc_ids=None,
    )
    assert routed.route == "default_rag"
    assert "selected_doc_ids" in routed.payload
