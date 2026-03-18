"""
Public (unauth) landing assistant: separate workflow from core RAG and other assistants.
Uses its own context (platform info, trending summary, how-to guides) and an env-configured
LLM to answer visitor questions in a friendly tone; suggests the contact section when out of scope.
"""

from expertease.public_guide.content import get_public_guide_context
from expertease.public_guide.llm import public_guide_answer

__all__ = ["get_public_guide_context", "public_guide_answer"]
