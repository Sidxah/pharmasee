"""Adversarial check of block B1 (step A8), independent from the pipeline code.

Part 1 (automatic): N cantonal permissions drawn at random from src/knowledge/knowledge.json are
compared, field by field, with the workbook RE-READ BY ANOTHER READER: the xlsx is opened as a zip and
its XML is parsed with the standard library only (no openpyxl, no navkb import).

Part 2 (prepared here, done by a reader): M pages are drawn at random among the extracted PDF pages;
each one is then compared with the PDF page itself (Read pages=N) and the result is written by hand
in the report.

Usage: python pipeline/tools/verify_sample.py [--seed N] [--rows 15] [--pages 10]
Writes pipeline/build/verify_b1.md (gitignored). Exit code 1 when a compared field differs.
"""

from __future__ import annotations

import argparse
import json
import random
import re
import sys
import zipfile
from pathlib import Path
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parents[2]
WORKBOOK = ROOT / "docs" / "case" / "data" / "02_Cantonal_table.xlsx"
KNOWLEDGE = ROOT / "src" / "knowledge" / "knowledge.json"
TEXT_INDEX = ROOT / "pipeline" / "build" / "text" / "index.json"
REPORT = ROOT / "pipeline" / "build" / "verify_b1.md"

NS = {
    "m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
    "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    "p": "http://schemas.openxmlformats.org/package/2006/relationships",
}

# Code letters of 00_README, typed again here on purpose (not imported from the pipeline).
CODES = {"Allowed": "Y", "Not in cantonal list": "N", "Follow-up doses only": "F"}


def read_sheet(path: Path, sheet_name: str) -> dict[int, dict[str, str]]:
    """{excel row number: {column letter: text}} for one sheet, read from the raw XML."""
    with zipfile.ZipFile(path) as archive:
        shared = []
        if "xl/sharedStrings.xml" in archive.namelist():
            root = ElementTree.fromstring(archive.read("xl/sharedStrings.xml"))
            for item in root.findall("m:si", NS):
                shared.append("".join(node.text or "" for node in item.iter(f"{{{NS['m']}}}t")))
        workbook = ElementTree.fromstring(archive.read("xl/workbook.xml"))
        relations = ElementTree.fromstring(archive.read("xl/_rels/workbook.xml.rels"))
        targets = {rel.get("Id"): rel.get("Target") for rel in relations.findall("p:Relationship", NS)}
        target = None
        for sheet in workbook.find("m:sheets", NS):
            if sheet.get("name") == sheet_name:
                target = targets[sheet.get(f"{{{NS['r']}}}id")]
        if target is None:
            raise SystemExit(f"sheet {sheet_name!r} not found")
        xml = ElementTree.fromstring(archive.read("xl/" + target.lstrip("/").removeprefix("xl/")))

    rows: dict[int, dict[str, str]] = {}
    for row in xml.iter(f"{{{NS['m']}}}row"):
        cells: dict[str, str] = {}
        for cell in row.findall("m:c", NS):
            column = re.match(r"[A-Z]+", cell.get("r")).group(0)
            kind = cell.get("t")
            value = cell.find("m:v", NS)
            if kind == "s" and value is not None:
                text = shared[int(value.text)]
            elif kind == "inlineStr":
                text = "".join(node.text or "" for node in cell.iter(f"{{{NS['m']}}}t"))
            else:
                text = value.text if value is not None and value.text is not None else ""
            cells[column] = text.strip()
        rows[int(row.get("r"))] = cells
    return rows


