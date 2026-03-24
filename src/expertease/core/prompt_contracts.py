from __future__ import annotations

from typing import Optional


def build_memory_prompt_block(
    *,
    inter_recap: str,
    intra_recap: str = "",
    latest_followup: str = "",
    include_intra: bool = False,
) -> str:
    parts = [
        "### Memory contract",
        "- Use memory recap only when relevant to the current user query.",
        "- Do not invent facts beyond retrieval evidence and memory recap.",
        "- If uncertain, explicitly ask for clarification.",
    ]
    if latest_followup.strip():
        parts.append(f"- Priority continuity: last follow-up to honor -> {latest_followup.strip()[:500]}")
    parts.append("\n### Inter-chat recap\n")
    parts.append(inter_recap[:18000] if inter_recap else "(empty)")
    if include_intra:
        parts.append("\n### Intra-chat recap (cross-chat)\n")
        parts.append(intra_recap[:24000] if intra_recap else "(empty)")
    return "\n".join(parts).strip()
