"""eval/cases (T25): every passage a gold case cites is really on the cited page (no invented citation)."""

import json
import re

import pytest

from navkb import extract_pdf
from navkb.normalize import contains
from navkb.paths import ROOT

CASES = sorted((ROOT / "eval" / "cases").glob("*.json"))


def test_there_is_at_least_one_case_per_acceptance_test():
    numbers = {int(re.match(r"(\d+)", path.name).group(1)) for path in CASES}
    assert numbers >= set(range(1, 13))


@pytest.mark.parametrize("path", CASES, ids=[path.stem for path in CASES])
def test_every_cited_pdf_passage_is_on_its_page(path, text_index):
    case = json.loads(path.read_text(encoding="utf-8"))
    for source in case["sourcesOfTruth"]:
        if source["doc"] == "T01":
            assert re.fullmatch(r"Rules row \d+", source["quote"]), source
            continue
        page = extract_pdf.read_page(source["doc"], source["page"])
        assert contains(page, source["quote"]), f'{source["doc"]} p{source["page"]}: "{source["quote"]}" not found'
