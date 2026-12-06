"""Step 4 of pipeline 1: the validator. Nothing reaches knowledge.json without passing it.

It works on the candidate knowledge base as a plain camelCase dict (so tests can break one field) and
returns a list of issues, each with the id of the faulty row. `main` writes
pipeline/build/validation.json and exits with code 1 when there is at least one issue.

Checks (B1 block, A4):
  shape       every row matches its type (pydantic mirror of contracts.ts): params conform to the rule
              type, canton in CANTON_CODES, vaccine in VACCINE_IDS, dates are real dates
  unique_id   ids are unique (sources, rules, conflicts, national rules, brand mappings)
  dates       validFrom <= validTo
  doc_id      every cited document is a known source
  metadata    citation title / version / date are those of the source (04_Sources_metadata.xlsx)
  page        a PDF citation names a page that exists
  quote       PDF: the normalised quote is a contiguous passage of the normalised page;
              cantonal table: the quote EQUALS the cell (sheet + row from provenance, column = section)
  numbers     every number in a rule's params appears in one of its quotes
  review      an "approved" rule has a reviewer
  reference   keys, source ids and conflict ids used by rows exist
  assemble    the candidate could not even be assembled (unknown cell value, malformed seed)
"""

from __future__ import annotations

import json
import re
from dataclasses import asdict, dataclass
from typing import Any, Callable, Iterator

import openpyxl
from pydantic import TypeAdapter, ValidationError

from . import constants as C
from . import extract_pdf
from .errors import PipelineError
from .metadata import cell_text
from .models import (
    BrandMapping,
    CantonInfo,
    CantonPermission,
    ChangeLogEntry,
    Conflict,
    GlossaryEntry,
    KnowledgeBase,
    NationalRule,
    PatientExplainer,
    QuoteVariant,
    Rule,
    Source,
)
from .normalize import contains, normalize
from .paths import ROOT, CANTONAL_TABLE, VALIDATION_REPORT

_NUMBER = re.compile(r"\d+(?:[.,]\d+)?")
_RULE = TypeAdapter(Rule)


@dataclass(frozen=True)
class Issue:
    id: str  # id of the faulty row (rule id, conflict id, permission key, source id, ...)
    check: str
    message: str

    def __str__(self) -> str:
        return f"[{self.check}] {self.id}: {self.message}"


class Evidence:
    """What quotes are checked against: extracted PDF pages and the cells of the cantonal table."""

    def __init__(
        self,
        page_text: Callable[[str, int], str],
        page_counts: dict[str, int],
        table_cell: Callable[[str, int, str], str | None],
        table_file: str = CANTONAL_TABLE.name,
        letter_cell: Callable[[str, str, int, str], str | None] | None = None,
    ) -> None:
        self.page_text = page_text
        self.page_counts = page_counts
        self.table_cell = table_cell
        self.table_file = table_file
        # (file, sheet, row, column letter) -> cell text, for downloaded spreadsheets (S01)
        self.letter_cell = letter_cell or (lambda file, sheet, row, column: None)

    @classmethod
    def from_pack(cls, extract: bool = True) -> "Evidence":
        """Evidence read from the data pack (re-extracts the PDFs so the text is never stale)."""
        if extract:
            extract_pdf.extract_all()
        index = extract_pdf.load_index()
        workbook = openpyxl.load_workbook(CANTONAL_TABLE, data_only=True)
        headers: dict[str, dict[str, int]] = {}

        def table_cell(sheet: str, row: int, column: str) -> str | None:
            if sheet not in workbook.sheetnames:
                return None
            worksheet = workbook[sheet]
            if sheet not in headers:
                headers[sheet] = {cell_text(cell.value): i + 1 for i, cell in enumerate(worksheet[1])}
            if column not in headers[sheet] or not 1 <= row <= worksheet.max_row:
                return None
            return cell_text(worksheet.cell(row=row, column=headers[sheet][column]).value)

        books: dict[str, Any] = {}

        def letter_cell(file: str, sheet: str, row: int, column: str) -> str | None:
            path = ROOT / file
            if not path.exists():
                return None
            book = books.setdefault(file, openpyxl.load_workbook(path, data_only=True))
            if sheet not in book.sheetnames:
                return None
            return cell_text(book[sheet][f"{column}{row}"].value)

        return cls(
            page_text=extract_pdf.read_page,
            page_counts={doc: entry["pages"] for doc, entry in index.items()},
            table_cell=table_cell,
            letter_cell=letter_cell,
        )


