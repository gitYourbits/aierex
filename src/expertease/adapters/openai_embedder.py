from __future__ import annotations

import json
from urllib import error as urllib_error
from urllib import request as urllib_request
from typing import List

from expertease.core.embedder import Embedder


class OpenAIEmbedder(Embedder):
    """OpenAI embeddings adapter using HTTPS API calls."""

    def __init__(self, api_key: str, model: str) -> None:
        self._api_key = api_key
        self._model = model

    def embed(self, text: str) -> List[float]:
        payload = {
            "model": self._model,
            "input": text,
        }
        req = urllib_request.Request(
            "https://api.openai.com/v1/embeddings",
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Authorization": f"Bearer {self._api_key}",
                "Content-Type": "application/json",
            },
            method="POST",
        )
        try:
            with urllib_request.urlopen(req, timeout=20) as resp:
                raw = json.loads(resp.read().decode("utf-8"))
            vector = raw.get("data", [{}])[0].get("embedding", [])
            if not isinstance(vector, list):
                return []
            return [float(item) for item in vector]
        except (urllib_error.URLError, TimeoutError, ValueError, KeyError):
            return []
