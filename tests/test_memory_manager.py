from expertease.memory.manager import MemoryManager
from expertease.memory.models import TurnPair


def test_platform_assistant_memory_no_store_is_stable() -> None:
    mgr = MemoryManager(core_store=None)
    st = mgr.load_platform_assistant_memory(tenant_id="t-1", user_id="u-1")
    assert st.chunk_text == ""
    out = mgr.append_platform_assistant_turn(
        tenant_id="t-1",
        user_id="u-1",
        turn=TurnPair(user_query="hi", assistant_answer="hello there"),
    )
    assert "user: hi" in out.chunk_text
    assert "assistant: hello there" in out.chunk_text


def test_memory_manager_append_without_store_is_stable() -> None:
    mgr = MemoryManager(core_store=None)
    out = mgr.append_successful_turn(
        chat_id="chat-1",
        tenant_id="t-1",
        user_id="u-1",
        turn=TurnPair(user_query="hello", assistant_answer="Hi, next step is to ask follow-up?"),
    )
    assert "user: hello" in out.chunk_text
    assert out.last_followup_text == ""
