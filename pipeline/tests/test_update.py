"""update.py (T24): an update agent that proposes a knowledge-base diff; a human applies it.

The demo update: a new version of the cantonal table where NE allows pneumococcal vaccination in
pharmacies. The copy lives in a temporary folder; the data pack is never written.
"""

import hashlib
import json
import shutil

import openpyxl
import pytest

from navkb import update
from navkb.paths import CANTONAL_TABLE, KNOWLEDGE_JSON, ROOT


def sha(path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def edited_table(tmp_path):
    """Copy of the cantonal table with NE | Pneumococcal set to "Allowed" (Rules row 103)."""
    copy = tmp_path / "new" / CANTONAL_TABLE.name
    copy.parent.mkdir()
    shutil.copy(CANTONAL_TABLE, copy)
    workbook = openpyxl.load_workbook(copy)
    rules = workbook["Rules"]
    for row in range(2, rules.max_row + 1):  # formulas lose their cached value when openpyxl saves
        if rules.cell(row, 2).value:
            rules.cell(row, 1).value = f"{rules.cell(row, 2).value}|{rules.cell(row, 4).value}"
    assert (rules.cell(103, 2).value, rules.cell(103, 4).value) == ("NE", "Pneumococcal")
    rules.cell(103, 5).value = "Allowed"
    rules.cell(103, 7).value = rules.cell(98, 7).value  # as NE influenza: no prescription under the general conditions
    rules.cell(103, 8).value = None
    rules.cell(103, 10).value = rules.cell(98, 10).value
    workbook.save(copy)
    return copy


GOLD_NE_PNEUMO = "04-b2-ne-67-pneumococcal-and-demo-cards.json"


def updated_gold(tmp_path):
    """The gold cases, with the NE pneumococcal case rewritten for the new table (pharmacy allowed)."""
    cases = tmp_path / "cases"
    shutil.copytree(ROOT / "eval" / "cases", cases)
    case = json.loads((cases / GOLD_NE_PNEUMO).read_text(encoding="utf-8"))
    case["expect"]["cards"]["pneumococcal"]["permission"] = "pharmacy_may_vaccinate"
    (cases / GOLD_NE_PNEUMO).write_text(json.dumps(case))
    return cases


@pytest.fixture(scope="module")
def proposals(tmp_path_factory, text_index):
    tmp_path = tmp_path_factory.mktemp("update")
    before = {"pack": sha(CANTONAL_TABLE), "kb": sha(KNOWLEDGE_JSON)}
    table = edited_table(tmp_path)
    stale = update.propose("T01", table, date="2026-12-05", root=tmp_path / "stale")
    fresh = update.propose("T01", table, date="2026-12-05", root=tmp_path / "fresh", cases_dir=updated_gold(tmp_path))
    return {"stale": stale, "fresh": fresh, "before": before}


@pytest.fixture(scope="module")
def proposal(proposals):
    return proposals["fresh"], proposals["before"]


def test_a_gold_case_written_on_the_old_table_is_a_safety_error_and_blocks_apply(proposals, tmp_path):
    data = json.loads((proposals["stale"] / "proposal.json").read_text(encoding="utf-8"))
    assert data["testsAfter"]["safetyErrors"] == 1
    assert "04-b2-ne-67" in (proposals["stale"] / "PROPOSAL.md").read_text(encoding="utf-8")
    target = tmp_path / "knowledge.json"
    shutil.copy(KNOWLEDGE_JSON, target)
    with pytest.raises(update.UpdateError):
        update.apply(proposals["stale"], approved_by="x", target=target)


def test_demo_update_flips_ne_pneumococcal(proposal):
    folder, _ = proposal
    data = json.loads((folder / "proposal.json").read_text(encoding="utf-8"))
    assert data["status"] == "proposed" and data["sourceId"] == "T01"
    changed = {item["key"]: item for item in data["details"]["permissions"]}
    assert changed["NE|pneumococcal"]["before"] == "N" and changed["NE|pneumococcal"]["after"] == "Y"
    assert "C-NE-pneumococcal-status" in data["details"]["conflictsRemoved"]
    assert data["testsAfter"]["safetyErrors"] == 0
    assert "NE|pneumococcal" in (folder / "PROPOSAL.md").read_text(encoding="utf-8")


def test_pack_and_knowledge_json_untouched_until_apply(proposal):
    _, before = proposal
    assert sha(CANTONAL_TABLE) == before["pack"]
    assert sha(KNOWLEDGE_JSON) == before["kb"]


def test_apply_bumps_version_and_logs_the_change(proposal, tmp_path):
    folder, _ = proposal
    target = tmp_path / "knowledge.json"
    shutil.copy(KNOWLEDGE_JSON, target)
    current = json.loads(target.read_text(encoding="utf-8"))
    update.apply(folder, approved_by="pharmacist-in-charge", target=target)
    applied = json.loads(target.read_text(encoding="utf-8"))
    assert applied["cantonPermissions"]["NE|pneumococcal"]["code"] == "Y"
    assert applied["knowledgeVersion"] != current["knowledgeVersion"]
    entry = applied["changeLog"][-1]
    assert entry["version"] == applied["knowledgeVersion"] and entry["approvedBy"] == "pharmacist-in-charge"
    assert entry["summary"]["de"] and entry["summary"]["fr"]


def test_apply_refuses_a_proposal_with_a_safety_error(proposal, tmp_path):
    folder, _ = proposal
    bad = tmp_path / "bad"
    shutil.copytree(folder, bad)
    data = json.loads((bad / "proposal.json").read_text(encoding="utf-8"))
    data["testsAfter"]["safetyErrors"] = 1
    (bad / "proposal.json").write_text(json.dumps(data))
    with pytest.raises(update.UpdateError):
        update.apply(bad, approved_by="x", target=tmp_path / "k.json")


def test_only_the_cantonal_table_can_be_updated_for_now(tmp_path):
    with pytest.raises(update.UpdateError):
        update.propose("D01", tmp_path / "x.pdf", date="2026-12-05", root=tmp_path)


# ───────────────────────────── Auto-approve mode (T32) ─────────────────────────────


def copy_of(folder, tmp_path, name="copy"):
    target = tmp_path / name
    shutil.copytree(folder, target)
    data = json.loads((target / "proposal.json").read_text(encoding="utf-8"))
    data["status"] = "proposed"
    (target / "proposal.json").write_text(json.dumps(data))
    return target


def test_auto_mode_refuses_a_candidate_with_a_safety_error(proposals, tmp_path):
    target = tmp_path / "knowledge.json"
    shutil.copy(KNOWLEDGE_JSON, target)
    with pytest.raises(update.UpdateError, match="safety"):
        update.apply(copy_of(proposals["stale"], tmp_path), approved_by=None, target=target, auto=True)
    assert sha(target) == sha(KNOWLEDGE_JSON)


def test_auto_mode_refuses_a_candidate_whose_tests_are_not_all_green(proposal, tmp_path):
    folder = copy_of(proposal[0], tmp_path)
    data = json.loads((folder / "proposal.json").read_text(encoding="utf-8"))
    data["testsAfter"]["passed"] = data["testsAfter"]["total"] - 1
    (folder / "proposal.json").write_text(json.dumps(data))
    with pytest.raises(update.UpdateError, match="green"):
        update.apply(folder, approved_by=None, target=tmp_path / "k.json", auto=True)


def test_auto_applied_version_carries_auto_and_approved_by_null(proposal, tmp_path):
    folder = copy_of(proposal[0], tmp_path)
    target = tmp_path / "knowledge.json"
    shutil.copy(KNOWLEDGE_JSON, target)
    version = update.apply(folder, approved_by=None, target=target, date="2026-12-05", auto=True)
    applied = json.loads(target.read_text(encoding="utf-8"))
    assert version.endswith("+auto") and applied["knowledgeVersion"] == version
    entry = applied["changeLog"][-1]
    assert entry["approvedBy"] is None and entry["version"] == version
    assert "nicht geprüft" in entry["summary"]["de"] and "non vérifiée" in entry["summary"]["fr"]
    assert json.loads((folder / "proposal.json").read_text(encoding="utf-8"))["autoApproved"] is True


def test_version_after_an_auto_version_keeps_counting(tmp_path):
    assert update._next_version("2026-12-05.2+auto", "2026-12-05") == "2026-12-05.3"


def test_auto_mode_marks_changed_rules_validated_not_approved(proposal, tmp_path):
    folder = copy_of(proposal[0], tmp_path)
    candidate_path = folder / "candidate" / "knowledge.json"
    candidate = json.loads(candidate_path.read_text(encoding="utf-8"))
    rule = candidate["rules"][0]
    rule["reviewStatus"], rule["reviewedBy"] = "approved", "someone"
    candidate_path.write_text(json.dumps(candidate))
    data = json.loads((folder / "proposal.json").read_text(encoding="utf-8"))
    data["diff"] = [{"ruleId": rule["id"], "before": None, "after": rule}]
    (folder / "proposal.json").write_text(json.dumps(data))
    target = tmp_path / "knowledge.json"
    shutil.copy(KNOWLEDGE_JSON, target)
    update.apply(folder, approved_by=None, target=target, auto=True)
    applied = {item["id"]: item for item in json.loads(target.read_text(encoding="utf-8"))["rules"]}
    assert applied[rule["id"]]["reviewStatus"] == "validated" and applied[rule["id"]]["reviewedBy"] is None


def test_human_apply_still_needs_a_name(proposal, tmp_path):
    with pytest.raises(update.UpdateError):
        update.apply(copy_of(proposal[0], tmp_path), approved_by=None, target=tmp_path / "k.json")
