"""The ONE text normalisation shared by the extractor, the validator and the tests.

A citation is accepted only if its quote is a contiguous substring of the cited page once both are
normalised. The normalisation is deliberately small (docs/case/ARCHITECTURE.md §1):

1. Unicode NFKC (ligatures, non-breaking spaces, full-width forms);
2. soft hyphens (U+00AD) removed;
3. typographic quotes -> straight quotes;
4. a word cut at a line break is glued back: "Wort-\\nfortsetzung" -> "Wortfortsetzung";
5. every run of white space (spaces, tabs, line breaks) -> one space.

Nothing else changes: no case folding, no dash folding, typos stay as printed.

Rule 4 is ambiguous for real hyphens at a line end ("dTpa-\\nIPV" must stay "dTpa-IPV"), so there are
three variants and `contains()` accepts a match under any of them:
- "smart": glue when the next line starts with a lower-case letter, keep the hyphen otherwise;
- "join":  always glue;
- "keep":  always keep the hyphen ("Wort-fortsetzung"), also for a soft hyphen at a line end: this is
           the form other extractors print (D01 p43 "inaktivier-ten Lebendimpfstoffen").
"""

from __future__ import annotations

import re
import unicodedata
from typing import Literal

HyphenMode = Literal["smart", "join", "keep"]
HYPHEN_MODES: tuple[HyphenMode, ...] = ("smart", "join", "keep")

SOFT_HYPHEN = "­"

_QUOTES = str.maketrans(
    {
        "«": '"',  # «
        "»": '"',  # »
        "“": '"',  # “
        "”": '"',  # ”
        "„": '"',  # „
        "‟": '"',  # ‟
        "‹": "'",  # ‹
        "›": "'",  # ›
        "‘": "'",  # ‘
        "’": "'",  # ’
        "‚": "'",  # ‚
        "‛": "'",  # ‛
    }
)

# A soft hyphen at a line end always marks a cut word.
_SOFT_BREAK = re.compile(SOFT_HYPHEN + r"[ \t]*\n\s*")
# A hyphen between two word characters, with a line break after it.
_HARD_BREAK = re.compile(r"(?<=\w)-[ \t]*\n\s*(?=(\w))")
_SPACES = re.compile(r"\s+")


def normalize(text: str, hyphens: HyphenMode = "smart") -> str:
    """Normalised form of `text` (see the module docstring)."""
    text = unicodedata.normalize("NFKC", text)
    text = _SOFT_BREAK.sub("-" if hyphens == "keep" else "", text)
    text = text.replace(SOFT_HYPHEN, "")
    text = text.translate(_QUOTES)

    def glue(match: re.Match[str]) -> str:
        if hyphens == "join":
            return ""
        if hyphens == "keep":
            return "-"
        return "" if match.group(1).islower() else "-"

    text = _HARD_BREAK.sub(glue, text)
    return _SPACES.sub(" ", text).strip()


def variants(text: str) -> list[str]:
    """Distinct normalised forms of `text`, one per hyphen mode."""
    seen: list[str] = []
    for mode in HYPHEN_MODES:
        form = normalize(text, mode)
        if form not in seen:
            seen.append(form)
    return seen


def contains(page_text: str, quote: str) -> bool:
    """True when `quote` is a verbatim, contiguous passage of `page_text` after normalisation."""
    quote_forms = [form for form in variants(quote) if form]
    if not quote_forms:
        return False
    page_forms = variants(page_text)
    return any(quote_form in page_form for quote_form in quote_forms for page_form in page_forms)
