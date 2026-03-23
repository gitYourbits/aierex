from expertease.pageindex.engine import PageIndexEngine


def test_pageindex_select_prefers_matching_doc() -> None:
    engine = PageIndexEngine()
    docs = [
        {
            "doc_id": "d-alpha",
            "title": "Alpha Platform Architecture",
            "metadata": {"description": "alpha rollout and architecture details"},
            "pageindex": {"sections": [{"node_id": "1", "title": "Overview", "summary": "alpha architecture"}]},
        },
        {
            "doc_id": "d-beta",
            "title": "Finance Report",
            "metadata": {"description": "budget details"},
            "pageindex": {"sections": [{"node_id": "1", "title": "Summary", "summary": "finance report"}]},
        },
    ]
    sel = engine.select(query_text="alpha architecture", docs=docs)
    assert sel.selected_doc_ids
    assert sel.selected_doc_ids[0] == "d-alpha"
