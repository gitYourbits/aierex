"""
Modular content for the public guide assistant.
Maintained separately from core RAG; can later be backed by DB or vector store.
"""

from __future__ import annotations

from typing import Any, Dict, List


# --- Platform info (about, vision, what, why) ---
# In future: load from EXPERTEASE_PUBLIC_GUIDE_CONTENT_DIR or DB tables (public_guide_platform, public_guide_sections).

PLATFORM_ABOUT = (
    "aierex is an AI-era information browser: publishers share knowledge desks (documents and grounded AI Q&A); "
    "readers explore and subscribe; the in-product assistant is named Xpert. "
    "Answers can be traced to sources, publisher reputation, and community validation."
)

PLATFORM_VISION = (
    "We believe trusted knowledge should be findable, queryable, and verifiable—not buried in wikis or generic chatbots. "
    "aierex connects expert-authored desks with people who need them, through AI that stays within guardrails."
)

PLATFORM_WHAT_WHY = (
    "What: aierex offers knowledge desks organized by domain and publisher site; "
    "AI-powered Q&A over those desks; experience desks (threads) for community discussion; and trust/reputation signals. "
    "Why: So teams and individuals can get answers backed by real sources instead of opaque web scrapes."
)

# --- Reader workflow guide ---
READER_GUIDE = (
    "As a reader: Sign up or log in, then go to Home. "
    "You can browse desks and publishers from the landing page and Explore. "
    "Subscribe to publisher sites you care about; your feed will surface their published desks. "
    "Open any desk to ask questions—answers are grounded in that desk's documents. "
    "You can also join community discussions and see trending topics."
)

# --- Publisher workflow guide ---
AUTHOR_GUIDE = (
    "As a publisher: Sign up and opt in to publishing. "
    "From Publisher Studio you manage desks: create them, upload documents, and set domain/tags. "
    "Readers can discover your desks and run queries; you can track usage and reputation. "
    "Publishers can also participate in community threads and build trust over time."
)

# --- Out-of-scope / contact hint (used in LLM prompt) ---
CONTACT_HINT = (
    "If the visitor asks about something beyond the platform (billing, account-specific issues, custom integrations, "
    "or anything you're not sure about), politely say you're here to help with understanding and using aierex, "
    "and suggest they use the Contact section on this page so the team can help them directly."
)


def _trending_summary_from_landing(landing_data: Dict[str, Any]) -> str:
    """Build a short, high-level summary of what's trending from landing API shape."""
    parts: List[str] = []
    hot_kbs = landing_data.get("hot_kbs") or []
    hot_authors = landing_data.get("hot_authors") or []
    discussion_topics = landing_data.get("discussion_topics") or []

    if hot_kbs:
        names = [str(kb.get("name", "")).strip() for kb in hot_kbs[:5] if str(kb.get("name", "")).strip()]
        if names:
            parts.append("Trending desks right now: " + ", ".join(names) + ".")
    if hot_authors:
        names = [str(a.get("name", "")).strip() for a in hot_authors[:3] if str(a.get("name", "")).strip()]
        if names:
            parts.append("Notable publishers: " + ", ".join(names) + ".")
    if discussion_topics:
        topics = [str(t.get("topic", "")).strip() for t in discussion_topics[:5] if str(t.get("topic", "")).strip()]
        if topics:
            parts.append("Active discussion topics: " + ", ".join(topics) + ".")

    if not parts:
        return "No trending data available at the moment; invite publishers and readers to grow the platform."
    return " ".join(parts)


def get_public_guide_context(landing_data: Dict[str, Any]) -> str:
    """
    Build the full context string for the public guide LLM from modular content
    and current landing data. Kept separate from core RAG and other assistants.
    """
    trending = _trending_summary_from_landing(landing_data)
    return (
        "--- Platform info (about, vision, what/why) ---\n"
        f"{PLATFORM_ABOUT}\n\n{PLATFORM_VISION}\n\n{PLATFORM_WHAT_WHY}\n\n"
        "--- What's trending now (high-level summary) ---\n"
        f"{trending}\n\n"
        "--- How to use the platform ---\n"
        f"Reader workflow: {READER_GUIDE}\n\n"
        f"Publisher workflow: {AUTHOR_GUIDE}\n\n"
        "--- Note ---\n"
        f"{CONTACT_HINT}"
    )
