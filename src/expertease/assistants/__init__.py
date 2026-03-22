"""
Modular LLM-backed assistants (separate from core KB RAG).

- **personal** — authenticated platform assistant (``/api/assistant/reader/ask``).
- **discussion_xpert** — in-thread helper (``@xpert``).
"""

from expertease.assistants.personal import run_personal_assistant_turn
from expertease.assistants.discussion_xpert import (
    ASSISTANT_DISPLAY_NAME,
    ASSISTANT_USER_ID,
    discussion_triggered,
    reply_discussion_xpert,
)

__all__ = [
    "run_personal_assistant_turn",
    "ASSISTANT_USER_ID",
    "ASSISTANT_DISPLAY_NAME",
    "discussion_triggered",
    "reply_discussion_xpert",
]