def compare_row(row: dict, cells: dict[str, str], sources: dict[str, dict]) -> list[tuple[str, str, str, bool]]:
    """(field, value in knowledge.json, value in the workbook, equal?) for every column of the row."""
    get = lambda column: cells.get(column, "")  # noqa: E731
    first_source = sources[row["sourceIds"][0]]
    checks = [
        ("B Canton", row["canton"], get("B")),
        ("C Canton name", row["cantonName"], get("C")),
        ("D Vaccine", row["vaccineLabel"], get("D")),
        ("E Pharmacist may vaccinate", row["label"], get("E")),
        ("E -> code", row["code"], CODES.get(get("E"), "?")),
        ("F Min. age", "" if row["minAge"] is None else str(row["minAge"]), get("F")),
        ("G Prescription needed", row["prescriptionRaw"], get("G")),
        ("H Vaccine-specific note", row["note"] or "", get("H")),
        ("I pharmaSuisse 11.11.2026", row["pharmasuisse"]["label"], get("I")),
        ("I -> code", row["pharmasuisse"]["code"], CODES.get(get("I"), "?")),
        ("J Status", row["statusRaw"], get("J")),
        ("L Source URL", first_source["url"] or "", get("L")),
        ("M Source date", row["sourceDate"]["raw"], get("M")),
        ("first dose in pharmacy", str(row["firstDoseInPharmacy"]), str(get("E") == "Allowed")),
        ("follow-up in pharmacy", str(row["followUpInPharmacy"]), str(get("E") != "Not in cantonal list")),
    ]
    if row["sourceIds"][0].startswith("CANTON_"):
        checks.append(("K Source", first_source["title"], get("K")))
    return [(name, ours, theirs, ours == theirs) for name, ours, theirs in checks]


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--seed", type=int, default=None)
    parser.add_argument("--rows", type=int, default=15)
    parser.add_argument("--pages", type=int, default=10)
    args = parser.parse_args()
    seed = args.seed if args.seed is not None else random.SystemRandom().randrange(10**6)
    rng = random.Random(seed)

    kb = json.loads(KNOWLEDGE.read_text(encoding="utf-8"))
    sources = {source["id"]: source for source in kb["sources"]}
    sheet = read_sheet(WORKBOOK, "Rules")
    keys = rng.sample(sorted(kb["cantonPermissions"]), args.rows)

    lines = [
        "# verify_b1: adversarial check of pipeline 1 (block B1, step A8)",
        "",
        f"Random seed: `{seed}` (rerun: `python pipeline/tools/verify_sample.py --seed {seed}`).",
        "",
        f"## 1. {args.rows} cantonal permissions drawn at random vs the workbook re-read apart",
        "",
        "Reader: zip + XML with the Python standard library (no openpyxl, no pipeline code).",
        f"Workbook rows read in sheet Rules: {len(sheet) - 1} data rows.",
        "",
        "| # | Key | Rules row | Code | Fields compared | Differences |",
        "|---|---|---|---|---|---|",
    ]
    total_fields, total_differences = 0, 0
    details: list[str] = []
    for number, key in enumerate(keys, start=1):
        row = kb["cantonPermissions"][key]
        excel_row = row["provenance"]["row"]
        results = compare_row(row, sheet[excel_row], sources)
        different = [result for result in results if not result[3]]
        total_fields += len(results)
        total_differences += len(different)
        lines.append(f"| {number} | `{key}` | {excel_row} | {row['code']} | {len(results)} | {len(different)} |")
        for name, ours, theirs, _ in different:
            details.append(f"- `{key}` row {excel_row}, {name}: knowledge.json {ours!r} / workbook {theirs!r}")
    lines += ["", f"Result: {total_fields - total_differences}/{total_fields} fields identical, {total_differences} difference(s)."]
    lines += details

    index = json.loads(TEXT_INDEX.read_text(encoding="utf-8"))
    all_pages = [(entry["docId"], page, entry["file"]) for entry in index for page in range(1, entry["pages"] + 1)]
    drawn = sorted(rng.sample(all_pages, args.pages))
    lines += [
        "",
        f"## 2. {args.pages} extracted pages drawn at random vs the PDF page ({len(all_pages)} pages in 5 documents)",
        "",
        "Each page below was opened in the PDF (Read pages=N) and compared with pipeline/build/text/<docId>/pNNN.txt.",
        "",
        "| # | Document | Page | Extracted file |",
        "|---|---|---|---|",
    ]
    for number, (doc_id, page, _file) in enumerate(drawn, start=1):
        lines.append(f"| {number} | {doc_id} | {page} | `pipeline/build/text/{doc_id}/p{page:03d}.txt` |")
    lines.append("")

    REPORT.parent.mkdir(parents=True, exist_ok=True)
    REPORT.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(lines))
    return 1 if total_differences else 0


if __name__ == "__main__":
    sys.exit(main())
