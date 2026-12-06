"""build.py: knowledge.json is deterministic, complete, and the committed file is up to date."""

import json
import re
from collections import Counter

import pytest

from navkb import build
from navkb.candidate import assemble, load_test_score
from navkb.models import KnowledgeBase
from navkb.paths import KNOWLEDGE_JSON, ROOT


@pytest.fixture(scope="module")
def kb() -> dict:
    return assemble()


def test_two_assemblies_give_the_same_bytes(kb):
    assert build.serialise(assemble()) == build.serialise(kb)


def test_serialised_form_is_sorted_indented_and_ends_with_a_line_break(kb):
    text = build.serialise(kb)
    assert text.endswith("}\n") and not text.endswith("\n\n")
    assert text.startswith('{\n  "brandMappings": [\n    {\n      "antigens": [')  # sorted, indent 2
    assert json.loads(text) == kb
    reparsed = json.loads(text)
    assert list(reparsed) == sorted(reparsed)
    assert "é" in text and "\\u00e9" not in text  # UTF-8, not escaped


def test_no_timestamp_and_no_absolute_path(kb):
    text = build.serialise(kb)
    assert not re.search(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}", text)
    assert str(ROOT) not in text and "/Users/" not in text
    assert set(kb) == {field.alias for field in KnowledgeBase.model_fields.values()}


def test_knowledge_base_matches_the_pydantic_mirror(kb):
    KnowledgeBase.model_validate(kb)
    assert kb["schemaVersion"] == 1
    assert kb["dataFreezeDate"] == "2026-12-02" and kb["defaultReferenceDate"] == "2026-12-05"
    # the score of the last `bun run eval` (eval/out/test-score.json), or None: never a made-up score
    assert kb["testScore"] == load_test_score()
    assert re.fullmatch(r"[0-9a-f]{64}", kb["sourcesSha256"])
    assert kb["changeLog"][-1]["version"] == kb["knowledgeVersion"]
    assert not kb["knowledgeVersion"].endswith("-mock")


def test_acceptance_counts(kb):
    assert len(kb["cantonPermissions"]) == 208
    assert Counter(row["code"] for row in kb["cantonPermissions"].values()) == {"Y": 171, "N": 32, "F": 5}
    assert len(kb["cantons"]) == 26 and len(kb["nationalRules"]) == 8 and len(kb["sources"]) == 33
    assert [c["id"] for c in kb["conflicts"] if c["canton"] == "NE"] == [
        "C-NE-zoster-age",
        "C-NE-pneumococcal-status",
        "C-NE-meningococcal-status",
    ]


def test_nothing_from_the_booklets_reaches_the_knowledge_base(kb):
    text = build.serialise(kb).lower()
    assert ".jpg" not in text and "03_vaccination_booklets" not in text
    assert not any(source["id"].startswith("B") for source in kb["sources"])


def test_committed_knowledge_json_is_up_to_date(kb):
    """Fails when the pack, the seeds or the code changed without `bun run kb:build`."""
    assert KNOWLEDGE_JSON.exists(), "run `bun run kb:build`"
    assert KNOWLEDGE_JSON.read_text(encoding="utf-8") == build.serialise(kb)
