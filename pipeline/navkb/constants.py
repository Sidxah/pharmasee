"""Closed lists mirrored from src/lib/contracts.ts and src/knowledge/schema.ts.

tests/test_models.py compares these lists with the TypeScript files, so a drift fails `kb:test`.
"""

LANGS = ("de", "fr", "en", "it")

VACCINE_IDS = (
    "influenza",
    "covid19",
    "tbe",
    "zoster",
    "dtp_booster",
    "pneumococcal",
    "meningococcal",
    "rsv",
)

CANTON_CODES = (
    "AG", "AI", "AR", "BE", "BL", "BS", "FR", "GE", "GL", "GR", "JU", "LU", "NE",
    "NW", "OW", "SG", "SH", "SO", "SZ", "TG", "TI", "UR", "VD", "VS", "ZG", "ZH",
)  # fmt: skip

FIXED_DOC_IDS = ("D01", "D02", "D03", "D04", "D05", "D06", "D07", "T01", "L01", "L02", "L03", "L04", "S01", "F02", "F03")

RULE_TYPES = (
    "age_range",
    "risk_group",
    "exposure",
    "seasonal_window",
    "interval",
    "dose_count",
    "booster_every_n_years",
    "product_transition",
    "pregnancy_window",
    "catchup_matrix",
    "medical_order_required",
    "refer_to_doctor",
    "coadministration",
    "insurance_coverage",
    "pharmacy_permission",
)

SITUATION_FLAGS = (
    "pregnant",
    "postpartum_lt_4_weeks",
    "immunodeficiency",
    "immunosuppressive_therapy",
    "hiv",
    "cancer_active_treatment",
    "lymphoma_leukemia_myeloma",
    "transplant_sot",
    "transplant_hsct",
    "autoimmune_disease",
    "asplenia",
    "complement_deficiency",
    "chronic_heart_disease",
    "chronic_lung_disease",
    "copd",
    "asthma_severe",
    "diabetes",
    "chronic_kidney_disease",
    "chronic_liver_disease",
    "neuromuscular_disease",
    "obesity_bmi_ge_35",
    "obesity_bmi_ge_40",
    "trisomy_21",
    "celiac_disease",
    "cochlear_implant",
    "csf_leak_or_skull_base_fracture",
    "frail",
    "nursing_home_resident",
    "healthcare_worker",
    "contact_infant_lt_6_months",
    "contact_high_risk_person",
    "poultry_or_wild_bird_contact",
    "lives_or_stays_in_tbe_risk_area",
    "tick_exposure",
    "travel_planned",
    "post_exposure",
    "injury_wound",
    "anaphylaxis_prior_vaccine",
    "acute_severe_illness",
    "active_zoster",
)

CLINICAL_KEYS = (
    "nyhaClass",
    "goldStage",
    "gfrMlMin",
    "cd4PerMicroL",
    "bmi",
    "hba1cPercent",
    "prednisoloneMgPerDay",
)

OTHER_FACTS = ("ageYears", "pharmacyCanton", "residenceCanton", "indication", "hasVaccinationRecord")

ANTIGENS = (
    "diphtheria",
    "tetanus",
    "pertussis",
    "polio",
    "hib",
    "hepatitis_a",
    "hepatitis_b",
    "influenza",
    "covid19",
    "tbe",
    "zoster",
    "pneumococcal_conjugate",
    "pneumococcal_polysaccharide",
    "meningococcal_acwy",
    "meningococcal_b",
    "meningococcal_c",
    "rsv",
    "measles",
    "mumps",
    "rubella",
    "varicella",
    "hpv",
    "other",
)

# ── Cantonal table (02_Cantonal_table.xlsx): explicit tables, an unknown value stops the build ──

# Rules col D -> VaccineId (the 8 labels, in the order of the Overview headers).
VACCINE_LABELS = {
    "Influenza": "influenza",
    "COVID-19": "covid19",
    "TBE (FSME)": "tbe",
    "Herpes zoster (shingles)": "zoster",
    "Diphtheria-tetanus-pertussis booster (± polio)": "dtp_booster",
    "Pneumococcal": "pneumococcal",
    "Meningococcal": "meningococcal",
    "RSV": "rsv",
}

# Rules col E and col I -> code letters of 00_README (Y / N / F).
PERMISSION_LABELS = {
    "Allowed": "Y",
    "Not in cantonal list": "N",
    "Follow-up doses only": "F",
}

# Rules col G "Prescription needed" (3 values).
PRESCRIPTION_LABELS = {
    "No, if the canton's general conditions are met (see Cantons)": "none_if_general_conditions",
    "Yes, doctor only": "doctor_only",
    "Yes for the first dose (doctor)": "doctor_first_dose",
}

DATA_FREEZE_DATE = "2026-12-02"  # case_definition / T01 "Freeze date 02.12.2026"
DEFAULT_REFERENCE_DATE = "2026-12-05"  # 00_README p2
