"""
Shared OCR provider factory for API upload and ingestion worker (deferred extraction).
"""

from __future__ import annotations

import os
from typing import Optional

from expertease.adapters.ocr import HttpOcrProvider, LocalPaddleOcrProvider, LocalTesseractOcrProvider, OcrProvider


def _env_true(name: str, default: bool = False) -> bool:
    val = os.getenv(name, "").strip().lower()
    if not val:
        return default
    return val in ("1", "true", "yes", "on")


def ocr_enabled() -> bool:
    return _env_true("EXPERTEASE_OCR_ENABLED", default=True)


def build_ocr_provider() -> Optional[OcrProvider]:
    if not ocr_enabled():
        return None
    provider = os.getenv("EXPERTEASE_OCR_PROVIDER", "local_ocr").strip().lower()
    if provider == "none":
        return None
    if provider in {"http", "api"}:
        endpoint = os.getenv("EXPERTEASE_OCR_ENDPOINT", "").strip()
        if not endpoint:
            return None
        return HttpOcrProvider(endpoint=endpoint, api_key=os.getenv("EXPERTEASE_OCR_API_KEY"))
    if provider == "paddle":
        return LocalPaddleOcrProvider(language=os.getenv("EXPERTEASE_OCR_LANG", "en"))
    return LocalTesseractOcrProvider(language=os.getenv("EXPERTEASE_OCR_LANG", "eng"))