# ───────────────────────────── Helpers ─────────────────────────────


def _shape(model: Any, value: Any, row_id: str) -> list[Issue]:
    try:
        if model is Rule:
            _RULE.validate_python(value)
        else:
            model.model_validate(value)
    except ValidationError as error:
        return [
            Issue(row_id, "shape", f"{'.'.join(str(part) for part in item['loc'])}: {item['msg']}")
            for item in error.errors()
        ]
    return []


def _get(row: Any, key: str, default: Any = None) -> Any:
    return row.get(key, default) if isinstance(row, dict) else default


def _duplicates(ids: list[str]) -> list[str]:
    seen: set[str] = set()
    twice: list[str] = []
    for value in ids:
        if value in seen and value not in twice:
            twice.append(value)
        seen.add(value)
    return twice


def numbers_in(value: Any) -> Iterator[float]:
    """Every number of a params object. Booleans, strings and nested citations are skipped."""
    if isinstance(value, bool) or value is None or isinstance(value, str):
        return
    if isinstance(value, (int, float)):
        yield float(value)
    elif isinstance(value, list):
        for item in value:
            yield from numbers_in(item)
    elif isinstance(value, dict):
        for key, item in value.items():
            if key in ("citation", "limitations"):
                continue
            yield from numbers_in(item)


def numbers_of_quote(quote: str) -> set[float]:
    return {float(token.replace(",", ".")) for token in _NUMBER.findall(normalize(quote))}


def rule_citations(rule: dict) -> list[dict]:
    """All citations of a rule: its own, plus those nested in params (exceptions, limitations)."""
    found = [c for c in _get(rule, "citations", []) or [] if isinstance(c, dict)]
    params = _get(rule, "params", {}) or {}
    for exception in _get(params, "exceptions", []) or []:
        if isinstance(_get(exception, "citation"), dict):
            found.append(exception["citation"])
    found.extend(c for c in _get(params, "limitations", []) or [] if isinstance(c, dict))
    return found


# ───────────────────────────── Citation ─────────────────────────────


