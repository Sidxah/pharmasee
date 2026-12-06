"""Source watcher (T31, decision D35): fetch each official URL, detect a new version, ask the update
agent (T24) for a proposal and notify the developer. It never writes knowledge.json: a human applies.

    python -m navkb watch --once              one pass over pipeline/sources/watchlist.json
    python -m navkb watch --interval 3600     loop (or schedule `--once` with cron / a GitHub Action)
    python -m navkb watch --init              (re)write the watchlist from the sources of knowledge.json

A change = the sha256 of the body differs from the one stored in the watchlist. The first fetch of a
source only records its sha256 (baseline). A fetch error is reported, never treated as a change.

Notification: one channel, a Slack-compatible incoming webhook (`NAVKB_WATCH_WEBHOOK`, POST
{"text": ...}); without it the message is printed. The message holds ids, counts and paths only, never
a quote or a file of the data pack.
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import os
import time
import urllib.error
import urllib.request
from pathlib import Path

from . import update
from .paths import BUILD_DIR, KNOWLEDGE_JSON, ROOT, UPDATES_DIR, display

WATCHLIST = ROOT / "pipeline" / "sources" / "watchlist.json"
INCOMING = BUILD_DIR / "incoming"
TIMEOUT_S = 30
USER_AGENT = "navkb-source-watcher"


def watchlist_from_knowledge(knowledge: Path = KNOWLEDGE_JSON) -> list[dict]:
    """One entry per official source of the knowledge base that has a public https URL."""
    kb = json.loads(knowledge.read_text(encoding="utf-8"))
    entries = []
    for source in kb["sources"]:
        url = source.get("url") or ""
        official = source["id"].startswith(("D0", "CANTON_"))
        if official and url.startswith("https://"):
            entries.append({"id": source["id"], "url": url, "sha256": None})
    return entries


def _fetch(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=TIMEOUT_S) as response:  # noqa: S310 (https URLs from the sources sheet)
        return response.read()


def _notify(webhook: str | None, text: str) -> None:
    if not webhook:
        print(text)
        return
    body = json.dumps({"text": text}).encode("utf-8")
    request = urllib.request.Request(webhook, data=body, headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(request, timeout=TIMEOUT_S):  # noqa: S310
        pass


def _message(source_id: str, url: str, folder: Path | None, error: str | None) -> str:
    lines = [f"[navkb watch] New version of {source_id} detected: {url}"]
    if folder is not None:
        proposal = json.loads((folder / "proposal.json").read_text(encoding="utf-8"))
        details, after = proposal["details"], proposal["testsAfter"]
        lines += [
            f"Proposal {proposal['id']}: {len(details['permissions'])} permission(s) changed, "
            f"{len(details['conflictsAdded'])} conflict(s) added, {len(details['conflictsRemoved'])} removed, "
            f"{len(details['rules'])} rule(s) changed.",
            f"Gold tests after: {after['passed']}/{after['total']}, safety errors: {after['safetyErrors']}.",
            f"Read {display(folder / 'PROPOSAL.md')}, then a human runs: bun run kb:apply {display(folder)} --by <name>",
        ]
    elif error is not None:
        lines.append(f"No automatic proposal: {error}")
        lines.append("A human must review the new document and propose the rule changes.")
    else:
        lines.append("No automatic proposal for this document yet: a human must review it and propose the rule changes.")
    return "\n".join(lines)


def watch_once(
    watchlist: Path = WATCHLIST,
    incoming: Path = INCOMING,
    updates: Path = UPDATES_DIR,
    webhook: str | None = None,
    date: str | None = None,
) -> dict:
    entries = json.loads(watchlist.read_text(encoding="utf-8"))
    report: dict[str, list] = {"unchanged": [], "baseline": [], "changed": [], "errors": []}
    for item in entries:
        try:
            body = _fetch(item["url"])
        except (urllib.error.URLError, OSError, ValueError) as error:
            report["errors"].append({"id": item["id"], "error": str(error)})
            continue
        digest = hashlib.sha256(body).hexdigest()
        if item.get("sha256") is None:
            item["sha256"] = digest
            report["baseline"].append(item["id"])
            continue
        if digest == item["sha256"]:
            report["unchanged"].append(item["id"])
            continue

        name = update.SUPPORTED.get(item["id"]) or Path(item["url"].split("?")[0]).name or "download"
        target = incoming / item["id"] / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(body)
        folder, problem = None, None
        if item["id"] in update.SUPPORTED:
            try:
                folder = update.propose(item["id"], target, date=date, root=updates)
            except update.UpdateError as error:
                problem = str(error)
        _notify(webhook, _message(item["id"], item["url"], folder, problem))
        item["sha256"] = digest
        report["changed"].append(item["id"])

    watchlist.write_text(json.dumps(entries, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return report


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(prog="navkb watch")
    parser.add_argument("--once", action="store_true", help="one pass, then exit")
    parser.add_argument("--init", action="store_true", help="write the watchlist from knowledge.json")
    parser.add_argument("--interval", type=int, default=3600, help="seconds between passes (loop mode)")
    args = parser.parse_args(argv)

    if args.init:
        WATCHLIST.parent.mkdir(parents=True, exist_ok=True)
        entries = watchlist_from_knowledge()
        WATCHLIST.write_text(json.dumps(entries, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"watch: {display(WATCHLIST)} lists {len(entries)} sources")
        return 0

    webhook = os.environ.get("NAVKB_WATCH_WEBHOOK") or None
    while True:
        report = watch_once(webhook=webhook, date=dt.date.today().isoformat())
        print(
            f"watch: {len(report['unchanged'])} unchanged, {len(report['baseline'])} baseline, "
            f"{len(report['changed'])} changed, {len(report['errors'])} fetch error(s)"
        )
        for error in report["errors"]:
            print(f"watch: fetch error {error['id']}: {error['error']}")
        if args.once:
            return 1 if report["errors"] else 0
        time.sleep(args.interval)
