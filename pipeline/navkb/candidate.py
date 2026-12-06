"""Assembly of the candidate knowledge base (a camelCase dict shaped like `KnowledgeBase`).

Inputs: the two workbooks (excel.py), the detected and seeded conflicts (conflicts.py, when present),
the hand-written release note (pipeline/seeds/release.json). No timestamp, no random value: the same
inputs always give the same dict.
"""

from __future__ import annotations

import hashlib
import json
import os
import re

from . import constants as C
from . import brands, downloads, excel, variants
from .errors import PipelineError
from .metadata import sha256_of
from .models import dump
from pathlib import Path

from .paths import SEED_RELEASE, SOURCES_METADATA, TEST_SCORE
from .explainers import load_explainers
from .proposals import rules_for_build


def sources_fingerprint(sources: list[dict], metadata: Path = SOURCES_METADATA) -> str:
    """One hash over every source file of the pack that the build read (id:sha256 lines, sorted)."""
    lines = sorted(f"{source['id']}:{source['sha256']}" for source in sources if source.get("sha256"))
    lines.append(f"{metadata.name}:{sha256_of(metadata)}")
    return hashlib.sha256("\n".join(lines).encode("utf-8")).hexdigest()


def load_release() -> dict:
    return json.loads(SEED_RELEASE.read_text(encoding="utf-8"))


def load_test_score(path: Path = TEST_SCORE) -> dict | None:
    """Score of the last `bun run eval` (eval/out/test-score.json), or None when it was never run."""
    if not path.exists():
        return None
    score = json.loads(path.read_text(encoding="utf-8"))
    passed, total, identical = score.get("passed"), score.get("total"), score.get("deFrIdentical")
    well_formed = (
        set(score) == {"passed", "total", "deFrIdentical", "runAt"}
        and isinstance(passed, int)
        and isinstance(total, int)
        and 0 <= passed <= total
        and (identical is None or (isinstance(identical, int) and 0 <= identical <= total))
        and isinstance(score.get("runAt"), str)
        and re.fullmatch(r"\d{4}-\d{2}-\d{2}", score["runAt"]) is not None
    )
    if not well_formed:
        raise PipelineError(f"malformed eval score {path.name}: {score}", "testScore")
    return score


def assemble() -> dict:
    data = excel.read_all()
    sources = [dump(source) for source in data["sources"]] + [dump(brands.source())]
    sources += [dump(source) for source in downloads.sources()]  # official French versions saved by hand (F02, F03)
    permissions = {key: dump(row) for key, row in data["cantonPermissions"].items()}
    cantons = {code: dump(info) for code, info in data["cantons"].items()}

    conflicts: list[dict] = []
    try:
        from . import conflicts as conflict_module
    except ImportError:  # step A5 not built yet
        conflict_module = None
    if conflict_module is not None:
        conflicts = conflict_module.all_conflicts(permissions, cantons, sources)
        conflict_module.attach_conflict_ids(permissions, conflicts)

    release = load_release()
    by_id = {source["id"]: source for source in sources}
    kb = {
        "schemaVersion": 1,
        "knowledgeVersion": release["knowledgeVersion"],
        "sourcesSha256": sources_fingerprint(sources),
        "dataFreezeDate": C.DATA_FREEZE_DATE,
        "defaultReferenceDate": C.DEFAULT_REFERENCE_DATE,
        "sources": sources,
        "rules": rules_for_build(),  # pipeline/proposals/*.jsonl + pipeline/review/decisions.csv (T13)
        "cantonPermissions": permissions,
        "cantons": cantons,
        "nationalRules": [dump(rule) for rule in data["nationalRules"]],
        "conflicts": conflicts,
        "brandMappings": [dump(mapping) for mapping in brands.mappings()],  # #52, source S01
        "glossary": [],
        "patientExplainers": load_explainers(sources=by_id),  # T20
        "quoteVariants": variants.load(by_id),  # cited passages in the other languages (display only)
        "changeLog": release["changeLog"],
        "testScore": load_test_score(),
    }
    # The knowledge-base agent builds from rule rows it has just rewritten (D38): a passage in another
    # language whose stored passage is gone is left out. A normal build keeps it and the validator refuses it.
    if os.environ.get("NAVKB_ORPHAN_VARIANTS") == "drop":
        kb["quoteVariants"] = variants.attached(kb)
    return kb
