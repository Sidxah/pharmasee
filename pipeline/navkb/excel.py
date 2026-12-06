"""Step 2 of pipeline 1: the two workbooks of the pack -> typed rows. Plain Python, NO model.

02_Cantonal_table.xlsx
  Rules (208 rows = 26 cantons x 8 vaccines) -> cantonPermissions  (key = canton|vaccineId)
  Cantons (26 rows)                          -> cantons + one synthesized source CANTON_xx per cantonal text
  National_2027 (8 rows)                     -> nationalRules
  Overview                                   -> control only (its cells are formulas over Rules)
04_Sources_metadata.xlsx
  Sources                                    -> sources D01..D07, T01, L01..L04 (+ booklet rows, kept
                                                out of knowledge.json: see `read_sources`)

Rules of this module:
- columns are found by header name; an unknown label, status or date format STOPS the build
  (explicit tables in constants.py and below, never a guess);
- the key is rebuilt from column B and column D (column A is a formula);
- every row keeps its provenance {file, sheet, row, page: null}.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

import openpyxl

from . import constants as C
from .errors import PipelineError
from .metadata import MetadataRow, cell_text, header_index, read_metadata_rows, sha256_of
from .models import (
    CantonFlags,
    CantonInfo,
    CantonPermission,
    NationalRule,
    NationalRuleItem,
    PharmaSuisseCell,
    Provenance,
    Source,
    SourceDate,
    dump,
)
from .paths import BUILD_DIR, CANTONAL_TABLE, SOURCES_METADATA, data_relative

RULES_HEADERS = (
    "Key",
    "Canton",
    "Canton name",
    "Vaccine",
    "Pharmacist may vaccinate",
    "Min. age",
    "Prescription needed",
    "Vaccine-specific note",
    "pharmaSuisse 11.11.2026",
    "Status",
    "Source",
    "Source URL",
    "Source date",
)
CANTONS_HEADERS = (
    "Canton",
    "Canton name",
    "General conditions",
    "Source",
    "Source URL",
    "Source date",
    "Second check",
    "Status",
)
NATIONAL_HEADERS = ("Topic", "Rule from 01.01.2027", "Source")

# Rules col J "Status" (6 values) -> EvidenceCode.
STATUS_EVIDENCE = {
    "Confirmed": "cantonal_text",
    "Confirmed (cantonal text + pharmaSuisse)": "cantonal_text+pharmasuisse",
    "Confirmed (pharmaSuisse only)": "pharmasuisse_only",
    "Confirmed (older cantonal text + pharmaSuisse)": "older_cantonal_text+pharmasuisse",
    "Confirmed (cantonal text prevails over pharmaSuisse)": "cantonal_text_prevails",
    "Confirmed (pharmaSuisse; cantonal text is general)": "pharmasuisse_over_general_text",
}
# Evidence codes where the pharmaSuisse overview (D04) is part of the evidence of the row.
EVIDENCE_WITH_PHARMASUISSE = {
    "cantonal_text+pharmasuisse",
    "pharmasuisse_only",
    "older_cantonal_text+pharmasuisse",
    "pharmasuisse_over_general_text",
}

# National_2027 col A "Topic" -> stable id (an unknown topic gets "N-" + slug of the topic).
NATIONAL_IDS = {
    "What changes": "N-reform",
    "Examples named by BAG": "N-examples",
    "Minimum age": "N-min-age",
    "Medical order needed for OKP cost coverage": "N-medical-order",
    "Role of the cantons": "N-cantons-role",
    "Pharmacist qualification": "N-qualification",
    "Franchise": "N-franchise",
    "Which indications are reimbursed": "N-reimbursed-indications",
}
NATIONAL_LIST_IDS = {"N-medical-order"}  # rule text is a "; " separated list

# Cantons col C flags (DATA_MAP §3).
ASSUMED_CONDITIONS = re.compile(r"not checked: assume", re.I)
PRE_REFORM = re.compile(r"reimbursed|paid by patient", re.I)

# Month names of the "Date / version" column: German (D01), French (D06) and Italian (D07) plan.
MONTHS = {
    "Januar": 1, "Februar": 2, "März": 3, "April": 4, "Mai": 5, "Juni": 6,
    "Juli": 7, "August": 8, "September": 9, "Oktober": 10, "November": 11, "Dezember": 12,
    "Janvier": 1, "Février": 2, "Mars": 3, "Avril": 4, "Juin": 6,
    "Juillet": 7, "Août": 8, "Septembre": 9, "Octobre": 10, "Novembre": 11, "Décembre": 12,
    "Gennaio": 1, "Febbraio": 2, "Marzo": 3, "Aprile": 4, "Maggio": 5, "Giugno": 6,
    "Luglio": 7, "Agosto": 8, "Settembre": 9, "Ottobre": 10, "Dicembre": 12,
}  # fmt: skip

_DMY = r"(\d{2})\.(\d{2})\.(\d{4})"


class ExcelError(PipelineError):
    """A cell of the pack does not have one of the expected values: the build stops."""


def iso(day: str, month: str, year: str) -> str:
    return f"{year}-{month}-{day}"


# ───────────────────────────── Source date (6 formats) ─────────────────────────────

_SOURCE_DATE_FORMATS = (
    # dd.mm.yyyy
    (re.compile(rf"^{_DMY}$"), lambda m: dict(date=iso(*m.groups()), precision="day")),
    # dd.mm.yyyy (in force dd.mm.yyyy)
    (
        re.compile(rf"^{_DMY} \(in force {_DMY}\)$"),
        lambda m: dict(date=iso(*m.groups()[:3]), precision="day", in_force=iso(*m.groups()[3:])),
    ),
    # mm.yyyy
    (re.compile(r"^(\d{2})\.(\d{4})$"), lambda m: dict(date=f"{m[2]}-{m[1]}", precision="month")),
    # mm.yyyy (v5.0)
    (
        re.compile(r"^(\d{2})\.(\d{4}) \((v[\d.]+)\)$"),
        lambda m: dict(date=f"{m[2]}-{m[1]}", precision="month", version=m[3]),
    ),
    # yyyy
    (re.compile(r"^(\d{4})$"), lambda m: dict(date=m[1], precision="year")),
    # Undated page (checked dd.mm.yyyy)
    (
        re.compile(rf"^Undated page \(checked {_DMY}\)$"),
        lambda m: dict(date=None, precision="unknown", checked_on=iso(*m.groups())),
    ),
)


def parse_source_date(raw: str) -> SourceDate:
    """Parse a "Source date" cell. The six formats of the table are accepted, anything else stops."""
    for pattern, build in _SOURCE_DATE_FORMATS:
        match = pattern.match(raw)
        if match:
            fields = dict(date=None, precision="unknown", in_force=None, version=None, checked_on=None)
            fields.update(build(match))
            return SourceDate(raw=raw, **fields)
    raise ExcelError(f"unknown 'Source date' format: {raw!r}")


def parse_version_date(raw: str) -> str | None:
    """Normalised date of a metadata "Date / version" string (None for "Live")."""
    published = re.search(rf"[Pp]ublished {_DMY}", raw)
    if published:
        return iso(*published.groups())
    first = re.search(_DMY, raw)
    if first:
        return iso(*first.groups())
    month = re.search(r"(" + "|".join(MONTHS) + r") (\d{4})", raw)
    if month:
        return f"{month[2]}-{MONTHS[month[1]]:02d}"
    if raw == "Live":
        return None
    raise ExcelError(f"unknown 'Date / version' format: {raw!r}")


def parse_dmy(raw: str) -> str:
    match = re.fullmatch(_DMY, raw)
    if not match:
        raise ExcelError(f"expected dd.mm.yyyy, got {raw!r}")
    return iso(*match.groups())


# ───────────────────────────── Sources ─────────────────────────────


def is_pharmasuisse_url(url: str) -> bool:
    return "pharmasuisse" in url.lower()


def source_from_metadata(row: MetadataRow) -> Source:
    path = row.path
    url = row.hyperlink or (row.url_text if row.url_text.startswith("http") else None)
    return Source(
        id=row.id,
        title=row.title,
        publisher=row.publisher or None,
        type=row.type or None,
        language=row.language or None,
        date_version_raw=row.date_version,
        version_date=parse_version_date(row.date_version),
        file=data_relative(path) if path else None,
        sha256=sha256_of(path) if path else None,
        url=url,
        used_for=row.used_for or None,
        retrieved_on=parse_dmy(row.retrieved_on) if row.retrieved_on else None,
        origin="metadata",
        provenance=Provenance(file=SOURCES_METADATA.name, sheet="Sources", row=row.row, page=None),
    )


def read_sources() -> tuple[list[Source], list[MetadataRow]]:
    """(sources D01..D07, T01, L01..L04 ; booklet rows B1.1..B11.3, R1.1..R2.2).

    The booklet rows are parsed but NOT turned into `Source` objects: `DocId` (contracts.ts) has no
    booklet id, and their file names must not reach the app bundle (fictional patient names).
    """
    sources: list[Source] = []
    booklets: list[MetadataRow] = []
    for row in read_metadata_rows():
        if re.fullmatch(r"[BR]\d+\.\d+", row.id):
            booklets.append(row)
        else:
            sources.append(source_from_metadata(row))
    return sources, booklets


# ───────────────────────────── Cantonal table ─────────────────────────────


def _rows(sheet, headers: tuple[str, ...]):
    """Yield (excel_row_number, {header: text}) for every non-empty data row."""
    columns = header_index(sheet, headers)
    for cells in sheet.iter_rows(min_row=2):
        values = {name: cell_text(cells[index].value) for name, index in columns.items() if name in headers}
        if any(values.values()):
            yield cells[0].row, values, {name: cells[index].value for name, index in columns.items()}


def _lookup(table: dict[str, str], value: str, what: str, row: int) -> str:
    if value not in table:
        raise ExcelError(f"Rules row {row}: unknown {what} {value!r}")
    return table[value]


def read_cantons(workbook) -> tuple[dict[str, CantonInfo], list[Source]]:
    """Cantons sheet -> (canton code -> CantonInfo, synthesized CANTON_xx sources)."""
    file_name = CANTONAL_TABLE.name
    cantons: dict[str, CantonInfo] = {}
    sources: list[Source] = []
    for row, cell, _raw in _rows(workbook["Cantons"], CANTONS_HEADERS):
        code = cell["Canton"]
        if code not in C.CANTON_CODES:
            raise ExcelError(f"Cantons row {row}: unknown canton {code!r}")
        if code in cantons:
            raise ExcelError(f"Cantons row {row}: canton {code} appears twice")
        provenance = Provenance(file=file_name, sheet="Cantons", row=row, page=None)
        source_date = parse_source_date(cell["Source date"])
        if is_pharmasuisse_url(cell["Source URL"]):
            source_id = "D04"  # no cantonal text was found: the row rests on the pharmaSuisse overview
        else:
            source_id = f"CANTON_{code}"
            sources.append(
                Source(
                    id=source_id,
                    title=cell["Source"],
                    publisher=None,
                    type=None,
                    language=None,
                    date_version_raw=cell["Source date"],
                    version_date=source_date.date,
                    file=None,
                    sha256=None,
                    url=cell["Source URL"] or None,
                    used_for=None,
                    retrieved_on=None,
                    origin="synthesized_from_cantons_sheet",
                    provenance=provenance,
                )
            )
        conditions = cell["General conditions"]
        cantons[code] = CantonInfo(
            canton=code,
            name=cell["Canton name"],
            general_conditions=conditions,
            flags=CantonFlags(
                assumed_conditions=bool(ASSUMED_CONDITIONS.search(conditions)),
                pre_reform_statement=bool(PRE_REFORM.search(conditions)),
            ),
            status=cell["Status"],
            second_check=cell["Second check"],
            source_id=source_id,
            source_date=source_date,
            provenance=provenance,
        )
    return cantons, sources


def read_rules(workbook, cantons: dict[str, CantonInfo]) -> dict[str, CantonPermission]:
    """Rules sheet -> key `${canton}|${vaccineId}` -> CantonPermission (conflictIds filled later)."""
    file_name = CANTONAL_TABLE.name
    permissions: dict[str, CantonPermission] = {}
    for row, cell, raw in _rows(workbook["Rules"], RULES_HEADERS):
        canton = cell["Canton"]
        if canton not in C.CANTON_CODES:
            raise ExcelError(f"Rules row {row}: unknown canton {canton!r}")
        vaccine = _lookup(C.VACCINE_LABELS, cell["Vaccine"], "vaccine label", row)
        # Column A is a formula (=B&"|"&D). When Excel stored its value, it must agree with B and D.
        if raw["Key"] is not None and cell["Key"] != f"{canton}|{cell['Vaccine']}":
            raise ExcelError(f"Rules row {row}: column A {cell['Key']!r} differs from B|D")
        key = f"{canton}|{vaccine}"
        if key in permissions:
            raise ExcelError(f"Rules row {row}: duplicate key {key}")

        label = cell["Pharmacist may vaccinate"]
        code = _lookup(C.PERMISSION_LABELS, label, "'Pharmacist may vaccinate' label", row)
        ps_label = cell["pharmaSuisse 11.11.2026"]
        ps_code = _lookup(C.PERMISSION_LABELS, ps_label, "pharmaSuisse label", row)
        evidence = _lookup(STATUS_EVIDENCE, cell["Status"], "'Status'", row)

        min_age_text = cell["Min. age"]  # text in the workbook: "16", "65" or empty
        if min_age_text and not min_age_text.isdigit():
            raise ExcelError(f"Rules row {row}: 'Min. age' is not a whole number: {min_age_text!r}")

        if canton not in cantons:
            raise ExcelError(f"Rules row {row}: canton {canton} is missing from the Cantons sheet")
        if is_pharmasuisse_url(cell["Source URL"]):
            source_ids = ["D04"]
        else:
            source_ids = [f"CANTON_{canton}"]
            if evidence in EVIDENCE_WITH_PHARMASUISSE:
                source_ids.append("D04")

        permissions[key] = CantonPermission(
            key=key,
            canton=canton,
            canton_name=cell["Canton name"],
            vaccine=vaccine,
            vaccine_label=cell["Vaccine"],
            code=code,
            label=label,
            first_dose_in_pharmacy=code == "Y",
            follow_up_in_pharmacy=code in ("Y", "F"),
            min_age=int(min_age_text) if min_age_text else None,
            prescription=_lookup(C.PRESCRIPTION_LABELS, cell["Prescription needed"], "'Prescription needed'", row),
            prescription_raw=cell["Prescription needed"],
            note=cell["Vaccine-specific note"] or None,
            pharmasuisse=PharmaSuisseCell(code=ps_code, label=ps_label, agrees=ps_code == code),
            evidence=evidence,
            status_raw=cell["Status"],
            source_ids=source_ids,
            source_date=parse_source_date(cell["Source date"]),
            conflict_ids=[],
            provenance=Provenance(file=file_name, sheet="Rules", row=row, page=None),
        )
    return permissions


def split_source_cell(raw: str) -> tuple[str, str | None]:
    """National_2027 col C: "label: https://..." cut on the last ": http"; a bare URL has no label."""
    if raw.startswith("http"):
        return "", raw
    cut = raw.rfind(": http")
    if cut == -1:
        return raw, None
    return raw[:cut], raw[cut + 2 :]


def slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def read_national(workbook, sources: list[Source]) -> list[NationalRule]:
    """National_2027 sheet -> NationalRule rows; the source is linked by URL to a metadata source."""
    sheet = workbook["National_2027"]
    header = cell_text(sheet["B1"].value)
    header_date = re.search(_DMY, header)
    if not header_date:
        raise ExcelError(f"National_2027: no date in header {header!r}")
    default_from = iso(*header_date.groups())
    by_url = {source.url: source.id for source in sources if source.url}
    by_keyword = {"Kommentar": "D03", "Referenzdokument": "D02", "pharmaSuisse": "D04"}

    rules: list[NationalRule] = []
    for row, cell, _raw in _rows(sheet, NATIONAL_HEADERS):
        topic, text, source_raw = cell["Topic"], cell[header], cell["Source"]
        label, url = split_source_cell(source_raw)
        source_id = by_url.get(url) if url else None
        if source_id is None:
            source_id = next((doc for word, doc in by_keyword.items() if word in label), None)
        if source_id is None:
            raise ExcelError(f"National_2027 row {row}: cannot link source {source_raw!r} to a document")
        rule_id = NATIONAL_IDS.get(topic, f"N-{slug(topic)}")
        since = re.match(rf"Since {_DMY}", text)
        items = None
        if rule_id in NATIONAL_LIST_IDS:
            items = [
                NationalRuleItem(id=f"{rule_id}.{number}", text=part)
                for number, part in enumerate(text.split("; "), start=1)
            ]
        rules.append(
            NationalRule(
                id=rule_id,
                topic=topic,
                rule_text=text,
                effective_from=iso(*since.groups()) if since else default_from,
                source_id=source_id,
                source_raw=source_raw,
                items=items,
                provenance=Provenance(file=CANTONAL_TABLE.name, sheet="National_2027", row=row, page=None),
            )
        )
    return rules


def check_overview(workbook, permissions: dict[str, CantonPermission]) -> dict:
    """Control: the Overview sheet (formulas over Rules) must show the same label as Rules.

    Returns the number of cells compared (0 when the workbook holds no cached formula values).
    """
    sheet = workbook["Overview"]
    header = [cell_text(cell.value) for cell in sheet[1]]
    compared, mismatches = 0, []
    for cells in sheet.iter_rows(min_row=2):
        canton = cell_text(cells[0].value)
        if canton not in C.CANTON_CODES:
            continue
        for index, name in enumerate(header):
            if name not in C.VACCINE_LABELS:
                continue
            shown = cell_text(cells[index].value)
            if not shown:
                continue  # formula without cached value
            compared += 1
            expected = permissions[f"{canton}|{C.VACCINE_LABELS[name]}"].label
            if shown != expected:
                mismatches.append(f"Overview {canton} / {name}: {shown!r} but Rules says {expected!r}")
    if mismatches:
        raise ExcelError("Overview differs from Rules: " + "; ".join(mismatches))
    return {"cellsCompared": compared, "mismatches": 0}


def check_consistency(permissions: dict[str, CantonPermission], cantons: dict[str, CantonInfo]) -> None:
    """Structural checks that must hold for any version of the table."""
    expected = {f"{canton}|{vaccine}" for canton in C.CANTON_CODES for vaccine in C.VACCINE_IDS}
    missing, extra = sorted(expected - set(permissions)), sorted(set(permissions) - expected)
    if missing or extra:
        raise ExcelError(f"Rules: missing keys {missing[:5]}, unexpected keys {extra[:5]}")
    if set(cantons) != set(C.CANTON_CODES):
        raise ExcelError(f"Cantons: expected 26 cantons, got {sorted(cantons)}")


# ───────────────────────────── Entry points ─────────────────────────────


def read_all() -> dict:
    """Everything read from the two workbooks, as models."""
    sources, booklets = read_sources()
    workbook = openpyxl.load_workbook(CANTONAL_TABLE, data_only=True)
    cantons, canton_sources = read_cantons(workbook)
    permissions = read_rules(workbook, cantons)
    check_consistency(permissions, cantons)
    overview = check_overview(workbook, permissions)
    national = read_national(workbook, sources)
    return {
        "sources": sources + canton_sources,
        "bookletRows": booklets,
        "cantonPermissions": permissions,
        "cantons": cantons,
        "nationalRules": national,
        "overviewCheck": overview,
    }


def to_json(data: dict) -> dict:
    return {
        "sources": [dump(source) for source in data["sources"]],
        "bookletSourceIds": [row.id for row in data["bookletRows"]],
        "cantonPermissions": {key: dump(row) for key, row in data["cantonPermissions"].items()},
        "cantons": {code: dump(info) for code, info in data["cantons"].items()},
        "nationalRules": [dump(rule) for rule in data["nationalRules"]],
        "overviewCheck": data["overviewCheck"],
    }


def main(argv: list[str]) -> int:
    data = read_all()
    out = BUILD_DIR / "excel.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(to_json(data), indent=2, ensure_ascii=False, sort_keys=True) + "\n", encoding="utf-8")
    codes = [row.code for row in data["cantonPermissions"].values()]
    print(
        f"excel: {len(codes)} permissions (Y {codes.count('Y')}, N {codes.count('N')}, F {codes.count('F')}), "
        f"{len(data['cantons'])} cantons, {len(data['nationalRules'])} national rules, "
        f"{len(data['sources'])} sources (+ {len(data['bookletRows'])} booklet rows kept out), "
        f"Overview control: {data['overviewCheck']['cellsCompared']} cells compared, 0 mismatch"
    )
    return 0
