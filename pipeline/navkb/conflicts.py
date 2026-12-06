"""Step 5 of pipeline 1: conflicts, ambiguities and weak-evidence flags. No model.

Two origins:
1. DETECTED in the cantonal table by the tests of docs/case/DATA_MAP.md §3 (one function per test);
2. SEEDED by hand in pipeline/seeds/conflicts.json for disagreements between official documents:
   the seed gives document, page and quote; title, version, date and url are copied from the source
   metadata, and every quote goes through the validator like any other citation.

A conflict is never resolved silently: it carries both values with their citation, the policy used
(`ConflictPolicy`), what the engine applies and where to check.

Template keys used in `whereToCheck` (rendered by src/i18n/answers.ts, back lane):
  check.cantonal_text      {title, url}  exists
  check.cantonal_authority {canton}      TO ADD: no cantonal text was found for this canton
  check.official_document  {title, url}  TO ADD: a federal document
"""

from __future__ import annotations

import json
import re

import openpyxl

from .cite import pdf_citation, table_citation
from .errors import PipelineError
from .metadata import cell_text
from .normalize import normalize
from .paths import BUILD_DIR, CANTONAL_TABLE, SEED_CONFLICTS

COMPONENT_EXCLUDED = "no dTpa-IPV combination"
AGE_PER_PRODUCT = "Age per product information"
STANDARD_MIN_AGE = 16  # National_2027 row 4; any other cantonal minimum age is flagged

# Policy written in the pack: found by its wording in sheet README, not by a row number.
README_POLICY_MARKER = "Where they disagree, the cantonal text is used"
FLAG_RULE = (
    "Weak-evidence or information flag: the row is used as written in the cantonal table, "
    "the verdict does not change, the pharmacist sees a reduced-confidence note."
)

# type -> (id suffix, severity, policy, status)
ROW_TYPES = {
    "cantonal_vs_pharmasuisse_status": ("status", "high", "cantonal_text_prevails", "resolved_by_policy"),
    "cantonal_vs_pharmasuisse_age": ("age", "medium", "cantonal_text_prevails", "resolved_by_policy"),
    "inferred_from_general_text": ("inferred", "info", "info_only", "resolved_by_policy"),
    "follow_up_only": ("follow-up", "medium", "info_only", "open"),
    "component_excluded": ("component", "medium", "info_only", "resolved_by_policy"),
    "age_per_product": ("age-per-product", "info", "info_only", "resolved_by_policy"),
    "single_secondary_source": ("single-source", "info", "info_only", "resolved_by_policy"),
    "older_cantonal_text": ("older-text", "info", "info_only", "resolved_by_policy"),
    "provenance_mismatch": ("provenance", "info", "info_only", "resolved_by_policy"),
}
CANTON_TYPES = {
    "pre_reform_statement": ("pre-reform", "medium", "info_only", "open"),
    "assumed_general_conditions": ("assumed-conditions", "info", "info_only", "resolved_by_policy"),
}


# Legend of the pharmaSuisse overview (D04 page 1, verbatim): the passage that defines each label.
PHARMASUISSE_LEGEND = {
    "Allowed": "erlaubt",
    "Not in cantonal list": "nicht erlaubt",
    "Follow-up doses only": "* Nur Folgeimpfungen erlaubt",
}

# Table columns whose cell is a permission label.
PERMISSION_COLUMNS = ("Pharmacist may vaccinate", "pharmaSuisse 11.11.2026")


class ConflictError(PipelineError):
    """A seed or a table row cannot be turned into a well-formed conflict: the build stops."""


def readme_policy() -> str:
    """The sentence of sheet README that gives priority to the cantonal text, with its row number."""
    sheet = openpyxl.load_workbook(CANTONAL_TABLE, data_only=True)["README"]
    for cells in sheet.iter_rows():
        text = cell_text(cells[0].value)
        if README_POLICY_MARKER in text:
            return f'{CANTONAL_TABLE.name}, sheet README, row {cells[0].row}: "{text}"'
    raise ConflictError("sheet README: the sentence giving priority to the cantonal text was not found")


# ───────────────────────────── Detected in the cantonal table ─────────────────────────────


