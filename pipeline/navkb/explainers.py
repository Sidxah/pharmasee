"""Part A patient explainers (T20): pipeline/patient_texts/<vaccine>.<de|fr>.md -> patientExplainers.

File format (one file per vaccine and language):

    ## protectsAgainst
    One or two short sentences.
    ## whyRecommended
    ...
    ## nextStep          (optional: generic, the personal date comes from the engine)
    ...
    ## citations         (German file only: "- <docId> p<page> | <verbatim quote>")
    - D01 p15 | Immunkompetente Personen ab dem Alter von 65 Jahren

The citations are checked by the validator like rule citations (verbatim on the cited page).
Every explainer is a draft (status "draft", reviewedBy null) until a person reviews it. Side
effects stay null: D01-D05 hold no citable source for them (mentor question 10).
"""

from __future__ import annotations

import re
from pathlib import Path

from . import constants as C
from .errors import PipelineError
from .paths import ROOT

TEXTS_DIR = ROOT / "pipeline" / "patient_texts"
FIELDS = ("protectsAgainst", "whyRecommended", "nextStep")
_CITATION = re.compile(r"^-\s*(D0\d)\s+p(\d+)\s*\|\s*(.+?)\s*$")


class ExplainerError(PipelineError):
    def __init__(self, vaccine: str, message: str) -> None:
        super().__init__(message, f"patientExplainers.{vaccine}")


def _sections(path: Path, vaccine: str) -> dict[str, str]:
    if not path.exists():
        raise ExplainerError(vaccine, f"missing patient text {path.name}")
    sections: dict[str, list[str]] = {}
    current: str | None = None
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.startswith("## "):
            current = line[3:].strip()
            sections[current] = []
        elif current is not None:
            sections[current].append(line)
    return {name: "\n".join(lines).strip() for name, lines in sections.items()}


def _citation(line: str, vaccine: str, sources: dict[str, dict]) -> dict:
    match = _CITATION.match(line)
    if not match:
        raise ExplainerError(vaccine, f"bad citation line {line!r} (expected '- D01 p15 | quote')")
    doc_id, page, quote = match.group(1), int(match.group(2)), match.group(3)
    source = sources.get(doc_id)
    if source is None:
        raise ExplainerError(vaccine, f"citation of unknown document {doc_id}")
    return {
        "date": source.get("versionDate"),
        "docId": doc_id,
        "page": page,
        "provenance": None,
        "quote": quote,
        "quoteLang": "de",
        "section": None,
        "title": source["title"],
        "url": source.get("url"),
        "version": source.get("dateVersionRaw"),
    }


def _default_sources() -> dict[str, dict]:
    from . import excel
    from .models import dump

    return {source.id: dump(source) for source in excel.read_all()["sources"]}


def load_explainers(
    directory: Path = TEXTS_DIR, vaccines: tuple[str, ...] = C.VACCINE_IDS, sources: dict[str, dict] | None = None
) -> list[dict]:
    sources = sources if sources is not None else _default_sources()
    rows: list[dict] = []
    for vaccine in vaccines:
        de = _sections(directory / f"{vaccine}.de.md", vaccine)
        fr = _sections(directory / f"{vaccine}.fr.md", vaccine)
        texts: dict[str, dict | None] = {}
        for field in FIELDS:
            if not de.get(field) and not fr.get(field):
                if field != "nextStep":
                    raise ExplainerError(vaccine, f"{field} is empty")
                texts[field] = None
                continue
            if not de.get(field) or not fr.get(field):
                raise ExplainerError(vaccine, f"{field} must be written in DE and FR")
            texts[field] = {"de": " ".join(de[field].split()), "fr": " ".join(fr[field].split())}
        lines = [line for line in de.get("citations", "").splitlines() if line.strip()]
        if not lines:
            raise ExplainerError(vaccine, "no citation")
        rows.append(
            {
                "citations": [_citation(line, vaccine, sources) for line in lines],
                "nextStep": texts["nextStep"],
                "protectsAgainst": texts["protectsAgainst"],
                "reviewedAt": None,
                "reviewedBy": None,
                "sideEffects": None,
                "status": "draft",
                "vaccine": vaccine,
                "whyRecommended": texts["whyRecommended"],
            }
        )
    return rows
