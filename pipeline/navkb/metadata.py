"""Reader for 04_Sources_metadata.xlsx (sheet "Sources"): one raw row per file or link of the pack.

Columns are found by header name, never by position. Read-only.
"""

from __future__ import annotations

import hashlib
from dataclasses import dataclass
from pathlib import Path

import openpyxl

from .paths import DATA_DIR, SOURCES_METADATA

SHEET = "Sources"
HEADERS = (
    "ID",
    "Folder",
    "File name",
    "Title",
    "Publisher / author",
    "Type",
    "Language",
    "Date / version",
    "What it is used for",
    "Source URL",
    "Retrieved on",
)


@dataclass(frozen=True)
class MetadataRow:
    row: int  # Excel row number (row 1 = header)
    id: str
    folder: str
    file_name: str
    title: str
    publisher: str
    type: str
    language: str
    date_version: str
    used_for: str
    url_text: str  # cell text of "Source URL" (not always a URL)
    hyperlink: str | None  # hyperlink target of that cell, when there is one
    retrieved_on: str

    @property
    def path(self) -> Path | None:
        """File inside the data pack, or None for a link-only row."""
        if self.folder.startswith("Links only"):
            return None
        folder = DATA_DIR if self.folder == "(root)" else DATA_DIR / self.folder
        return folder / self.file_name


def cell_text(value: object) -> str:
    """Cell value as stripped text ('' for an empty cell). Numbers keep their shortest form."""
    if value is None:
        return ""
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value).strip()


def header_index(sheet, expected: tuple[str, ...]) -> dict[str, int]:
    """Map header name -> column index (0-based); stops if an expected header is missing."""
    found = {cell_text(cell.value): index for index, cell in enumerate(sheet[1])}
    missing = [name for name in expected if name not in found]
    if missing:
        raise ValueError(f"sheet {sheet.title!r}: missing header(s) {missing}; found {list(found)}")
    return found


def read_metadata_rows(path: Path = SOURCES_METADATA) -> list[MetadataRow]:
    workbook = openpyxl.load_workbook(path, data_only=True)
    sheet = workbook[SHEET]
    columns = header_index(sheet, HEADERS)
    rows: list[MetadataRow] = []
    for cells in sheet.iter_rows(min_row=2):
        get = lambda name: cell_text(cells[columns[name]].value)  # noqa: E731
        if not get("ID"):
            continue
        url_cell = cells[columns["Source URL"]]
        rows.append(
            MetadataRow(
                row=cells[0].row,
                id=get("ID"),
                folder=get("Folder"),
                file_name=get("File name"),
                title=get("Title"),
                publisher=get("Publisher / author"),
                type=get("Type"),
                language=get("Language"),
                date_version=get("Date / version"),
                used_for=get("What it is used for"),
                url_text=get("Source URL"),
                hyperlink=url_cell.hyperlink.target if url_cell.hyperlink else None,
                retrieved_on=get("Retrieved on"),
            )
        )
    ids = [row.id for row in rows]
    if len(ids) != len(set(ids)):
        raise ValueError(f"{path.name}: duplicate ids in sheet {SHEET!r}")
    return rows


def pdf_documents(rows: list[MetadataRow] | None = None) -> list[MetadataRow]:
    """The official PDF documents of the pack (ids D01..D07), in metadata order."""
    rows = read_metadata_rows() if rows is None else rows
    return [row for row in rows if row.file_name.lower().endswith(".pdf")]


def sha256_of(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()
