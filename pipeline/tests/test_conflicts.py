"""conflicts.py: the traps of DATA_MAP §3 are detected on the right rows; seeds are validated."""

import copy
import json
import re
from collections import Counter

import pytest

from navkb import conflicts, validate
from navkb.candidate import assemble
from navkb.paths import ROOT, SEED_CONFLICTS


@pytest.fixture(scope="module")
def kb() -> dict:
    return assemble()


@pytest.fixture(scope="module")
def evidence(text_index) -> validate.Evidence:
    return validate.Evidence.from_pack(extract=False)


def rows_of(kb, kind) -> list[int]:
    return sorted(c["provenance"]["row"] for c in kb["conflicts"] if c["type"] == kind)


def by_id(kb) -> dict:
    return {conflict["id"]: conflict for conflict in kb["conflicts"]}


# ───────────────────────────── Detected in the cantonal table ─────────────────────────────


def test_conflict_rows_of_data_map(kb):
    assert rows_of(kb, "cantonal_vs_pharmasuisse_status") == [103, 104]
    assert rows_of(kb, "cantonal_vs_pharmasuisse_age") == [101]
    assert rows_of(kb, "inferred_from_general_text") == [25, 161, 177]
    assert rows_of(kb, "follow_up_only") == [78, 79, 80, 181, 182]
    assert rows_of(kb, "component_excluded") == [54, 182]
    assert rows_of(kb, "age_per_product") == [3]
    assert rows_of(kb, "provenance_mismatch") == [67, 69, 70, 71, 125, 127, 165, 167, 168, 169]


def test_weak_evidence_rows(kb):
    single = [c for c in kb["conflicts"] if c["type"] == "single_secondary_source"]
    assert len(single) == 58
    whole_cantons = {canton for canton, n in Counter(c["canton"] for c in single).items() if n == 8}
    assert whole_cantons == {"AI", "JU", "NW", "OW", "SH", "VD"}
    partial = sorted(c["provenance"]["row"] for c in single if c["canton"] not in whole_cantons)
    assert partial == [67, 69, 70, 71, 125, 127, 165, 167, 168, 169]
    older = [c for c in kb["conflicts"] if c["type"] == "older_cantonal_text"]
    assert len(older) == 14 and {c["canton"] for c in older} == {"GL", "SG", "TI"}


def test_canton_level_flags(kb):
    pre_reform = [c for c in kb["conflicts"] if c["type"] == "pre_reform_statement"]
    assert [(c["canton"], c["provenance"]["row"]) for c in pre_reform] == [("GE", 9), ("TI", 22)]
    assumed = [c for c in kb["conflicts"] if c["type"] == "assumed_general_conditions"]
    assert [c["canton"] for c in assumed] == ["AI", "JU", "NW", "OW", "SH", "VD"]
    assert all(c["key"] is None and c["vaccine"] is None for c in pre_reform + assumed)
    assert all(c["provenance"]["sheet"] == "Cantons" for c in pre_reform + assumed)


def test_ne_conflicts(kb):
    """`jq -r '.conflicts[] | select(.canton=="NE") | .id'` of the acceptance check."""
    assert [c["id"] for c in kb["conflicts"] if c["canton"] == "NE"] == [
        "C-NE-zoster-age",
        "C-NE-pneumococcal-status",
        "C-NE-meningococcal-status",
    ]
    pneumo = by_id(kb)["C-NE-pneumococcal-status"]
    assert pneumo["severity"] == "high" and pneumo["policy"] == "cantonal_text_prevails"
    assert pneumo["status"] == "resolved_by_policy"
    assert pneumo["resolution"] == "N (Yes, doctor only)"
    assert [(v["sourceId"], v["value"]) for v in pneumo["values"]] == [
        ("CANTON_NE", "Not in cantonal list"),
        ("D04", "Allowed"),
    ]
    assert pneumo["values"][0]["citation"]["quote"].startswith("Not on the cantonal list (arrêté 05.09.2023)")
    # The pharmaSuisse side is cited from the pharmaSuisse document (its legend), not from the table cell.
    side = pneumo["values"][1]["citation"]
    assert (side["docId"], side["page"], side["section"], side["quote"]) == ("D04", 1, "Legende", "erlaubt")
    assert "pharmasuisse.org" in side["url"] and side["provenance"] is None
    assert pneumo["provenance"]["row"] == 103
    assert "cantonal rules prevail" in pneumo["resolutionRule"] and "row 16" in pneumo["resolutionRule"]
    assert pneumo["whereToCheck"]["key"] == "check.cantonal_text"
    assert pneumo["whereToCheck"]["params"]["url"].startswith("https://www.ne.ch/")
    age = by_id(kb)["C-NE-zoster-age"]
    assert age["resolution"] == "Min. age 65" and age["values"][0]["value"] == "65"


