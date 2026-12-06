"""excel.py: the cantonal table and the sources metadata, read without any model."""

from collections import Counter

import pytest

from navkb import constants as C
from navkb import excel


@pytest.fixture(scope="module")
def data() -> dict:
    return excel.read_all()


@pytest.fixture(scope="module")
def rows(data) -> dict:
    return data["cantonPermissions"]


def by_row(rows) -> dict:
    return {row.provenance.row: row for row in rows.values()}


# ───────────────────────────── Rules sheet ─────────────────────────────


def test_208_permissions_26_cantons_times_8_vaccines(rows):
    assert len(rows) == 208
    assert set(rows) == {f"{canton}|{vaccine}" for canton in C.CANTON_CODES for vaccine in C.VACCINE_IDS}
    assert all(key == row.key == f"{row.canton}|{row.vaccine}" for key, row in rows.items())
    assert sorted(row.provenance.row for row in rows.values()) == list(range(2, 210))
    assert {row.provenance.sheet for row in rows.values()} == {"Rules"}


def test_column_e_counts(rows):
    assert Counter(row.code for row in rows.values()) == {"Y": 171, "N": 32, "F": 5}
    assert Counter(row.label for row in rows.values()) == {
        "Allowed": 171,
        "Not in cantonal list": 32,
        "Follow-up doses only": 5,
    }


def test_column_i_pharmasuisse_counts(rows):
    assert Counter(row.pharmasuisse.code for row in rows.values()) == {"Y": 173, "N": 30, "F": 5}
    disagree = sorted(row.provenance.row for row in rows.values() if not row.pharmasuisse.agrees)
    assert disagree == [103, 104]


def test_derived_fields_follow_the_code(rows):
    prescription = {"Y": "none_if_general_conditions", "N": "doctor_only", "F": "doctor_first_dose"}
    for row in rows.values():
        assert row.first_dose_in_pharmacy == (row.code == "Y")
        assert row.follow_up_in_pharmacy == (row.code in ("Y", "F"))
        assert row.prescription == prescription[row.code]
        assert C.PRESCRIPTION_LABELS[row.prescription_raw] == row.prescription


def test_min_age_is_a_number_or_null(rows):
    assert Counter(row.min_age for row in rows.values()) == {16: 175, 65: 1, None: 32}
    assert all(row.min_age is None for row in rows.values() if row.code == "N")
    assert [row.key for row in rows.values() if row.min_age == 65] == ["NE|zoster"]


def test_six_statuses(rows):
    assert Counter(row.evidence for row in rows.values()) == {
        "cantonal_text": 64,
        "cantonal_text+pharmasuisse": 61,
        "pharmasuisse_only": 58,
        "older_cantonal_text+pharmasuisse": 14,
        "cantonal_text_prevails": 8,
        "pharmasuisse_over_general_text": 3,
    }
    assert all(excel.STATUS_EVIDENCE[row.status_raw] == row.evidence for row in rows.values())


def test_rows_reread_in_the_workbook(rows):
    """Rows listed in DATA_MAP §3 ("Lignes relues")."""
    at = by_row(rows)
    assert (at[33].key, at[33].code) == ("BE|rsv", "Y")
    assert [at[n].code for n in range(98, 106)] == ["Y", "Y", "Y", "Y", "Y", "N", "N", "N"]
    assert at[101].key == "NE|zoster" and at[101].min_age == 65
    assert at[103].key == "NE|pneumococcal" and at[103].pharmasuisse.code == "Y"
    assert at[104].key == "NE|meningococcal" and at[104].pharmasuisse.code == "Y"
    assert [(at[n].vaccine, at[n].code) for n in range(181, 186)] == [
        ("zoster", "F"),
        ("dtp_booster", "F"),
        ("pneumococcal", "N"),
        ("meningococcal", "N"),
        ("rsv", "N"),
    ]
    assert (at[190].key, at[190].code) == ("VS|dtp_booster", "Y")
    assert [at[n].key for n in (202, 204, 205, 206, 207)] == [
        "ZH|influenza",
        "ZH|tbe",
        "ZH|zoster",
        "ZH|dtp_booster",
        "ZH|pneumococcal",
    ]
    assert all(at[n].code == "Y" for n in (202, 204, 205, 206, 207))


