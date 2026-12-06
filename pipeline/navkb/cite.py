"""Builders for `Citation` dicts: title, version, date and url are always COPIED from the source
metadata, never typed by hand, so a seed or a proposal only supplies document, page and quote."""

from __future__ import annotations

from .paths import CANTONAL_TABLE


def pdf_citation(source: dict, page: int, quote: str, section: str | None = None, quote_lang: str = "de") -> dict:
    """Citation of a passage of an official PDF (page = PDF index, base 1)."""
    return {
        "docId": source["id"],
        "title": source["title"],
        "page": page,
        "section": section,
        "quote": quote,
        "quoteLang": quote_lang,
        "version": source["dateVersionRaw"],
        "date": source["versionDate"],
        "url": source["url"],
        "provenance": None,
    }


def table_citation(table_source: dict, sheet: str, row: int, column: str, quote: str) -> dict:
    """Citation of ONE cell of the cantonal table: `section` is the column header, the quote is the cell."""
    return {
        "docId": table_source["id"],
        "title": table_source["title"],
        "page": None,
        "section": column,
        "quote": quote,
        "quoteLang": "en",
        "version": table_source["dateVersionRaw"],
        "date": table_source["versionDate"],
        "url": table_source["url"],
        "provenance": {"file": CANTONAL_TABLE.name, "sheet": sheet, "row": row, "page": None},
    }