def test_conflict_ids_are_unique_and_attached_to_rows(kb):
    ids = [c["id"] for c in kb["conflicts"]]
    assert len(ids) == len(set(ids)) == 108
    permissions = kb["cantonPermissions"]
    assert permissions["NE|pneumococcal"]["conflictIds"] == ["C-NE-pneumococcal-status"]
    assert permissions["NE|zoster"]["conflictIds"] == ["C-NE-zoster-age"]
    assert permissions["VD|dtp_booster"]["conflictIds"] == [
        "C-VD-dtp_booster-follow-up",
        "C-VD-dtp_booster-component",
        "C-VD-dtp_booster-single-source",
    ]
    assert permissions["ZH|influenza"]["conflictIds"] == []
    for conflict in kb["conflicts"]:
        if conflict["key"]:
            assert conflict["id"] in permissions[conflict["key"]]["conflictIds"]


def test_rsv_flag_is_attached_to_every_canton_that_allows_rsv(kb):
    flag = "C-rsv-allowed-but-not-reimbursed"
    flagged = sorted(key for key, row in kb["cantonPermissions"].items() if flag in row["conflictIds"])
    allowed = sorted(key for key, row in kb["cantonPermissions"].items() if row["vaccine"] == "rsv" and row["code"] == "Y")
    assert flagged == allowed and len(flagged) == 11
    assert "BE|rsv" in flagged and "NE|rsv" not in flagged


# ───────────────────────────── Seeds ─────────────────────────────


def test_four_seeded_conflicts_with_cited_values(kb):
    seeded = [c for c in kb["conflicts"] if c["canton"] is None]
    assert [c["id"] for c in seeded] == [
        "C-rsv-adult-age-bands",
        "C-tetanus-after-injury-medical-order",
        "C-covid-preferred-window",
        "C-rsv-allowed-but-not-reimbursed",
    ]
    conflicts_by_id = by_id(kb)
    rsv = conflicts_by_id["C-rsv-adult-age-bands"]
    assert rsv["policy"] == "newer_document_prevails" and rsv["status"] == "open"
    assert {(v["sourceId"], v["citation"]["page"]) for v in rsv["values"]} == {("D01", 1), ("D05", 6)}
    tetanus = conflicts_by_id["C-tetanus-after-injury-medical-order"]
    assert tetanus["policy"] == "most_restrictive"
    assert {(v["sourceId"], v["citation"]["page"]) for v in tetanus["values"]} == {("D02", 4), ("D03", 4)}
    covid = conflicts_by_id["C-covid-preferred-window"]
    assert sorted(v["citation"]["page"] for v in covid["values"]) == [16, 29, 30]
    flag = conflicts_by_id["C-rsv-allowed-but-not-reimbursed"]
    assert flag["type"] == "allowed_but_not_reimbursed" and flag["policy"] == "info_only"
    assert {(v["sourceId"], v["citation"]["page"]) for v in flag["values"]} == {("D02", 21), ("D05", 11)}
    for conflict in seeded:
        assert all(v["citation"]["version"] and v["citation"]["title"] for v in conflict["values"])


def test_every_conflict_passes_the_validator(kb, evidence):
    assert validate.validate_kb(kb, evidence) == []
    assert validate.count_citations(kb) >= 2 * 3 + 12  # every seeded value is cited


def altered_seed_file(tmp_path, change) -> object:
    seeds = json.loads(SEED_CONFLICTS.read_text(encoding="utf-8"))
    change(seeds)
    path = tmp_path / "conflicts.json"
    path.write_text(json.dumps(seeds, ensure_ascii=False), encoding="utf-8")
    return path


def test_altered_seed_quote_fails_with_the_conflict_id(kb, evidence, tmp_path):
    def change(seeds):
        citation = seeds[1]["values"][1]["citation"]
        citation["quote"] = citation["quote"].replace("ärztlicher", "aerztlicher")
        seeds[1]["values"][1]["value"] = citation["quote"]

    seeded, _ = conflicts.load_seeds(kb["sources"], altered_seed_file(tmp_path, change))
    candidate = copy.deepcopy(kb)
    candidate["conflicts"] = [c for c in candidate["conflicts"] if c["canton"] is not None] + seeded
    issues = validate.validate_kb(candidate, evidence)
    assert [(issue.id, issue.check) for issue in issues] == [("C-tetanus-after-injury-medical-order", "quote")]
    assert "D02 p4" in issues[0].message