def check_citation(citation: dict, owner: str, sources: dict[str, dict], evidence: Evidence) -> list[Issue]:
    issues: list[Issue] = []
    doc_id = _get(citation, "docId")
    quote = _get(citation, "quote")
    page = _get(citation, "page")
    if doc_id not in sources:
        return [Issue(owner, "doc_id", f"citation of unknown document {doc_id!r}")]
    source = sources[doc_id]

    for field, expected in (
        ("title", source.get("title")),
        ("version", source.get("dateVersionRaw")),
        ("date", source.get("versionDate")),
    ):
        if _get(citation, field) != expected:
            issues.append(
                Issue(owner, "metadata", f"{doc_id} {field} {_get(citation, field)!r} differs from the source metadata {expected!r}")
            )
    if _get(citation, "url") not in (None, source.get("url")):
        issues.append(Issue(owner, "metadata", f"{doc_id} url differs from the source metadata"))

    if not isinstance(quote, str) or not quote.strip():
        return issues + [Issue(owner, "quote", f"{doc_id}: empty quote")]

    if doc_id in evidence.page_counts:  # an extracted PDF
        pages = evidence.page_counts[doc_id]
        if not isinstance(page, int) or isinstance(page, bool) or not 1 <= page <= pages:
            return issues + [Issue(owner, "page", f"{doc_id} has pages 1..{pages}, citation says page {page!r}")]
        provenance = _get(citation, "provenance")
        if provenance is not None and _get(provenance, "page") != page:
            issues.append(Issue(owner, "page", f"{doc_id}: provenance.page differs from page {page}"))
        if not contains(evidence.page_text(doc_id, page), quote):
            issues.append(
                Issue(owner, "quote", f"quote not found verbatim on {doc_id} p{page}: {quote[:80]!r}")
            )
    elif source.get("file") == evidence.table_file:  # the cantonal table: cell equality
        provenance = _get(citation, "provenance") or {}
        sheet, row, column = _get(provenance, "sheet"), _get(provenance, "row"), _get(citation, "section")
        if page is not None:
            issues.append(Issue(owner, "page", f"{doc_id} is a spreadsheet: page must be null"))
        if not isinstance(sheet, str) or not isinstance(row, int) or not isinstance(column, str):
            return issues + [
                Issue(owner, "quote", f"{doc_id}: a table citation needs provenance.sheet, provenance.row and section (column name)")
            ]
        cell = evidence.table_cell(sheet, row, column)
        if cell is None:
            issues.append(Issue(owner, "quote", f"{doc_id}: no cell {sheet}!{column!r} row {row}"))
        elif cell != quote:
            issues.append(
                Issue(owner, "quote", f"quote differs from cell {sheet}!{column!r} row {row}: {quote[:80]!r}")
            )
    elif source.get("origin") == "downloaded" and source.get("file"):  # a saved spreadsheet: cell equality by letter
        provenance = _get(citation, "provenance") or {}
        sheet, row, column = _get(provenance, "sheet"), _get(provenance, "row"), _get(citation, "section")
        if (
            not isinstance(sheet, str)
            or not isinstance(row, int)
            or isinstance(row, bool)
            or row < 1
            or not isinstance(column, str)
            or re.fullmatch(r"[A-Z]{1,3}", column) is None
        ):
            return issues + [Issue(owner, "quote", f"{doc_id}: needs provenance.sheet, provenance.row >= 1 and section = a column letter")]
        cell = evidence.letter_cell(source["file"], sheet, row, column)
        if cell is None:
            issues.append(Issue(owner, "quote", f"{doc_id}: no cell {sheet}!{column}{row}"))
        elif cell != quote:
            issues.append(Issue(owner, "quote", f"quote differs from cell {sheet}!{column}{row}: {quote[:80]!r}"))
    else:
        issues.append(
            Issue(owner, "quote", f"{doc_id}: the text of this source is not in the pack, a quote cannot be verified")
        )
    return issues


def check_downloaded_pdf(source: dict, evidence: Evidence) -> list[Issue]:
    """A PDF saved by hand has no metadata sheet: its title and version, typed once in
    pipeline/sources/downloaded.json, must be printed on its first page."""
    doc_id = _get(source, "id")
    if _get(source, "origin") != "downloaded" or doc_id not in evidence.page_counts:
        return []
    first_page = evidence.page_text(doc_id, 1)
    return [
        Issue(str(doc_id), "metadata", f"{field} {_get(source, field)!r} is not printed on page 1 of the file")
        for field in ("title", "dateVersionRaw")
        if not isinstance(_get(source, field), str) or not contains(first_page, _get(source, field))
    ]


