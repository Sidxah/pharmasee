"""Nebius Token Factory call for the knowledge-base agent (decision D38), standard library only.

The agent sends the text of official documents (never patient data) and asks for JSON. The model only
proposes: every proposed rule row is then checked by the validator, the gold cases and a human.

Environment (read from the process, loaded from .env by pipeline/run-python.mjs; never logged):
    NEBIUS_API_KEY      the teammate's own key
    NEBIUS_MODEL_KB     model for the agent (optional), else NEBIUS_MODEL

Errors are `LlmError(kind)` with kind no_key | timeout | network | http_<status> | invalid_json | empty:
the message never holds the key, the prompt or the answer.
"""

from __future__ import annotations

import json
import os
import re
import time
import urllib.error
import urllib.request
from typing import Callable

URL = "https://api.tokenfactory.nebius.com/v1/chat/completions"
TIMEOUT_S = 240  # the agent reads whole pages and rule rows; unrelated to the booklet reader's deadline
MAX_TOKENS = 16384
REASONING = {"moonshotai/Kimi-K3": "low", "thinkingmachines/Inkling-2-Small": "none"}  # same table as src/server/booklet.ts
_FENCE = re.compile(r"^\s*```(?:json)?\s*|\s*```\s*$")


class LlmError(Exception):
    def __init__(self, kind: str) -> None:
        super().__init__(kind)
        self.kind = kind


def model_name() -> str:
    return (os.environ.get("NEBIUS_MODEL_KB") or os.environ.get("NEBIUS_MODEL") or "").strip()


def available() -> bool:
    return bool((os.environ.get("NEBIUS_API_KEY") or "").strip() and model_name())


def request_body(model: str, system: str, user: str) -> dict:
    body = {
        "model": model,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
        "temperature": 0,
        "max_tokens": MAX_TOKENS,
        "response_format": {"type": "json_object"},
    }
    if model in REASONING:
        body["reasoning_effort"] = REASONING[model]
    return body


def parse_json(content: str) -> dict:
    try:
        data = json.loads(_FENCE.sub("", content or ""))
    except json.JSONDecodeError:
        raise LlmError("invalid_json") from None
    if not isinstance(data, dict):
        raise LlmError("invalid_json")
    return data


def ask_json(
    system: str, user: str, *, timeout_s: float = TIMEOUT_S, opener: Callable = urllib.request.urlopen
) -> tuple[dict, dict]:
    """One chat call in JSON mode. One extra attempt after a timeout, a network error, HTTP 429 or 5xx."""
    key, model = (os.environ.get("NEBIUS_API_KEY") or "").strip(), model_name()
    if not key or not model:
        raise LlmError("no_key")
    data = json.dumps(request_body(model, system, user)).encode("utf-8")
    started, retries, payload = time.monotonic(), 0, None
    for attempt in (0, 1):
        request = urllib.request.Request(
            URL, data=data, method="POST", headers={"Content-Type": "application/json", "Authorization": f"Bearer {key}"}
        )
        try:
            with opener(request, timeout=timeout_s) as response:
                payload = json.loads(response.read())
            break
        except urllib.error.HTTPError as error:
            kind = f"http_{error.code}"
            if error.code != 429 and error.code < 500:
                raise LlmError(kind) from None
        except (TimeoutError, urllib.error.URLError, OSError) as error:
            reason = getattr(error, "reason", error)
            kind = "timeout" if isinstance(error, TimeoutError) or isinstance(reason, TimeoutError) else "network"
        except json.JSONDecodeError:
            raise LlmError("invalid_json") from None
        if attempt == 1:
            raise LlmError(kind)
        retries = 1
    try:
        content = payload["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError):
        raise LlmError("empty") from None
    answer = parse_json(content)
    usage = payload.get("usage") or {}
    meta = {
        "model": model,
        "seconds": round(time.monotonic() - started, 1),
        "promptTokens": usage.get("prompt_tokens"),
        "completionTokens": usage.get("completion_tokens"),
        "retries": retries,
    }
    return answer, meta