def test_seed_on_the_wrong_page_fails_with_the_conflict_id(kb, evidence, tmp_path):
    def change(seeds):
        seeds[0]["values"][0]["citation"]["page"] = 2

    seeded, _ = conflicts.load_seeds(kb["sources"], altered_seed_file(tmp_path, change))
    issues = [issue for c in seeded for issue in validate.check_conflict(c, kb, {s["id"]: s for s in kb["sources"]}, evidence)]
    assert [(issue.id, issue.check) for issue in issues] == [("C-rsv-adult-age-bands", "quote")]


def test_seed_value_must_be_part_of_its_quote(kb, tmp_path):
    def change(seeds):
        seeds[0]["values"][1]["value"] = "alle Personen ab 60 Jahren"

    with pytest.raises(conflicts.ConflictError, match="C-rsv-adult-age-bands"):
        conflicts.load_seeds(kb["sources"], altered_seed_file(tmp_path, change))


def test_seed_with_unknown_key_or_source_stops(kb, tmp_path):
    with pytest.raises(conflicts.ConflictError):
        conflicts.load_seeds(kb["sources"], altered_seed_file(tmp_path, lambda seeds: seeds[0].update(extra=1)))
    with pytest.raises(conflicts.ConflictError):
        conflicts.load_seeds(
            kb["sources"], altered_seed_file(tmp_path, lambda seeds: seeds[0]["values"][0].update(sourceId="D09"))
        )


def test_altered_table_cell_quote_fails_with_the_conflict_id(kb, evidence):
    candidate = copy.deepcopy(kb)
    target = next(c for c in candidate["conflicts"] if c["id"] == "C-NE-pneumococcal-status")
    target["values"][1]["citation"]["quote"] = "Not in cantonal list"  # the cell says "Allowed"
    issues = validate.validate_kb(candidate, evidence)
    assert [(issue.id, issue.check) for issue in issues] == [("C-NE-pneumococcal-status", "quote")]


def test_conflict_with_canton_xx_fails_with_the_conflict_id(kb, evidence):
    candidate = copy.deepcopy(kb)
    candidate["conflicts"][0]["canton"] = "XX"
    conflict_id = candidate["conflicts"][0]["id"]
    found = {issue.check for issue in validate.validate_kb(candidate, evidence) if issue.id == conflict_id}
    assert {"canton", "shape", "reference"} <= found


# ───────────────────────────── Template keys ─────────────────────────────

# Keys used by `whereToCheck` that src/i18n/answers.ts (back lane) does not have yet.
TEMPLATE_KEYS_TO_ADD = {"check.cantonal_authority", "check.official_document"}


def test_where_to_check_keys_exist_or_are_listed_to_add(kb):
    answers = (ROOT / "src" / "i18n" / "answers.ts").read_text(encoding="utf-8")
    existing = set(re.findall(r'^\s*"([a-z_]+\.[a-z0-9_.]+)": s[<(]', answers, re.M))
    used = {c["whereToCheck"]["key"] for c in kb["conflicts"]}
    assert "check.cantonal_text" in existing
    assert used - existing <= TEMPLATE_KEYS_TO_ADD
    assert used <= existing | TEMPLATE_KEYS_TO_ADD
    for conflict in kb["conflicts"]:
        params = conflict["whereToCheck"]["params"]
        if conflict["whereToCheck"]["key"] == "check.cantonal_authority":
            assert set(params) == {"canton"}
        else:
            assert set(params) == {"title", "url"} and params["url"].startswith("http")


LEGEND_QUOTES = {"Allowed": "erlaubt", "Not in cantonal list": "nicht erlaubt", "Follow-up doses only": "* Nur Folgeimpfungen erlaubt"}


def test_every_pharmasuisse_permission_value_is_cited_from_the_d04_legend(kb):
    seen = 0
    for conflict in kb["conflicts"]:
        for value in conflict["values"]:
            if value["sourceId"] == "D04" and value["value"] in LEGEND_QUOTES:
                seen += 1
                citation = value["citation"]
                assert (citation["docId"], citation["page"], citation["quote"]) == ("D04", 1, LEGEND_QUOTES[value["value"]]), conflict["id"]
    assert seen > 0
