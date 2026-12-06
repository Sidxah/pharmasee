"""What the knowledge-base agent asks the language model, and the code that checks every answer (D38).

The model reads the old and new text of the changed pages and the rule rows that cite them, and
proposes, for each rule: keep, modify (the complete row), retire, or review (a human must read it);
it may add a rule of a type and template already used. It never decides:
  - the code copies the citation metadata (title, URL, version, date) from the sources, never from the model;
  - the code sets reviewStatus "proposed" and keeps the rule's own notes (the model's reason never enters a row);
  - `validate.check_rule` checks the row against the NEW text: shape, verbatim quote on the cited page,
    every number of the params inside a quote. A row that fails is rejected and shown with the message;
  - the candidate build, the gold cases and a named human come after (agent.py, update.apply).
For a PDF that is not a source yet, the model only lists the established rules it would change, with a
passage that must be found verbatim on the page it names; nothing can be applied.
"""

from __future__ import annotations

import difflib
import json
import re
from pathlib import Path
from typing import Callable

from .normalize import contains
from .validate import Evidence, check_rule, rule_citations

ACTIONS = ("keep", "modify", "retire", "add", "review")
RULE_ID = re.compile(r"^[A-Z0-9_]+(\.[A-Z0-9_]+)+$")
PAGES_PER_CALL = 30
MAX_REASON = 300
MAX_PAGES_CHANGED = 12  # beyond this (e.g. pages renumbered), one call per block of pages

Ask = Callable[[str, str], tuple[dict, dict]]

SYSTEM_CHANGES = """You keep the rule rows of a Swiss vaccination knowledge base in line with the official documents.
A new version of one official document has arrived. You get, for the pages whose text changed, what changed
(a unified diff, old -> new) and the full new text, plus the rule rows that cite those pages.

For EVERY rule row given, answer one action:
- "keep": the new text still supports the row exactly as it is (same quote on the same page, same values).
- "modify": the new text changes the row (a value, a condition, the page or the wording of the quote). Return the
  complete row in the same JSON shape, with the same "id", "type", "layer", "vaccine" and "templateKey",
  updated "params" and updated "citations".
- "retire": the new text removes what the row says.
- "review": the text changed in a way a row cannot express, or you are not sure. A human will read it.
You may also "add" a new row when the new text introduces a rule that no row covers, only with a "type" and
"templateKey" pair from the allowed list, and a new "id" in the same style (upper case, dots).

Hard constraints, checked by code (a row that breaks one is rejected):
- Every "quote" must be copied character for character from the NEW text of the page given in "page"
  (a contiguous passage; line breaks may be replaced by spaces). Never paraphrase, never translate.
- Every number in "params" must appear in a quote of the same row.
- Do not invent values that are not in the new text. When in doubt, answer "review".

Answer with JSON only:
{"changes": [{"action": "keep|modify|retire|add|review", "ruleId": "<id>", "rule": <complete row or null>,
"reason": {"de": "<one short sentence in German for a pharmacist: what changed, on which page>",
"fr": "<the same sentence in French>"}}]}"""

SYSTEM_IMPACTS = """You keep the rule rows of a Swiss vaccination knowledge base in line with the official documents.
A document that is not yet a source of the knowledge base has arrived. You get its text, page by page, and a
compact list of the established rule rows. List the established rows that this document would change
(a different value, condition, age, interval, or a contradiction). Do not list rows it only confirms.

For each one give the page of the new document and a passage copied character for character from that page
(a contiguous passage, never paraphrased or translated); code checks it.

Answer with JSON only:
{"impacts": [{"ruleId": "<id>", "page": <page number>, "quote": "<passage>",
"reason": {"de": "<one short sentence in German for a pharmacist: what the document changes>",
"fr": "<the same sentence in French>"}}]}
If the document changes no established row: {"impacts": []}"""


# ───────────────────────────── Inputs ─────────────────────────────


def page_diff(old: str, new: str) -> str:
    lines = difflib.unified_diff(old.splitlines(), new.splitlines(), "old", "new", n=1, lineterm="")
    return "\n".join(list(lines)[2:])  # without the ---/+++ header


def compact_rule(rule: dict) -> str:
    quote = next((c.get("quote") or "" for c in rule_citations(rule)), "")
    params = json.dumps(rule.get("params"), ensure_ascii=False, sort_keys=True)
    return f"{rule['id']} | {rule.get('vaccine')} | {rule.get('type')} | {rule.get('templateKey')} | params {params} | quote: {quote[:200]}"


def allowed_pairs(rules: list[dict]) -> set[tuple[str, str]]:
    return {(rule.get("type"), rule.get("templateKey")) for rule in rules}


