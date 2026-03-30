from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
from uuid import uuid4

from expertease.adapters.postgres_core_store import (
    ChatMemoryRecord,
    PostgresCoreStore,
    UserCrossChatMemoryRecord,
)
from expertease.memory.models import (
    CrossChatMemoryState,
    MemoryBudget,
    PerChatMemoryState,
    PlatformAssistantMemoryState,
    TurnPair,
)
from expertease.memory.summarizer import estimate_tokens, summarize_chunk


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class MemoryManager:
    def __init__(self, *, core_store: Optional[PostgresCoreStore], budget: Optional[MemoryBudget] = None) -> None:
        self._core_store = core_store
        self._budget = budget or MemoryBudget()

    def load_per_chat_memory(self, *, chat_id: str) -> PerChatMemoryState:
        if not self._core_store:
            return PerChatMemoryState(chunk_text="", last_followup_text="", token_estimate=0, version=None)
        rec: Optional[ChatMemoryRecord] = self._core_store.get_chat_memory(chat_id=chat_id)
        if not rec:
            return PerChatMemoryState(chunk_text="", last_followup_text="", token_estimate=0, version=None)
        return PerChatMemoryState(
            chunk_text=rec.memory_chunk_text,
            last_followup_text=rec.last_followup_text,
            token_estimate=rec.token_estimate,
            version=rec.version,
        )

    def append_successful_turn(
        self,
        *,
        chat_id: str,
        tenant_id: str,
        user_id: str,
        turn: TurnPair,
    ) -> PerChatMemoryState:
        current = self.load_per_chat_memory(chat_id=chat_id)
        block = (
            f"\n\n[turn]\n"
            f"user: {turn.user_query.strip()}\n"
            f"assistant: {turn.assistant_answer.strip()}\n"
        )
        combined = (current.chunk_text + block).strip() if current.chunk_text else block.strip()
        # Follow-up continuity is handled statelessly by query refinement + last-turn context at inference.
        latest_followup = ""
        if len(combined) > self._budget.per_chat_memory_max_chars:
            combined = summarize_chunk(combined, max_chars=self._budget.per_chat_memory_max_chars)
            event_type = "per_chat_memory.summarize_replace"
        else:
            event_type = "per_chat_memory.append"
        tokens = estimate_tokens(combined)
        if self._core_store:
            self._core_store.upsert_chat_memory(
                chat_id=chat_id,
                tenant_id=tenant_id,
                user_id=user_id,
                memory_chunk_text=combined,
                last_followup_text=latest_followup,
                token_estimate=tokens,
                expected_version=current.version,
            )
            self._core_store.append_memory_event(
                event_id=f"me-{uuid4().hex[:12]}",
                tenant_id=tenant_id,
                user_id=user_id,
                chat_id=chat_id,
                event_type=event_type,
                payload={"token_estimate": tokens},
            )
        return PerChatMemoryState(
            chunk_text=combined,
            last_followup_text=latest_followup,
            token_estimate=tokens,
            version=(current.version + 1) if current.version else 1,
        )

    def load_cross_chat_memory(self, *, user_id: str) -> CrossChatMemoryState:
        if not self._core_store:
            return CrossChatMemoryState(chunk_text="", source_chat_count=0, stale_after=None, version=None)
        rec: Optional[UserCrossChatMemoryRecord] = self._core_store.get_user_cross_chat_memory(user_id=user_id)
        if not rec:
            return CrossChatMemoryState(chunk_text="", source_chat_count=0, stale_after=None, version=None)
        return CrossChatMemoryState(
            chunk_text=rec.chunk_text,
            source_chat_count=rec.source_chat_count,
            stale_after=rec.stale_after,
            version=rec.version,
        )

    def rebuild_cross_chat_memory(
        self,
        *,
        tenant_id: str,
        user_id: str,
        chat_summaries: List[Dict[str, Any]],
        reason: str,
    ) -> CrossChatMemoryState:
        lines: List[str] = ["Cross-chat memory snapshot:"]
        for item in chat_summaries:
            lines.append(
                "- "
                + f"{str(item.get('chat_id', ''))}: "
                + f"title={str(item.get('title', ''))}; "
                + f"kb={str(item.get('kb_id', ''))}; "
                + f"summary={str(item.get('summary', ''))[:800]}"
            )
        text = "\n".join(lines).strip()
        if len(text) > self._budget.cross_chat_memory_max_chars:
            text = summarize_chunk(text, max_chars=self._budget.cross_chat_memory_max_chars)
        stale_after = (datetime.now(timezone.utc) + timedelta(minutes=15)).isoformat()
        current = self.load_cross_chat_memory(user_id=user_id)
        if self._core_store:
            self._core_store.upsert_user_cross_chat_memory(
                user_id=user_id,
                tenant_id=tenant_id,
                chunk_text=text,
                source_chat_count=len(chat_summaries),
                stale_after=stale_after,
                expected_version=current.version,
            )
            self._core_store.append_memory_event(
                event_id=f"me-{uuid4().hex[:12]}",
                tenant_id=tenant_id,
                user_id=user_id,
                chat_id=None,
                event_type="cross_chat_memory.refresh",
                payload={"reason": reason, "chat_count": len(chat_summaries)},
            )
        return CrossChatMemoryState(
            chunk_text=text,
            source_chat_count=len(chat_summaries),
            stale_after=stale_after,
            version=(current.version + 1) if current.version else 1,
        )

    def load_platform_assistant_memory(self, *, tenant_id: str, user_id: str) -> PlatformAssistantMemoryState:
        if not self._core_store:
            return PlatformAssistantMemoryState(chunk_text="", token_estimate=0, version=None)
        rec = self._core_store.get_platform_assistant_memory(tenant_id=tenant_id, user_id=user_id)
        if not rec:
            return PlatformAssistantMemoryState(chunk_text="", token_estimate=0, version=None)
        return PlatformAssistantMemoryState(
            chunk_text=rec.memory_chunk_text,
            token_estimate=rec.token_estimate,
            version=rec.version,
        )

    def append_platform_assistant_turn(
        self,
        *,
        tenant_id: str,
        user_id: str,
        turn: TurnPair,
    ) -> PlatformAssistantMemoryState:
        """
        Rolling memory for the authenticated platform assistant only.
        Keyed by (tenant_id, user_id). Independent of KB chat ``core_chat_memory`` and cross-chat memory.
        """
        current = self.load_platform_assistant_memory(tenant_id=tenant_id, user_id=user_id)
        block = (
            f"\n\n[turn]\n"
            f"user: {turn.user_query.strip()}\n"
            f"assistant: {turn.assistant_answer.strip()}\n"
        )
        combined = (current.chunk_text + block).strip() if current.chunk_text else block.strip()
        if len(combined) > self._budget.platform_assistant_max_chars:
            combined = summarize_chunk(combined, max_chars=self._budget.platform_assistant_max_chars)
            event_type = "platform_assistant_memory.summarize_replace"
        else:
            event_type = "platform_assistant_memory.append"
        tokens = estimate_tokens(combined)
        if self._core_store:
            self._core_store.upsert_platform_assistant_memory(
                tenant_id=tenant_id,
                user_id=user_id,
                memory_chunk_text=combined,
                token_estimate=tokens,
                expected_version=current.version,
            )
            self._core_store.append_memory_event(
                event_id=f"me-{uuid4().hex[:12]}",
                tenant_id=tenant_id,
                user_id=user_id,
                chat_id=None,
                event_type=event_type,
                payload={"token_estimate": tokens},
            )
        return PlatformAssistantMemoryState(
            chunk_text=combined,
            token_estimate=tokens,
            version=(current.version + 1) if current.version else 1,
        )