class Detector:
    def __init__(self, permissions: dict[str, dict], cantons: dict[str, dict], sources: list[dict]) -> None:
        self.permissions = permissions
        self.cantons = cantons
        self.sources = {source["id"]: source for source in sources}
        self.table = self.sources["T01"]
        self.cantonal_rule = readme_policy()

    # -- helpers --

    def cell(self, row: dict, column: str, quote: str) -> dict:
        return table_citation(self.table, "Rules", row["provenance"]["row"], column, quote)

    def cantonal_source(self, canton: str) -> str:
        """Source that speaks for the canton: its own text when there is one, else the overview."""
        own = f"CANTON_{canton}"
        return own if own in self.sources else "D04"

    def where_to_check(self, canton: str) -> dict:
        own = self.sources.get(f"CANTON_{canton}")
        if own and own.get("url"):
            return {"key": "check.cantonal_text", "params": {"title": own["title"], "url": own["url"]}}
        return {"key": "check.cantonal_authority", "params": {"canton": canton}}

    def row_conflict(self, kind: str, row: dict, values: list[dict], resolution: str) -> dict:
        suffix, severity, policy, status = ROW_TYPES[kind]
        return {
            "id": f"C-{row['canton']}-{row['vaccine']}-{suffix}",
            "type": kind,
            "severity": severity,
            "key": row["key"],
            "canton": row["canton"],
            "vaccine": row["vaccine"],
            "values": values,
            "policy": policy,
            "resolution": resolution,
            "resolutionRule": self.cantonal_rule if policy == "cantonal_text_prevails" else FLAG_RULE,
            "whereToCheck": self.where_to_check(row["canton"]),
            "noteRaw": row["note"],
            "status": status,
            "provenance": row["provenance"],
        }

    def value(self, source_id: str, row: dict, column: str, text: str) -> dict:
        """A conflict value. A permission label that speaks for pharmaSuisse (D04) is cited from the
        legend of the pharmaSuisse document (page 1), not from the cell of the table that copies it."""
        if source_id == "D04" and column in PERMISSION_COLUMNS:
            if text not in PHARMASUISSE_LEGEND:
                raise ConflictError(f"{row['key']}: pharmaSuisse label {text!r} has no legend entry in D04")
            citation = pdf_citation(self.sources["D04"], 1, PHARMASUISSE_LEGEND[text], section="Legende")
        else:
            citation = self.cell(row, column, text)
        return {"sourceId": source_id, "field": column, "value": text, "citation": citation}

    def pharmasuisse_value(self, row: dict) -> dict:
        return self.value("D04", row, "pharmaSuisse 11.11.2026", row["pharmasuisse"]["label"])

    def note_value(self, source_id: str, row: dict) -> dict:
        return self.value(source_id, row, "Vaccine-specific note", row["note"])

    def as_applied(self, row: dict) -> str:
        return f"{row['code']} ({row['prescriptionRaw']})"

    # -- one function per test of DATA_MAP §3 --

    def status_conflict(self, row: dict) -> list[dict]:
        """Column E differs from column I (pharmaSuisse)."""
        if row["code"] == row["pharmasuisse"]["code"]:
            return []
        canton = self.cantonal_source(row["canton"])
        cantonal = (
            {**self.note_value(canton, row), "field": "Pharmacist may vaccinate", "value": row["label"]}
            if row["note"]
            else self.value(canton, row, "Pharmacist may vaccinate", row["label"])
        )
        pharmasuisse = self.pharmasuisse_value(row)
        return [self.row_conflict("cantonal_vs_pharmasuisse_status", row, [cantonal, pharmasuisse], self.as_applied(row))]

    def age_conflict(self, row: dict) -> list[dict]:
        """Min. age is neither empty nor the standard 16."""
        if row["minAge"] in (None, STANDARD_MIN_AGE):
            return []
        values = [self.value(self.cantonal_source(row["canton"]), row, "Min. age", str(row["minAge"]))]
        if row["note"]:
            values.append(self.note_value("D04", row))
        return [self.row_conflict("cantonal_vs_pharmasuisse_age", row, values, f"Min. age {row['minAge']}")]

    def inferred(self, row: dict) -> list[dict]:
        """The cantonal text is general; the row follows the pharmaSuisse overview."""
        if row["evidence"] != "pharmasuisse_over_general_text":
            return []
        values = [self.pharmasuisse_value(row)]
        if row["note"]:
            values.insert(0, self.note_value(self.cantonal_source(row["canton"]), row))
        return [self.row_conflict("inferred_from_general_text", row, values, self.as_applied(row))]

    def follow_up_only(self, row: dict) -> list[dict]:
        if row["code"] != "F":
            return []
        source = self.cantonal_source(row["canton"])
        values = [self.value(source, row, "Pharmacist may vaccinate", row["label"])]
        if row["note"]:
            values.append(self.note_value(source, row))
        return [self.row_conflict("follow_up_only", row, values, self.as_applied(row))]

    def component_excluded(self, row: dict) -> list[dict]:
        if not row["note"] or COMPONENT_EXCLUDED not in row["note"]:
            return []
        values = [self.note_value(self.cantonal_source(row["canton"]), row)]
        return [self.row_conflict("component_excluded", row, values, f"{self.as_applied(row)}; {COMPONENT_EXCLUDED}")]

    def age_per_product(self, row: dict) -> list[dict]:
        if not row["note"] or AGE_PER_PRODUCT not in row["note"]:
            return []
        values = [self.note_value(self.cantonal_source(row["canton"]), row)]
        if row["minAge"] is not None:
            values.append(self.value(self.cantonal_source(row["canton"]), row, "Min. age", str(row["minAge"])))
        return [self.row_conflict("age_per_product", row, values, f"Min. age {row['minAge']} from the table; {AGE_PER_PRODUCT}")]

    def single_secondary_source(self, row: dict) -> list[dict]:
        if row["evidence"] != "pharmasuisse_only":
            return []
        values = [self.value("D04", row, "Status", row["statusRaw"])]
        return [self.row_conflict("single_secondary_source", row, values, self.as_applied(row))]

    def older_cantonal_text(self, row: dict) -> list[dict]:
        if row["evidence"] != "older_cantonal_text+pharmasuisse":
            return []
        source = self.cantonal_source(row["canton"])
        values = [
            self.value(source, row, "Status", row["statusRaw"]),
            self.value(source, row, "Source date", row["sourceDate"]["raw"]),
        ]
        return [self.row_conflict("older_cantonal_text", row, values, self.as_applied(row))]

    def provenance_mismatch(self, row: dict) -> list[dict]:
        """Status says "pharmaSuisse only" but the source URL of the row is a cantonal text."""
        own = self.sources.get(f"CANTON_{row['canton']}")
        if row["evidence"] != "pharmasuisse_only" or own is None:
            return []
        if "D04" not in row["sourceIds"]:
            raise ConflictError(f"{row['key']}: provenance mismatch but D04 is missing from sourceIds")
        values = [
            self.value(own["id"], row, "Source URL", own["url"]),
            self.value("D04", row, "Status", row["statusRaw"]),
        ]
        return [self.row_conflict("provenance_mismatch", row, values, "D04 added to the sources of the row")]

    # -- Cantons sheet --

    def canton_conflict(self, kind: str, info: dict) -> dict:
        suffix, severity, policy, status = CANTON_TYPES[kind]
        canton = info["canton"]
        text = info["generalConditions"]
        citation = table_citation(self.table, "Cantons", info["provenance"]["row"], "General conditions", text)
        return {
            "id": f"C-{canton}-{suffix}",
            "type": kind,
            "severity": severity,
            "key": None,
            "canton": canton,
            "vaccine": None,
            "values": [
                {"sourceId": info["sourceId"], "field": "General conditions", "value": text, "citation": citation}
            ],
            "policy": policy,
            "resolution": "General conditions shown as written, with this flag",
            "resolutionRule": FLAG_RULE,
            "whereToCheck": self.where_to_check(canton),
            "noteRaw": None,
            "status": status,
            "provenance": info["provenance"],
        }

    def detect(self) -> list[dict]:
        tests = (
            self.status_conflict,
            self.age_conflict,
            self.inferred,
            self.follow_up_only,
            self.component_excluded,
            self.age_per_product,
            self.single_secondary_source,
            self.older_cantonal_text,
            self.provenance_mismatch,
        )
        found: list[dict] = []
        for row in sorted(self.permissions.values(), key=lambda item: item["provenance"]["row"]):
            for test in tests:
                found.extend(test(row))
        for info in sorted(self.cantons.values(), key=lambda item: item["provenance"]["row"]):
            if info["flags"]["preReformStatement"]:
                found.append(self.canton_conflict("pre_reform_statement", info))
            if info["flags"]["assumedConditions"]:
                found.append(self.canton_conflict("assumed_general_conditions", info))
        return found


