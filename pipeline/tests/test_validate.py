"""validate.py: a valid candidate passes; every kind of fault is reported WITH the id of the row."""

import copy

import pytest

from navkb import validate
from navkb.candidate import assemble
from navkb.cite import pdf_citation, table_citation

# Passages read on the pages (D01 p43 §5a, D02 p6 §4.6). Test rows only: they never reach knowledge.json.
QUOTE_SPACING = "können sie gleichzeitig oder mit einem Mindestabstand von 4 Wochen verabreicht werden"
QUOTE_SITES = "müssen an verschiedenen Stellen appliziert und dürfen keinesfalls gemischt werden"
QUOTE_AGE = "Personen ab 65 Jahren"


@pytest.fixture(scope="module")
def evidence(text_index) -> validate.Evidence:
    return validate.Evidence.from_pack(extract=False)


@pytest.fixture(scope="module")
def base_kb() -> dict:
    return assemble()


@pytest.fixture()
def kb(base_kb) -> dict:
    return copy.deepcopy(base_kb)


@pytest.fixture()
def sources(base_kb) -> dict:
    return {source["id"]: source for source in base_kb["sources"]}


def rule(rule_id: str, rule_type: str, params: dict, citations: list[dict], **overrides) -> dict:
    row = {
        "id": rule_id,
        "type": rule_type,
        "layer": "recommendation",
        "vaccine": "influenza",
        "validFrom": None,
        "validTo": None,
        "citations": citations,
        "templateKey": "reason.test",
        "reviewStatus": "validated",
        "reviewedBy": None,
        "reviewedAt": None,
        "notes": None,
        "params": params,
    }
    row.update(overrides)
    return row


def interval_rule(sources, weeks=4, quote=QUOTE_SPACING, page=43, **overrides) -> dict:
    params = {
        "sinceEvents": ["last_dose_same_vaccine"],
        "priorProductClasses": [],
        "minInterval": {"weeks": weeks},
        "exceptionInterval": None,
    }
    return rule("TEST.INTERVAL", "interval", params, [pdf_citation(sources["D01"], page, quote, "5a")], **overrides)


def age_rule(sources, min_age=65, **overrides) -> dict:
    params = {"scope": "insurance", "minAgeYears": min_age, "maxAgeYearsExclusive": None, "level": "basic"}
    return rule("TEST.AGE", "age_range", params, [pdf_citation(sources["D02"], 6, QUOTE_AGE, "4.6")], **overrides)


def permission_rule(sources, canton="NE") -> dict:
    params = {"canton": canton, "excludedSituations": [], "unlessPrescribed": [], "assumedByTableAuthor": False}
    citation = table_citation(sources["T01"], "Cantons", 14, "General conditions", "Persons at least 16 without particular risks (healthy).")
    return rule("TEST.PERMISSION", "pharmacy_permission", params, [citation], layer="permission", vaccine="*")


def issues_for(kb, evidence, row_id):
    return [issue for issue in validate.validate_kb(kb, evidence) if issue.id == row_id]


def checks(issues) -> set[str]:
    return {issue.check for issue in issues}


# ───────────────────────────── Positive ─────────────────────────────


def test_candidate_from_the_pack_is_valid(kb, evidence):
    assert validate.validate_kb(kb, evidence) == []


def test_valid_rules_pass(kb, evidence, sources):
    kb["rules"] = [interval_rule(sources), age_rule(sources), permission_rule(sources)]
    kb["quoteVariants"] = []  # the passages in other languages belong to the rules replaced above
    assert validate.validate_kb(kb, evidence) == []


def test_report_counts_rows_and_citations(kb, evidence, sources):
    kb["rules"] = [interval_rule(sources), age_rule(sources)]
    result = validate.report(kb, [])
    assert result["ok"] is True
    assert result["checked"]["rules"] == 2
    assert result["checked"]["cantonPermissions"] == 208


# ───────────────────────────── Negatives required by block B1 ─────────────────────────────


def test_altered_quote_fails_with_the_rule_id(kb, evidence, sources):
    altered = QUOTE_SPACING.replace("4 Wochen", "6 Wochen")
    kb["rules"] = [interval_rule(sources, weeks=6, quote=altered)]
    found = issues_for(kb, evidence, "TEST.INTERVAL")
    assert checks(found) == {"quote"}
    assert "D01 p43" in found[0].message


