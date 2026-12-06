"""proposals.py + review_queue.py (T13): rule proposals (JSONL) -> validated / approved rows in knowledge.json."""

import copy
import csv
import json

import pytest

from navkb import build, proposals, review_queue, validate
from navkb.candidate import assemble
from navkb.paths import PROPOSALS_DIR


@pytest.fixture(scope="module")
def evidence(text_index) -> validate.Evidence:
    return validate.Evidence.from_pack(extract=False)


@pytest.fixture(scope="module")
def rows() -> list[dict]:
    return proposals.load_proposals(PROPOSALS_DIR)


def test_flu_and_dt_proposals_are_ported(rows):
    vaccines = {row["vaccine"] for row in rows}
    assert {"influenza", "dtp_booster"} <= vaccines
    assert all(row["reviewStatus"] == "proposed" for row in rows)
    assert len({row["id"] for row in rows}) == len(rows)


def test_valid_proposal_becomes_validated(rows):
    out = proposals.apply_decisions(rows, {})
    assert {row["reviewStatus"] for row in out} == {"validated"}
    assert all(row["reviewedBy"] is None for row in out)


def test_approved_decision_sets_reviewed_by(rows):
    first = rows[0]["id"]
    decisions = {first: proposals.Decision(first, "approve", "RayaneNasri", "2026-12-05", "ok")}
    out = {row["id"]: row for row in proposals.apply_decisions(rows, decisions)}
    assert out[first]["reviewStatus"] == "approved"
    assert out[first]["reviewedBy"] == "RayaneNasri"
    assert out[first]["reviewedAt"] == "2026-12-05"


def test_rejected_row_is_not_in_the_knowledge_base(rows):
    first = rows[0]["id"]
    decisions = {first: proposals.Decision(first, "reject", "RayaneNasri", "2026-12-05", "wrong page")}
    out = proposals.apply_decisions(rows, decisions)
    assert first not in {row["id"] for row in out}


def test_needs_mentor_is_kept_with_its_status_and_comment(rows):
    first = rows[0]["id"]
    decisions = {first: proposals.Decision(first, "needs_mentor", "RayaneNasri", "2026-12-05", "Q8: window start?")}
    out = {row["id"]: row for row in proposals.apply_decisions(rows, decisions)}
    assert out[first]["reviewStatus"] == "needs_mentor"
    assert "Q8: window start?" in (out[first]["notes"] or "")


def test_decision_for_an_unknown_id_is_an_error(rows):
    with pytest.raises(proposals.ProposalError, match="NOPE"):
        proposals.apply_decisions(rows, {"NOPE": proposals.Decision("NOPE", "approve", "x", "2026-12-05", "")})


def test_decisions_csv_is_read(tmp_path):
    path = tmp_path / "decisions.csv"
    path.write_text("id,decision,reviewedBy,reviewedAt,comment\nA,approve,RayaneNasri,2026-12-05,fine\n", encoding="utf-8")
    assert proposals.load_decisions(path) == {"A": proposals.Decision("A", "approve", "RayaneNasri", "2026-12-05", "fine")}


def test_bad_decision_value_is_an_error(tmp_path):
    path = tmp_path / "decisions.csv"
    path.write_text("id,decision,reviewedBy,reviewedAt,comment\nA,maybe,RayaneNasri,2026-12-05,\n", encoding="utf-8")
    with pytest.raises(proposals.ProposalError, match="A"):
        proposals.load_decisions(path)


def test_proposal_with_altered_quote_fails_validation_with_its_id(evidence):
    kb = copy.deepcopy(assemble())
    target = next(row for row in kb["rules"] if row["citations"][0]["docId"] == "D01")
    target["citations"][0]["quote"] = target["citations"][0]["quote"] + " erfunden"
    issues = validate.validate_kb(kb, evidence)
    assert any(issue.id == target["id"] and issue.check == "quote" for issue in issues)


def test_assembled_candidate_holds_the_rules_and_passes(evidence):
    kb = assemble()
    assert len(kb["rules"]) >= 30
    assert validate.validate_kb(kb, evidence) == []


def test_build_is_byte_identical_twice():
    assert build.serialise(assemble()) == build.serialise(assemble())


def test_review_queue_has_one_row_per_rule_of_the_vaccine(tmp_path):
    kb = assemble()
    written = review_queue.write_queues(kb, tmp_path)
    flu = tmp_path / "queue_influenza.csv"
    assert flu in written
    with flu.open(encoding="utf-8", newline="") as handle:
        table = list(csv.DictReader(handle))
    assert list(table[0]) == ["id", "vaccine", "type", "layer", "params", "quote", "doc", "page", "skeptic", "decision", "comment"]
    assert {row["id"] for row in table} == {row["id"] for row in kb["rules"] if row["vaccine"] == "influenza"}
    assert json.loads(table[0]["params"]) is not None
