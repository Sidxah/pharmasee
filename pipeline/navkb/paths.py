"""Paths used by the pipeline. Everything is relative to the repository root.

Two paths can be redirected with an environment variable, for tests that run the command line on a
deliberately broken seed without touching the real files:
  NAVKB_SEED_CONFLICTS     replaces pipeline/seeds/conflicts.json
  NAVKB_VALIDATION_REPORT  replaces pipeline/build/validation.json
  NAVKB_KNOWLEDGE_JSON     replaces src/knowledge/knowledge.json (output of `build`)
  NAVKB_DATA_DIR           replaces docs/case/data (the knowledge-base agent checks a copy in its tests)
  NAVKB_BUILD_DIR          replaces pipeline/build (the agent builds its candidate in its own folder)
"""

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

# Data pack: READ-ONLY and internal (never copied elsewhere).
DATA_DIR = Path(os.environ.get("NAVKB_DATA_DIR") or ROOT / "docs" / "case" / "data")
# NAVKB_CANTONAL_TABLE: a new version of the table for the update agent (T24); the pack file is never written.
CANTONAL_TABLE = Path(os.environ.get("NAVKB_CANTONAL_TABLE") or DATA_DIR / "02_Cantonal_table.xlsx")
SOURCES_METADATA = DATA_DIR / "04_Sources_metadata.xlsx"
# Outside the data pack, downloaded by hand once (#52, source S01).
SWISSMEDIC_VACCINES = ROOT / "pipeline" / "sources" / "swissmedic_IBP_HAM_30112026.xlsx"

# Working outputs (gitignored).
BUILD_DIR = Path(os.environ.get("NAVKB_BUILD_DIR") or ROOT / "pipeline" / "build")
TEXT_DIR = BUILD_DIR / "text"
VALIDATION_REPORT = Path(os.environ.get("NAVKB_VALIDATION_REPORT") or BUILD_DIR / "validation.json")

# Hand-written inputs (versioned).
SEEDS_DIR = ROOT / "pipeline" / "seeds"
SEED_CONFLICTS = Path(os.environ.get("NAVKB_SEED_CONFLICTS") or SEEDS_DIR / "conflicts.json")
SEED_RELEASE = SEEDS_DIR / "release.json"
# NAVKB_PROPOSALS_DIR / NAVKB_DECISIONS_CSV: the rule rows of a proposal of the knowledge-base agent (D38).
PROPOSALS_DIR = Path(os.environ.get("NAVKB_PROPOSALS_DIR") or ROOT / "pipeline" / "proposals")
DECISIONS_CSV = Path(os.environ.get("NAVKB_DECISIONS_CSV") or ROOT / "pipeline" / "review" / "decisions.csv")

# Written by `bun run eval` (T26), read by the next build as KnowledgeBase.testScore.
TEST_SCORE = ROOT / "eval" / "out" / "test-score.json"

# Update proposals (T24), gitignored: they hold a copy of the new source file.
UPDATES_DIR = ROOT / "pipeline" / "updates"

# The only pipeline output that the app imports.
KNOWLEDGE_JSON = Path(os.environ.get("NAVKB_KNOWLEDGE_JSON") or ROOT / "src" / "knowledge" / "knowledge.json")


def display(path: Path) -> str:
    """Path as shown in messages: relative to the repository when it is inside it."""
    try:
        return path.resolve().relative_to(ROOT).as_posix()
    except ValueError:
        return str(path)


def data_relative(path: Path) -> str:
    """Path of a data-pack file as written in knowledge.json (relative to docs/case/data/)."""
    return path.resolve().relative_to(DATA_DIR.resolve()).as_posix()
