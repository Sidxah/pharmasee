"""Shared fixtures. The data pack is read-only; extracted text goes to pipeline/build/ (gitignored)."""

import pytest

from navkb import extract_pdf


@pytest.fixture(scope="session")
def text_index() -> dict[str, dict]:
    """docId -> index entry, after a fresh extraction of the five PDFs."""
    extract_pdf.extract_all()
    return extract_pdf.load_index()
