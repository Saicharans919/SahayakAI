"""Process-local, bounded provider health. Never retain URLs, headers or request content."""

import asyncio
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from threading import Lock
import time
from typing import Literal, TypeVar
from urllib.parse import urlsplit

import httpx
from pydantic import BaseModel

V = TypeVar("V")
ProviderKey = Literal["gemini", "sarvam", "openai", "bhashini", "local_or_other"]
_NAMES: tuple[ProviderKey, ...] = ("gemini", "sarvam", "openai", "bhashini", "local_or_other")
_HOSTS: dict[str, ProviderKey] = {
    "generativelanguage.googleapis.com": "gemini", "api.sarvam.ai": "sarvam",
    "api.openai.com": "openai", "dhruva-api.bhashini.gov.in": "bhashini",
    "meity-auth.ulcacontrib.org": "bhashini",
}


def provider_for_url(url: str) -> ProviderKey:
    return _HOSTS.get(urlsplit(url).hostname or "", "local_or_other")


class ProviderHealth(BaseModel):
    provider: ProviderKey
    state: Literal["closed", "open", "half_open"]
    completed: int
    errors: int
    blocked: int
    mean_latency_ms: int | None = None
    observed_cost_inr: None = None


class ArenaDiagnostics(BaseModel):
    scope: Literal["this_process"] = "this_process"
    providers: list[ProviderHealth]


class ProviderCircuitOpen(RuntimeError):
    """Fixed, non-sensitive failure for a provider during its cooldown."""


@dataclass
class _State:
    calls: int = 0
    errors: int = 0
    blocked: int = 0
    elapsed_ms: int = 0
    failures: int = 0
    reopen_at: float | None = None
    probe: bool = False
    generation: int = 0


class ProviderHealthBook:
    """Count logical requests (including their bounded internal retries), not user turns."""

    def __init__(self, *, failures: int = 3, cooldown: float = 30,
                 clock: Callable[[], float] = time.monotonic):
        if failures < 1 or cooldown <= 0:
            raise ValueError("Invalid circuit settings")
        self._threshold, self._cooldown, self._clock = failures, cooldown, clock
        self._lock = Lock()
        self._rows = {name: _State() for name in _NAMES}

    async def call(self, name: ProviderKey, run: Callable[[], Awaitable[V]]) -> V:
        start = self._clock()
        with self._lock:
            row = self._rows[name]
            if row.reopen_at is not None:
                if start < row.reopen_at or row.probe:
                    row.blocked += 1
                    raise ProviderCircuitOpen("Provider temporarily unavailable")
                row.probe = True
            generation = row.generation
            probing = row.probe
        result: Literal["ok", "failure", "client", "cancel"] = "ok"
        try:
            return await run()
        except asyncio.CancelledError:
            result = "cancel"
            raise
        except httpx.HTTPStatusError as err:
            result = "failure" if (err.response.status_code == 429 or err.response.status_code >= 500) else "client"
            raise
        except Exception:
            result = "failure"
            raise
        finally:
            end = self._clock()
            with self._lock:
                if result != "cancel":
                    row.calls += 1
                    row.errors += int(result != "ok")
                    row.elapsed_ms += max(0, round((end - start) * 1000))
                if generation == row.generation:
                    if probing:
                        row.probe = False
                    if result in ("ok", "client"):
                        row.failures = 0
                        row.reopen_at = None
                        if probing:
                            row.generation += 1
                    elif result == "failure":
                        row.failures += 1
                        if probing or row.failures >= self._threshold:
                            row.reopen_at = end + self._cooldown
                            row.generation += 1
                    # A cancelled half-open probe releases its slot for the next caller.

    def snapshot(self) -> ArenaDiagnostics:
        now = self._clock()
        with self._lock:
            return ArenaDiagnostics(providers=[
                ProviderHealth(provider=k, state=("closed" if r.reopen_at is None
                    else "open" if now < r.reopen_at else "half_open"),
                    completed=r.calls, errors=r.errors, blocked=r.blocked,
                    mean_latency_ms=(r.elapsed_ms // r.calls if r.calls else None))
                for k, r in self._rows.items()])


provider_health = ProviderHealthBook()
