"""Steps 1-7 of pipeline 1 in one command: `bun run kb:build`.

extract (PDF text) -> excel (cantonal table, sources) -> conflicts (detected + seeded) -> validate
-> write src/knowledge/knowledge.json. `bun run kb:build` then runs `kb:check` (zod gate).

The file is deterministic: keys sorted, 2-space indent, UTF-8, one final line break, no timestamp.
Building twice from the same pack and seeds gives the same bytes (`git diff --exit-code`).
Nothing is written when the validator reports an issue.
"""

from __future__ import annotations

import json

from . import review_queue, validate
from .paths import KNOWLEDGE_JSON, VALIDATION_REPORT, display


def serialise(kb: dict) -> str:
    return json.dumps(kb, indent=2, ensure_ascii=False, sort_keys=True) + "\n"


def main(argv: list[str]) -> int:
    kb, issues = validate.run()  # extracts, assembles, validates, writes validation.json
    validate.print_summary(kb, issues)
    if issues:
        print(f"build STOPPED: knowledge.json not written, see {display(VALIDATION_REPORT)}")
        return 1
    text = serialise(kb)
    previous = KNOWLEDGE_JSON.read_text(encoding="utf-8") if KNOWLEDGE_JSON.exists() else None
    KNOWLEDGE_JSON.write_text(text, encoding="utf-8")
    state = "unchanged" if previous == text else "written"
    queues = review_queue.write_queues(kb)
    codes = [row["code"] for row in kb["cantonPermissions"].values()]
    print(
        f"build: {display(KNOWLEDGE_JSON)} {state} "
        f"({len(text.encode('utf-8'))} bytes, knowledge {kb['knowledgeVersion']}, "
        f"{len(codes)} permissions Y{codes.count('Y')}/N{codes.count('N')}/F{codes.count('F')}, "
        f"{len(kb['conflicts'])} conflicts, {len(kb['rules'])} rules)"
    )
    print(f"build: {len(queues)} review queues in {display(review_queue.REVIEW_DIR)}")
    return 0
