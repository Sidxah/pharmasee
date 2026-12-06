"""agent.py (D37, D38): the app's button asks whether the source files changed (sha256 against knowledge.json),
and a language model reads the changed PDF pages (here a fake model: no test calls Nebius).

Every test works on a copy of the data folder, of knowledge.json and of the rule rows in a temporary
directory; the data pack, src/knowledge/knowledge.json and pipeline/proposals/ are never written (checked at
the end of the module).
"""

import hashlib
import json
import re
import shutil
import threading
import urllib.error
import urllib.request

import pymupdf
import pytest

from navkb import agent, llm, proposals
from navkb.paths import CANTONAL_TABLE, DATA_DIR, DECISIONS_CSV, KNOWLEDGE_JSON, PROPOSALS_DIR
from test_update import edited_table

TRACKED = ["01_Official_documents", "02_Cantonal_table.xlsx", "04_Sources_metadata.xlsx"]
RSV_BULLETIN = "01_Official_documents/BAG_Bulletin_2026_RSV_Impfempfehlung.pdf"
PLAN = "01_Official_documents/BAG_Schweizerischer_Impfplan_2026_DE.pdf"
# D01 p7, quoted by DTP.BOOST.AGE_AT_DOSE only (no conflict, no patient explainer quotes it)
OLD_DT = "Für Personen mit einer Immundefizienz sind dT-Auffrischimpfungen weiterhin alle 10 Jahre empfohlen."
NEW_DT = OLD_DT.replace("alle 10", "alle 5")
DT = "DTP.BOOST.AGE_AT_DOSE"


