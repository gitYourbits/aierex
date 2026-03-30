from __future__ import annotations

from dataclasses import dataclass
from typing import Optional


@dataclass(frozen=True)
class MemoryBudget:
    per_chat_memory_max_chars: int = 18000
    cross_chat_memory_max_chars: int = 24000
    platform_assistant_max_chars: int = 18000


@dataclass(frozen=True)
class TurnPair:
    user_query: str
    assistant_answer: str
    followup_hint: str = ""


@dataclass(frozen=True)
class PerChatMemoryState:
    chunk_text: str
    last_followup_text: str
    token_estimate: int
    version: Optional[int] = None


@dataclass(frozen=True)
class CrossChatMemoryState:
    chunk_text: str
    source_chat_count: int
    stale_after: Optional[str]
    version: Optional[int] = None


@dataclass(frozen=True)
class PlatformAssistantMemoryState:
    """Rolling transcript for the authenticated platform assistant only (per tenant + user)."""

    chunk_text: str
    token_estimate: int
    version: Optional[int] = None
