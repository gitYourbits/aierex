"""
Cost-based metering for desk-linked core RAG requests.

Maps measured or conservatively estimated OpenAI usage (Responses API + embeddings) to
USD using configurable per-model list prices, then to credits via a reference USD/credit
anchor (aligned with purchase economics via env).

This module is intentionally free of FastAPI/runtime imports so it can be unit-tested.
"""

from __future__ import annotations

import json
import os
from dataclasses import dataclass, field
from decimal import Decimal, ROUND_CEILING
from typing import Any, Dict, List, Optional, Tuple


def _env_int(name: str, default: int) -> int:
    raw = os.getenv(name)
    if raw is None or not str(raw).strip():
        return default
    try:
        return int(str(raw).strip())
    except (TypeError, ValueError):
        return default


def _env_decimal(name: str, default: str) -> Decimal:
    raw = os.getenv(name)
    if raw is None or not str(raw).strip():
        return Decimal(default)
    try:
        return Decimal(str(raw).strip())
    except Exception:
        return Decimal(default)


def approx_tokens_from_text(text: str) -> int:
    """Rough token estimate when API usage is unavailable (~4 chars per token)."""
    s = str(text or "")
    return max(0, (len(s) + 3) // 4)


def parse_openai_responses_usage(raw_response: Any) -> Dict[str, int]:
    """
    Extract token counts from a /v1/responses JSON body.
    Tolerates top-level or nested ``usage`` and alternate field names.
    """
    if not isinstance(raw_response, dict):
        return {"input_tokens": 0, "output_tokens": 0, "total_tokens": 0}
    u = raw_response.get("usage")
    if not isinstance(u, dict):
        u = raw_response
    inp = int(u.get("input_tokens") or u.get("prompt_tokens") or 0)
    out = int(u.get("output_tokens") or u.get("completion_tokens") or 0)
    tot = int(u.get("total_tokens") or (inp + out))
    return {"input_tokens": max(0, inp), "output_tokens": max(0, out), "total_tokens": max(0, tot)}


def _normalize_model_name(name: str) -> str:
    return str(name or "").strip().lower()


@dataclass(frozen=True)
class ModelUsdRates:
    """USD per 1M tokens (input / output) or per 1M tokens for embeddings."""

    input_per_1m: Decimal = Decimal("0")
    output_per_1m: Decimal = Decimal("0")
    embedding_per_1m: Decimal = Decimal("0")


def _default_model_price_table() -> Dict[str, ModelUsdRates]:
    """
    Reference list prices (USD per 1M tokens) — aligned with OpenAI list pricing as of early 2026.
    Override via EXPERTEASE_BILLING_MODEL_PRICE_JSON or per-model env vars.
    """
    # GPT-4o class
    gpt4o = ModelUsdRates(input_per_1m=Decimal("2.50"), output_per_1m=Decimal("10.00"))
    gpt4o_mini = ModelUsdRates(input_per_1m=Decimal("0.15"), output_per_1m=Decimal("0.60"))
    o3_mini = ModelUsdRates(input_per_1m=Decimal("1.10"), output_per_1m=Decimal("4.40"))
    # gpt-4.1 / 4.1-mini: treat as 4o-mini tier unless overridden
    gpt41_mini = ModelUsdRates(input_per_1m=Decimal("0.15"), output_per_1m=Decimal("0.60"))
    embed_small = ModelUsdRates(embedding_per_1m=Decimal("0.02"))
    embed_large = ModelUsdRates(embedding_per_1m=Decimal("0.13"))
    return {
        "gpt-4o": gpt4o,
        "gpt-4o-mini": gpt4o_mini,
        "gpt-4.1-mini": gpt41_mini,
        "gpt-4.1": gpt4o,
        "o3-mini": o3_mini,
        "text-embedding-3-small": embed_small,
        "text-embedding-3-large": embed_large,
    }


def _parse_price_json(raw: str) -> Dict[str, ModelUsdRates]:
    out: Dict[str, ModelUsdRates] = {}
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        return out
    if not isinstance(data, dict):
        return out
    for k, v in data.items():
        if not isinstance(v, dict):
            continue
        mk = _normalize_model_name(str(k))
        inp = Decimal(str(v.get("input_per_1m", v.get("input", 0)) or "0"))
        outp = Decimal(str(v.get("output_per_1m", v.get("output", 0)) or "0"))
        emb = Decimal(str(v.get("embedding_per_1m", v.get("embedding", 0)) or "0"))
        out[mk] = ModelUsdRates(input_per_1m=inp, output_per_1m=outp, embedding_per_1m=emb)
    return out


def load_model_price_table() -> Dict[str, ModelUsdRates]:
    """
    Pricing is **not** loaded from a repo file. Set either:

    - ``EXPERTEASE_BILLING_MODEL_PRICE_JSON`` (inline JSON string in env / compose), or
    - per-model ``EXPERTEASE_BILLING_PRICE_<MODEL>_INPUT_PER_1M`` / ``_OUTPUT_PER_1M`` / ``_EMBEDDING_PER_1M``.

    Defaults are built-in reference list prices; override when OpenAI changes rates.
    """
    merged = dict(_default_model_price_table())
    env_json = os.getenv("EXPERTEASE_BILLING_MODEL_PRICE_JSON", "").strip()
    if env_json:
        merged.update(_parse_price_json(env_json))
    # Per-model overrides: EXPERTEASE_BILLING_PRICE_gpt_4o_mini_INPUT_PER_1M=0.15
    for key, val in os.environ.items():
        if not key.startswith("EXPERTEASE_BILLING_PRICE_") or "_PER_1M" not in key:
            continue
        # EXPERTEASE_BILLING_PRICE_GPT_4O_MINI_INPUT_PER_1M
        try:
            mid = key[len("EXPERTEASE_BILLING_PRICE_") :].lower()
            if "_input_per_1m" in mid:
                model = _normalize_model_name(mid.replace("_input_per_1m", "").replace("_", "-"))
                r = merged.get(model, ModelUsdRates())
                merged[model] = ModelUsdRates(
                    input_per_1m=Decimal(str(val)),
                    output_per_1m=r.output_per_1m,
                    embedding_per_1m=r.embedding_per_1m,
                )
            elif "_output_per_1m" in mid:
                model = _normalize_model_name(mid.replace("_output_per_1m", "").replace("_", "-"))
                r = merged.get(model, ModelUsdRates())
                merged[model] = ModelUsdRates(
                    input_per_1m=r.input_per_1m,
                    output_per_1m=Decimal(str(val)),
                    embedding_per_1m=r.embedding_per_1m,
                )
            elif "_embedding_per_1m" in mid:
                model = _normalize_model_name(mid.replace("_embedding_per_1m", "").replace("_", "-"))
                r = merged.get(model, ModelUsdRates())
                merged[model] = ModelUsdRates(
                    input_per_1m=r.input_per_1m,
                    output_per_1m=r.output_per_1m,
                    embedding_per_1m=Decimal(str(val)),
                )
        except Exception:
            continue
    return merged


def resolve_model_rates(model: str, table: Dict[str, ModelUsdRates]) -> ModelUsdRates:
    m = _normalize_model_name(model)
    if m in table:
        return table[m]
    # Longest key match for snapshots like gpt-4.1-mini-2025-04
    best: Optional[Tuple[str, ModelUsdRates]] = None
    for key, rates in table.items():
        if m.startswith(key) and (best is None or len(key) > len(best[0])):
            best = (key, rates)
    if best:
        return best[1]
    return table.get("gpt-4.1-mini", ModelUsdRates(input_per_1m=Decimal("0.15"), output_per_1m=Decimal("0.60")))


def usd_for_chat_tokens(*, model: str, input_tokens: int, output_tokens: int, table: Dict[str, ModelUsdRates]) -> Decimal:
    r = resolve_model_rates(model, table)
    inp = max(0, int(input_tokens))
    out = max(0, int(output_tokens))
    usd_in = (Decimal(inp) / Decimal("1000000")) * r.input_per_1m
    usd_out = (Decimal(out) / Decimal("1000000")) * r.output_per_1m
    return (usd_in + usd_out).quantize(Decimal("0.0000001"))


def usd_for_embedding_tokens(*, model: str, tokens: int, table: Dict[str, ModelUsdRates]) -> Decimal:
    r = resolve_model_rates(model, table)
    t = max(0, int(tokens))
    if r.embedding_per_1m and r.embedding_per_1m > 0:
        return ((Decimal(t) / Decimal("1000000")) * r.embedding_per_1m).quantize(Decimal("0.0000001"))
    # Fallback: charge input-tier if embedding price missing
    return ((Decimal(t) / Decimal("1000000")) * r.input_per_1m).quantize(Decimal("0.0000001"))


def reference_usd_per_credit() -> Decimal:
    """
    Anchor: default $0.05/credit when EXPERTEASE_BILLING_CREDITS_PER_USD=20 ($1 buys 20 credits).
    Override with EXPERTEASE_BILLING_REFERENCE_USD_PER_CREDIT.
    """
    explicit = os.getenv("EXPERTEASE_BILLING_REFERENCE_USD_PER_CREDIT", "").strip()
    if explicit:
        try:
            return Decimal(explicit)
        except Exception:
            pass
    cpu = _env_int("EXPERTEASE_BILLING_CREDITS_PER_USD", 20)
    cpu = max(1, cpu)
    return (Decimal("1") / Decimal(cpu)).quantize(Decimal("0.000001"))


def credits_from_usd(total_usd: Decimal, *, usd_per_credit: Optional[Decimal] = None) -> int:
    """Convert fractional USD to whole credits (ceiling), minimum 1 when cost > 0."""
    u = total_usd.quantize(Decimal("0.0000001"))
    per = usd_per_credit if usd_per_credit is not None else reference_usd_per_credit()
    if per <= 0:
        per = Decimal("0.05")
    if u <= 0:
        return 0
    n = (u / per).to_integral_value(rounding=ROUND_CEILING)
    return max(1, int(n))


@dataclass
class MeterComponent:
    component: str
    model: str
    kind: str  # "chat" | "embedding"
    input_tokens: int = 0
    output_tokens: int = 0
    usd: Decimal = field(default_factory=lambda: Decimal("0"))


@dataclass
class MeteringSummary:
    components: List[MeterComponent]
    total_usd: Decimal
    credits: int
    usd_per_credit: Decimal
    total_input_tokens: int
    total_output_tokens: int


class RequestUsageMeter:
    """Accumulates per-request OpenAI usage for one desk query."""

    def __init__(self, price_table: Optional[Dict[str, ModelUsdRates]] = None) -> None:
        self._table = price_table or load_model_price_table()
        self._components: List[MeterComponent] = []

    def add_responses_api_json(
        self,
        *,
        component: str,
        model: str,
        raw_response: Any,
    ) -> None:
        u = parse_openai_responses_usage(raw_response if isinstance(raw_response, dict) else {})
        inp = int(u.get("input_tokens") or 0)
        out = int(u.get("output_tokens") or 0)
        usd = usd_for_chat_tokens(model=model, input_tokens=inp, output_tokens=out, table=self._table)
        self._components.append(
            MeterComponent(
                component=component,
                model=model,
                kind="chat",
                input_tokens=inp,
                output_tokens=out,
                usd=usd,
            )
        )

    def add_responses_usage_dict(
        self,
        *,
        component: str,
        model: str,
        usage: Optional[Dict[str, Any]],
    ) -> None:
        if not usage:
            return
        u = parse_openai_responses_usage({"usage": usage})
        inp = int(u.get("input_tokens") or 0)
        out = int(u.get("output_tokens") or 0)
        if inp == 0 and out == 0:
            return
        usd = usd_for_chat_tokens(model=model, input_tokens=inp, output_tokens=out, table=self._table)
        self._components.append(
            MeterComponent(
                component=component,
                model=model,
                kind="chat",
                input_tokens=inp,
                output_tokens=out,
                usd=usd,
            )
        )

    def add_embedding_text_estimate(
        self,
        *,
        component: str,
        embed_model: str,
        query_text: str,
    ) -> None:
        """Bill retrieval query embedding when usage bytes are not returned from the client."""
        toks = approx_tokens_from_text(query_text)
        usd = usd_for_embedding_tokens(model=embed_model, tokens=toks, table=self._table)
        self._components.append(
            MeterComponent(
                component=component,
                model=embed_model,
                kind="embedding",
                input_tokens=toks,
                output_tokens=0,
                usd=usd,
            )
        )

    def add_estimated_chat_tokens(
        self,
        *,
        component: str,
        model: str,
        input_tokens: int,
        output_tokens: int,
    ) -> None:
        """Preflight-only: charge estimated chat tokens (no raw API body)."""
        inp = max(0, int(input_tokens))
        out = max(0, int(output_tokens))
        usd = usd_for_chat_tokens(model=model, input_tokens=inp, output_tokens=out, table=self._table)
        self._components.append(
            MeterComponent(
                component=component,
                model=model,
                kind="chat",
                input_tokens=inp,
                output_tokens=out,
                usd=usd,
            )
        )

    def finalize(self) -> MeteringSummary:
        total_usd = sum((c.usd for c in self._components), Decimal("0"))
        per = reference_usd_per_credit()
        creds = credits_from_usd(total_usd, usd_per_credit=per)
        ti = sum(c.input_tokens for c in self._components)
        to = sum(c.output_tokens for c in self._components)
        return MeteringSummary(
            components=list(self._components),
            total_usd=total_usd.quantize(Decimal("0.0000001")),
            credits=creds,
            usd_per_credit=per,
            total_input_tokens=ti,
            total_output_tokens=to,
        )


def preflight_estimated_credits(
    *,
    query_text: str,
    refinement_model: str,
    synthesis_model: str,
    embed_model: str,
    price_table: Optional[Dict[str, ModelUsdRates]] = None,
) -> Tuple[int, Decimal]:
    """
    Upper-bound style preflight for wallet checks before running retrieval/synthesis.
    Uses conservative token budgets when actual usage is unknown.
    """
    table = price_table or load_model_price_table()
    meter = RequestUsageMeter(price_table=table)
    # Refinement: prompt can be large; cap input estimate
    refine_in = min(approx_tokens_from_text(query_text) + 800, _env_int("EXPERTEASE_BILLING_PREFLIGHT_REFINE_INPUT_MAX", 3500))
    refine_out = _env_int("EXPERTEASE_BILLING_PREFLIGHT_REFINE_OUTPUT_MAX", 400)
    meter.add_estimated_chat_tokens(
        component="preflight_query_refinement",
        model=refinement_model,
        input_tokens=refine_in,
        output_tokens=refine_out,
    )
    # Retrieval embed
    meter.add_embedding_text_estimate(
        component="preflight_retrieval_embedding",
        embed_model=embed_model,
        query_text=query_text,
    )
    # Synthesis: context + evidence can be large
    syn_in = _env_int("EXPERTEASE_BILLING_PREFLIGHT_SYNTH_INPUT_MAX", 12000)
    syn_out = _env_int("EXPERTEASE_BILLING_PREFLIGHT_SYNTH_OUTPUT_MAX", 2500)
    meter.add_estimated_chat_tokens(
        component="preflight_synthesis",
        model=synthesis_model,
        input_tokens=syn_in,
        output_tokens=syn_out,
    )
    mult = _env_decimal("EXPERTEASE_BILLING_PREFLIGHT_SAFETY_MULTIPLIER", "1.08")
    summary = meter.finalize()
    adjusted = (summary.total_usd * mult).quantize(Decimal("0.0000001"))
    per = reference_usd_per_credit()
    return credits_from_usd(adjusted, usd_per_credit=per), adjusted


def metering_summary_to_ledger_dict(summary: MeteringSummary) -> Dict[str, Any]:
    return {
        "total_usd": str(summary.total_usd),
        "credits": summary.credits,
        "usd_per_credit": str(summary.usd_per_credit),
        "total_input_tokens": summary.total_input_tokens,
        "total_output_tokens": summary.total_output_tokens,
        "components": [
            {
                "component": c.component,
                "model": c.model,
                "kind": c.kind,
                "input_tokens": c.input_tokens,
                "output_tokens": c.output_tokens,
                "usd": str(c.usd),
            }
            for c in summary.components
        ],
    }
