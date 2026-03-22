"""
Deterministic reader-side feed personalization and daily platform trending.

- No randomness: same inputs → same ordering.
- Affinity from: profile narrative/goals/bio, explicit category slugs, liked/saved KB tags & domains.
- Daily trending: recomputed when UTC date changes; uses trust, engagement, deduped likes/saves counts.
"""

from __future__ import annotations

import math
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any, Dict, List, Mapping, Optional, Sequence, Set, Tuple

from expertease.category_normalize import slugify_category


def _tokenize_text(text: str) -> List[str]:
    return [part for part in "".join(ch.lower() if ch.isalnum() else " " for ch in text).split() if part]


def utc_today_str() -> str:
    return datetime.now(timezone.utc).date().isoformat()


def _kb_is_public_dict(kb: Mapping[str, Any]) -> bool:
    explicit = kb.get("is_public")
    if explicit is not None:
        return bool(explicit)
    return str(kb.get("status", "")).lower() in {"active", "indexing"}


def aggregate_kb_like_counts(user_likes: Mapping[str, Sequence[Mapping[str, Any]]]) -> Dict[str, int]:
    counts: Dict[str, int] = defaultdict(int)
    for rows in user_likes.values():
        for item in rows:
            kid = str(item.get("kb_id", "")).strip()
            if kid:
                counts[kid] += 1
    return dict(counts)


def aggregate_kb_save_counts(user_saved: Mapping[str, Sequence[Mapping[str, Any]]]) -> Dict[str, int]:
    counts: Dict[str, int] = defaultdict(int)
    for rows in user_saved.values():
        for item in rows:
            kid = str(item.get("kb_id", "")).strip()
            if kid:
                counts[kid] += 1
    return dict(counts)


def compute_platform_trend_snapshot(
    kb_records: Mapping[str, Mapping[str, Any]],
    *,
    like_counts: Mapping[str, int],
    save_counts: Mapping[str, int],
) -> Dict[str, Any]:
    """
    One row per public KB. ``trending_kb_ids`` = top slice by score (deterministic tie-break: trust, kb_id).
    """
    day = utc_today_str()
    scored: List[Tuple[str, float, float, str]] = []
    for kb_id, kb in kb_records.items():
        kid = str(kb.get("kb_id", kb_id)).strip()
        if not kid or not _kb_is_public_dict(kb):
            continue
        trust = float(kb.get("trust_score", 50) or 50)
        q = min(500, int(kb.get("query_count", 0) or 0))
        uv = min(5000, int(kb.get("unique_view_count", 0) or 0))
        lc = int(kb.get("like_count", 0) or 0) + int(like_counts.get(kid, 0))
        sc = int(save_counts.get(kid, 0))
        score = (
            trust * 1.25
            + min(120.0, float(q)) * 0.11
            + min(800.0, float(uv)) * 0.018
            + float(lc) * 1.35
            + float(sc) * 2.1
        )
        scored.append((kid, score, trust, kid))
    scored.sort(key=lambda t: (-t[1], -t[2], t[3]))
    n = len(scored)
    if n == 0:
        return {"day": day, "ordered": [], "trending_ids": [], "scores": {}, "ranks": {}}
    top_n = max(5, min(40, math.ceil(n * 0.15)))
    ordered = [t[0] for t in scored]
    trending_list = list(ordered[:top_n])
    scores_map = {t[0]: round(t[1], 4) for t in scored}
    ranks = {kbid: idx for idx, kbid in enumerate(ordered)}
    return {"day": day, "ordered": ordered, "trending_ids": trending_list, "scores": scores_map, "ranks": ranks}


def ensure_trend_snapshot(
    snapshot: Optional[Dict[str, Any]],
    kb_records: Mapping[str, Mapping[str, Any]],
    user_likes: Mapping[str, Sequence[Mapping[str, Any]]],
    user_saved: Mapping[str, Sequence[Mapping[str, Any]]],
) -> Dict[str, Any]:
    today = utc_today_str()
    if snapshot and str(snapshot.get("day", "")) == today and snapshot.get("ordered"):
        return snapshot
    lc = aggregate_kb_like_counts(user_likes)
    sc = aggregate_kb_save_counts(user_saved)
    return compute_platform_trend_snapshot(kb_records, like_counts=lc, save_counts=sc)


