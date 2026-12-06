"""Brand -> antigens table (#52) from the Swissmedic list of authorised vaccines (source S01)."""

import pytest
from pydantic import ValidationError

from navkb import brands
from navkb.metadata import cell_text
from navkb.models import BrandMapping, dump
from navkb.validate import Evidence, check_citation

import openpyxl


@pytest.fixture(scope="module")
def rows():
    return {m.key: dump(m) for m in brands.mappings()}


@pytest.fixture(scope="module")
def evidence():
    book = openpyxl.load_workbook(brands.SWISSMEDIC_VACCINES, data_only=True)
    return Evidence(
        page_text=lambda doc, page: "",
        page_counts={},
        table_cell=lambda sheet, row, column: None,
        letter_cell=lambda file, sheet, row, column: cell_text(book[sheet][f"{column}{row}"].value),
    )


@pytest.fixture(scope="module")
def sources():
    return {"S01": dump(brands.source())}


def test_every_citation_equals_its_cell(rows, sources, evidence):
    issues = [i for key, row in rows.items() for c in row["citations"] for i in check_citation(c, key, sources, evidence)]
    assert issues == []


def test_brand_row_with_altered_quote_fails_with_its_id(rows, sources, evidence):
    citation = dict(rows["spikevax"]["citations"][1], quote="J07BB02")  # the influenza code instead of COVID-19
    issues = check_citation(citation, "brandMappings.spikevax", sources, evidence)
    assert [i.id for i in issues] == ["brandMappings.spikevax"]


def test_unknown_antigen_code_is_rejected():
    with pytest.raises(ValidationError):
        BrandMapping(key="x", match_raw=["x"], label_descriptor_seen=None, antigens=["smallpox"], product_class=None,
                     is_live_vaccine=None, status="sourced", citations=[], notes=None)


def test_longest_name_wins_and_combinations_stay_apart(rows):
    assert rows["boostrix"]["antigens"] == ["pertussis", "diphtheria", "tetanus"]
    assert "polio" in rows["boostrix_polio"]["antigens"]
    assert "hib" not in rows["infanrix_dtpa_ipv"]["antigens"]  # "Infanrix DTPa-IPV+Hib" is another product
    assert rows["spikevax"]["antigens"] == ["covid19"] and rows["comirnaty"]["antigens"] == ["covid19"]


def test_brand_not_in_the_list_stays_to_be_sourced(rows):
    assert rows["mencevax"]["status"] == "TO_BE_SOURCED" and rows["mencevax"]["antigens"] is None


def test_variant_spellings_are_kept_on_one_row(rows):
    assert rows["fsme_immun"]["matchRaw"] == ["FSME-Immun", "FSME Immun"]


def test_malformed_column_is_an_issue_not_a_crash(rows, sources, evidence):
    citation = dict(rows["spikevax"]["citations"][0], section="Name")
    issues = check_citation(citation, "brandMappings.spikevax", sources, evidence)
    assert [i.check for i in issues] == ["quote"]


def test_sourced_brand_antigens_must_follow_its_atc_code(rows):
    from navkb.validate import check_brand_antigens

    assert check_brand_antigens(rows["spikevax"], "s") == []
    wrong = dict(rows["spikevax"], antigens=["influenza"])
    assert [i.check for i in check_brand_antigens(wrong, "s")] == ["brand"]


def test_every_j07_product_has_a_row_with_its_own_class(rows):
    assert rows["sm_vaxigriptetra"]["antigens"] == ["influenza"]
    assert rows["sm_prevenar_20"]["productClass"] == "PCV20" and rows["sm_pneumovax_23"]["productClass"] == "PPV23"
    assert rows["prevenar"]["productClass"] is None  # 13 and 20 differ: the family does not choose
    assert "hib" in rows["sm_infanrix_dtpa_ipv_hib"]["antigens"]


def test_product_names_drop_strength_and_dosage_form():
    assert brands.product_name("Comirnaty XFG (30 Mikrogramm)  Injektionsdispersion in einer Fertigspritze") == "Comirnaty XFG"
    assert brands.product_name("Efluelda Tetra 0.7 ml, Injektionssuspension") == "Efluelda Tetra"
