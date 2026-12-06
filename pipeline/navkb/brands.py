"""brands.py: brand -> antigens table (#52) from Swissmedic's list of authorised vaccines (source S01).

The list is downloaded once by hand (pipeline/sources/, never at build time) and read offline. Each
brand seen in the booklets is matched to its rows by product name (column C); its ATC code (column I)
gives the antigens. Every row cites the two cells it uses; the validator checks each quote against
the cell. A brand that is not in the list (no longer authorised) stays TO_BE_SOURCED: the reader keeps
asking the pharmacist (D27).
"""

from __future__ import annotations

import datetime as _dt
import re
from functools import lru_cache

import openpyxl

from .errors import PipelineError
from .metadata import cell_text, sha256_of
from .models import BrandMapping, Citation, Provenance, Source
from .paths import ROOT, SWISSMEDIC_VACCINES

SHEET = "IBP"
NAME_COLUMN = "C"  # Bezeichnung des Arzneimittels / Dénomination
ATC_COLUMN = "I"  # ATC-Code
FIRST_DATA_ROW = 10
VERSION_CELL = "D3"  # "Stand / État au: 30.11.2026"
URL = (
    "https://www.swissmedic.ch/dam/jcr:675c21c0-388a-402f-8244-1d4332ca3111/"
    "IBP_HAM_30112026.dcd3ca3556db8d37762517588dfa2534.xlsx"
)
RETRIEVED_ON = "2026-12-05"

# ATC level-5 codes of the WHO ATC classification -> antigens (codes of contracts.ts).
# shortcut: the code names are not quoted here (the WHO index is not saved offline); reviewed by hand.
ATC_ANTIGENS: dict[str, list[str]] = {
    "J07AH08": ["meningococcal_acwy"],
    "J07AH09": ["meningococcal_b"],
    "J07AJ52": ["pertussis", "diphtheria", "tetanus"],  # pertussis combined with toxoids (dTpa)
    "J07AL01": ["pneumococcal_polysaccharide"],
    "J07AL02": ["pneumococcal_conjugate"],
    "J07BA01": ["tbe"],
    "J07BB02": ["influenza"],
    "J07BC01": ["hepatitis_b"],
    "J07BC02": ["hepatitis_a"],
    "J07BC20": ["hepatitis_a", "hepatitis_b"],
    "J07BD52": ["measles", "mumps", "rubella"],
    "J07BD54": ["measles", "mumps", "rubella", "varicella"],
    "J07BK03": ["zoster"],
    "J07BM03": ["hpv"],
    "J07BN01": ["covid19"],
    "J07BX05": ["rsv"],
    "J07AG01": ["hib"],
    "J07BK01": ["varicella"],
    # outside the eight vaccines and without an antigen code of their own: listed, never counted
    "J07AE01": ["other"],  # cholera
    "J07AP01": ["other"],  # typhoid
    "J07BA02": ["other"],  # Japanese encephalitis
    "J07BG01": ["other"],  # rabies
    "J07BH01": ["other"],  # rotavirus
    "J07BL01": ["other"],  # yellow fever
    "J07BX01": ["other"],  # smallpox / mpox
    "J07BX02": ["other"],  # Ebola
    "J07BX04": ["other"],  # dengue
    "J07BP02": ["other"],  # chikungunya
    "J07CA01": ["diphtheria", "polio", "tetanus"],
    "J07CA02": ["diphtheria", "pertussis", "polio", "tetanus"],
    "J07CA06": ["diphtheria", "hib", "pertussis", "polio", "tetanus"],
    "J07CA09": ["diphtheria", "hepatitis_b", "hib", "pertussis", "polio", "tetanus"],
}

