"""normalize() and the page extraction (two-column pages of D01 included)."""

from navkb.extract_pdf import read_page
from navkb.metadata import pdf_documents, sha256_of
from navkb.normalize import contains, normalize


# ───────────────────────────── normalize ─────────────────────────────


def test_soft_hyphen_is_removed():
    assert normalize("Impf­stoff") == "Impfstoff"


def test_soft_hyphen_at_line_end_glues_the_word():
    assert normalize("mög­\nlich. Die") == "möglich. Die"
    assert normalize("mög­ \n  lich") == "möglich"
    # the "keep" variant prints the cut as other extractors do
    assert normalize("inaktivier­\nten", "keep") == "inaktivier-ten"


def test_word_cut_at_line_break_is_glued():
    assert normalize("mot-\nsuite") == "motsuite"
    assert normalize("mot-\nsuite", "join") == "motsuite"
    assert normalize("mot-\nsuite", "keep") == "mot-suite"


def test_real_hyphen_before_a_capital_is_kept():
    assert normalize("dTpa-\nIPV") == "dTpa-IPV"
    assert normalize("dTpa-\nIPV", "join") == "dTpaIPV"


def test_spaces_and_line_breaks_are_compacted():
    assert normalize("  a \t b\n\n c d ") == "a b c d"


def test_typographic_quotes_and_nfkc():
    assert normalize("«Wort» „Text“ l’âge") == "\"Wort\" \"Text\" l'âge"
    assert normalize("ﬁnden") == "finden"  # ligature fi


def test_nothing_else_changes():
    assert normalize("≥ 65 Jahre – nicht Über") == "≥ 65 Jahre – nicht Über"  # case and dashes are kept


def test_contains_needs_a_contiguous_passage():
    page = "Die Impfung wird emp­\nfohlen für Personen\nab 65 Jahren."
    assert contains(page, "empfohlen für Personen ab 65 Jahren")
    assert contains(page, "emp-fohlen für Personen")  # form printed by another extractor
    assert not contains(page, "empfohlen ab 65 Jahren")  # words skipped
    assert not contains(page, "empfohlen für Personen ab 75 Jahren")  # number altered
    assert not contains(page, "   ")


# ───────────────────────────── extraction ─────────────────────────────


def test_documents_with_expected_page_counts(text_index):
    assert {doc: entry["pages"] for doc, entry in text_index.items()} == {
        "D01": 50,
        "D02": 21,
        "D03": 7,
        "D04": 1,
        "D05": 12,
        "D06": 50,
        "D07": 50,
        "F02": 21,  # official French versions saved under pipeline/sources/ (same page counts as D02 and D03)
        "F03": 7,
    }


def test_index_has_file_and_sha256(text_index):
    for document in pdf_documents():
        entry = text_index[document.id]
        assert entry["file"].endswith(document.file_name)
        assert entry["sha256"] == sha256_of(document.path)
        assert len(entry["sha256"]) == 64


def test_printed_page_equals_pdf_index_for_d01_d02_d03(text_index):
    for doc_id in ("D01", "D02", "D03"):
        entry = text_index[doc_id]
        assert entry["printedPageEqualsIndex"] is True, doc_id
        assert entry["printedPageMismatches"] == []
        assert entry["printedPagesFound"] >= entry["pages"] - 1  # cover or back page has no number


def test_d01_p43_two_columns_are_read_one_after_the_other(text_index):
    page = normalize(read_page("D01", 43))
    left_top = page.index("5. Allgemeine Hinweise")
    left_bottom = page.index("formiert werden.")  # last bullet of the left column
    right_top = page.index("c) Kontraindikationen")
    right_bottom = page.index("soll ein Spezialist konsultiert werden.")
    assert left_top < left_bottom < right_top < right_bottom


def test_d01_p43_sentence_cut_by_line_breaks_is_contiguous(text_index):
    raw = read_page("D01", 43)
    quote = (
        "Die verschiedenen Impfstoffe, welche nicht schon als kombinierte Produkte verfügbar sind, "
        "müssen an verschiedenen Stellen appliziert und dürfen keinesfalls gemischt werden."
    )
    assert quote not in raw  # the raw page has line breaks and soft hyphens
    assert contains(raw, quote)
    # typo kept as printed (DATA_MAP §5), in both printed forms
    assert contains(raw, "anderen inaktivierten Lebendimpfstoffen verabreicht werden")
    assert contains(raw, "anderen inaktivier-ten Lebendimpfstoffen verabreicht werden")
    assert not contains(raw, "anderen inaktivierten und Lebendimpfstoffen verabreicht werden")


def test_rotated_margin_label_does_not_cut_a_paragraph(text_index):
    raw = read_page("D01", 43)
    # the vertical label sits beside this paragraph in the PDF
    assert contains(
        raw,
        "Mutter in der Schwangerschaft mit immunsupprimierenden Medikamenten behandelt wurde. "
        "MMRV-, MMR- und Varizellenimpfung [14, 15]",
    )
    assert normalize(raw).endswith("Richtlinien und Empfehlungen Februar 2026")


def test_footer_does_not_cut_the_passage_from_the_left_column_to_the_right_one(text_index):
    # found by verify_b1 (step A8): on even pages of D01 the page number and the navigation link are
    # printed under the left column and were written between the two columns
    raw = read_page("D01", 44)
    assert contains(
        raw,
        "(Electronic Vigilance System) [60]. f) Entschädigung und Genugtuung bei Schäden aus Impffolgen",
    )
    page = normalize(raw)
    assert page.index("zu finden [61].") < page.index("44 zum Inhaltsverzeichnis")


def test_footers_are_recognised_per_document(text_index):
    assert text_index["D01"]["footers"] == ["#", "zum Inhaltsverzeichnis"]
    assert "#/#" in text_index["D02"]["footers"]
    assert text_index["D04"]["footers"] == []


def test_three_column_table_row_is_read_left_middle_right(text_index):
    # found by verify_b1 (step A8): D01 p48, the middle column crosses the middle of the page
    page = normalize(read_page("D01", 48))
    german, french, italian = (page.index(f"311.280.{letter}") for letter in "DFI")
    assert german < french < italian < page.index("zum Inhaltsverzeichnis")


def test_quote_on_the_wrong_page_is_not_found(text_index):
    quote = "müssen an verschiedenen Stellen appliziert"
    assert contains(read_page("D01", 43), quote)
    assert not contains(read_page("D01", 42), quote)
