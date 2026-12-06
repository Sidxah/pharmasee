"""llm.py (D38): the Nebius call of the knowledge-base agent, with a fake opener (no network)."""

import io
import json
import urllib.error

import pytest

from navkb import llm

KEY = "test-key-not-real"


class Opener:
    """Answers in order: a dict (JSON body), an int (HTTP status error) or an exception."""

    def __init__(self, *replies):
        self.replies, self.requests = list(replies), []

    def __call__(self, request, timeout):
        self.requests.append((request, timeout))
        reply = self.replies.pop(0)
        if isinstance(reply, int):
            raise urllib.error.HTTPError(request.full_url, reply, "error", {}, io.BytesIO(b"{}"))
        if isinstance(reply, BaseException):
            raise reply
        return io.BytesIO(json.dumps(reply).encode("utf-8"))


def answer(content: str) -> dict:
    return {"choices": [{"message": {"content": content}}], "usage": {"prompt_tokens": 120, "completion_tokens": 30}}


@pytest.fixture(autouse=True)
def nebius(monkeypatch):
    monkeypatch.setenv("NEBIUS_API_KEY", KEY)
    monkeypatch.setenv("NEBIUS_MODEL", "moonshotai/Kimi-K3")
    monkeypatch.delenv("NEBIUS_MODEL_KB", raising=False)


def test_the_request_is_json_mode_at_temperature_zero_and_the_key_is_only_in_the_header():
    opener = Opener(answer('{"changes": []}'))
    data, meta = llm.ask_json("system text", "user text", opener=opener)
    request, timeout = opener.requests[0]
    body = json.loads(request.data)
    assert data == {"changes": []}
    assert request.full_url == "https://api.tokenfactory.nebius.com/v1/chat/completions"
    assert body["model"] == "moonshotai/Kimi-K3" and body["temperature"] == 0 and body["reasoning_effort"] == "low"
    assert body["response_format"] == {"type": "json_object"}
    assert [m["role"] for m in body["messages"]] == ["system", "user"]
    assert request.get_header("Authorization") == f"Bearer {KEY}" and KEY not in request.data.decode()
    assert timeout == llm.TIMEOUT_S
    assert meta["model"] == "moonshotai/Kimi-K3" and meta["promptTokens"] == 120 and meta["retries"] == 0


def test_the_agent_model_can_differ_from_the_booklet_model(monkeypatch):
    monkeypatch.setenv("NEBIUS_MODEL_KB", "other/model")
    opener = Opener(answer("{}"))
    llm.ask_json("s", "u", opener=opener)
    body = json.loads(opener.requests[0][0].data)
    assert body["model"] == "other/model" and "reasoning_effort" not in body


def test_one_extra_attempt_after_a_timeout_or_a_server_error():
    opener = Opener(TimeoutError(), answer("{}"))
    assert llm.ask_json("s", "u", opener=opener)[1]["retries"] == 1
    opener = Opener(503, 429)
    with pytest.raises(llm.LlmError) as error:
        llm.ask_json("s", "u", opener=opener)
    assert error.value.kind == "http_429" and len(opener.requests) == 2
    opener = Opener(urllib.error.URLError(TimeoutError()), urllib.error.URLError(TimeoutError()))
    with pytest.raises(llm.LlmError, match="timeout"):
        llm.ask_json("s", "u", opener=opener)


def test_a_client_error_is_not_retried_and_never_shows_the_key():
    opener = Opener(401)
    with pytest.raises(llm.LlmError) as error:
        llm.ask_json("s", "u", opener=opener)
    assert error.value.kind == "http_401" and len(opener.requests) == 1 and KEY not in str(error.value)


def test_invalid_json_and_fenced_json():
    with pytest.raises(llm.LlmError, match="invalid_json"):
        llm.ask_json("s", "u", opener=Opener(answer("the rule changed")))
    assert llm.ask_json("s", "u", opener=Opener(answer('```json\n{"impacts": []}\n```')))[0] == {"impacts": []}


def test_no_key_means_no_call(monkeypatch):
    monkeypatch.delenv("NEBIUS_API_KEY")
    opener = Opener()
    with pytest.raises(llm.LlmError, match="no_key"):
        llm.ask_json("s", "u", opener=opener)
    assert opener.requests == [] and not llm.available()
