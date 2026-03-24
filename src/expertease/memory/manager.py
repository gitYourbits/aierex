from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
from uuid import uuid4

from expertease.adapters.postgres_core_store import (
    ChatMemoryRecord,
    PostgresCoreStore,
    UserIntraMemoryRecord,
)
from expertease.memory.models import IntraMemoryState, InterMemoryState, MemoryBudget, TurnPair
from expertease.memory.summarizer import estimate_tokens, extract_latest_followup, summarize_chunk


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class MemoryManager:
    def __init__(self, *, core_store: Optional[PostgresCoreStore], budget: Optional[MemoryBudget] = None) -> None:
        self._core_store = core_store
        self._budget = budget or MemoryBudget()

    def load_inter_memory(self, *, chat_id: str) -> InterMemoryState:
        if not self._core_store:
            return InterMemoryState(chunk_text="", last_followup_text="", token_estimate=0, version=None)
        rec: Optional[ChatMemoryRecord] = self._core_store.get_chat_memory(chat_id=chat_id)
        if not rec:
            return InterMemoryState(chunk_text="", last_followup_text="", token_estimate=0, version=None)
        return InterMemoryState(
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
    ) -> InterMemoryState:
        current = self.load_inter_memory(chat_id=chat_id)
        block = (
            f"\n\n[turn]\n"
            f"user: {turn.user_query.strip()}\n"
            f"assistant: {turn.assistant_answer.strip()}\n"
        )
        combined = (current.chunk_text + block).strip() if current.chunk_text else block.strip()
        latest_followup = (turn.followup_hint or extract_latest_followup(turn.assistant_answer)).strip()
        if not latest_followup:
            latest_followup = current.last_followup_text
        if len(combined) > self._budget.inter_chat_max_chars:
            combined = summarize_chunk(combined, max_chars=self._budget.inter_chat_max_chars)
            event_type = "inter_memory.summarize_replace"
        else:
            event_type = "inter_memory.append"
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
                payload={"token_estimate": tokens, "has_followup": bool(latest_followup)},
            )
        return InterMemoryState(
            chunk_text=combined,
            last_followup_text=latest_followup,
            token_estimate=tokens,
            version=(current.version + 1) if current.version else 1,
        )

    def load_intra_memory(self, *, user_id: str) -> IntraMemoryState:
        if not self._core_store:
            return IntraMemoryState(chunk_text="", source_chat_count=0, stale_after=None, version=None)
        rec: Optional[UserIntraMemoryRecord] = self._core_store.get_user_intra_memory(user_id=user_id)
        if not rec:
            return IntraMemoryState(chunk_text="", source_chat_count=0, stale_after=None, version=None)
        return IntraMemoryState(
            chunk_text=rec.intra_chunk_text,
            source_chat_count=rec.source_chat_count,
            stale_after=rec.stale_after,
            version=rec.version,
        )

    def rebuild_intra_memory(
        self,
        *,
        tenant_id: str,
        user_id: str,
        chat_summaries: List[Dict[str, Any]],
        reason: str,
    ) -> IntraMemoryState:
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
        if len(text) > self._budget.intra_chat_max_chars:
            text = summarize_chunk(text, max_chars=self._budget.intra_chat_max_chars)
        stale_after = (datetime.now(timezone.utc) + timedelta(minutes=15)).isoformat()
        current = self.load_intra_memory(user_id=user_id)
        if self._core_store:
            self._core_store.upsert_user_intra_memory(
                user_id=user_id,
                tenant_id=tenant_id,
                intra_chunk_text=text,
                source_chat_count=len(chat_summaries),
                stale_after=stale_after,
                expected_version=current.version,
            )
            self._core_store.append_memory_event(
                event_id=f"me-{uuid4().hex[:12]}",
                tenant_id=tenant_id,
                user_id=user_id,
                chat_id=None,
                event_type="intra_memory.refresh",
                payload={"reason": reason, "chat_count": len(chat_summaries)},
            )
        return IntraMemoryState(
            chunk_text=text,
            source_chat_count=len(chat_summaries),
            stale_after=stale_after,
            version=(current.version + 1) if current.version else 1,
        )
