"""Passages in the other languages (pipeline/translations/quotes.jsonl -> quoteVariants): display only,
but an official passage must be verbatim on its page and a translation must keep every number."""

import copy
import json

import pytest

from navkb import validate, variants
from navkb.candidate import assemble
from navkb.cite import pdf_citation


@pytest.fixture(scope="module")
def evidence(text_index) -> validate.Evidence:
    return validate.Evidence.from_pack(extract=False)


@pytest.fixture(scope="module")
def base_kb() -> dict:
    return assemble()


@pytest.fixture()
def kb(base_kb) -> dict:
    return copy.deepcopy(base_kb)


def variant_issues(kb, evidence):
    return [issue for issue in validate.validate_kb(kb, evidence) if issue.id.startswith("quoteVariants.")]


def official(kb) -> dict:
    return next(v for v in kb["quoteVariants"] if v["official"])


def a_table_passage(kb) -> dict:
    """A cited cell of the cantonal table that holds words and a number."""
    cited = variants.cited_passages(kb)
    doc_id, page, quote = next(key for key in sorted(cited, key=str) if key[0] == "T01" and "65" in key[2] and " " in key[2])
    return {"docId": doc_id, "page": page, "quote": quote}


def test_the_file_of_the_repository_is_valid(kb, evidence):
    assert kb["quoteVariants"], "pipeline/translations/quotes.jsonl holds no passage"
    assert variant_issues(kb, evidence) == []


def test_an_official_passage_carries_the_metadata_of_its_own_document(kb):
    by_id = {source["id"]: source for source in kb["sources"]}
    for variant in kb["quoteVariants"]:
        if variant["official"]:
            citation, source = variant["citation"], by_id[variant["citation"]["docId"]]
            assert citation["docId"] != variant["of"]["docId"]
            assert (citation["title"], citation["version"], citation["date"], citation["url"]) == (
                source["title"], source["dateVersionRaw"], source["versionDate"], source["url"])
            assert citation["quote"] == variant["quote"] and citation["quoteLang"] == variant["lang"]


def test_one_changed_character_in_an_official_passage_fails(kb, evidence):
    variant = official(kb)
    variant["quote"] = variant["citation"]["quote"] = variant["quote"][:-1] + ("x" if variant["quote"][-1] != "x" else "y")
    assert "quote" in {issue.check for issue in variant_issues(kb, evidence)}


def test_an_official_passage_on_the_wrong_page_fails(kb, evidence):
    variant = official(kb)
    variant["citation"]["page"] = variant["citation"]["page"] % 40 + 1
    assert {issue.check for issue in variant_issues(kb, evidence)} & {"quote", "page"}


def test_a_translation_must_keep_every_number(kb, evidence):
    of = a_table_passage(kb)
    good = {"of": of, "lang": "fr", "quote": of["quote"], "official": False, "citation": None}
    kb["quoteVariants"] = [v for v in kb["quoteVariants"] if not (v["of"] == of and v["lang"] == "fr")] + [good]
    assert variant_issues(kb, evidence) == []
    good["quote"] = of["quote"].replace("65", "56")
    assert [issue.check for issue in variant_issues(kb, evidence)] == ["numbers"]


def test_a_passage_that_no_citation_holds_fails(kb, evidence):
    variant = official(kb)
    variant["of"]["quote"] += " (edited)"
    assert [issue.check for issue in variant_issues(kb, evidence)] == ["variant"]


def test_two_passages_for_the_same_language_fail(kb, evidence):
    kb["quoteVariants"].append(copy.deepcopy(official(kb)))
    assert "variant" in {issue.check for issue in variant_issues(kb, evidence)}


def test_a_translation_carries_no_citation_and_an_official_passage_needs_one(kb, evidence):
    variant = official(kb)
    variant["official"] = False
    assert "variant" in {issue.check for issue in variant_issues(kb, evidence)}
    variant["official"], variant["citation"] = True, None
    assert "variant" in {issue.check for issue in variant_issues(kb, evidence)}


def test_load_builds_the_citation_from_the_source_metadata(tmp_path, base_kb):
    by_id = {source["id"]: source for source in base_kb["sources"]}
    row = {"of": {"docId": "D01", "page": 15, "quote": "x"}, "lang": "fr", "official": True, "quote": "y",
           "source": {"docId": "D06", "page": 15, "section": None}}
    path = tmp_path / "quotes.jsonl"
    path.write_text(json.dumps(row) + "\n", encoding="utf-8")
    [variant] = variants.load(by_id, path)
    assert variant["citation"] == pdf_citation(by_id["D06"], 15, "y", None, quote_lang="fr")
    assert variants.load(by_id, tmp_path / "missing.jsonl") == []


def test_a_malformed_row_names_its_line(tmp_path, base_kb):
    by_id = {source["id"]: source for source in base_kb["sources"]}
    path = tmp_path / "quotes.jsonl"
    path.write_text('{"of": {"docId": "D01", "page": 15, "quote": "x"}, "lang": "fr"}\n', encoding="utf-8")
    with pytest.raises(variants.VariantError) as error:
        variants.load(by_id, path)
    assert error.value.row_id == "quoteVariants.line1"


def test_the_report_counts_passages_with_and_without_the_other_language(kb, evidence):
    result = validate.report(kb, validate.validate_kb(kb, evidence))
    plan = result["passagesByLanguage"]["D01"]["fr"]
    assert plan["with"] > 0 and plan["with"] + plan["without"] == sum(1 for key in variants.cited_passages(kb) if key[0] == "D01")
    for row in result["officialNumberDifferences"]:
        assert row["storedOnly"] != row["hereOnly"]
