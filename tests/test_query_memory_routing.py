from expertease.core.query_router import DeterministicQueryRouter


def test_router_memory_only_rethink_branch() -> None:
    router = DeterministicQueryRouter()
    routed = router.route(
        query_text="rethink this answer",
        docs=[],
        explicit_doc_ids=None,
        recent_messages=[{"role": "user", "content": "you are wrong"}, {"role": "user", "content": "try again"}],
    )
    assert routed.route == "memory_only_rethink"