def kb_slugs_from_record(kb: Mapping[str, Any]) -> Set[str]:
    out: Set[str] = set()
    dom = str(kb.get("domain", "") or "").strip()
    if dom:
        out.add(slugify_category(dom))
    for t in kb.get("tags") or []:
        s = slugify_category(str(t))
        if s and s != "general":
            out.add(s)
    return out


def compute_reader_category_affinity(
    *,
    user: Mapping[str, Any],
    category_registry: Mapping[str, str],
    liked_kb_ids: Sequence[str],
    saved_kb_ids: Sequence[str],
    kb_records: Mapping[str, Mapping[str, Any]],
) -> Dict[str, float]:
    """Non-negative slug → weight; deterministic."""
    weights: Dict[str, float] = defaultdict(float)
    reg_slugs = set(category_registry.keys())

    narrative = " ".join(
        [
            str(user.get("bio", "") or ""),
            str(user.get("reader_interests_narrative", "") or ""),
            str(user.get("reader_platform_goals", "") or ""),
        ]
    )
    for tok in _tokenize_text(narrative):
        if len(tok) < 3:
            continue
        slug = slugify_category(tok)
        if slug in reg_slugs:
            weights[slug] += 0.22

    for slug in user.get("reader_preferred_category_slugs") or []:
        s = slugify_category(str(slug))
        if s and s != "general":
            weights[s] += 0.55

    def boost_from_kb(kid: str, w: float) -> None:
        kb = kb_records.get(kid)
        if not kb:
            return
        for s in kb_slugs_from_record(kb):
            weights[s] += w

    seen_like: Set[str] = set()
    for kid in liked_kb_ids:
        if kid in seen_like:
            continue
        seen_like.add(kid)
        boost_from_kb(kid, 0.42)

    seen_save: Set[str] = set()
    for kid in saved_kb_ids:
        if kid in seen_save:
            continue
        seen_save.add(kid)
        boost_from_kb(kid, 0.62)

    if not weights:
        return {}
    m = max(weights.values())
    if m <= 0:
        return {}
    return {k: round(v / m, 6) for k, v in weights.items()}


def kb_affinity_match(kb: Mapping[str, Any], affinity: Mapping[str, float]) -> float:
    if not affinity:
        return 0.0
    slugs = kb_slugs_from_record(kb)
    if not slugs:
        return 0.0
    return round(sum(float(affinity.get(s, 0.0)) for s in slugs) / max(1, len(slugs)), 6)


def trend_rank_and_boost(
    kb_id: str, snapshot: Mapping[str, Any]
) -> Tuple[int, float]:
    ranks = snapshot.get("ranks") or {}
    n = len(snapshot.get("ordered") or [])
    if not n:
        return (10**9, 0.0)
    r = int(ranks.get(kb_id, n))
    boost = max(0.0, (n - r) / max(1, n - 1))
    return (r, round(boost, 6))


def personalization_score_all_feed(
    *,
    trust_score: float,
    affinity_match: float,
    trend_boost: float,
    subscribed_boost: float,
    self_penalty: float,
    discoverability: float,
) -> float:
    """Higher = better for default (All) home ordering."""
    t = min(100.0, max(0.0, trust_score)) / 100.0
    return round(
        affinity_match * 2.65
        + t * 1.85
        + trend_boost * 1.15
        + subscribed_boost * 0.95
        + self_penalty
        + discoverability * 0.22,
        6,
    )


def personalization_score_category_feed(
    *,
    trust_score: float,
    affinity_match: float,
    trend_boost: float,
    discoverability: float,
) -> float:
    """Category-selected feed: trust-first blend with affinity tie-break."""
    t = min(100.0, max(0.0, trust_score)) / 100.0
    return round(t * 3.05 + affinity_match * 1.45 + trend_boost * 0.95 + discoverability * 0.18, 6)


def sort_key_all(score: float, trust: float, affinity: float, kb_id: str) -> Tuple[float, float, float, str]:
    return (-score, -trust, -affinity, kb_id)


def merge_reader_rag_options(
    body_options: Mapping[str, Any],
    user: Optional[Mapping[str, Any]],
) -> Dict[str, Any]:
    """Defaults from persisted reader RAG prefs; explicit body wins."""
    out = dict(body_options or {})
    prefs = (user or {}).get("reader_rag_preferences") or {}
    if not isinstance(prefs, dict):
        prefs = {}
    for key in ("tone", "step_by_step", "opposing_views", "assistant_mode"):
        if key not in out or out[key] is None:
            if key in prefs:
                out[key] = prefs[key]
    return out