def check_variants(kb: dict, sources: dict[str, dict], evidence: Evidence) -> list[Issue]:
    """Passages in the other languages (display only): each one belongs to a cited passage, an official
    one is verbatim on its page, and every one carries the same numbers as the stored passage."""
    from . import variants as variant_module

    issues: list[Issue] = []
    cited = variant_module.cited_passages(kb)
    seen: set[tuple] = set()
    for index, variant in enumerate(kb.get("quoteVariants") or []):
        of = _get(variant, "of") or {}
        owner = f"quoteVariants.{_get(of, 'docId')}.p{_get(of, 'page')}.{_get(variant, 'lang')}#{index}"
        shape = _shape(QuoteVariant, variant, owner)
        if shape:
            issues.extend(shape)
            continue
        key = (of["docId"], of["page"], of["quote"])
        lang, quote, citation = variant["lang"], variant["quote"], variant["citation"]
        if key not in cited:
            issues.append(Issue(owner, "variant", f"no citation of the knowledge base holds this passage: {of['quote'][:80]!r}"))
            continue
        if (*key, lang) in seen:
            issues.append(Issue(owner, "variant", f"two passages in {lang!r} for the same stored passage: {of['quote'][:80]!r}"))
        seen.add((*key, lang))
        if cited[key] == lang:
            issues.append(Issue(owner, "variant", f"the stored passage is already in {lang!r}"))
        if variant["official"]:
            if citation is None:
                issues.append(Issue(owner, "variant", "an official passage needs its citation"))
                continue
            if citation["quote"] != quote or citation["quoteLang"] != lang:
                issues.append(Issue(owner, "variant", "the citation of an official passage must carry the same quote and language"))
            issues.extend(check_citation(citation, owner, sources, evidence))
        elif citation is not None:
            issues.append(Issue(owner, "variant", "our own translation carries no citation"))
        difference = number_difference(variant)
        # An official text is copied as printed: a difference in its numbers is the publisher's wording
        # ("32 + 0 / 7" for "32+0", "cet âge" for "65 Jahren"), listed in the report for a person to read.
        # Our own translation must carry exactly the numbers of the stored passage.
        if difference and not variant["official"]:
            issues.append(
                Issue(owner, "numbers", f"numbers differ from the stored passage: stored only {difference[0]} / here only {difference[1]}: {quote[:80]!r}")
            )
    return issues


def number_difference(variant: dict) -> tuple[str, str] | None:
    """Numbers present on one side only (stored passage, passage in the other language), or None."""
    stored, shown = numbers_of_quote(variant["of"]["quote"]), numbers_of_quote(variant["quote"])
    if stored == shown:
        return None

    def fmt(numbers: set[float]) -> str:
        return ", ".join(str(int(n)) if n == int(n) else str(n) for n in sorted(numbers)) or "none"

    return fmt(stored - shown), fmt(shown - stored)


def official_number_differences(kb: dict) -> list[dict]:
    rows = []
    for variant in kb.get("quoteVariants") or []:
        try:
            difference = number_difference(variant) if variant.get("official") else None
        except (KeyError, TypeError):
            continue
        if difference:
            of = variant["of"]
            rows.append(
                {"docId": of["docId"], "page": of["page"], "lang": variant["lang"], "storedOnly": difference[0], "hereOnly": difference[1], "stored": of["quote"], "here": variant["quote"]}
            )
    return rows


def check_brand_antigens(mapping: dict, owner: str) -> list[Issue]:
    """A sourced brand states antigens, and they are those of every ATC code it cites (S01 column I)."""
    from .brands import ATC_ANTIGENS  # local import: brands reads the Swissmedic file only when called

    if _get(mapping, "status") != "sourced":
        return []
    antigens = _get(mapping, "antigens") or []
    codes = {_get(c, "quote") for c in _get(mapping, "citations", []) or [] if _get(c, "docId") == "S01" and _get(c, "section") == "I"}
    if not antigens or not codes:
        return [Issue(owner, "brand", "a sourced brand needs antigens and at least one cited ATC code")]
    wrong = sorted(code for code in codes if sorted(ATC_ANTIGENS.get(code, [])) != sorted(antigens))
    return [Issue(owner, "brand", f"antigens {antigens} differ from ATC {code}") for code in wrong]


# ───────────────────────────── Rows ─────────────────────────────


