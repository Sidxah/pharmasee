"""Rule proposals and the human decisions on them (T13).

pipeline/proposals/*.jsonl  one Rule per line (camelCase, contracts.ts), reviewStatus "proposed".
pipeline/review/decisions.csv  columns id,decision,reviewedBy,reviewedAt,comment, written by a human;
                               decision in approve | reject | needs_mentor.

`apply_decisions` gives the rows that go into knowledge.json: every proposal becomes "validated"
(the validator then checks it; one issue stops the build), an "approve" decision makes it "approved"
with its reviewer and date, "needs_mentor" keeps it with that status and the comment in `notes`,
"reject" leaves it out. Rows are sorted by id: the same files always give the same list.
"""

from __future__ import annotations

import csv
import json
from dataclasses import dataclass
from pathlib import Path

from .errors import PipelineError
from .paths import DECISIONS_CSV

DECISION_VALUES = ("approve", "reject", "needs_mentor")
COLUMNS = ["id", "decision", "reviewedBy", "reviewedAt", "comment"]


class ProposalError(PipelineError):
    """A malformed proposal or decision; the message starts with the id of the faulty row."""

    def __init__(self, row_id: str, message: str) -> None:
        super().__init__(f"{row_id}: {message}", row_id)


@dataclass(frozen=True)
class Decision:
    id: str
    decision: str
    reviewed_by: str
    reviewed_at: str
    comment: str


def load_proposals(directory: Path) -> list[dict]:
    rows: list[dict] = []
    for path in sorted(directory.glob("*.jsonl")):
        for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
            if not line.strip():
                continue
            try:
                row = json.loads(line)
            except json.JSONDecodeError as error:
                raise ProposalError(f"{path.name}:{number}", f"not JSON ({error.msg})") from error
            rows.append(row)
    ids = [row.get("id") for row in rows]
    duplicates = sorted({str(item) for item in ids if ids.count(item) > 1})
    if duplicates:
        raise ProposalError(duplicates[0], "rule id proposed twice")
    return rows


def load_decisions(path: Path = DECISIONS_CSV) -> dict[str, Decision]:
    if not path.exists():
        return {}
    decisions: dict[str, Decision] = {}
    with path.open(encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        if reader.fieldnames != COLUMNS:
            raise ProposalError(path.name, f"columns must be {','.join(COLUMNS)}")
        for row in reader:
            rule_id = (row["id"] or "").strip()
            decision = (row["decision"] or "").strip()
            if decision not in DECISION_VALUES:
                raise ProposalError(rule_id or path.name, f"decision {decision!r} is not one of {', '.join(DECISION_VALUES)}")
            reviewer = (row["reviewedBy"] or "").strip()
            if not reviewer:
                raise ProposalError(rule_id, "a decision needs reviewedBy")
            decisions[rule_id] = Decision(rule_id, decision, reviewer, (row["reviewedAt"] or "").strip(), (row["comment"] or "").strip())
    return decisions


def apply_decisions(rows: list[dict], decisions: dict[str, Decision]) -> list[dict]:
    known = {row["id"] for row in rows}
    unknown = sorted(set(decisions) - known)
    if unknown:
        raise ProposalError(unknown[0], "decision for a rule that is not proposed")
    out: list[dict] = []
    for source in sorted(rows, key=lambda row: row["id"]):
        row = dict(source)
        decision = decisions.get(row["id"])
        if decision is None:
            row.update(reviewStatus="validated", reviewedBy=None, reviewedAt=None)
        elif decision.decision == "reject":
            continue
        elif decision.decision == "approve":
            row.update(reviewStatus="approved", reviewedBy=decision.reviewed_by, reviewedAt=decision.reviewed_at or None)
        else:
            note = f"needs mentor: {decision.comment}" if decision.comment else "needs mentor"
            row.update(
                reviewStatus="needs_mentor",
                reviewedBy=decision.reviewed_by,
                reviewedAt=decision.reviewed_at or None,
                notes=f"{row['notes']} | {note}" if row.get("notes") else note,
            )
        out.append(row)
    return out


def rules_for_build() -> list[dict]:
    from .paths import PROPOSALS_DIR

    return apply_decisions(load_proposals(PROPOSALS_DIR), load_decisions())
