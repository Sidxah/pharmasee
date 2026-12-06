"""Cited passages in the other languages: pipeline/translations/quotes.jsonl -> quoteVariants.

One JSON row per stored passage and language:

    {"of": {"docId": "D01", "page": 15, "quote": "<stored passage>"}, "lang": "fr", "official": true,
     "quote": "<the passage in the official French text>", "source": {"docId": "D06", "page": 15, "section": null}}
    {"of": {"docId": "T01", "page": null, "quote": "<stored cell>"}, "lang": "fr", "official": false,
     "quote": "<our translation>", "source": null}

- official: the passage is copied from an official document in that language. Its citation is built
  here from the source metadata (title, version, date, url are never typed by hand) and the validator
  checks it verbatim on the cited page, like any rule citation.
- not official: our own translation of the stored passage, written offline and read by a person.
  It has no citation: the screen keeps the document, version and date of the stored passage.
- Display only. No rule, verdict or date reads these rows; the engine keeps the stored citation.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Iterator

from .cite import pdf_citation
from .errors import PipelineError
from .paths import ROOT

QUOTES_FILE = ROOT / "pipeline" / "translations" / "quotes.jsonl"
_ROW_KEYS = {"of", "lang", "official", "quote", "source"}


class VariantError(PipelineError):
    def __init__(self, line: int, message: str) -> None:
        super().__init__(message, f"quoteVariants.line{line}")


def _rows(path: Path) -> Iterator[tuple[int, dict]]:
    for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except json.JSONDecodeError as error:
            raise VariantError(number, f"not a JSON row: {error}") from error
        if not isinstance(row, dict) or set(row) != _ROW_KEYS:
            raise VariantError(number, f"a row needs exactly the keys {sorted(_ROW_KEYS)}")
        yield number, row


def sort_key(variant: dict) -> tuple[str, int, str, str]:
    of = variant["of"]
    return (str(of.get("docId")), of.get("page") or 0, str(of.get("quote")), str(variant.get("lang")))


def load(sources: dict[str, dict], path: Path = QUOTES_FILE) -> list[dict]:
    """The quoteVariants of the knowledge base, sorted (deterministic build). No file = no variant."""
    if not path.exists():
        return []
    variants: list[dict] = []
    for number, row in _rows(path):
        of, origin = row["of"], row["source"]
        if not isinstance(of, dict) or set(of) != {"docId", "page", "quote"}:
            raise VariantError(number, "'of' needs exactly docId, page and quote")
        citation: dict[str, Any] | None = None
        if row["official"] is True:
            if not isinstance(origin, dict) or set(origin) != {"docId", "page", "section"}:
                raise VariantError(number, "an official passage needs source = {docId, page, section}")
            source = sources.get(origin["docId"])
            if source is None:
                raise VariantError(number, f"unknown source document {origin['docId']!r}")
            citation = pdf_citation(source, origin["page"], row["quote"], origin["section"], quote_lang=row["lang"])
        elif origin is not None:
            raise VariantError(number, "our own translation has no source: set source to null")
        variants.append(
            {"of": of, "lang": row["lang"], "quote": row["quote"], "official": row["official"], "citation": citation}
        )
    return sorted(variants, key=sort_key)


def cited_passages(kb: dict) -> dict[tuple[str, int | None, str], str]:
    """Every passage cited anywhere in the knowledge base: (docId, page, quote) -> language of the quote."""
    found: dict[tuple[str, int | None, str], str] = {}

    def walk(value: Any) -> None:
        if isinstance(value, dict):
            if isinstance(value.get("quote"), str) and "docId" in value and "quoteLang" in value:
                found[(value["docId"], value.get("page"), value["quote"])] = value["quoteLang"]
            for child in value.values():
                walk(child)
        elif isinstance(value, list):
            for child in value:
                walk(child)

    for name, value in kb.items():
        if name != "quoteVariants":
            walk(value)
    # The engine also quotes, at run time, the status cell of a cantonal row ("Pharmacist may vaccinate")
    # and shows the same labels as the value of a conflict side: they are cells of the table too.
    for row in (kb.get("cantonPermissions") or {}).values():
        for label in (row.get("label"), (row.get("pharmasuisse") or {}).get("label")):
            if isinstance(label, str) and label:
                found.setdefault(("T01", None, label), "en")
    return found


def attached(kb: dict) -> list[dict]:
    """The variants whose stored passage is still cited. When the knowledge-base agent rewrites a rule
    from a new edition (D38), the passage in the other language no longer matches the stored one: it is
    left out and the new passage is shown in its own language until a row is written for it."""
    cited = cited_passages(kb)
    return [v for v in kb.get("quoteVariants") or [] if (v["of"].get("docId"), v["of"].get("page"), v["of"].get("quote")) in cited]


def coverage(kb: dict, langs: tuple[str, ...] = ("de", "fr")) -> dict[str, dict[str, dict[str, int]]]:
    """Per document and display language: how many cited passages can be shown in that language."""
    have = {
        (v["of"].get("docId"), v["of"].get("page"), v["of"].get("quote"), v.get("lang"))
        for v in kb.get("quoteVariants") or []
        if isinstance(v, dict) and isinstance(v.get("of"), dict)
    }
    result: dict[str, dict[str, dict[str, int]]] = {}
    for (doc_id, page, quote), quote_lang in sorted(cited_passages(kb).items(), key=lambda item: (item[0][0], item[0][1] or 0, item[0][2])):
        for lang in langs:
            if lang == quote_lang:
                continue
            cell = result.setdefault(doc_id, {}).setdefault(lang, {"with": 0, "without": 0})
            cell["with" if (doc_id, page, quote, lang) in have else "without"] += 1
    return result