def test_overview_counts_per_vaccine(rows):
    """Counts of the Overview sheet (Allowed / Follow-up / Not in list), DATA_MAP §3."""
    expected = {
        "influenza": (26, 0, 0),
        "covid19": (26, 0, 0),
        "tbe": (26, 0, 0),
        "zoster": (22, 1, 3),
        "dtp_booster": (23, 2, 1),
        "pneumococcal": (19, 1, 6),
        "meningococcal": (18, 1, 7),
        "rsv": (11, 0, 15),
    }
    for vaccine, counts in expected.items():
        codes = Counter(row.code for row in rows.values() if row.vaccine == vaccine)
        assert (codes["Y"], codes["F"], codes["N"]) == counts, vaccine


def test_overview_sheet_was_compared(data):
    assert data["overviewCheck"] == {"cellsCompared": 208, "mismatches": 0}


def test_source_ids(rows, data):
    known = {source.id for source in data["sources"]}
    for row in rows.values():
        assert set(row.source_ids) <= known
        assert row.source_ids[0] in (f"CANTON_{row.canton}", "D04")
    # six cantons rest on the pharmaSuisse overview only
    only_d04 = {row.canton for row in rows.values() if row.source_ids == ["D04"]}
    assert only_d04 == {"AI", "JU", "NW", "OW", "SH", "VD"}
    # "pharmaSuisse only" rows whose URL is a cantonal text: D04 is added (provenance mismatch)
    mismatch = sorted(
        row.provenance.row
        for row in rows.values()
        if row.evidence == "pharmasuisse_only" and row.source_ids[0].startswith("CANTON_")
    )
    assert mismatch == [67, 69, 70, 71, 125, 127, 165, 167, 168, 169]
    assert all("D04" in rows[key].source_ids for key in rows if rows[key].provenance.row in mismatch)


# ───────────────────────────── Source date ─────────────────────────────


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("05.09.2023", ("2023-09-05", "day", None, None, None)),
        ("05.2026", ("2026-05", "month", None, None, None)),
        ("06.2026 (v5.0)", ("2026-06", "month", None, "v5.0", None)),
        ("2024", ("2024", "year", None, None, None)),
        ("21.12.2023 (in force 01.01.2024)", ("2023-12-21", "day", "2024-01-01", None, None)),
        ("Undated page (checked 02.12.2026)", (None, "unknown", None, None, "2026-12-02")),
    ],
)
def test_source_date_six_formats(raw, expected):
    parsed = excel.parse_source_date(raw)
    assert parsed.raw == raw
    assert (parsed.date, parsed.precision, parsed.in_force, parsed.version, parsed.checked_on) == expected


@pytest.mark.parametrize("raw", ["", "5.9.2023", "2023-09-05", "September 2023", "31.02.2026", "13.2026"])
def test_source_date_unknown_format_stops(raw):
    with pytest.raises(ValueError):
        excel.parse_source_date(raw)


def test_every_source_date_of_the_table_is_parsed(rows):
    assert len({row.source_date.raw for row in rows.values()}) == 20
    assert Counter(row.source_date.precision for row in rows.values()) == {
        "day": 176,
        "month": 16,
        "year": 8,
        "unknown": 8,
    }


# ───────────────────────────── Cantons, National_2027, Sources ─────────────────────────────


def test_cantons_sheet(data):
    cantons = data["cantons"]
    assert set(cantons) == set(C.CANTON_CODES)
    assert cantons["NE"].provenance.row == 14 and cantons["ZH"].provenance.row == 27
    assert {code for code, info in cantons.items() if info.flags.pre_reform_statement} == {"GE", "TI"}
    assert {code for code, info in cantons.items() if info.flags.assumed_conditions} == {
        "AI",
        "JU",
        "NW",
        "OW",
        "SH",
        "VD",
    }
    assert {code for code, info in cantons.items() if info.source_id == "D04"} == {"AI", "JU", "NW", "OW", "SH", "VD"}
    assert cantons["ZG"].source_date.in_force == "2024-01-01"


