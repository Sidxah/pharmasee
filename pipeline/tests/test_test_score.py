"""candidate.load_test_score (T26): eval/out/test-score.json -> KnowledgeBase.testScore of the next build."""

import json

import pytest

from navkb.candidate import load_test_score
from navkb.errors import PipelineError


def test_missing_file_gives_none(tmp_path):
    assert load_test_score(tmp_path / "absent.json") is None


def test_score_written_by_the_eval_is_read(tmp_path):
    path = tmp_path / "test-score.json"
    path.write_text(json.dumps({"passed": 10, "total": 16, "deFrIdentical": 16, "runAt": "2026-12-05"}))
    assert load_test_score(path) == {"passed": 10, "total": 16, "deFrIdentical": 16, "runAt": "2026-12-05"}


def test_malformed_score_is_an_error(tmp_path):
    path = tmp_path / "test-score.json"
    path.write_text(json.dumps({"passed": 20, "total": 16, "deFrIdentical": None, "runAt": "2026-12-05"}))
    with pytest.raises(PipelineError):
        load_test_score(path)
