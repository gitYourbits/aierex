from __future__ import annotations


def build_memory_prompt_block(
    *,
    per_chat_recap: str = "",
    cross_chat_recap: str = "",
    include_cross_chat: bool = False,
) -> str:
    """
    Structured memory instructions for the core path.

    - ``per_chat_recap``: rolling summary of *this* chat (always available when loaded).
    - ``cross_chat_recap``: snapshot when the user explicitly references other chats.
    Follow-up hints are no longer persisted; vague follow-ups are handled by the query refinement step.
    """
    parts = [
        "### Memory contract",
        "- Use memory only when it helps answer the current message.",
        "- Do not invent facts beyond retrieval evidence and the memory below.",
        "- If something important is missing, say so in natural language and offer a next step.",
    ]
    parts.append("\n### This conversation (rolling memory)\n")
    parts.append(per_chat_recap[:18000] if per_chat_recap.strip() else "(empty)")
    if include_cross_chat and cross_chat_recap.strip():
        parts.append("\n### Other chats (cross-chat context)\n")
        parts.append(cross_chat_recap[:24000])
    return "\n".join(parts).strip()