def test_national_rules(data):
    rules = {rule.id: rule for rule in data["nationalRules"]}
    assert len(rules) == 8
    assert [rule.provenance.row for rule in data["nationalRules"]] == list(range(2, 10))
    assert {rule.id: rule.source_id for rule in data["nationalRules"]} == {
        "N-reform": "D03",
        "N-examples": "D03",
        "N-min-age": "D03",
        "N-medical-order": "D03",
        "N-cantons-role": "D03",
        "N-qualification": "D03",
        "N-franchise": "D02",
        "N-reimbursed-indications": "L04",
    }
    assert rules["N-franchise"].effective_from == "2026-01-01"
    assert all(rule.effective_from == "2027-01-01" for rule in rules.values() if rule.id != "N-franchise")
    items = rules["N-medical-order"].items
    assert len(items) == 7
    assert "; ".join(item.text for item in items) == rules["N-medical-order"].rule_text
    assert all(rule.items is None for rule in rules.values() if rule.id != "N-medical-order")
    assert "A pharmacist can only bill what the canton allows" in rules["N-cantons-role"].rule_text


def test_split_source_cell():
    assert excel.split_source_cell("BAG – Kommentar (AS 2026 336): https://example.org/a: b.pdf") == (
        "BAG – Kommentar (AS 2026 336)",
        "https://example.org/a: b.pdf",
    )
    assert excel.split_source_cell("https://example.org/page") == ("", "https://example.org/page")
    assert excel.split_source_cell("no link here") == ("no link here", None)


def test_sources(data):
    sources = {source.id: source for source in data["sources"]}
    assert len(sources) == len(data["sources"]) == 32
    assert [s for s in sources if not s.startswith("CANTON_")] == [
        "D01", "D02", "D03", "D04", "D05", "D06", "D07", "T01", "L01", "L02", "L03", "L04",
    ]  # fmt: skip
    assert len([s for s in sources if s.startswith("CANTON_")]) == 20
    assert {s: sources[s].version_date for s in ("D01", "D02", "D03", "D04", "D05", "D06", "D07", "T01", "L01")} == {
        "D01": "2026-02",
        "D02": "2027-01-01",
        "D03": "2026-06-24",
        "D04": "2026-11-11",
        "D05": "2026-09-29",
        "D06": "2026-02",  # "Février 2026"
        "D07": "2026-02",  # "Febbraio 2026"
        "T01": "2026-12-02",
        "L01": None,
    }
    for doc in ("D01", "D02", "D03", "D04", "D05", "D06", "D07", "T01"):
        assert sources[doc].file and len(sources[doc].sha256) == 64
        assert sources[doc].origin == "metadata"
    assert sources["T01"].url is None and sources["T01"].file == "02_Cantonal_table.xlsx"
    assert sources["L02"].file is None and sources["L02"].url.startswith("https://")
    assert sources["CANTON_NE"].origin == "synthesized_from_cantons_sheet"
    assert sources["CANTON_NE"].provenance.sheet == "Cantons"


def test_booklet_rows_stay_out_of_the_sources(data):
    assert len(data["bookletRows"]) == 28  # B1-B5, B7-B11, R1, R2 (pack of 05.12)
    assert {row.id for row in data["bookletRows"]} >= {"B10.1", "B11.3", "R1.1", "R2.2"}
    assert not any(source.id.startswith("B") for source in data["sources"])
    assert not any("booklet" in (source.file or "").lower() for source in data["sources"])


def test_version_date_month_names_in_german_french_and_italian():
    assert excel.parse_version_date("Februar 2026") == "2026-02"
    assert excel.parse_version_date("Février 2026") == "2026-02"
    assert excel.parse_version_date("Febbraio 2026") == "2026-02"
