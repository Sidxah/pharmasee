"""The command line: exit codes, validation.json, and nothing written when the validator fails.

The commands run on a COPY of the seed file (environment variables of navkb/paths.py), so the real
seeds, the real report and the real knowledge.json are never touched.
"""

import json
import os
import subprocess
import sys

import pytest

from navkb.paths import KNOWLEDGE_JSON, ROOT, SEED_CONFLICTS


def run_cli(command: str, tmp_path, seeds: list) -> tuple[subprocess.CompletedProcess, dict, object]:
    seed_file = tmp_path / "conflicts.json"
    seed_file.write_text(json.dumps(seeds, ensure_ascii=False), encoding="utf-8")
    report_file = tmp_path / "validation.json"
    output_file = tmp_path / "knowledge.json"
    env = {
        **os.environ,
        "PYTHONPATH": str(ROOT / "pipeline"),
        "NAVKB_SEED_CONFLICTS": str(seed_file),
        "NAVKB_VALIDATION_REPORT": str(report_file),
        "NAVKB_KNOWLEDGE_JSON": str(output_file),
    }
    done = subprocess.run(
        [sys.executable, "-W", "ignore", "-m", "navkb", command],
        cwd=ROOT,
        env=env,
        capture_output=True,
        text=True,
        timeout=120,
    )
    return done, json.loads(report_file.read_text(encoding="utf-8")), output_file


@pytest.fixture()
def seeds() -> list:
    return json.loads(SEED_CONFLICTS.read_text(encoding="utf-8"))


def test_validate_exits_0_on_the_real_seeds(tmp_path, seeds):
    done, report, _ = run_cli("validate", tmp_path, seeds)
    assert done.returncode == 0, done.stdout + done.stderr
    assert report["ok"] is True and report["issueCount"] == 0
    assert report["checked"]["cantonPermissions"] == 208 and report["checked"]["conflicts"] == 108


def test_validate_exits_1_and_names_the_seed_when_a_quote_is_altered(tmp_path, seeds):
    seeds[3]["values"][0]["citation"]["quote"] = seeds[3]["values"][0]["citation"]["quote"].replace(
        "für erwachsene Personen", "für alle Personen"
    )
    seeds[3]["values"][0]["value"] = "Keine Kostenübernahme der RSV-Impfung für alle Personen"
    done, report, _ = run_cli("validate", tmp_path, seeds)
    assert done.returncode == 1
    assert "validate FAILED" in done.stdout and "C-rsv-allowed-but-not-reimbursed" in done.stdout
    assert report["ok"] is False
    assert [(issue["id"], issue["check"]) for issue in report["issues"]] == [
        ("C-rsv-allowed-but-not-reimbursed", "quote")
    ]


def test_malformed_seed_is_reported_cleanly_with_its_id(tmp_path, seeds):
    seeds[0]["values"][1]["value"] = "alle Personen ab 70 Jahren"  # not part of its own quote
    done, report, _ = run_cli("validate", tmp_path, seeds)
    assert done.returncode == 1
    assert "Traceback" not in done.stderr
    assert [(issue["id"], issue["check"]) for issue in report["issues"]] == [("C-rsv-adult-age-bands", "assemble")]


def test_build_writes_nothing_when_the_validator_fails(tmp_path, seeds):
    seeds[1]["values"][2]["citation"]["page"] = 5  # the passage is on D03 p4
    done, report, output_file = run_cli("build", tmp_path, seeds)
    assert done.returncode == 1
    assert "build STOPPED" in done.stdout
    assert not output_file.exists()
    assert report["issues"][0]["id"] == "C-tetanus-after-injury-medical-order"


def test_build_writes_the_same_bytes_as_the_committed_file(tmp_path, seeds):
    done, report, output_file = run_cli("build", tmp_path, seeds)
    assert done.returncode == 0, done.stdout + done.stderr
    assert report["ok"] is True
    assert output_file.read_bytes() == KNOWLEDGE_JSON.read_bytes()


def test_unknown_command_prints_usage(tmp_path):
    done = subprocess.run(
        [sys.executable, "-W", "ignore", "-m", "navkb", "nope"],
        cwd=ROOT,
        env={**os.environ, "PYTHONPATH": str(ROOT / "pipeline")},
        capture_output=True,
        text=True,
        timeout=60,
    )
    assert done.returncode == 2 and "usage" in done.stdout