def check_rule(rule: dict, sources: dict[str, dict], evidence: Evidence) -> list[Issue]:
    rule_id = str(_get(rule, "id", "<rule without id>"))
    issues = _shape(Rule, rule, rule_id)

    vaccine = _get(rule, "vaccine")
    if vaccine != "*" and vaccine not in C.VACCINE_IDS:
        issues.append(Issue(rule_id, "vaccine", f"unknown vaccine {vaccine!r}"))
    params = _get(rule, "params", {}) or {}
    cantons = [_get(params, "canton")] if "canton" in params else []
    cantons += _get(params, "excludedCantons", []) or []
    for canton in cantons:
        if canton not in C.CANTON_CODES:
            issues.append(Issue(rule_id, "canton", f"unknown canton {canton!r}"))

    valid_from, valid_to = _get(rule, "validFrom"), _get(rule, "validTo")
    if isinstance(valid_from, str) and isinstance(valid_to, str) and valid_from > valid_to:
        issues.append(Issue(rule_id, "dates", f"validFrom {valid_from} is after validTo {valid_to}"))

    citations = rule_citations(rule)
    if not citations:
        issues.append(Issue(rule_id, "quote", "a rule needs at least one citation"))
    for citation in citations:
        issues.extend(check_citation(citation, rule_id, sources, evidence))

    quoted: set[float] = set()
    for citation in citations:
        if isinstance(_get(citation, "quote"), str):
            quoted |= numbers_of_quote(citation["quote"])
    for number in sorted(set(numbers_in(params))):
        if number not in quoted:
            shown = int(number) if number.is_integer() else number
            issues.append(Issue(rule_id, "numbers", f"number {shown} of params appears in no quote of the rule"))

    if _get(rule, "reviewStatus") == "approved" and not _get(rule, "reviewedBy"):
        issues.append(Issue(rule_id, "review", "an approved rule needs reviewedBy"))
    return issues


def check_conflict(conflict: dict, kb: dict, sources: dict[str, dict], evidence: Evidence) -> list[Issue]:
    conflict_id = str(_get(conflict, "id", "<conflict without id>"))
    issues = _shape(Conflict, conflict, conflict_id)
    canton, vaccine, key = _get(conflict, "canton"), _get(conflict, "vaccine"), _get(conflict, "key")
    if canton is not None and canton not in C.CANTON_CODES:
        issues.append(Issue(conflict_id, "canton", f"unknown canton {canton!r}"))
    if vaccine is not None and vaccine not in C.VACCINE_IDS:
        issues.append(Issue(conflict_id, "vaccine", f"unknown vaccine {vaccine!r}"))
    if key is not None:
        if key not in kb.get("cantonPermissions", {}):
            issues.append(Issue(conflict_id, "reference", f"key {key!r} is not a cantonal permission"))
        elif key != f"{canton}|{vaccine}":
            issues.append(Issue(conflict_id, "reference", f"key {key!r} differs from canton|vaccine"))
    for value in _get(conflict, "values", []) or []:
        if _get(value, "sourceId") not in sources:
            issues.append(Issue(conflict_id, "doc_id", f"unknown source {_get(value, 'sourceId')!r}"))
        if isinstance(_get(value, "citation"), dict):
            issues.extend(check_citation(value["citation"], conflict_id, sources, evidence))
    return issues


def check_permission(key: str, row: dict, kb: dict, sources: dict[str, dict], conflict_ids: set[str]) -> list[Issue]:
    issues = _shape(CantonPermission, row, key)
    canton, vaccine = _get(row, "canton"), _get(row, "vaccine")
    if canton not in C.CANTON_CODES:
        issues.append(Issue(key, "canton", f"unknown canton {canton!r}"))
    if vaccine not in C.VACCINE_IDS:
        issues.append(Issue(key, "vaccine", f"unknown vaccine {vaccine!r}"))
    if not (key == _get(row, "key") == f"{canton}|{vaccine}"):
        issues.append(Issue(key, "reference", f"record key, row.key {_get(row, 'key')!r} and canton|vaccine differ"))
    if canton not in kb.get("cantons", {}):
        issues.append(Issue(key, "reference", f"canton {canton!r} has no entry in cantons"))
    for source_id in _get(row, "sourceIds", []) or []:
        if source_id not in sources:
            issues.append(Issue(key, "doc_id", f"unknown source {source_id!r}"))
    for conflict_id in _get(row, "conflictIds", []) or []:
        if conflict_id not in conflict_ids:
            issues.append(Issue(key, "reference", f"unknown conflict {conflict_id!r}"))
    return issues