# Brands written in the 12 booklets (eval/gold/booklets): key, Swissmedic name prefixes, spellings to match.
# A Swissmedic row belongs to the brand with the longest matching prefix ("Boostrix Polio" before "Boostrix").
BRANDS: list[tuple[str, list[str], list[str]]] = [
    ("arexvy", ["AREXVY"], ["Arexvy"]),
    ("bexsero", ["Bexsero"], ["Bexsero"]),
    ("boostrix", ["Boostrix"], ["Boostrix"]),
    ("boostrix_polio", ["Boostrix Polio"], ["Boostrix Polio", "Boostrix-Polio"]),
    ("comirnaty", ["Comirnaty"], ["Comirnaty", "Comimaty"]),
    ("dite_polio", [], ["Dite Polio", "DiTe Polio"]),
    ("efluelda", ["Efluelda"], ["Efluelda"]),
    ("encepur", ["Encepur"], ["Encepur"]),
    ("engerix", ["Engerix-B"], ["Engerix"]),
    ("fluad", [], ["Fluad"]),
    ("fsme_immun", ["FSME-Immun"], ["FSME-Immun", "FSME Immun"]),
    ("gardasil", ["Gardasil"], ["Gardasil"]),
    ("havrix", ["Havrix"], ["Havrix"]),
    ("infanrix_dtpa_ipv", ["Infanrix DTPa-IPV"], ["Infanrix DTPa-IPV", "Infanrix IPV"]),
    ("infanrix_hexa", ["Infanrix hexa"], ["Infanrix hexa"]),
    ("influvac", ["Influvac"], ["Influvac"]),
    ("mencevax", [], ["Mencevax"]),
    ("menjugate", [], ["Menjugate"]),
    ("menveo", ["Menveo"], ["Menveo"]),
    ("nimenrix", [], ["Nimenrix"]),
    ("pneumovax", ["Pneumovax-23"], ["Pneumovax"]),
    ("prevenar", ["Prevenar"], ["Prevenar"]),
    ("priorix", ["Priorix"], ["Priorix"]),
    ("priorix_tetra", ["Priorix-Tetra"], ["Priorix-Tetra", "Priorix Tetra"]),
    ("proquad", ["ProQuad"], ["ProQuad"]),
    ("revaxis", ["Revaxis"], ["Revaxis"]),
    ("shingrix", ["Shingrix"], ["Shingrix"]),
    ("spikevax", ["Spikevax"], ["Spikevax"]),
    ("td_pur", [], ["Td-pur", "Td pur"]),
    ("teper_polio", [], ["Teper Polio"]),
    ("twinrix", ["Twinrix"], ["Twinrix"]),
    ("vaxigrip", ["Vaxigrip", "VaxigripTetra"], ["Vaxigrip"]),
]


def _base_name(cell: str) -> str:
    """Product name before the dosage form: "Boostrix Polio, Injektionssuspension" -> "Boostrix Polio"."""
    return cell.split(",")[0].strip()


def _prefix_of(name: str, prefix: str) -> bool:
    lower, p = name.lower(), prefix.lower()
    return lower == p or (lower.startswith(p) and lower[len(p)] == " ")  # "Infanrix DTPa-IPV" is not "...-IPV+Hib"


_FORM = re.compile(r"\s+(?:Injektions\w*|Pulver|Poudre|Suspension|L[öo]sung|Kapseln|Fertigspritze)\b", re.I)
_DOSAGE = re.compile(r"\s+\d+([.,]\d+)?\s*(ml|mg|µg|μg|mcg|mikrogramm|microgramm|microgram|ie|i\.e\.|iu)\b.*$", re.I)


def product_name(cell: str) -> str:
    """Name a booklet would carry: no dosage form, no bracket, no strength ("Comirnaty LP.8.1 30 Mikrogramm" -> "Comirnaty LP.8.1")."""
    name = re.sub(r"\s*\(.*?\)", "", _base_name(cell))
    name = _FORM.split(name)[0]  # a dosage form written without a comma ("... XFG  Injektionsdispersion")
    return re.sub(r"\s+", " ", _DOSAGE.sub("", name)).strip()


def product_class(name: str, atc: str) -> str | None:
    """Pneumococcal class codes of the product-transition rule, only when the official name states the valence."""
    valence = re.search(r"\b(13|15|20|21|23)\b", name)
    if atc == "J07AL02" and valence and valence.group(1) != "23":
        return f"PCV{valence.group(1)}"
    if atc == "J07AL01" and valence and valence.group(1) == "23":
        return "PPV23"
    return None


@lru_cache(maxsize=1)
def read_rows() -> tuple[str, tuple[tuple[int, str, str], ...]]:
    """(version string, ((excel row, name cell, ATC cell), ...)) of the vaccine rows (ATC J07...). Read once, file closed."""
    if not SWISSMEDIC_VACCINES.exists():
        raise PipelineError(f"missing {SWISSMEDIC_VACCINES.name} (download it by hand, see brands.py)", "S01")
    book = openpyxl.load_workbook(SWISSMEDIC_VACCINES, read_only=True, data_only=True)
    try:
        sheet = book[SHEET]
        version = cell_text(sheet[VERSION_CELL].value)
        rows = []
        for index, row in enumerate(sheet.iter_rows(min_row=FIRST_DATA_ROW, values_only=True), start=FIRST_DATA_ROW):
            name, atc = cell_text(row[2]), cell_text(row[8])
            if name and atc.startswith("J07"):
                rows.append((index, name, atc))
        return version, tuple(rows)
    finally:
        book.close()  # read-only workbooks keep the file open (locked on Windows) until closed