def sha(path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def pack_hashes() -> dict[str, str]:
    return {p.relative_to(DATA_DIR).as_posix(): sha(p) for name in TRACKED for p in sorted([DATA_DIR / name, *(DATA_DIR / name).glob("*")]) if p.is_file()}


def rows_hashes() -> dict[str, str]:
    return {p.name: sha(p) for p in sorted(PROPOSALS_DIR.glob("*.jsonl"))} | {"decisions": sha(DECISIONS_CSV) if DECISIONS_CSV.exists() else ""}


BEFORE = {"pack": pack_hashes(), "kb": sha(KNOWLEDGE_JSON), "rows": rows_hashes()}


def no_model(system, user):
    raise llm.LlmError("no_key")


class Model:
    """A fake model: gives the answers in order (then `default`), records the prompts."""

    def __init__(self, *answers, default=None):
        self.answers, self.default, self.prompts = list(answers), default, []

    def __call__(self, system, user):
        self.prompts.append(user)
        answer = self.answers.pop(0) if self.answers else self.default
        if answer is None:
            raise AssertionError("the model was not expected to be called")
        return answer(user) if callable(answer) else answer, {"model": "fake/model", "seconds": 0.5, "promptTokens": 100, "completionTokens": 20, "retries": 0}


def asked_ids(prompt: str) -> list[str]:
    section = prompt.split("Rule rows that cite the changed pages")[1].split("Allowed type")[0]
    return re.findall(r'"id": "([A-Z0-9_.]+)"', section)


def replace_line(path, page_index: int, old: str, new: str) -> None:
    """Rewrite one line of a PDF page (from its first word to its end), as a new version of the document would."""
    with pymupdf.open(path) as pdf:
        page = pdf[page_index]
        lines = [line for block in page.get_text("dict")["blocks"] for line in block.get("lines", [])]
        for line in lines:
            spans = line["spans"]
            first = next((i for i, span in enumerate(spans) if re.search(r"\w", span["text"])), None)
            text = "".join(span["text"] for span in spans[first:]).replace("\xa0", " ") if first is not None else ""
            if old in text:
                rect = pymupdf.Rect(spans[first]["bbox"])
                for span in spans[first:]:
                    rect |= pymupdf.Rect(span["bbox"])
                page.add_redact_annot(rect, text=text.replace(old, new), fontname="helv", fontsize=spans[first]["size"])
                page.apply_redactions(images=pymupdf.PDF_REDACT_IMAGE_NONE)
                pdf.save(path.with_suffix(".tmp"))
                break
        else:
            raise AssertionError(f"{old!r} not on page {page_index + 1}")
    shutil.move(path.with_suffix(".tmp"), path)


def dt_booster(knowledge, years: int, quote: str) -> dict:
    """The dT rule as the model would return it: immunodeficiency interval `years`, the new quote."""
    rule = next(r for r in json.loads(knowledge.read_text(encoding="utf-8"))["rules"] if r["id"] == DT)
    rule["params"]["modifiers"] = [{"if": "immunodeficiency", "years": years}]
    citation = next(c for c in rule["citations"] if c["quote"] == OLD_DT)
    citation.update(quote=quote, title="made up by the model", url="https://example.org")
    return rule


def answer_dt(rule: dict | None, action: str = "modify"):
    """The model's answer: `action` for the dT rule, keep for every other rule it was asked about."""

    def answer(prompt):
        changes = [{"action": action, "ruleId": DT, "rule": rule, "reason": "D01 p7: dT booster every 5 years with an immunodeficiency."}]
        changes += [{"action": "keep", "ruleId": rule_id, "rule": None, "reason": "unchanged"} for rule_id in asked_ids(prompt) if rule_id != DT]
        return {"changes": changes}

    return answer


@pytest.fixture
def env(tmp_path):
    """A copy of the tracked files, a copy of knowledge.json, and the agent's own folders."""
    data = tmp_path / "data"
    shutil.copytree(DATA_DIR / TRACKED[0], data / TRACKED[0])
    for name in TRACKED[1:]:
        shutil.copy(DATA_DIR / name, data / name)
    knowledge = tmp_path / "knowledge.json"
    shutil.copy(KNOWLEDGE_JSON, knowledge)
    shutil.copytree(PROPOSALS_DIR, tmp_path / "proposals")
    decisions = tmp_path / "decisions.csv"
    shutil.copy(DECISIONS_CSV, decisions)
    paths = {"data_dir": data, "knowledge": knowledge, "root": tmp_path / "updates", "snapshot": tmp_path / "pages.json", "proposals_dir": tmp_path / "proposals", "decisions_csv": decisions}
    agent.remember_pages(agent.scan(data, knowledge)["files"], data, paths["snapshot"])  # as the server does at start
    return paths


def run_check(env, ask=no_model, **kwargs):
    return agent.check(
        env["data_dir"], env["knowledge"], env["root"], env["snapshot"], run_eval=False, date="2026-12-05", ask=ask,
        proposals_dir=env["proposals_dir"], decisions_csv=env["decisions_csv"], **kwargs
    )


def run_apply(env, proposal_id, by, accepted=None):
    return agent.apply(
        proposal_id, by, env["root"], env["knowledge"], env["proposals_dir"], env["decisions_csv"], date="2026-12-05",
        accepted=accepted, data_dir=env["data_dir"],
    )


def test_unchanged_files_do_nothing(env):
    result = run_check(env)
    assert result["verdict"] == "unchanged"
    assert {item["status"] for item in result["files"]} == {"unchanged"}
    assert len(result["files"]) == 12  # 7 PDFs, the cantonal table, the metadata workbook; kept in the repo: the Swissmedic list, 2 official French PDFs
    assert not env["root"].exists()


def test_new_ne_pneumococcal_row_is_proposed_and_a_human_applies_it(env, tmp_path):
    shutil.copy(edited_table(tmp_path), env["data_dir"] / CANTONAL_TABLE.name)
    result = run_check(env)
    table = next(item for item in result["files"] if item["sourceId"] == "T01")
    assert table["status"] == "modified"
    assert result["verdict"] == "proposal"
    proposal = result["proposal"]
    assert [row["key"] for row in proposal["permissions"]] == ["NE|pneumococcal"]
    assert proposal["permissions"][0]["after"] == "Y"
    assert any("NE" in conflict and "pneumococcal" in conflict for conflict in proposal["conflictsRemoved"])
    kb_before = sha(env["knowledge"])
    assert sha(env["knowledge"]) == kb_before  # nothing written before the human applies

    with pytest.raises(agent.update.UpdateError, match="name"):
        run_apply(env, proposal["id"], "")
    version = run_apply(env, proposal["id"], "Anis")
    applied = json.loads(env["knowledge"].read_text(encoding="utf-8"))
    assert applied["knowledgeVersion"] == version and applied["changeLog"][-1]["approvedBy"] == "Anis"
    assert applied["cantonPermissions"]["NE|pneumococcal"]["code"] == "Y"
    assert run_check(env)["verdict"] == "unchanged"  # the base now records the new table's sha256


def test_a_changed_table_that_changes_no_row_leaves_the_base_untouched(env):
    import openpyxl

    table = env["data_dir"] / CANTONAL_TABLE.name
    workbook = openpyxl.load_workbook(table)
    rules = workbook["Rules"]
    for row in range(2, rules.max_row + 1):  # same values; formulas lose their cached value when openpyxl saves
        if rules.cell(row, 2).value:
            rules.cell(row, 1).value = f"{rules.cell(row, 2).value}|{rules.cell(row, 4).value}"
    workbook.save(table)
    knowledge_before = sha(env["knowledge"])
    result = run_check(env)
    assert next(item for item in result["files"] if item["sourceId"] == "T01")["status"] == "modified"
    assert result["verdict"] == "no_rule_change"
    assert sha(env["knowledge"]) == knowledge_before
    assert not (env["root"] / "2026-12-05-agent").exists()


def test_without_the_model_a_quote_gone_from_a_pdf_page_flags_the_rule_for_review(env):
    path = env["data_dir"] / RSV_BULLETIN
    with pymupdf.open(path) as pdf:
        page = pdf[3]  # page 4, cited by RSV.REC.PREGNANCY
        hits = page.search_for("nicht bei darauf folgenden")
        assert hits
        for rect in hits:
            page.add_redact_annot(rect)
        page.apply_redactions()
        pdf.save(env["data_dir"] / "edited.pdf")
    shutil.move(env["data_dir"] / "edited.pdf", path)

    result = run_check(env)
    assert result["verdict"] == "review_needed"
    assert result["changedPages"] == {"D05": [4]}
    assert "RSV.REC.PREGNANCY" in result["rulesOnChangedPages"]
    assert any(issue["id"] == "RSV.REC.PREGNANCY" for issue in result["issues"])
    assert result["proposal"] is None
    assert result["llmError"] == "no_key" and result["llm"] is None


def test_a_pdf_missing_from_the_metadata_that_changes_no_rule(env):
    shutil.copy(env["data_dir"] / RSV_BULLETIN, env["data_dir"] / "01_Official_documents" / "BAG_new_bulletin.pdf")
    model = Model(default={"impacts": []})
    result = run_check(env, ask=model)
    assert result["newFiles"] == ["01_Official_documents/BAG_new_bulletin.pdf"]
    assert result["verdict"] == "no_rule_change"
    assert len(model.prompts) == 1 and "TBE.BOOSTER" in model.prompts[0]  # the pages in one call, with every rule
    assert not (env["root"] / "2026-12-05-agent").exists()


def test_a_pdf_missing_from_the_metadata_lists_only_the_impacts_found_on_its_pages(env):
    new = env["data_dir"] / "01_Official_documents" / "BAG_new_plan.pdf"
    shutil.copy(env["data_dir"] / PLAN, new)
    replace_line(new, 6, OLD_DT, NEW_DT)
    impacts = {
        "impacts": [
            {"ruleId": DT, "page": 7, "quote": NEW_DT, "reason": "dT every 5 years with an immunodeficiency"},
            {"ruleId": DT, "page": 7, "quote": NEW_DT.replace("alle 5", "alle 3"), "reason": "invented"},
            {"ruleId": "NO.SUCH.RULE", "page": 7, "quote": NEW_DT, "reason": "unknown rule"},
        ]
    }
    model = Model(impacts, default={"impacts": []})
    result = run_check(env, ask=model)
    assert len(model.prompts) == 2  # 50 pages, 30 per call
    assert [impact["verified"] for impact in result["impacts"]] == [True, False, False]
    assert result["impacts"][0]["file"] == "01_Official_documents/BAG_new_plan.pdf"
    assert result["verdict"] == "review_needed" and result["proposal"] is None
    assert result["llm"] == {"model": "fake/model", "calls": 2, "seconds": 1.0, "tokens": 240}


def test_a_changed_pdf_is_read_by_the_model_and_a_named_human_applies_the_new_rule(env):
    replace_line(env["data_dir"] / PLAN, 6, OLD_DT, NEW_DT)
    model = Model(answer_dt(dt_booster(env["knowledge"], 5, NEW_DT)))
    result = run_check(env, ask=model)

    assert result["changedPages"] == {"D01": [7]}
    assert DT in asked_ids(model.prompts[0])
    assert "-" in model.prompts[0] and "alle 5 Jahre empfohlen" in model.prompts[0]  # the diff and the new text
    change = next(c for c in result["changes"] if c["ruleId"] == DT)
    assert change["accepted"] and change["action"] == "modify", change["messages"]
    assert change["before"]["modifiers"][0]["years"] == 10 and change["after"]["modifiers"][0]["years"] == 5
    assert result["verdict"] == "proposal" and result["proposal"]["rules"] == [DT], result["issues"]
    proposed = json.loads((env["root"] / "2026-12-05-agent" / "proposal.json").read_text(encoding="utf-8"))
    citation = next(c for c in proposed["diff"][0]["after"]["citations"] if c["quote"] == NEW_DT)
    assert citation["title"] == "Schweizerischer Impfplan 2026" and "example.org" not in citation["url"]  # from the metadata, not the model
    assert "every 5 years" not in json.dumps(proposed["diff"])  # the model's reason never enters a row
    assert result["llm"]["calls"] == 1 and result["llmError"] is None

    with pytest.raises(agent.update.UpdateError, match="name"):
        run_apply(env, "2026-12-05-agent", " ")
    version = run_apply(env, "2026-12-05-agent", "Anis")
    applied = json.loads(env["knowledge"].read_text(encoding="utf-8"))
    rule = next(r for r in applied["rules"] if r["id"] == DT)
    assert rule["params"]["modifiers"][0]["years"] == 5 and rule["reviewStatus"] == "approved" and rule["reviewedBy"] == "Anis"
    assert applied["knowledgeVersion"] == version and DT in applied["changeLog"][-1]["summary"]["fr"]
    rows = proposals.apply_decisions(proposals.load_proposals(env["proposals_dir"]), proposals.load_decisions(env["decisions_csv"]))
    assert next(r for r in rows if r["id"] == DT)["reviewStatus"] == "approved"  # a full rebuild keeps it
    assert run_check(env, ask=Model())["verdict"] == "unchanged"  # the base now records the new plan; no model call


def test_two_changed_documents_give_two_changes_a_human_accepts_one_and_rejects_the_other(env, tmp_path):
    replace_line(env["data_dir"] / PLAN, 6, OLD_DT, NEW_DT)
    shutil.copy(edited_table(tmp_path), env["data_dir"] / CANTONAL_TABLE.name)
    result = run_check(env, ask=Model(answer_dt(dt_booster(env["knowledge"], 5, NEW_DT))))
    assert result["verdict"] == "proposal", result["issues"]
    items = {item["id"]: item for item in result["proposal"]["items"]}
    assert set(items) == {"perm:NE|pneumococcal", f"rule:{DT}"}
    # every change carries its source: the table row and what it cites, or the passage of the new document
    perm, rule = items["perm:NE|pneumococcal"], items[f"rule:{DT}"]
    assert perm["source"]["docId"] == "T01" and perm["source"]["row"] and perm["sourceIds"] == ["T01"]
    assert rule["sourceIds"] == ["D01"] and {"docId": "D01", "page": 7, "quote": NEW_DT} in rule["quotesAfter"]
    assert rule["sources"][0]["title"] == "Schweizerischer Impfplan 2026"

    with pytest.raises(agent.update.UpdateError, match="at least one"):
        run_apply(env, "2026-12-05-agent", "Anis", accepted=[])
    run_apply(env, "2026-12-05-agent", "Anis", accepted=[f"rule:{DT}"])
    applied = json.loads(env["knowledge"].read_text(encoding="utf-8"))
    assert next(r for r in applied["rules"] if r["id"] == DT)["params"]["modifiers"][0]["years"] == 5
    assert applied["cantonPermissions"]["NE|pneumococcal"]["code"] == "N"  # rejected: unchanged
    assert "1 changement(s) refusé(s)" in applied["changeLog"][-1]["summary"]["fr"]

    # the plan is now recorded; the table is not, so its rejected row comes back alone at the next check
    again = run_check(env, ask=Model())
    status = {item["sourceId"]: item["status"] for item in again["files"] if item["sourceId"]}
    assert status["D01"] == "unchanged" and status["T01"] == "modified"
    assert again["proposal"], (again["verdict"], again["issues"][:3], again["changes"])
    assert [item["id"] for item in again["proposal"]["items"]] == ["perm:NE|pneumococcal"]


@pytest.mark.parametrize(
    ("years", "quote", "check"),
    [(7, NEW_DT.replace("alle 5", "alle 7"), "quote"), (6, NEW_DT, "numbers")],
    ids=["quote not in the new text", "number not in the quote"],
)
def test_a_proposed_row_that_the_new_text_does_not_support_is_rejected(env, years, quote, check):
    replace_line(env["data_dir"] / PLAN, 6, OLD_DT, NEW_DT)
    result = run_check(env, ask=Model(answer_dt(dt_booster(env["knowledge"], years, quote))))
    change = next(c for c in result["changes"] if c["ruleId"] == DT)
    assert not change["accepted"] and any(message.startswith(f"[{check}]") for message in change["messages"])
    assert result["verdict"] == "review_needed" and result["proposal"] is None
    assert any(issue["id"] == DT for issue in result["issues"])  # the old quote is gone: the build stops


def test_a_model_that_misses_a_change_is_caught_by_the_validator(env):
    replace_line(env["data_dir"] / PLAN, 6, OLD_DT, NEW_DT)  # the model (wrongly) keeps every rule
    result = run_check(env, ask=Model(answer_dt(None, action="keep")))
    assert result["changedPages"] == {"D01": [7]}
    assert {c["action"] for c in result["changes"]} == {"keep"}
    assert result["verdict"] == "review_needed"  # the validator still stops the build: the old quote is gone
    assert any(issue["id"] == DT for issue in result["issues"])


def test_without_the_model_the_rules_on_a_changed_page_go_to_a_human(env):
    replace_line(env["data_dir"] / PLAN, 6, OLD_DT, NEW_DT)
    result = run_check(env)
    assert result["llmError"] == "no_key" and result["changes"] == []
    assert result["verdict"] == "review_needed"
    assert DT in result["rulesOnChangedPages"]


def test_the_service_answers_local_origins_only(env):
    server = agent.make_server(0, env["data_dir"], env["knowledge"], env["root"], env["snapshot"], run_eval=False)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    base = f"http://127.0.0.1:{server.server_address[1]}"

    def call(path, origin=None, method="GET", body=None):
        request = urllib.request.Request(base + path, method=method, data=body)
        if origin:
            request.add_header("Origin", origin)
        if body is not None:
            request.add_header("Content-Type", "application/json")
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                return response.status, dict(response.headers), json.loads(response.read() or b"null")
        except urllib.error.HTTPError as error:
            return error.code, dict(error.headers), json.loads(error.read() or b"null")

    try:
        status, headers, body = call("/scan", "http://localhost:8081")
        assert status == 200 and headers["Access-Control-Allow-Origin"] == "http://localhost:8081"
        assert len(body["files"]) == 12
        assert call("/scan", "https://example.org")[0] == 403
        assert call("/check", "https://example.org", "POST", b"{}")[0] == 403
        assert call("/check", "http://localhost:8081", "POST", b"{}")[2]["verdict"] == "unchanged"
        assert call("/apply", "http://localhost:8081", "POST", json.dumps({"id": "../../etc", "by": "x"}).encode())[0] == 422
    finally:
        server.shutdown()
        server.server_close()


def test_the_data_pack_knowledge_json_and_the_rule_rows_were_never_written():
    assert pack_hashes() == BEFORE["pack"]
    assert sha(KNOWLEDGE_JSON) == BEFORE["kb"]
    assert rows_hashes() == BEFORE["rows"]
