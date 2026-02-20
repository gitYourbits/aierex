from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Dict, Optional

from expertease.core.models import Intent


class ResponsePolicy(ABC):
    """Defines thresholds for answer/clarify/escalate decisions."""

    @abstractmethod
    def confidence_threshold(self, intent: Intent) -> float:
        raise NotImplementedError

    @abstractmethod
    def contradiction_threshold(self, intent: Intent) -> float:
        raise NotImplementedError

    @abstractmethod
    def min_evidence(self, intent: Intent) -> int:
        raise NotImplementedError


class SimpleResponsePolicy(ResponsePolicy):
    def __init__(self, overrides: Dict[str, float] | None = None) -> None:
        self.overrides = overrides or {}

    def confidence_threshold(self, intent: Intent) -> float:
        return float(self.overrides.get(f"{intent.value}.confidence", 0.55))

    def contradiction_threshold(self, intent: Intent) -> float:
        return float(self.overrides.get(f"{intent.value}.contradiction", 0.6))

    def min_evidence(self, intent: Intent) -> int:
        return int(self.overrides.get(f"{intent.value}.min_evidence", 2))


@dataclass
class TenantPolicyRegistry:
    default_policy: ResponsePolicy = field(default_factory=SimpleResponsePolicy)
    tenant_policies: Dict[str, ResponsePolicy] = field(default_factory=dict)

    def policy_for(self, tenant_id: Optional[str]) -> ResponsePolicy:
        if tenant_id and tenant_id in self.tenant_policies:
            return self.tenant_policies[tenant_id]
        return self.default_policy
