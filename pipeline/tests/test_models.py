"""The pydantic mirror must stay aligned with src/lib/contracts.ts and src/knowledge/schema.ts."""

import re

import pytest
from pydantic import ValidationError

from navkb import constants as C
from navkb import models as M
from navkb.paths import ROOT

CONTRACTS = (ROOT / "src" / "lib" / "contracts.ts").read_text(encoding="utf-8")
SCHEMA = (ROOT / "src" / "knowledge" / "schema.ts").read_text(encoding="utf-8")


def ts_const_list(source: str, name: str) -> tuple[str, ...]:
    """Members of `export const NAME = [ "a", "b", ... ] as const;`."""
    match = re.search(rf"export const {name} = \[(.*?)\] as const", source, re.S)
    assert match, f"{name} not found"
    return tuple(re.findall(r'"([^"]+)"', match.group(1)))


def zod_keys(source: str, const_name: str) -> set[str]:
    """Top-level keys of `const NAME = z.strictObject({ ... })` (optionally `z\n.strictObject`)."""
    match = re.search(rf"const {const_name} = z\s*\.strictObject\(\{{", source)
    assert match, f"{const_name} not found"
    keys: set[str] = set()
    depth = 1  # number of open brackets of any kind inside the object literal
    position = match.end()
    at_key = True  # only at depth 1, right after "{" or ","
    while depth > 0:
        char = source[position]
        if char in "{([":
            depth += 1
        elif char in "})]":
            depth -= 1
        elif depth == 1 and char == ",":
            at_key = True
        elif depth == 1 and at_key and (char.isalpha() or char == "_"):
            word = re.match(r"\w+", source[position:]).group(0)
            keys.add(word)
            position += len(word) - 1
            at_key = False
        position += 1
    return keys


def aliases(model: type[M.Model]) -> set[str]:
    return {field.alias or name for name, field in model.model_fields.items()}


def test_closed_lists_match_typescript():
    assert C.VACCINE_IDS == ts_const_list(CONTRACTS, "VACCINE_IDS")
    assert set(C.CANTON_CODES) == set(ts_const_list(CONTRACTS, "CANTON_CODES"))
    assert len(C.CANTON_CODES) == 26
    assert C.RULE_TYPES == ts_const_list(CONTRACTS, "RULE_TYPES")
    assert C.SITUATION_FLAGS == ts_const_list(SCHEMA, "SITUATION_FLAGS")
    assert C.CLINICAL_KEYS == ts_const_list(SCHEMA, "CLINICAL_KEYS")
    assert C.ANTIGENS == ts_const_list(SCHEMA, "ANTIGENS")


def test_vaccine_labels_match_typescript():
    for label, vaccine in C.VACCINE_LABELS.items():
        assert f'"{label}"' in SCHEMA
        assert vaccine in C.VACCINE_IDS
    assert sorted(C.VACCINE_LABELS.values()) == sorted(C.VACCINE_IDS)


@pytest.mark.parametrize(
    ("zod_name", "model"),
    [
        ("source", M.Source),
        ("citation", M.Citation),
        ("provenance", M.Provenance),
        ("sourceDate", M.SourceDate),
        ("cantonPermission", M.CantonPermission),
        ("cantonInfo", M.CantonInfo),
        ("nationalRule", M.NationalRule),
        ("conflict", M.Conflict),
        ("brandMapping", M.BrandMapping),
        ("glossaryEntry", M.GlossaryEntry),
        ("patientExplainer", M.PatientExplainer),
        ("changeLogEntry", M.ChangeLogEntry),
        ("knowledgeBase", M.KnowledgeBase),
    ],
)
def test_object_keys_match_zod(zod_name, model):
    assert aliases(model) == zod_keys(SCHEMA, zod_name)


def test_every_rule_type_has_a_model():
    rule_models = M.Rule.__args__[0].__args__  # Annotated[Union[...]]
    types = {model.model_fields["type"].annotation.__args__[0] for model in rule_models}
    assert types == set(C.RULE_TYPES)
    base_keys = set(re.findall(r"^\s{2}(\w+):", re.search(r"const ruleBaseShape = \{(.*?)\n\};", SCHEMA, re.S).group(1), re.M))
    assert aliases(M.RuleBase) == base_keys


def test_strict_and_forbid():
    good = {"file": "02_Cantonal_table.xlsx", "sheet": "Rules", "row": 101, "page": None}
    assert M.dump(M.Provenance.model_validate(good)) == good
    with pytest.raises(ValidationError):
        M.Provenance.model_validate({**good, "row": "101"})  # no string -> number coercion
    with pytest.raises(ValidationError):
        M.Provenance.model_validate({**good, "extra": 1})  # unknown key
    with pytest.raises(ValidationError):
        M.Provenance.model_validate({"file": "x", "sheet": None, "row": None})  # nullable is still required


def test_dates_and_doc_ids():
    assert M.check_iso_date("2026-12-05") == "2026-12-05"
    with pytest.raises(ValueError):
        M.check_iso_date("2026-02-30")
    assert M.check_partial_iso_date("2026-02") == "2026-02"
    assert M.check_partial_iso_date("2024") == "2024"
    with pytest.raises(ValueError):
        M.check_partial_iso_date("2026-13")
    assert M.check_doc_id("CANTON_NE") == "CANTON_NE"
    with pytest.raises(ValueError):
        M.check_doc_id("CANTON_XX")
    with pytest.raises(ValueError):
        M.check_doc_id("B1.1")


def test_optional_keys_are_omitted_and_nulls_kept():
    text = M.LocalizedText.model_validate({"de": "a", "fr": "b"})
    assert M.dump(text) == {"de": "a", "fr": "b"}