# ───────────────────────────── Seeded by hand ─────────────────────────────

_SEED_KEYS = {
    "id", "type", "severity", "canton", "vaccine", "values", "policy", "resolution",
    "resolutionRule", "whereToCheck", "noteRaw", "status", "attachToRows",
}  # fmt: skip


def load_seeds(sources: list[dict], path=SEED_CONFLICTS) -> tuple[list[dict], dict[str, dict]]:
    """(conflicts built from the seed file, conflict id -> row selector for `attach_conflict_ids`)."""
    by_id = {source["id"]: source for source in sources}
    conflicts: list[dict] = []
    selectors: dict[str, dict] = {}
    for seed in json.loads(path.read_text(encoding="utf-8")):
        seed_id = seed.get("id", "<seed without id>")
        if set(seed) != _SEED_KEYS:
            raise ConflictError(f"{seed_id}: seed keys differ from {sorted(_SEED_KEYS)}", seed_id)
        values = []
        for value in seed["values"]:
            source = by_id.get(value["sourceId"])
            if source is None:
                raise ConflictError(f"{seed_id}: unknown source {value['sourceId']!r}", seed_id)
            partial = value["citation"]
            citation = pdf_citation(source, partial["page"], partial["quote"], partial.get("section"))
            if normalize(value["value"]) not in normalize(partial["quote"]):
                raise ConflictError(f"{seed_id}: value {value['value']!r} is not part of its own quote", seed_id)
            values.append(
                {"sourceId": value["sourceId"], "field": value["field"], "value": value["value"], "citation": citation}
            )
        if len(values) < 2:
            raise ConflictError(f"{seed_id}: a seeded conflict needs at least two cited values", seed_id)
        check = by_id.get(seed["whereToCheck"]["sourceId"])
        if check is None or not check.get("url"):
            raise ConflictError(f"{seed_id}: whereToCheck needs a source with a url", seed_id)
        first = values[0]["citation"]
        conflicts.append(
            {
                "id": seed["id"],
                "type": seed["type"],
                "severity": seed["severity"],
                "key": None,
                "canton": seed["canton"],
                "vaccine": seed["vaccine"],
                "values": values,
                "policy": seed["policy"],
                "resolution": seed["resolution"],
                "resolutionRule": seed["resolutionRule"],
                "whereToCheck": {
                    "key": seed["whereToCheck"]["key"],
                    "params": {"title": check["title"], "url": check["url"]},
                },
                "noteRaw": seed["noteRaw"],
                "status": seed["status"],
                "provenance": {
                    "file": by_id[first["docId"]]["file"],
                    "sheet": None,
                    "row": None,
                    "page": first["page"],
                },
            }
        )
        if seed["attachToRows"]:
            selectors[seed["id"]] = seed["attachToRows"]
    return conflicts, selectors