# ───────────────────────────── Whole knowledge base ─────────────────────────────


def validate_kb(kb: dict, evidence: Evidence) -> list[Issue]:
    """All issues of a candidate knowledge base (empty list = valid)."""
    issues: list[Issue] = []
    source_rows = [row for row in kb.get("sources", []) if isinstance(row, dict)]
    sources = {row.get("id"): row for row in source_rows}
    rules = kb.get("rules", [])
    conflicts = kb.get("conflicts", [])
    permissions = kb.get("cantonPermissions", {})

    collections = (
        ("sources", [str(_get(row, "id")) for row in kb.get("sources", [])]),
        ("rules", [str(_get(row, "id")) for row in rules]),
        ("conflicts", [str(_get(row, "id")) for row in conflicts]),
        ("nationalRules", [str(_get(row, "id")) for row in kb.get("nationalRules", [])]),
        ("brandMappings", [str(_get(row, "key")) for row in kb.get("brandMappings", [])]),
    )
    for name, ids in collections:
        for duplicate in _duplicates(ids):
            issues.append(Issue(duplicate, "unique_id", f"id used more than once in {name}"))

    for row in kb.get("sources", []):
        issues.extend(_shape(Source, row, str(_get(row, "id", "<source without id>"))))
        issues.extend(check_downloaded_pdf(row, evidence))
    for rule in rules:
        issues.extend(check_rule(rule, sources, evidence))
    for conflict in conflicts:
        issues.extend(check_conflict(conflict, kb, sources, evidence))
    conflict_ids = {str(_get(row, "id")) for row in conflicts}
    for key, row in permissions.items():
        issues.extend(check_permission(key, row, kb, sources, conflict_ids))

    for code, info in kb.get("cantons", {}).items():
        issues.extend(_shape(CantonInfo, info, f"cantons.{code}"))
        if code not in C.CANTON_CODES or _get(info, "canton") != code:
            issues.append(Issue(f"cantons.{code}", "canton", f"unknown or mismatched canton {code!r}"))
        if _get(info, "sourceId") not in sources:
            issues.append(Issue(f"cantons.{code}", "doc_id", f"unknown source {_get(info, 'sourceId')!r}"))
    for rule in kb.get("nationalRules", []):
        rule_id = str(_get(rule, "id", "<national rule without id>"))
        issues.extend(_shape(NationalRule, rule, rule_id))
        if _get(rule, "sourceId") not in sources:
            issues.append(Issue(rule_id, "doc_id", f"unknown source {_get(rule, 'sourceId')!r}"))

    for mapping in kb.get("brandMappings", []):
        owner = f"brandMappings.{_get(mapping, 'key')}"
        issues.extend(_shape(BrandMapping, mapping, owner))
        for citation in _get(mapping, "citations", []) or []:
            issues.extend(check_citation(citation, owner, sources, evidence))
        issues.extend(check_brand_antigens(mapping, owner))
    for entry in kb.get("glossary", []):
        owner = f"glossary.{_get(entry, 'id')}"
        issues.extend(_shape(GlossaryEntry, entry, owner))
        if isinstance(_get(entry, "citation"), dict):
            issues.extend(check_citation(entry["citation"], owner, sources, evidence))
    for explainer in kb.get("patientExplainers", []):
        owner = f"patientExplainers.{_get(explainer, 'vaccine')}"
        issues.extend(_shape(PatientExplainer, explainer, owner))
        for citation in _get(explainer, "citations", []) or []:
            issues.extend(check_citation(citation, owner, sources, evidence))
        if _get(explainer, "status") == "reviewed" and not _get(explainer, "reviewedBy"):
            issues.append(Issue(owner, "review", "a reviewed explainer needs reviewedBy"))
    issues.extend(check_variants(kb, sources, evidence))
    for entry in kb.get("changeLog", []):
        issues.extend(_shape(ChangeLogEntry, entry, f"changeLog.{_get(entry, 'version')}"))

    # Top-level fields (versions, dates, missing or unknown keys): rows were checked one by one above.
    shell = {**kb, **{name: ({} if isinstance(kb.get(name), dict) else []) for name in _COLLECTIONS if name in kb}}
    issues.extend(_shape(KnowledgeBase, shell, "knowledgeBase"))
    return issues