def test_one_missing_word_in_the_quote_fails(kb, evidence, sources):
    kb["rules"] = [interval_rule(sources, quote=QUOTE_SPACING.replace("gleichzeitig oder ", ""))]
    assert checks(issues_for(kb, evidence, "TEST.INTERVAL")) == {"quote"}


def test_known_limit_a_truncated_quote_is_still_verbatim(kb, evidence, sources):
    """The validator proves that a passage exists, not that it was not cut: "Keine Kostenübernahme ..."
    without its first word is still found on the page. Catching that is the job of the sceptic and of
    the human review (block B2), not of this check."""
    cut = "Kostenübernahme der RSV-Impfung für erwachsene Personen"
    row = rule("TEST.CUT", "refer_to_doctor", {"whenAny": [], "effect": "refer"}, [pdf_citation(sources["D02"], 21, cut, "4.20")])
    kb["rules"] = [row]
    assert issues_for(kb, evidence, "TEST.CUT") == []


def test_wrong_page_fails_with_the_rule_id(kb, evidence, sources):
    kb["rules"] = [interval_rule(sources, page=42)]
    found = issues_for(kb, evidence, "TEST.INTERVAL")
    assert checks(found) == {"quote"}
    assert "D01 p42" in found[0].message


def test_page_outside_the_document_fails(kb, evidence, sources):
    kb["rules"] = [interval_rule(sources, page=51)]
    assert checks(issues_for(kb, evidence, "TEST.INTERVAL")) == {"page"}
    kb["rules"] = [interval_rule(sources, page=None)]
    assert "page" in checks(issues_for(kb, evidence, "TEST.INTERVAL"))


def test_canton_xx_fails_with_the_rule_id(kb, evidence, sources):
    kb["rules"] = [permission_rule(sources, canton="XX")]
    found = issues_for(kb, evidence, "TEST.PERMISSION")
    assert {"canton", "shape"} <= checks(found)
    assert any("'XX'" in issue.message for issue in found)


def test_number_absent_from_the_quotes_fails_with_the_rule_id(kb, evidence, sources):
    kb["rules"] = [interval_rule(sources, weeks=6)]  # the quote says 4 weeks
    found = issues_for(kb, evidence, "TEST.INTERVAL")
    assert checks(found) == {"numbers"}
    assert "number 6" in found[0].message
    kb["rules"] = [age_rule(sources, min_age=60)]  # the quote says 65
    found = issues_for(kb, evidence, "TEST.AGE")
    assert checks(found) == {"numbers"} and "number 60" in found[0].message


# ───────────────────────────── Other negatives ─────────────────────────────


def test_unknown_document_fails(kb, evidence, sources):
    broken = interval_rule(sources)
    broken["citations"][0]["docId"] = "D09"
    kb["rules"] = [broken]
    assert "doc_id" in checks(issues_for(kb, evidence, "TEST.INTERVAL"))


def test_citation_metadata_must_be_the_source_metadata(kb, evidence, sources):
    broken = interval_rule(sources)
    broken["citations"][0]["version"] = "Stand März 2026"
    broken["citations"][0]["date"] = "2026-03"
    kb["rules"] = [broken]
    found = issues_for(kb, evidence, "TEST.INTERVAL")
    assert checks(found) == {"metadata"} and len(found) == 2


def test_unknown_vaccine_fails(kb, evidence, sources):
    kb["rules"] = [interval_rule(sources, vaccine="yellow_fever")]
    assert {"vaccine", "shape"} <= checks(issues_for(kb, evidence, "TEST.INTERVAL"))


def test_params_must_match_the_rule_type(kb, evidence, sources):
    broken = interval_rule(sources)
    broken["params"]["minAgeYears"] = 4  # not a field of "interval"
    kb["rules"] = [broken]
    assert "shape" in checks(issues_for(kb, evidence, "TEST.INTERVAL"))
    broken = age_rule(sources)
    broken["params"]["minAgeYears"] = "65"  # a string is not a number
    kb["rules"] = [broken]
    assert "shape" in checks(issues_for(kb, evidence, "TEST.AGE"))


