"""Review queues (T13): one CSV per vaccine for the human reviewer (T21).

pipeline/review/queue_<vaccine>.csv lists every rule row of that vaccine with its parameters, first
quote, document and page. The reviewer opens the page, then writes one line per row in
pipeline/review/decisions.csv. Rows for every vaccine ("*") go to queue_general.csv.
The skeptic column holds the first line of pipeline/build/skeptic_<vaccine>.md when it exists.
"""

from __future__ import annotations

import csv
import io
import json
from pathlib import Path

from .paths import BUILD_DIR, ROOT

REVIEW_DIR = ROOT / "pipeline" / "review"
COLUMNS = ["id", "vaccine", "type", "layer", "params", "quote", "doc", "page", "skeptic", "decision", "comment"]


def _skeptic_note(vaccine: str) -> str:
    path = BUILD_DIR / f"skeptic_{vaccine}.md"
    if not path.exists():
        return ""
    lines = [line.strip() for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]
    return lines[0] if lines else ""


def queue_text(rules: list[dict], vaccine: str) -> str:
    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, fieldnames=COLUMNS, lineterminator="\n")
    writer.writeheader()
    skeptic = _skeptic_note(vaccine)
    for rule in sorted(rules, key=lambda row: row["id"]):
        citation = rule["citations"][0]
        decision = {"approved": "approve", "needs_mentor": "needs_mentor"}.get(rule["reviewStatus"], "")
        writer.writerow(
            {
                "id": rule["id"],
                "vaccine": rule["vaccine"],
                "type": rule["type"],
                "layer": rule["layer"],
                "params": json.dumps(rule["params"], ensure_ascii=False, sort_keys=True),
                "quote": citation["quote"],
                "doc": citation["docId"],
                "page": "" if citation.get("page") is None else citation["page"],
                "skeptic": skeptic,
                "decision": decision,
                "comment": "",
            }
        )
    return buffer.getvalue()


def write_queues(kb: dict, directory: Path = REVIEW_DIR) -> list[Path]:
    directory.mkdir(parents=True, exist_ok=True)
    by_vaccine: dict[str, list[dict]] = {}
    for rule in kb["rules"]:
        by_vaccine.setdefault("general" if rule["vaccine"] == "*" else rule["vaccine"], []).append(rule)
    written: list[Path] = []
    for vaccine, rules in sorted(by_vaccine.items()):
        path = directory / f"queue_{vaccine}.csv"
        path.write_text(queue_text(rules, vaccine), encoding="utf-8")
        written.append(path)
    return written