_COLLECTIONS = (
    "sources",
    "rules",
    "cantonPermissions",
    "cantons",
    "nationalRules",
    "conflicts",
    "brandMappings",
    "glossary",
    "patientExplainers",
    "quoteVariants",
    "changeLog",
)


def count_citations(kb: dict) -> int:
    total = sum(len(rule_citations(rule)) for rule in kb.get("rules", []))
    total += sum(1 for c in kb.get("conflicts", []) for v in c.get("values", []) if v.get("citation"))
    total += sum(len(row.get("citations", [])) for row in kb.get("brandMappings", []))
    total += sum(1 for row in kb.get("glossary", []) if row.get("citation"))
    total += sum(len(row.get("citations", [])) for row in kb.get("patientExplainers", []))
    return total


def passage_coverage(kb: dict) -> dict:
    from . import variants as variant_module

    return variant_module.coverage(kb)


def report(kb: dict, issues: list[Issue]) -> dict:
    return {
        "ok": not issues,
        "knowledgeVersion": kb.get("knowledgeVersion"),
        "checked": {
            "sources": len(kb.get("sources", [])),
            "rules": len(kb.get("rules", [])),
            "cantonPermissions": len(kb.get("cantonPermissions", {})),
            "cantons": len(kb.get("cantons", {})),
            "nationalRules": len(kb.get("nationalRules", [])),
            "conflicts": len(kb.get("conflicts", [])),
            "citations": count_citations(kb),
            "quoteVariants": len(kb.get("quoteVariants") or []),
        },
        # per document and display language: cited passages with / without a passage in that language
        "passagesByLanguage": passage_coverage(kb),
        # official passages whose numbers are written differently from the stored passage: to read by a person
        "officialNumberDifferences": official_number_differences(kb),
        "issueCount": len(issues),
        "issues": [asdict(issue) for issue in issues],
    }


def write_report(kb: dict, issues: list[Issue]) -> dict:
    result = report(kb, issues)
    VALIDATION_REPORT.parent.mkdir(parents=True, exist_ok=True)
    VALIDATION_REPORT.write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return result


def run() -> tuple[dict, list[Issue]]:
    """Assemble the candidate from the pack and the seeds, validate it, write the report."""
    from .candidate import assemble  # local import: candidate.py uses this module's helpers

    evidence = Evidence.from_pack()
    try:
        kb = assemble()
    except PipelineError as error:  # bad cell or malformed seed: reported like any other issue
        issues = [Issue(error.row_id, "assemble", str(error).removeprefix(f"{error.row_id}: "))]
        write_report({}, issues)
        return {}, issues
    issues = validate_kb(kb, evidence)
    write_report(kb, issues)
    return kb, issues


def print_summary(kb: dict, issues: list[Issue]) -> None:
    checked = report(kb, issues)["checked"]
    counts = ", ".join(f"{count} {name}" for name, count in checked.items())
    if issues:
        print(f"validate FAILED: {len(issues)} issue(s) ({counts})")
        for issue in issues[:40]:
            print(f"  {issue}")
        if len(issues) > 40:
            print(f"  ... and {len(issues) - 40} more, see {VALIDATION_REPORT.name}")
    else:
        print(f"validate OK: {counts}")


def main(argv: list[str]) -> int:
    kb, issues = run()
    print_summary(kb, issues)
    return 1 if issues else 0
