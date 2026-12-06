"""Official PDFs saved by hand under pipeline/sources/, outside the data pack.

They are the publisher's own versions, in another language, of documents of the pack (F02 = the French
"Document de référence" of D02, F03 = the French commentary of D03). They are never the source of a
rule: only of a passage shown in the language of the screen (pipeline/translations/quotes.jsonl).

pipeline/sources/downloaded.json lists them. Title and version are typed there once, and the validator
checks that both are printed on page 1 of the file.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

from .errors import PipelineError
from .metadata import sha256_of
from .models import Provenance, Source
from .paths import ROOT

SEED = ROOT / "pipeline" / "sources" / "downloaded.json"
_KEYS = {
    "id", "versionOf", "title", "publisher", "type", "language", "dateVersionRaw", "versionDate", "file", "url", "usedFor", "retrievedOn",
}  # fmt: skip


@dataclass(frozen=True)
class DownloadedPdf:
    id: str
    path: Path
    row: dict


def documents(seed: Path = SEED) -> list[DownloadedPdf]:
    if not seed.exists():
        return []
    found: list[DownloadedPdf] = []
    for row in json.loads(seed.read_text(encoding="utf-8")):
        if not isinstance(row, dict) or set(row) != _KEYS:
            raise PipelineError(f"a downloaded document needs exactly the keys {sorted(_KEYS)}", "downloaded.json")
        path = ROOT / row["file"]
        if not path.exists():
            raise PipelineError(f"missing file {row['file']}", f"downloaded.{row['id']}")
        found.append(DownloadedPdf(id=row["id"], path=path, row=row))
    return found


def sources(seed: Path = SEED) -> list[Source]:
    return [
        Source(
            id=document.id,
            title=document.row["title"],
            publisher=document.row["publisher"],
            type=document.row["type"],
            language=document.row["language"],
            date_version_raw=document.row["dateVersionRaw"],
            version_date=document.row["versionDate"],
            file=document.row["file"],
            sha256=sha256_of(document.path),
            url=document.row["url"],
            used_for=document.row["usedFor"],
            retrieved_on=document.row["retrievedOn"],
            origin="downloaded",
            provenance=Provenance(file=document.row["file"], sheet=None, row=None, page=None),
        )
        for document in documents(seed)
    ]
