"""Update agent (T24): a new version of a source -> a proposed knowledge-base diff; a human applies it.

    python -m navkb update --doc T01 --file <new 02_Cantonal_table.xlsx> [--date YYYY-MM-DD]
        -> pipeline/updates/<date>-<doc>/  PROPOSAL.md, proposal.json (UpdateProposal + details),
           candidate/knowledge.json, eval-before/ and eval-after/ (the gold cases on both versions)
    python -m navkb apply <folder> --by <name>        (bun run kb:apply: a human only)
        -> src/knowledge/knowledge.json with a new knowledgeVersion and a changeLog entry.
           Refused when the candidate failed validation or has a safety error in the eval.

The data pack is never written: the new file is copied into the proposal folder (gitignored) and
the candidate is built from the copy (NAVKB_CANTONAL_TABLE). knowledge.json changes only at apply.
Only the cantonal table (T01) can be updated so far; a new PDF version needs new rule rows, which go
through pipeline/proposals/ and the review queue instead.
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

from .errors import PipelineError
from .paths import CANTONAL_TABLE, KNOWLEDGE_JSON, ROOT, UPDATES_DIR, display

SUPPORTED = {"T01": CANTONAL_TABLE.name}


class UpdateError(PipelineError):
    def __init__(self, message: str) -> None:
        super().__init__(message, "update")


# ───────────────────────────── Candidate build (child process) ─────────────────────────────


def candidate_main(argv: list[str]) -> int:
    """`python -m navkb candidate <out.json>`: validate + serialise, no review queues, no knowledge.json."""
    from . import build, validate
    from .candidate import sources_fingerprint

    out = Path(argv[0])
    kb, issues = validate.run()
    validate.print_summary(kb, issues)
    if issues:
        return 1
    override = os.environ.get("NAVKB_CANTONAL_TABLE")
    if override:  # the T01 source now points to the new file
        for source in kb["sources"]:
            if source["id"] == "T01":
                source["sha256"] = hashlib.sha256(Path(override).read_bytes()).hexdigest()
        kb["sourcesSha256"] = sources_fingerprint(kb["sources"])
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(build.serialise(kb), encoding="utf-8")
    return 0


# ───────────────────────────── Propose ─────────────────────────────


def _eval(kb_path: Path, out_dir: Path, cases_dir: Path | None = None) -> dict:
    env = {**os.environ, "KB_PATH": str(kb_path), "EVAL_OUT_DIR": str(out_dir), "EVAL_LATENCY_RUNS": "0"}
    if cases_dir is not None:
        env["EVAL_CASES_DIR"] = str(cases_dir)
    # shutil.which: on Windows, bun installed through npm is bun.cmd, which subprocess cannot find by name.
    subprocess.run([shutil.which("bun") or "bun", "eval/run.ts"], cwd=ROOT, env=env, capture_output=True, text=True)
    report_path = out_dir / "report.json"
    if not report_path.exists():
        raise UpdateError(f"the eval did not run on {display(kb_path)}")
    report = json.loads(report_path.read_text(encoding="utf-8"))
    return {
        "passed": report["casesPassed"],
        "total": len(report["cases"]),
        "safetyErrors": len(report["safetyErrors"]),
        "safetyDetails": [f"{e['caseId']} {e['vaccine']} {e['field']}: expected {e['expected']}, got {e['got']}" for e in report["safetyErrors"]],
    }


def _diff(before: dict, after: dict) -> dict:
    permissions = []
    for key in sorted(set(before["cantonPermissions"]) | set(after["cantonPermissions"])):
        old, new = before["cantonPermissions"].get(key), after["cantonPermissions"].get(key)
        fields = ("code", "minAge", "prescription", "label")
        if old is None or new is None or any(old.get(field) != new.get(field) for field in fields):
            permissions.append(
                {
                    "key": key,
                    "before": old and old["code"],
                    "after": new and new["code"],
                    "labelBefore": old and old["label"],
                    "labelAfter": new and new["label"],
                }
            )
    old_conflicts = {conflict["id"] for conflict in before["conflicts"]}
    new_conflicts = {conflict["id"] for conflict in after["conflicts"]}
    old_rules = {rule["id"]: rule for rule in before["rules"]}
    new_rules = {rule["id"]: rule for rule in after["rules"]}
    rules = [
        {"ruleId": rule_id, "before": old_rules.get(rule_id), "after": new_rules.get(rule_id)}
        for rule_id in sorted(set(old_rules) | set(new_rules))
        if old_rules.get(rule_id) != new_rules.get(rule_id)
    ]
    return {
        "permissions": permissions,
        "conflictsAdded": sorted(new_conflicts - old_conflicts),
        "conflictsRemoved": sorted(old_conflicts - new_conflicts),
        "rules": rules,
    }


def _markdown(proposal: dict) -> str:
    details = proposal["details"]
    lines = [
        f"# Update proposal {proposal['id']}",
        "",
        f"Source: {proposal['sourceId']} · detected {proposal['detectedAt']} · status **{proposal['status']}**",
        "",
        "Nothing is applied until a person runs `bun run kb:apply <this folder> --by <name>`.",
        "",
        "## Cantonal permissions changed",
        "",
    ]
    lines += [f"- {item['key']}: {item['labelBefore']} ({item['before']}) -> {item['labelAfter']} ({item['after']})" for item in details["permissions"]] or ["None."]
    lines += ["", "## Conflicts", ""]
    lines += [f"- removed: {conflict}" for conflict in details["conflictsRemoved"]]
    lines += [f"- added: {conflict}" for conflict in details["conflictsAdded"]]
    if not details["conflictsRemoved"] and not details["conflictsAdded"]:
        lines.append("None.")
    before, after = proposal["testsBefore"], proposal["testsAfter"]
    lines += [
        "",
        "## Gold cases (bun run eval)",
        "",
        f"- before: {before['passed']}/{before['total']} cases, {before['safetyErrors']} safety errors",
        f"- after: {after['passed']}/{after['total']} cases, {after['safetyErrors']} safety errors",
        *[f"  - SAFETY {line}" for line in after["safetyDetails"]],
        "",
        "A gold case can fail after an update because the source changed (e.g. a canton now allows a",
        "vaccine). kb:apply refuses any safety error: update the gold case to the new source, propose",
        "again with --cases <folder>, then apply.",
    ]
    return "\n".join(lines) + "\n"


def propose(
    doc: str, file: Path, date: str | None = None, root: Path = UPDATES_DIR, run_eval: bool = True, cases_dir: Path | None = None
) -> Path:
    """`cases_dir`: gold cases updated to the new source (a case written on the old source can fail)."""
    if doc not in SUPPORTED:
        raise UpdateError(f"only {', '.join(SUPPORTED)} can be updated by the agent; {doc} needs new rule proposals")
    file = Path(file)
    if not file.exists():
        raise UpdateError(f"new file not found: {file}")
    date = date or dt.date.today().isoformat()
    folder = root / f"{date}-{doc}"
    if folder.exists():
        shutil.rmtree(folder)
    incoming = folder / "incoming" / SUPPORTED[doc]
    incoming.parent.mkdir(parents=True)
    shutil.copy(file, incoming)

    candidate = folder / "candidate" / "knowledge.json"
    env = {
        **os.environ,
        "NAVKB_CANTONAL_TABLE": str(incoming),
        "NAVKB_VALIDATION_REPORT": str(folder / "validation.json"),
        "PYTHONPATH": str(ROOT / "pipeline"),
    }
    child = subprocess.run(
        [sys.executable, "-m", "navkb", "candidate", str(candidate)], cwd=ROOT, env=env, capture_output=True, text=True
    )
    (folder / "candidate.log").write_text(child.stdout + child.stderr, encoding="utf-8")
    if child.returncode != 0:
        raise UpdateError(f"the new {doc} does not pass the validator: see {display(folder / 'candidate.log')}")

    before = json.loads(KNOWLEDGE_JSON.read_text(encoding="utf-8"))
    after = json.loads(candidate.read_text(encoding="utf-8"))
    details = _diff(before, after)
    empty = {"passed": 0, "total": 0, "safetyErrors": 0, "safetyDetails": []}
    proposal = {
        "id": f"{date}-{doc}",
        "detectedAt": date,
        "sourceId": doc,
        "changeKind": "new_version",
        "diff": details["rules"],
        "testsBefore": _eval(KNOWLEDGE_JSON, folder / "eval-before") if run_eval else empty,
        "testsAfter": _eval(candidate, folder / "eval-after", cases_dir) if run_eval else empty,
        "status": "proposed",
        "details": details,
    }
    (folder / "proposal.json").write_text(json.dumps(proposal, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (folder / "PROPOSAL.md").write_text(_markdown(proposal), encoding="utf-8")
    return folder


# ───────────────────────────── Apply (human) ─────────────────────────────


AUTO_SUFFIX = "+auto"


def _next_version(current: str, date: str) -> str:
    prefix, _, number = current.removesuffix(AUTO_SUFFIX).partition(".")
    if prefix == date and number.isdigit():
        return f"{date}.{int(number) + 1}"
    return f"{date}.1"


def apply(
    folder: Path, approved_by: str | None, target: Path = KNOWLEDGE_JSON, date: str | None = None, auto: bool = False
) -> str:
    """A human applies (`approved_by` = their name), or `auto` applies a proposal whose gold tests are all
    green with 0 safety errors (T32): version "+auto", approvedBy null, changed rules "validated"."""
    folder = Path(folder)
    proposal = json.loads((folder / "proposal.json").read_text(encoding="utf-8"))
    after = proposal["testsAfter"]
    if not auto and not (approved_by or "").strip():
        raise UpdateError("apply needs the name of the person who approves (--by), or --auto")
    if proposal["status"] != "proposed":
        raise UpdateError(f"proposal {proposal['id']} is {proposal['status']}, not proposed")
    if after["safetyErrors"] > 0:
        raise UpdateError(f"proposal {proposal['id']} has {after['safetyErrors']} safety error(s): refused")
    if auto and (after["total"] == 0 or after["passed"] != after["total"]):
        raise UpdateError(f"auto mode needs all gold tests green: {after['passed']}/{after['total']}")
    candidate = json.loads((folder / "candidate" / "knowledge.json").read_text(encoding="utf-8"))
    current = json.loads(target.read_text(encoding="utf-8")) if target.exists() else candidate
    date = date or dt.date.today().isoformat()
    version = _next_version(current["knowledgeVersion"], date) + (AUTO_SUFFIX if auto else "")
    changed_rules = {item["ruleId"] for item in proposal["diff"] if item.get("after") is not None}
    if auto:
        for rule in candidate["rules"]:
            if rule["id"] in changed_rules:
                rule.update(reviewStatus="validated", reviewedBy=None, reviewedAt=None)
    unreviewed = (" Automatisch übernommen, nicht geprüft.", " Appliquée automatiquement, non vérifiée.") if auto else ("", "")
    keys = [item["key"] for item in proposal["details"]["permissions"]]
    shown = ", ".join(keys[:5]) + (" ..." if len(keys) > 5 else "")
    # details.summary: a fixed DE/FR template written by the code that made the proposal (agent.py, D38), never by a model
    summary = proposal["details"].get("summary") or {
        "de": f"Kantonale Tabelle aktualisiert: {len(keys)} Zeile(n) geändert ({shown}).",
        "fr": f"Tableau cantonal mis à jour : {len(keys)} ligne(s) modifiée(s) ({shown}).",
    }
    candidate["knowledgeVersion"] = version
    candidate["changeLog"] = [
        *current["changeLog"],
        {
            "version": version,
            "date": date,
            "summary": {"de": summary["de"] + unreviewed[0], "fr": summary["fr"] + unreviewed[1]},
            "ruleIdsChanged": [item["ruleId"] for item in proposal["diff"]],
            "approvedBy": None if auto else approved_by,
            "testsPassed": proposal["testsAfter"]["passed"],
            "testsTotal": proposal["testsAfter"]["total"],
        },
    ]
    from .build import serialise

    target.write_text(serialise(candidate), encoding="utf-8")
    proposal["status"] = "approved"
    proposal["autoApproved"] = auto
    (folder / "proposal.json").write_text(json.dumps(proposal, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return version


# ───────────────────────────── Command line ─────────────────────────────


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(prog="navkb update")
    parser.add_argument("--doc", required=True)
    parser.add_argument("--file", required=True, type=Path)
    parser.add_argument("--date")
    parser.add_argument("--cases", type=Path, help="gold cases updated to the new source")
    args = parser.parse_args(argv)
    try:
        folder = propose(args.doc, args.file, args.date, cases_dir=args.cases)
    except UpdateError as error:
        print(f"update: {error}")
        return 1
    print((folder / "PROPOSAL.md").read_text(encoding="utf-8"))
    print(f"update: proposal written to {display(folder)}; apply with: bun run kb:apply {display(folder)} --by <name>")
    return 0


def apply_main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(prog="navkb apply")
    parser.add_argument("folder", type=Path)
    who = parser.add_mutually_exclusive_group(required=True)
    who.add_argument("--by", help="name of the person who approves")
    who.add_argument("--auto", action="store_true", help="apply only if all gold tests are green; published as not reviewed")
    args = parser.parse_args(argv)
    try:
        version = apply(args.folder, args.by, auto=args.auto)
    except UpdateError as error:
        print(f"apply: {error}")
        return 1
    approver = "auto mode, NOT REVIEWED" if args.auto else f"approved by {args.by}"
    print(f"apply: {display(KNOWLEDGE_JSON)} is now version {version} ({approver})")
    return 0