def test_dates(kb, evidence, sources):
    kb["rules"] = [interval_rule(sources, validFrom="2027-01-01", validTo="2026-12-31")]
    assert checks(issues_for(kb, evidence, "TEST.INTERVAL")) == {"dates"}
    kb["rules"] = [interval_rule(sources, validFrom="2027-02-30")]
    assert "shape" in checks(issues_for(kb, evidence, "TEST.INTERVAL"))
    kb["rules"] = [interval_rule(sources, validFrom="01.01.2027")]
    assert "shape" in checks(issues_for(kb, evidence, "TEST.INTERVAL"))


def test_approved_needs_a_reviewer(kb, evidence, sources):
    kb["rules"] = [interval_rule(sources, reviewStatus="approved")]
    assert checks(issues_for(kb, evidence, "TEST.INTERVAL")) == {"review"}
    kb["rules"] = [interval_rule(sources, reviewStatus="approved", reviewedBy="B", reviewedAt="2026-12-05")]
    assert issues_for(kb, evidence, "TEST.INTERVAL") == []


def test_duplicate_ids_fail(kb, evidence, sources):
    kb["rules"] = [interval_rule(sources), interval_rule(sources)]
    assert "unique_id" in checks(issues_for(kb, evidence, "TEST.INTERVAL"))


def test_rule_without_citation_fails(kb, evidence, sources):
    kb["rules"] = [interval_rule(sources) | {"citations": []}]
    assert {"quote", "shape", "numbers"} <= checks(issues_for(kb, evidence, "TEST.INTERVAL"))


def test_table_citation_must_equal_the_cell(kb, evidence, sources):
    good = permission_rule(sources)
    kb["rules"] = [good]
    assert issues_for(kb, evidence, "TEST.PERMISSION") == []
    for change in (
        {"quote": "Persons at least 16 without particular risks"},  # a part of the cell is not the cell
        {"section": "Second check"},  # another column
        {"provenance": {"file": "02_Cantonal_table.xlsx", "sheet": "Cantons", "row": 15, "page": None}},
        {"provenance": None},
    ):
        broken = copy.deepcopy(good)
        broken["citations"][0].update(change)
        kb["rules"] = [broken]
        assert "quote" in checks(issues_for(kb, evidence, "TEST.PERMISSION")), change


def test_source_without_text_in_the_pack_cannot_be_quoted(kb, evidence, sources):
    broken = interval_rule(sources)
    canton = sources["CANTON_NE"]
    broken["citations"] = [pdf_citation(canton, 1, "Liste des vaccins", None, "fr")]
    kb["rules"] = [broken]
    found = issues_for(kb, evidence, "TEST.INTERVAL")
    assert "quote" in checks(found)
    assert any("not in the pack" in issue.message for issue in found)


def test_permission_row_faults_carry_the_key(kb, evidence):
    kb["cantonPermissions"]["NE|zoster"]["canton"] = "XX"
    found = issues_for(kb, evidence, "NE|zoster")
    assert {"canton", "shape", "reference"} <= checks(found)


def test_permission_with_unknown_source_or_conflict(kb, evidence):
    kb["cantonPermissions"]["ZH|rsv"]["sourceIds"] = ["CANTON_ZH", "D99"]
    kb["cantonPermissions"]["ZH|rsv"]["conflictIds"] = ["C-does-not-exist"]
    assert {"doc_id", "reference", "shape"} <= checks(issues_for(kb, evidence, "ZH|rsv"))


def test_top_level_fields(kb, evidence):
    kb["dataFreezeDate"] = "02.12.2026"
    kb["surprise"] = True
    found = issues_for(kb, evidence, "knowledgeBase")
    assert len(found) == 2 and checks(found) == {"shape"}


def test_numbers_helper():
    params = {"a": 4, "b": [1, 2.5, [6, 12]], "c": True, "d": "10", "citation": {"page": 99}, "e": None}
    assert sorted(validate.numbers_in(params)) == [1, 2.5, 4, 6, 12]
    assert validate.numbers_of_quote("alle 10 Jahre, 0,5 ml, ≥ 65") == {10, 0.5, 65}
