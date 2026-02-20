from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Dict, Optional

import httpx


@dataclass
class ExperteaseClient:
    base_url: str
    api_key: Optional[str] = None
    tenant_id: str = "t-001"
    timeout_seconds: float = 20.0

    def _headers(self) -> Dict[str, str]:
        headers = {"x-tenant-id": self.tenant_id}
        if self.api_key:
            headers["x-api-key"] = self.api_key
        return headers

    def create_kb(self, name: str, description: str = "", domain: str = "General") -> Dict[str, Any]:
        return self._post(
            "/api/knowledgebases",
            {"name": name, "description": description, "domain": domain, "tenant_id": self.tenant_id},
        )

    def ask(self, query: str, options: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        return self._post(
            "/api/query/ask",
            {"query": query, "options": options or {}, "tenant_id": self.tenant_id},
        )

    def feedback(self, query_id: str, score: float, correction: str = "") -> Dict[str, Any]:
        return self._post("/api/query/feedback", {"query_id": query_id, "score": score, "correction": correction})

    def _post(self, path: str, body: Dict[str, Any]) -> Dict[str, Any]:
        with httpx.Client(base_url=self.base_url, timeout=self.timeout_seconds, headers=self._headers()) as client:
            response = client.post(path, json=body)
            response.raise_for_status()
            return response.json()

