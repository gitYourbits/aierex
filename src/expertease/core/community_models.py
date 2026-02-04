from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum
from typing import Dict, List, Optional


class ThreadStatus(str, Enum):
    OPEN = "open"
    LOCKED = "locked"
    CLOSED = "closed"
    CONTESTED = "contested"


@dataclass(frozen=True)
class Thread:
    thread_id: str
    atom_ids: List[str]
    title: str
    status: ThreadStatus = ThreadStatus.OPEN
    tags: List[str] = field(default_factory=list)
    metadata: Dict[str, object] = field(default_factory=dict)


@dataclass(frozen=True)
class ValidationRecord:
    record_id: str
    atom_id: str
    user_id: Optional[str]
    accepted: bool
    reason: Optional[str] = None
    metadata: Dict[str, object] = field(default_factory=dict)
