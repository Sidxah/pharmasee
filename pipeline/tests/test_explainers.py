"""explainers.py (T20): Part A patient texts, pipeline/patient_texts/<vaccine>.<de|fr>.md -> patientExplainers."""

import pytest

from navkb import constants as C
from navkb import explainers, validate
from navkb.candidate import assemble

BRANDS = (
    "Shingrix", "Boostrix", "Revaxis", "Pneumovax", "Comirnaty", "Spikevax", "Vaxigrip", "Efluelda",
    "FSME-Immun", "Encepur", "Menveo", "Bexsero", "Abrysvo", "Arexvy", "Prevenar", "Nimenrix", "Fluarix",
)


@pytest.fixture(scope="module")
def rows() -> list[dict]:
    return explainers.load_explainers()


@pytest.fixture(scope="module")
def evidence(text_index) -> validate.Evidence:
    return validate.Evidence.from_pack(extract=False)


def test_every_vaccine_has_de_and_fr_text(rows):
    assert sorted(row["vaccine"] for row in rows) == sorted(C.VACCINE_IDS)
    for row in rows:
        for field in ("protectsAgainst", "whyRecommended"):
            assert row[field]["de"].strip() and row[field]["fr"].strip(), (row["vaccine"], field)
        assert row["citations"], row["vaccine"]


def test_every_explainer_citation_passes_the_validator(rows, evidence):
    sources = {source["id"]: source for source in assemble()["sources"]}
    issues = [
        issue
        for row in rows
        for citation in row["citations"]
        for issue in validate.check_citation(citation, f"patientExplainers.{row['vaccine']}", sources, evidence)
    ]
    assert issues == []


def test_no_brand_name_from_the_booklets_appears(rows):
    for row in rows:
        texts = [row[field][lang] for field in ("protectsAgainst", "whyRecommended", "nextStep") if row[field] for lang in ("de", "fr")]
        for brand in BRANDS:
            assert not any(brand.lower() in text.lower() for text in texts), (row["vaccine"], brand)


def test_side_effects_are_null_without_a_citation(rows):
    assert all(row["sideEffects"] is None for row in rows)


def test_drafts_until_a_person_reviews_them(rows):
    assert all(row["status"] == "draft" and row["reviewedBy"] is None and row["reviewedAt"] is None for row in rows)


def test_a_missing_language_file_is_an_error(tmp_path):
    (tmp_path / "zoster.de.md").write_text("## protectsAgainst\nx\n## whyRecommended\ny\n## citations\n- D01 p15 | Herpes Zoster\n")
    with pytest.raises(explainers.ExplainerError):
        explainers.load_explainers(tmp_path, vaccines=("zoster",))


def test_the_candidate_holds_the_explainers():
    assert len(assemble()["patientExplainers"]) == len(C.VACCINE_IDS)