# ───────────────────────────── Entry points ─────────────────────────────


def all_conflicts(permissions: dict[str, dict], cantons: dict[str, dict], sources: list[dict]) -> list[dict]:
    """Detected conflicts (table order) followed by the seeded ones."""
    detected = Detector(permissions, cantons, sources).detect()
    seeded, _ = load_seeds(sources)
    return detected + seeded


def attach_conflict_ids(permissions: dict[str, dict], conflicts: list[dict]) -> None:
    """Write on every cantonal row the ids of the conflicts that concern it (in place).

    A detected conflict names its row by `key`. A seeded flag names its rows by a selector
    (`attachToRows`, e.g. every row where RSV is allowed): the rows are computed, never listed by hand.
    """
    for row in permissions.values():
        row["conflictIds"] = []
    for conflict in conflicts:
        if conflict["key"] is not None:
            permissions[conflict["key"]]["conflictIds"].append(conflict["id"])
    seeds = json.loads(SEED_CONFLICTS.read_text(encoding="utf-8"))
    known = {conflict["id"] for conflict in conflicts}
    for seed in seeds:
        selector = seed.get("attachToRows")
        if not selector or seed["id"] not in known:
            continue
        for row in permissions.values():
            if all(row.get(field) == wanted for field, wanted in selector.items()):
                row["conflictIds"].append(seed["id"])


def slug_counts(conflicts: list[dict]) -> dict[str, int]:
    counts: dict[str, int] = {}
    for conflict in conflicts:
        counts[conflict["type"]] = counts.get(conflict["type"], 0) + 1
    return counts


def main(argv: list[str]) -> int:
    from .candidate import assemble

    kb = assemble()
    out = BUILD_DIR / "conflicts.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(kb["conflicts"], indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    counts = slug_counts(kb["conflicts"])
    print(f"conflicts: {len(kb['conflicts'])} in total")
    for kind, count in counts.items():
        rows = [c["provenance"]["row"] for c in kb["conflicts"] if c["type"] == kind and c["provenance"]["row"]]
        shown = re.sub(r"[\[\]]", "", str(rows)) if 0 < len(rows) <= 14 else ""
        print(f"  {count:3d}  {kind}{'  rows ' + shown if shown else ''}")
    return 0