def changes_prompt(doc: dict, pages: dict[int, tuple[str | None, str]], rules: list[dict], all_rules: list[dict]) -> str:
    """`pages`: page -> (old text or None, new text)."""
    pairs = sorted(f"{t} / {k}" for t, k in allowed_pairs(all_rules))
    parts = [
        f"Document {doc['id']}: {doc.get('title')} ({doc.get('dateVersionRaw') or doc.get('versionDate') or 'new version'})",
        "",
        "Rule rows that cite the changed pages (one JSON row per line):",
        *(json.dumps(rule, ensure_ascii=False, sort_keys=True) for rule in rules),
        "",
        "Allowed type / templateKey pairs for an added row:",
        *pairs,
        "",
        "Other rule rows of the knowledge base (id | vaccine | type | templateKey | params | quote), for reference only:",
        *(compact_rule(rule) for rule in all_rules if rule not in rules),
        "",
    ]
    for page, (old, new) in sorted(pages.items()):
        if old is not None:
            parts += [f"=== page {page}: what changed (old -> new) ===", page_diff(old, new), ""]
        parts += [f"=== page {page}: full NEW text ===", new, ""]
    return "\n".join(parts)


def impacts_prompt(name: str, pages: dict[int, str], all_rules: list[dict]) -> str:
    parts = [
        f"New document: {name}",
        "",
        "Established rule rows (id | vaccine | type | templateKey | params | quote):",
        *(compact_rule(rule) for rule in all_rules),
        "",
    ]
    for page, text in sorted(pages.items()):
        parts += [f"=== page {page} ===", text, ""]
    return "\n".join(parts)


def blocks(pages: list[int], size: int) -> list[list[int]]:
    return [pages[i : i + size] for i in range(0, len(pages), size)]


# ───────────────────────────── Checks on the model's answer ─────────────────────────────


def _citation_metadata(row: dict, sources: dict[str, dict]) -> None:
    """Title, URL, version and date of every citation come from the source metadata, never from the model."""
    for citation in rule_citations(row):
        source = sources.get(citation.get("docId"))
        if source is None:
            continue
        citation.update(title=source.get("title"), url=source.get("url"), version=source.get("dateVersionRaw"), date=source.get("versionDate"))
        citation.setdefault("provenance", None)
        citation.setdefault("section", None)
        if citation.get("quoteLang") not in ("de", "fr", "en", "it"):
            citation["quoteLang"] = (source.get("language") or "de").lower()


def check_changes(
    answer: dict, rules_by_id: dict[str, dict], asked: set[str], sources: dict[str, dict], evidence: Evidence, pairs: set[tuple[str, str]]
) -> list[dict]:
    """One entry per change of the model: action, ruleId, reason, accepted, messages, row (the checked row) and params before/after."""
    out: list[dict] = []
    seen: set[str] = set()
    raw = answer.get("changes")
    if not isinstance(raw, list):
        return [{"action": "review", "ruleId": "-", "reason": {"de": "", "fr": ""}, "accepted": False, "messages": ["the answer has no list 'changes'"], "row": None}]
    for item in raw:
        if not isinstance(item, dict):
            continue
        action = item.get("action")
        rule_id = str(item.get("ruleId") or "")
        reason = _reason(item.get("reason"))
        entry = {"action": action, "ruleId": rule_id, "reason": reason, "accepted": False, "messages": [], "row": None}
        if action not in ACTIONS:
            entry["messages"].append(f"unknown action {action!r}")
        elif rule_id in seen:
            entry["messages"].append("the rule is answered twice: only the first answer counts")
        elif action in ("keep", "review", "modify", "retire") and rule_id not in rules_by_id:
            entry["messages"].append("no established rule has this id")
        elif action in ("keep", "review"):
            entry["accepted"] = action == "keep"
        elif action == "retire":
            entry["accepted"] = True
            entry["before"] = rules_by_id[rule_id].get("params")
            entry["quotesBefore"] = _quotes(rules_by_id[rule_id])
        else:
            _check_row(item.get("rule"), entry, rules_by_id, sources, evidence, pairs)
        seen.add(rule_id)
        out.append(entry)
    for rule_id in sorted(asked - seen):  # a rule the model did not answer: a human reads it
        out.append({"action": "review", "ruleId": rule_id, "reason": {"de": "", "fr": ""}, "accepted": False, "messages": ["the model did not answer for this rule"], "row": None})
    return out


