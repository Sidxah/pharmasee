"""Builds and validates src/engine/__fixtures__/kb.min.json (block B3, narrow scope).

The fixture holds the medical rule rows that the engine needs for influenza + dtp_booster until the
reviewed rows of block B2 arrive. Every quote below was copied from the PDF text and is checked here
with the SAME validator as pipeline 1 (verbatim quote on the cited page, numbers of params present in
a quote, metadata equal to the source). Nothing is written when one check fails.

Run from the repository root (needs `bun run kb:setup` once):
    PYTHONPATH=pipeline pipeline/.venv/bin/python eval/kb_min.py

The rows are "validated" (quotes checked), NOT "approved" (no human review): the UI shows the
"not reviewed" badge on every card they drive.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
KNOWLEDGE = ROOT / "src" / "knowledge" / "knowledge.json"
FIXTURE = ROOT / "src" / "engine" / "__fixtures__" / "kb.min.json"
FIXTURE_VERSION = "b3-narrow.1"
NOTE = "B3 narrow fixture: quote checked by the pipeline validator, row not reviewed. Replaced by the B2 rows."

real = json.loads(KNOWLEDGE.read_text(encoding="utf-8"))
SOURCES = {source["id"]: source for source in real["sources"]}


def pdf(doc: str, page: int, section: str | None, quote: str) -> dict:
    source = SOURCES[doc]
    return {
        "docId": doc,
        "title": source["title"],
        "page": page,
        "section": section,
        "quote": quote,
        "quoteLang": "de",
        "version": source["dateVersionRaw"],
        "date": source["versionDate"],
        "url": source["url"],
        "provenance": None,
    }


def cantons_cell(canton: str) -> dict:
    """The "General conditions" cell of the Cantons sheet (the quote equals the whole cell)."""
    info = real["cantons"][canton]
    source = SOURCES["T01"]
    return {
        "docId": "T01",
        "title": source["title"],
        "page": None,
        "section": "General conditions",
        "quote": info["generalConditions"],
        "quoteLang": "en",
        "version": source["dateVersionRaw"],
        "date": source["versionDate"],
        "url": None,
        "provenance": info["provenance"],
    }


def rule(rule_id: str, rule_type: str, layer: str, vaccine: str, template: str, citations: list[dict],
         params: dict, valid_from: str | None = None, notes: str | None = None) -> dict:
    return {
        "id": rule_id,
        "type": rule_type,
        "layer": layer,
        "vaccine": vaccine,
        "validFrom": valid_from,
        "validTo": None,
        "citations": citations,
        "templateKey": template,
        "reviewStatus": "validated",
        "reviewedBy": None,
        "reviewedAt": None,
        "notes": NOTE if notes is None else f"{NOTE} {notes}",
        "params": params,
    }


def yes(fact: str) -> dict:
    return {"fact": fact, "op": "==", "value": "yes"}


OKP_FROM = "2027-01-01"  # D02 "Version of 01.01.2027"; D03 p4 "Diese Änderung tritt per 1. Januar 2027 in Kraft."
SL_NOTE = "Allfällige Limitierungen in der Spezialitätenliste beachten."

# ───────────────────────────── Influenza ─────────────────────────────

FLU_RISK_HEADER = pdf("D01", 25, "3.1 e", "Personen mit einem erhöhten Komplikationsrisiko bei einer Grippeerkrankung:")
# (situation flag, D01 p25 passage, D02 passage, D02 page) for each complication-risk group encoded in the narrow scope.
FLU_RISK_GROUPS = [
    ("pregnant", "Schwangere Frauen und Frauen, die in den letzten 4 Wochen entbunden haben",
     "Schwangere Personen und Personen, die in den letzten 4 Wochen entbunden haben", 7),
    ("postpartum_lt_4_weeks", None, None, None),  # same passages as "pregnant"
    ("chronic_heart_disease", "Herzerkrankung,", "Chronische Herzerkrankung", 7),
    ("chronic_lung_disease", "Lungenerkrankung (insbesondere Asthma bronchiale),",
     "Chronische Lungenerkrankung (z.B. Lungenfibrose, Lungenemphysem, Asthma bronchiale)", 7),
    ("diabetes", "Stoffwechselstörungen mit Auswirkung auf die Funktion von Herz, Lungen oder Nieren",
     "Diabetes mit Auswirkung auf die Funktion von Herz, Lungen oder Nieren", 7),
    ("neuromuscular_disease", "Neurologische (wie zum Beispiel M. Parkinson, zerebrovaskuläre Erkrankungen)",
     "Neurologische Erkrankung (z.B. Morbus Parkinson, zerebrovaskuläre Erkrankungen)", 7),
    ("chronic_liver_disease", "Hepatopathie,", "Chronische Lebererkrankung", 7),
    ("chronic_kidney_disease", "Niereninsuffizienz,", "Chronische Niereninsuffizienz", 7),
    ("asplenia", "Asplenie oder Funktionsstörung der Milz (inklusive Hämoglobinopathien),",
     "Asplenie oder Funktionsstörung der Milz (inklusive Hämoglobinopathien)", 7),
    ("immunodeficiency", "Immundefizienz (wie zum Beispiel HIV-Infektion, Krebs, immunsuppressive Therapie);",
     "Immunstörungen:", 8),
    ("nursing_home_resident",
     "Patientinnen und Patienten in Pflegeheimen und in Einrichtungen für Personen mit chronischen Erkrankungen.",
     "Bewohnende und Patientinnen und Patienten in Pflegeheimen und in Einrichtungen für Personen mit chronischen Erkrankungen", 7),
]

# One passage per condition, in the same order as `anyOf` (the engine cites the passage of the condition
# that matched: citations[i + 1] belongs to anyOf[i]). "postpartum" shares the passage of "pregnant".
_PREGNANCY_PASSAGE = FLU_RISK_GROUPS[0][1]
flu_risk_citations = [FLU_RISK_HEADER] + [
    pdf("D01", 25, "3.1 e", d01 or _PREGNANCY_PASSAGE) for _, d01, _, _ in FLU_RISK_GROUPS
]

rules: list[dict] = [
    rule("FLU.REC.AGE65", "age_range", "recommendation", "influenza", "reason.flu_recommended_from_age",
         [pdf("D01", 15, "1.5 c",
              "Die jährliche Impfung gegen saisonale Influenza wird Personen im Alter von ≥ 65 Jahre als ergänzende Impfung primär für den individuellen Schutz empfohlen.")],
         {"scope": "recommendation", "minAgeYears": 65, "maxAgeYearsExclusive": None, "level": "complementary"}),
    rule("FLU.REC.RISK_COMPLICATIONS", "risk_group", "recommendation", "influenza", "reason.flu_recommended_risk_group",
         flu_risk_citations,
         {"tiers": [{"minAgeYears": None, "maxAgeYearsExclusive": None,
                     "anyOf": [yes(flag) for flag, _, _, _ in FLU_RISK_GROUPS],
                     "level": "risk_group", "referToDoctor": False}]},
         notes="Narrow scope: complication-risk groups only. Not encoded yet: premature infants, contacts of risk persons and of infants, health professionals, poultry contact (D01 p25)."),
    rule("FLU.REC.OPTIONAL", "age_range", "recommendation", "influenza", "reason.flu_optional_private",
         [pdf("D01", 25, "3.1 e",
              "Die Grippeimpfung kann auch für alle Personen in Betracht gezogen werden, die ihr Risiko für eine Grippe aus privaten und / oder beruflichen Gründen vermindern möchten.")],
         {"scope": "recommendation", "minAgeYears": None, "maxAgeYearsExclusive": None, "level": "not_recommended"},
         notes="'May be considered' is not a recommendation: the row only supplies the sentence and the passage for the 'not indicated' card."),
    rule("FLU.SEASON", "seasonal_window", "recommendation", "influenza", "calc.repeat_yearly",
         [pdf("D01", 25, "3.1 e", "Impfung jährlich wiederholen, vorzugsweise zwischen Mitte Oktober und dem Beginn der Grippewelle."),
          pdf("D01", 25, "3.1 e", "Kinder ab 9 Jahren und Erwachsene: 1 Dosis.")],
         {"preferredStart": "10-15", "preferredEnd": "start_of_flu_wave", "hardEnd": None, "dosesPerSeason": 1},
         notes="'Mitte Oktober' is read as 15 October (interpretation, mentor question 8). No end date in the source."),
    rule("FLU.OKP.AGE65", "insurance_coverage", "coverage", "influenza", "coverage.indication_matched",
         [pdf("D02", 6, "4.6", "Personen ab 65 Jahren"), pdf("D02", 6, "4.6", "1 Dosis jährlich zur Abdeckung der Grippesaison")],
         {"setting": "pharmacy_without_order", "whenAll": [{"fact": "ageYears", "op": ">=", "value": 65}],
          "schedule": "1 Dosis jährlich zur Abdeckung der Grippesaison",
          "limitations": [pdf("D02", 6, "4.6", SL_NOTE)], "slCheckRequired": True},
         valid_from=OKP_FROM),
]

for flag, _, d02, page in FLU_RISK_GROUPS:
    if flag == "postpartum_lt_4_weeks":
        d02, page = FLU_RISK_GROUPS[0][2], FLU_RISK_GROUPS[0][3]
    rules.append(
        rule(f"FLU.OKP.RISK.{flag.upper()}", "insurance_coverage", "coverage", "influenza", "coverage.indication_matched",
             [pdf("D02", page, "4.6", d02), pdf("D02", 7, "4.6", "Impfung bei Personen mit erhöhtem Risiko")],
             {"setting": "pharmacy_without_order", "whenAll": [yes(flag)], "schedule": None,
              "limitations": [pdf("D02", 6, "4.6", SL_NOTE)], "slCheckRequired": True},
             valid_from=OKP_FROM))

# ───────────────────────────── Diphtheria-tetanus booster ─────────────────────────────

DT_FOOTNOTE = pdf("D01", 7, "Fussnote 13",
                  "Zwischen 25 – 64 Jahren werden dT-Auffrischimpfungen im Intervall von 20 Jahren empfohlen, ab 65 Jahren im Intervall von 10 Jahren. Dabei bestimmt das Alter bei Verabreichung einer Auffrischimpfung das Intervall zur nächsten Auffrischimpfung.")
DT_OKP_65 = pdf("D02", 4, "4.1", "Personen ab 65 Jahren: Auffrischimpfung")

rules += [
    rule("DTP.BOOST.AGE_AT_DOSE", "booster_every_n_years", "recommendation", "dtp_booster", "rule.booster_every_n_years",
         [DT_FOOTNOTE,
          pdf("D01", 14, "1.4 a",
              "wurde eine dT-Impfdosis im Alter von 16– 24 Jahren verabreicht, so wird die nächste Auffrischimpfung 10 Jahre später empfohlen respektive 20 Jahre später, wenn die Impfung im Alter von 25– 64 Jahre erfolgte."),
          pdf("D01", 15, "1.5 a",
              "Wenn eine Impfdosis vor dem Alter von 65 Jahren verabreicht wurde, gilt ein Intervall von 20 Jahren bis zur nächsten Auffrischimpfung."),
          pdf("D01", 7, "Fussnote 13", "Für Personen mit einer Immundefizienz sind dT-Auffrischimpfungen weiterhin alle 10 Jahre empfohlen.")],
         {"intervalYears": None,
          "byAgeAtLastDose": [{"fromAge": 16, "toAgeExclusive": 25, "years": 10},
                              {"fromAge": 25, "toAgeExclusive": 65, "years": 20},
                              {"fromAge": 65, "toAgeExclusive": None, "years": 10}],
          "modifiers": [{"if": "immunodeficiency", "years": 10}],
          "catchUpMissedBoosters": False, "requiresPersistingRisk": False},
         notes="Not encoded: the dTpa dose at 25 after a dose before 16 (D01 p14), the primary series check (Tabelle 4, D01 p21)."),
    rule("DTP.OKP.AGE16_24", "insurance_coverage", "coverage", "dtp_booster", "coverage.indication_matched",
         [pdf("D02", 4, "4.1", "Alter 16–24 Jahre: Auffrischimpfung"), pdf("D02", 4, "4.1", "Alter 25 Jahre: Auffrischimpfung"),
          pdf("D02", 4, "4.1", "1 Dosis alle 10 Jahre (nach letzter Dosis)")],
         {"setting": "pharmacy_without_order",
          "whenAll": [{"fact": "ageYears", "op": ">=", "value": 16}, {"fact": "ageYears", "op": "<", "value": 25}],
          "schedule": "1 Dosis alle 10 Jahre (nach letzter Dosis)",
          "limitations": [pdf("D02", 4, "4.1", SL_NOTE)], "slCheckRequired": True},
         valid_from=OKP_FROM),
    rule("DTP.OKP.AGE25_64", "insurance_coverage", "coverage", "dtp_booster", "coverage.indication_matched",
         [pdf("D02", 4, "4.1", "Alter 25–64 Jahre: Auffrischimpfung"), pdf("D02", 4, "4.1", "1 Dosis alle 20 Jahre (nach letzter Dosis)"),
          DT_OKP_65],
         {"setting": "pharmacy_without_order",
          "whenAll": [{"fact": "ageYears", "op": ">=", "value": 25}, {"fact": "ageYears", "op": "<", "value": 65}],
          "schedule": "1 Dosis alle 20 Jahre (nach letzter Dosis)",
          "limitations": [pdf("D02", 4, "4.1", SL_NOTE)], "slCheckRequired": True},
         valid_from=OKP_FROM),
    rule("DTP.OKP.AGE65", "insurance_coverage", "coverage", "dtp_booster", "coverage.indication_matched",
         [DT_OKP_65, pdf("D02", 4, "4.1", "1 Dosis alle 10 Jahre (nach letzter Dosis)")],
         {"setting": "pharmacy_without_order", "whenAll": [{"fact": "ageYears", "op": ">=", "value": 65}],
          "schedule": "1 Dosis alle 10 Jahre (nach letzter Dosis)",
          "limitations": [pdf("D02", 4, "4.1", SL_NOTE)], "slCheckRequired": True},
         valid_from=OKP_FROM),
    rule("DTP.MO.INJURY", "medical_order_required", "medical_order", "dtp_booster", "doctor.tetanus_after_injury_medical_order",
         [pdf("D02", 4, "4.1", "Tetanus-Prophylaxe bei Verletzungen: Auffrischimpfung gemäss klinischer Indikation"),
          pdf("D02", 4, "4.1", "1 Dosis nach ärztlicher Anordnung")],
         {"trigger": "post_exposure", "whenAny": [yes("injury_wound")], "exceptions": []},
         valid_from=OKP_FROM,
         notes="D03 p4 states an exception (complete primary immunisation): conflict C-tetanus-after-injury-medical-order, most restrictive answer applied."),
    rule("DTP.CATCHUP.UNKNOWN_STATUS", "catchup_matrix", "recommendation", "dtp_booster", "doctor.dtp_unknown_status_refer",
         [pdf("D01", 21, "Tabelle 4, Fussnote 3",
              "Wenn frühere (d)T-IPV-Impfungen wahrscheinlich durchgeführt wurden (aber nicht dokumentiert sind), dann Verabreichung einer Dosis dT(pa)-IPV und Kontrolle der Tetanustoxin-Antikörper")],
         {"rows": [], "referByDefault": True},
         notes="Tabelle 4 is not encoded row by row in v1: unknown or incomplete status is referred to a doctor."),
]

# ───────────────────────────── Medical order (D03), all vaccines ─────────────────────────────

MO_INTRO = pdf("D03", 3, "2.1",
               "In bestimmten Situationen übernimmt die OKP die Kosten für Impfungen durch Apothekerinnen und Apotheker nur auf ärztliche Anordnung.")
rules += [
    rule("MO.IMMUNODEFICIENCY", "medical_order_required", "medical_order", "*", "doctor.immunodeficiency_medical_order",
         [pdf("D03", 3, "2.1",
              "Versicherte mit Immunschwäche (z.B. angeborene Immundefekte oder bei Krankheiten wie Leukämie, Lymphom, oder HIV oder bei immunsuppressiven Therapien wie Chemotherapie).")
          , MO_INTRO],
         {"trigger": "immunodeficiency",
          "whenAny": [yes("immunodeficiency"), yes("immunosuppressive_therapy"), yes("hiv"),
                      yes("lymphoma_leukemia_myeloma"), yes("cancer_active_treatment")],
          "exceptions": []},
         valid_from=OKP_FROM),
    rule("MO.UNKNOWN_STATUS", "medical_order_required", "medical_order", "*", "doctor.unknown_status_medical_order",
         [pdf("D03", 3, "2.1",
              "Versicherte mit unbekanntem Impfstatus: wenn kein Impfausweis oder sonstige Dokumentation vorliegt, benötigt es eine medizinische Abklärung"),
          MO_INTRO],
         {"trigger": "unknown_status_no_record",
          "whenAny": [{"fact": "hasVaccinationRecord", "op": "==", "value": "no"}], "exceptions": []},
         valid_from=OKP_FROM,
         notes="Applied to every vaccine, as written. Open question: does it apply to the yearly influenza dose?"),
    rule("MO.PREGNANCY", "medical_order_required", "medical_order", "*", "doctor.pregnancy_medical_order",
         [pdf("D03", 4, "2.1", "sollen Impfungen bei Schwangeren ärztlich angeordnet werden."), MO_INTRO],
         {"trigger": "pregnancy", "whenAny": [yes("pregnant")], "exceptions": []},
         valid_from=OKP_FROM),
]

# ───────────────────────────── Coverage and coadministration, all vaccines ─────────────────────────────

rules += [
    rule("OKP.NO_OCCUPATIONAL_TRAVEL", "insurance_coverage", "coverage", "*", "coverage.occupational_or_travel_not_covered",
         [pdf("D02", 2, None, "Bei beruflichen und reisemedizinischen Indikationen erfolgt keine Kostenübernahme durch die OKP.")],
         {"setting": "not_covered", "whenAll": [{"fact": "indication", "op": "in", "value": ["occupational", "travel"]}],
          "schedule": None, "limitations": [], "slCheckRequired": False},
         valid_from=OKP_FROM),
    rule("COADMIN.GENERAL", "coadministration", "coadministration", "*", "coadmin.same_day_different_sites",
         [pdf("D01", 43, "5a",
              "Die gleichzeitige Verabreichung verschiedener Impfstoffe in einem bestimmten Alter ist aus immunologischer Sicht ohne signifikante Erhöhung der Nebenwirkungsrate möglich."),
          pdf("D01", 43, "5a",
              "Die verschiedenen Impfstoffe, welche nicht schon als kombinierte Produkte verfügbar sind, müssen an verschiedenen Stellen appliziert und dürfen keinesfalls gemischt werden.")],
         {"vaccines": ["*"], "sameDayAllowed": True, "minSpacingDays": None, "differentSites": True}),
]

# ───────────────────────────── Canton general conditions (ZH, NE, VD) ─────────────────────────────

rules += [
    rule("PP.ZH.GENERAL", "pharmacy_permission", "permission", "*", "doctor.canton_general_conditions",
         [cantons_cell("ZH")],
         {"canton": "ZH", "excludedSituations": ["pregnant", "immunodeficiency", "autoimmune_disease"],
          "unlessPrescribed": ["pregnant"], "assumedByTableAuthor": False}),
    rule("PP.NE.GENERAL", "pharmacy_permission", "permission", "*", "doctor.canton_general_conditions",
         [cantons_cell("NE")],
         {"canton": "NE", "excludedSituations": ["pregnant", "immunodeficiency"],
          "unlessPrescribed": [], "assumedByTableAuthor": False},
         notes="'without particular risks (healthy)' is broader than the two situations encoded here: to confirm with the mentors."),
    rule("PP.VD.GENERAL", "pharmacy_permission", "permission", "*", "doctor.canton_general_conditions",
         [cantons_cell("VD")],
         {"canton": "VD", "excludedSituations": ["pregnant"], "unlessPrescribed": [], "assumedByTableAuthor": True},
         notes="Conditions assumed by the author of the cantonal table ('not checked')."),
]

# ───────────────────────────── Glossary entries used as citation anchors ─────────────────────────────

glossary = [
    {"id": "age.completed_years", "term": {"de": "Alter (ab dem Geburtstag)", "fr": "âge (dès l'anniversaire)"},
     "patientTerm": None,
     "citation": pdf("D01", 8, "Präzisierung der Altersangaben", "4 – 7 Jahre bedeutet vom 4. Geburtstag bis zum Tag vor dem 8. Geburtstag."),
     "frVerified": False},
    {"id": "pharmasuisse.legend.Y", "term": {"de": "erlaubt", "fr": "autorisé"}, "patientTerm": None,
     "citation": pdf("D04", 1, "Legende", "erlaubt"), "frVerified": False},
    {"id": "pharmasuisse.legend.N", "term": {"de": "nicht erlaubt", "fr": "non autorisé"}, "patientTerm": None,
     "citation": pdf("D04", 1, "Legende", "nicht erlaubt"), "frVerified": False},
    {"id": "pharmasuisse.legend.F", "term": {"de": "nur Folgeimpfungen erlaubt", "fr": "seulement les doses de suivi"},
     "patientTerm": None, "citation": pdf("D04", 1, "Legende", "* Nur Folgeimpfungen erlaubt"), "frVerified": False},
]

fixture = {
    "schemaVersion": 1,
    "knowledgeVersion": FIXTURE_VERSION,
    "sourcesSha256": real["sourcesSha256"],
    "dataFreezeDate": real["dataFreezeDate"],
    "defaultReferenceDate": real["defaultReferenceDate"],
    "sources": [SOURCES[doc] for doc in ("D01", "D02", "D03", "D04", "T01")],
    "rules": rules,
    "cantonPermissions": {},
    "cantons": {},
    "nationalRules": [],
    "conflicts": [],
    "brandMappings": [],
    "glossary": glossary,
    "patientExplainers": [],
    "changeLog": [],
    "testScore": None,
}


def main() -> int:
    sys.path.insert(0, str(ROOT / "pipeline"))
    from navkb.validate import Evidence, count_citations, validate_kb  # noqa: PLC0415

    merged = {**real, "rules": rules, "glossary": glossary}
    issues = validate_kb(merged, Evidence.from_pack())
    if issues:
        for issue in issues:
            print(issue)
        print(f"kb.min.json NOT written: {len(issues)} issue(s)")
        return 1
    FIXTURE.parent.mkdir(parents=True, exist_ok=True)
    FIXTURE.write_text(json.dumps(fixture, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    rule_citations = sum(len(r["citations"]) + len(r["params"].get("limitations", [])) for r in rules)
    print(f"kb.min.json written: {len(rules)} rules, {rule_citations} rule citations, {len(glossary)} glossary entries, "
          f"0 validator issues ({count_citations(merged)} citations checked in the merged knowledge base)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