def source() -> Source:
    version, _ = read_rows()
    date = _dt.datetime.strptime(version.rsplit(" ", 1)[-1], "%d.%m.%Y").date().isoformat()
    return Source(
        id="S01",
        title="Swissmedic: Impfstoffe, Blutprodukte und andere immunologische Humanarzneimittel",
        publisher="Swissmedic",
        type="xlsx",
        language="DE/FR",
        date_version_raw=version,
        version_date=date,
        file=SWISSMEDIC_VACCINES.relative_to(ROOT).as_posix(),
        sha256=sha256_of(SWISSMEDIC_VACCINES),
        url=URL,
        used_for="brand -> antigens of the booklet reader (#52)",
        retrieved_on=RETRIEVED_ON,
        origin="downloaded",
        provenance=Provenance(file=SWISSMEDIC_VACCINES.relative_to(ROOT).as_posix(), sheet=SHEET, row=None, page=None),
    )


def _citation(src: Source, row: int, column: str, quote: str) -> Citation:
    return Citation(
        doc_id="S01",
        title=src.title,
        page=None,
        section=column,
        quote=quote,
        quote_lang="de",
        version=src.date_version_raw,
        date=src.version_date,
        url=src.url,
        provenance=Provenance(file=src.provenance.file, sheet=SHEET, row=row, page=None),
    )


def _mapping(src: Source, key: str, spellings: list[str], mine: list[tuple[int, str, str]]) -> BrandMapping:
    codes = sorted({atc for _, _, atc in mine})
    classes = {product_class(product_name(name), atc) for _, name, atc in mine}
    citations = [c for row, name, atc in mine for c in (_citation(src, row, "C", name), _citation(src, row, "I", atc))]
    if not mine:
        status, antigens, notes = "TO_BE_SOURCED", None, "not in the Swissmedic list of 30.11.2026 (no longer authorised?)"
    elif len(codes) == 1 and codes[0] in ATC_ANTIGENS:
        status, antigens, notes = "sourced", ATC_ANTIGENS[codes[0]], f"ATC {codes[0]}"
    else:
        status, antigens, notes = "do_not_resolve", None, f"ATC codes {', '.join(codes)} not mapped or not unique"
    return BrandMapping(
        key=key,
        match_raw=spellings,
        label_descriptor_seen=None,
        antigens=antigens,
        product_class=classes.pop() if status == "sourced" and len(classes) == 1 else None,
        is_live_vaccine=None,
        status=status,
        citations=citations,
        notes=notes,
    )


def mappings() -> list[BrandMapping]:
    """Booklet families (spellings seen in the booklets) + one row per Swissmedic product (any J07 vaccine, so an
    unseen booklet is read too). The reader takes the longest spelling found: "Prevenar 20" beats "Prevenar"."""
    src = source()
    _, rows = read_rows()
    owner: dict[int, str] = {}
    for row, name, _atc in rows:
        best = max(
            ((len(p), key) for key, prefixes, _ in BRANDS for p in prefixes if _prefix_of(_base_name(name), p)),
            default=None,
        )
        if best:
            owner[row] = best[1]
    result = []
    for key, prefixes, spellings in BRANDS:
        mine = [(row, name, atc) for row, name, atc in rows if owner.get(row) == key]
        # full product names live on the sm_ rows below, which carry the product's own class (Prevenar 13 -> PCV13)
        every = {s.lower(): s for s in reversed(spellings + prefixes)}  # first spelling kept per case-insensitive form
        result.append(_mapping(src, key, list(dict.fromkeys(every[s.lower()] for s in spellings + prefixes)), mine))
    products: dict[str, list[tuple[int, str, str]]] = {}
    for row, name, atc in rows:
        products.setdefault(product_name(name), []).append((row, name, atc))
    for name, mine in sorted(products.items()):
        key = "sm_" + re.sub(r"[^a-z0-9]+", "_", name.lower()).strip("_")
        result.append(_mapping(src, key, [name], mine))
    return result