def _check_row(row, entry: dict, rules_by_id: dict[str, dict], sources: dict[str, dict], evidence: Evidence, pairs) -> None:
    rule_id, action, messages = entry["ruleId"], entry["action"], entry["messages"]
    if not isinstance(row, dict):
        messages.append("a modified or added rule needs the complete row")
        return
    row = json.loads(json.dumps(row))  # a copy the code can change
    if row.get("id") != rule_id:
        messages.append(f"the row's id {row.get('id')!r} differs from {rule_id!r}")
        return
    old = rules_by_id.get(rule_id)
    if action == "modify":
        for field in ("type", "layer", "vaccine", "templateKey"):
            if row.get(field) != old.get(field):
                messages.append(f"{field} cannot change ({old.get(field)!r} -> {row.get(field)!r})")
        row["notes"] = old.get("notes")
    else:
        if rule_id in rules_by_id:
            messages.append("an added rule needs a new id")
        if not RULE_ID.match(rule_id):
            messages.append("the id must be upper case words separated by dots")
        if (row.get("type"), row.get("templateKey")) not in pairs:
            messages.append(f"type / templateKey {row.get('type')} / {row.get('templateKey')} is not used by any rule")
        row["notes"] = None
    if messages:
        return
    row.update(reviewStatus="proposed", reviewedBy=None, reviewedAt=None)
    row.setdefault("validFrom", None)
    row.setdefault("validTo", None)
    _citation_metadata(row, sources)
    issues = check_rule(row, sources, evidence)
    if issues:
        messages.extend(f"[{issue.check}] {issue.message}" for issue in issues[:5])
        return
    review = ("reviewStatus", "reviewedBy", "reviewedAt")
    if old is not None and all(row.get(key) == old.get(key) for key in set(row) | set(old) if key not in review):
        entry["action"] = "keep"  # the "modified" row is the same rule: nothing changes
    entry.update(accepted=True, row=row, before=old.get("params") if old else None, after=row.get("params"))
    entry.update(quotesBefore=_quotes(old) if old else [], quotesAfter=_quotes(row))


def _reason(raw: object) -> dict[str, str]:
    """The model's one-line reason in German and French (the page shows the UI language); a plain string serves both."""
    if isinstance(raw, dict):
        de, fr = str(raw.get("de") or ""), str(raw.get("fr") or "")
        return {"de": (de or fr)[:MAX_REASON], "fr": (fr or de)[:MAX_REASON]}
    text = str(raw or "")[:MAX_REASON]
    return {"de": text, "fr": text}


def _quotes(rule: dict) -> list[dict]:
    return [{"docId": c.get("docId"), "page": c.get("page"), "quote": c.get("quote")} for c in rule_citations(rule)]


def check_impacts(answer: dict, rules_by_id: dict[str, dict], page_text: Callable[[int], str | None]) -> list[dict]:
    """Impacts of a document that is not a source: kept only when the passage is on the page it names."""
    out = []
    raw = answer.get("impacts")
    if not isinstance(raw, list):
        return out
    for item in raw:
        if not isinstance(item, dict):
            continue
        rule_id, page, quote = str(item.get("ruleId") or ""), item.get("page"), str(item.get("quote") or "")
        text = page_text(page) if isinstance(page, int) and not isinstance(page, bool) else None
        verified = rule_id in rules_by_id and text is not None and bool(quote.strip()) and contains(text, quote)
        out.append({"ruleId": rule_id, "page": page, "quote": quote[:500], "reason": _reason(item.get("reason")), "verified": verified})
    return out


# ───────────────────────────── Proposal folder: the rule rows the candidate is built from ─────────────────────────────


def write_rows(proposals_dir: Path, changes: list[dict]) -> list[str]:
    """Apply the accepted changes to a copy of pipeline/proposals/*.jsonl. Returns the ids changed."""
    files = {path: [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()] for path in sorted(proposals_dir.glob("*.jsonl"))}
    where = {row["id"]: path for path, rows in files.items() for row in rows}
    changed: list[str] = []
    for change in changes:
        if not change["accepted"] or change["action"] not in ("modify", "retire", "add"):
            continue
        rule_id = change["ruleId"]
        if change["action"] in ("modify", "retire"):
            path = where[rule_id]
            files[path] = [row for row in files[path] if row["id"] != rule_id]
        if change["action"] in ("modify", "add"):
            path = where.get(rule_id) or proposals_dir / f"{change['row'].get('vaccine')}.jsonl"
            if path not in files:
                path = proposals_dir / "general.jsonl"
            files.setdefault(path, []).append(change["row"])
        changed.append(rule_id)
    for path, rows in files.items():
        rows.sort(key=lambda row: row["id"])
        path.write_text("".join(json.dumps(row, ensure_ascii=False, sort_keys=True) + "\n" for row in rows), encoding="utf-8")
    return changed


def public(changes: list[dict]) -> list[dict]:
    """What the page shows: no full row, only the params before and after."""
    return [
        {
            key: change.get(key)
            for key in ("action", "ruleId", "reason", "accepted", "messages", "before", "after", "quotesBefore", "quotesAfter")
            if key in change
        }
        for change in changes
    ]
