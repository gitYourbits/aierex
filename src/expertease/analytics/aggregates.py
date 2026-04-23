from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Iterable, List, Tuple


def parse_iso_utc(text: str) -> datetime:
    raw = str(text or "").strip()
    if not raw:
        return datetime.now(timezone.utc)
    if raw.endswith("Z"):
        raw = raw[:-1] + "+00:00"
    dt = datetime.fromisoformat(raw)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def clip_window(days: int) -> int:
    return max(1, min(int(days or 30), 365))


def range_bounds(days: int) -> Tuple[datetime, datetime]:
    end_dt = datetime.now(timezone.utc)
    start_dt = end_dt - timedelta(days=clip_window(days))
    return start_dt, end_dt


def iso_day(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%d")


def daily_count_series(events: Iterable[Dict[str, Any]]) -> List[Dict[str, Any]]:
    counts: Dict[str, int] = defaultdict(int)
    for event in events:
        counts[iso_day(parse_iso_utc(str(event.get("created_at") or "")))] += 1
    return [{"date": k, "value": counts[k]} for k in sorted(counts.keys())]
