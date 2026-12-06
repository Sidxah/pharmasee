"""Pydantic mirror of `KnowledgeBase` (src/lib/contracts.ts) and of its zod gate (src/knowledge/schema.ts).

- contracts.ts is the source of truth; this file never adds or renames a field.
- Python names are snake_case, JSON keys are camelCase (alias generator), unknown keys are rejected.
- Strict mode: "16" is not accepted for a number, 1 is not accepted for a boolean.
- A nullable field (`x: T | None`, no default) is REQUIRED, like `.nullable()` in zod. Only the few
  truly optional keys (LocalizedText.en/it, Duration.*) have a default and are omitted when unset:
  always serialise with `dump()`.
"""

from __future__ import annotations

import datetime as _dt
import re
from typing import Annotated, Any, Literal, Optional, Union

from pydantic import AfterValidator, BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

from . import constants as C

# ───────────────────────────── Scalars ─────────────────────────────

_ISO = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_PARTIAL = re.compile(r"^\d{4}(-\d{2}(-\d{2})?)?$")


def check_iso_date(value: str) -> str:
    """'YYYY-MM-DD' and a real calendar date."""
    if not _ISO.match(value):
        raise ValueError(f"expected YYYY-MM-DD, got {value!r}")
    _dt.date.fromisoformat(value)
    return value


def check_partial_iso_date(value: str) -> str:
    """'YYYY', 'YYYY-MM' or 'YYYY-MM-DD', and a real calendar date."""
    if not _PARTIAL.match(value):
        raise ValueError(f"expected YYYY, YYYY-MM or YYYY-MM-DD, got {value!r}")
    padded = value + "-01-01"[len(value) - 4 :] if len(value) < 10 else value
    _dt.date.fromisoformat(padded)
    return value


def check_doc_id(value: str) -> str:
    if value in C.FIXED_DOC_IDS:
        return value
    if value.startswith("CANTON_") and value[len("CANTON_") :] in C.CANTON_CODES:
        return value
    raise ValueError(f"unknown docId {value!r}")


def _non_empty(value: str) -> str:
    if value == "":
        raise ValueError("must not be empty")
    return value


def _positive(value: int) -> int:
    if value <= 0:
        raise ValueError("must be a positive integer")
    return value


IsoDate = Annotated[str, AfterValidator(check_iso_date)]
PartialIsoDate = Annotated[str, AfterValidator(check_partial_iso_date)]
DocId = Annotated[str, AfterValidator(check_doc_id)]
NonEmptyStr = Annotated[str, AfterValidator(_non_empty)]
PositiveInt = Annotated[int, AfterValidator(_positive)]
Number = Union[int, float]

Lang = Literal["de", "fr", "en", "it"]
DatePrecision = Literal["day", "month", "year", "unknown"]
VaccineId = Literal[C.VACCINE_IDS]  # type: ignore[valid-type]
CantonCode = Literal[C.CANTON_CODES]  # type: ignore[valid-type]
SituationFlag = Literal[C.SITUATION_FLAGS]  # type: ignore[valid-type]
Antigen = Literal[C.ANTIGENS]  # type: ignore[valid-type]
Fact = Literal[C.SITUATION_FLAGS + C.CLINICAL_KEYS + C.OTHER_FACTS]  # type: ignore[valid-type]
VaccineOrAny = Union[VaccineId, Literal["*"]]


class Model(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        extra="forbid",
        strict=True,
    )


def dump(model: BaseModel) -> Any:
    """JSON-ready dict with camelCase keys; unset optional keys are omitted, nulls are kept."""
    return model.model_dump(by_alias=True, exclude_unset=True, mode="json")


TemplateParams = dict[str, Union[str, int, float, bool, None]]


class TemplateRef(Model):
    key: NonEmptyStr
    params: TemplateParams


class LocalizedText(Model):
    de: NonEmptyStr
    fr: NonEmptyStr
    en: Optional[str] = None
    it: Optional[str] = None


# ───────────────────────────── Sources and citations ─────────────────────────────


class Provenance(Model):
    file: NonEmptyStr
    sheet: str | None
    row: PositiveInt | None
    page: PositiveInt | None


class SourceDate(Model):
    raw: str
    date: PartialIsoDate | None
    precision: DatePrecision
    in_force: IsoDate | None
    version: str | None
    checked_on: IsoDate | None


class Source(Model):
    id: DocId
    title: NonEmptyStr
    publisher: str | None
    type: str | None
    language: str | None
    date_version_raw: str
    version_date: PartialIsoDate | None
    file: str | None
    sha256: str | None
    url: str | None
    used_for: str | None
    retrieved_on: IsoDate | None
    origin: Literal["metadata", "synthesized_from_cantons_sheet", "downloaded"]
    provenance: Provenance


class Citation(Model):
    doc_id: DocId
    title: NonEmptyStr
    page: PositiveInt | None
    section: str | None
    quote: NonEmptyStr
    quote_lang: Lang
    version: NonEmptyStr
    date: PartialIsoDate | None
    url: str | None
    provenance: Provenance | None


class QuoteKey(Model):
    doc_id: DocId
    page: PositiveInt | None
    quote: NonEmptyStr


class QuoteVariant(Model):
    """The same passage in another language, for display only (pipeline/translations/quotes.jsonl)."""

    of: QuoteKey
    lang: Lang
    quote: NonEmptyStr
    official: bool
    citation: Citation | None


# ───────────────────────────── Rules ─────────────────────────────

RecommendationLevel = Literal["basic", "complementary", "risk_group", "catch_up", "not_recommended"]
RuleLayer = Literal[
    "recommendation", "coverage", "permission", "medical_order", "safety", "coadministration"
]
ReviewStatus = Literal["proposed", "validated", "approved", "rejected", "needs_mentor"]


class Duration(Model):
    years: Optional[Number] = None
    months: Optional[Number] = None
    weeks: Optional[Number] = None
    days: Optional[Number] = None


class RuleCondition(Model):
    fact: Fact
    op: Literal[">=", "<", "==", "!=", "in", "not_in"]
    value: Union[bool, int, float, str, list[str]]


class RuleBase(Model):
    id: NonEmptyStr
    layer: RuleLayer
    vaccine: VaccineOrAny
    valid_from: IsoDate | None
    valid_to: IsoDate | None
    citations: Annotated[list[Citation], Field(min_length=1)]
    template_key: NonEmptyStr
    review_status: ReviewStatus
    reviewed_by: str | None
    reviewed_at: IsoDate | None
    notes: str | None


class AgeRangeParams(Model):
    scope: Literal["recommendation", "insurance", "pharmacy"]
    min_age_years: Number | None
    max_age_years_exclusive: Number | None
    level: RecommendationLevel


class AgeRangeRule(RuleBase):
    type: Literal["age_range"]
    params: AgeRangeParams


class RiskTier(Model):
    min_age_years: Number | None
    max_age_years_exclusive: Number | None
    any_of: Union[list[RuleCondition], Literal["all"]]
    level: RecommendationLevel
    refer_to_doctor: bool


class RiskGroupParams(Model):
    tiers: list[RiskTier]


class RiskGroupRule(RuleBase):
    type: Literal["risk_group"]
    params: RiskGroupParams


class ExposureParams(Model):
    exposure: SituationFlag
    excluded_cantons: list[CantonCode]
    min_age_years: Number | None
    lookback_years: Number | None


class ExposureRule(RuleBase):
    type: Literal["exposure"]
    params: ExposureParams


class SeasonalWindowParams(Model):
    preferred_start: str
    preferred_end: str
    hard_end: str | None
    doses_per_season: Number


class SeasonalWindowRule(RuleBase):
    type: Literal["seasonal_window"]
    params: SeasonalWindowParams


class IntervalParams(Model):
    since_events: list[
        Literal["last_dose_same_vaccine", "confirmed_infection", "last_tetanus_dose", "prior_product"]
    ]
    prior_product_classes: list[str]
    min_interval: Duration
    exception_interval: Duration | None


class IntervalRule(RuleBase):
    type: Literal["interval"]
    params: IntervalParams


class DoseCountParams(Model):
    doses: Number
    schedule_months: list[Union[int, float, Annotated[list[Number], Field(min_length=2, max_length=2)]]]
    min_interval_days: list[Number] | None
    complete_do_not_restart: bool


class DoseCountRule(RuleBase):
    type: Literal["dose_count"]
    params: DoseCountParams


class AgeAtLastDoseBand(Model):
    from_age: Number
    to_age_exclusive: Number | None
    years: Number


class BoosterModifier(Model):
    if_: SituationFlag = Field(alias="if")
    years: Number


class BoosterEveryNYearsParams(Model):
    interval_years: Number | None
    by_age_at_last_dose: list[AgeAtLastDoseBand]
    modifiers: list[BoosterModifier]
    catch_up_missed_boosters: bool
    requires_persisting_risk: bool


class BoosterEveryNYearsRule(RuleBase):
    type: Literal["booster_every_n_years"]
    params: BoosterEveryNYearsParams


class ProductTransition(Model):
    prior: str
    min_interval: Duration | None
    next: list[str]


class ProductTransitionParams(Model):
    min_age_years: Number | None
    transitions: list[ProductTransition]


class ProductTransitionRule(RuleBase):
    type: Literal["product_transition"]
    params: ProductTransitionParams


class PregnancyWindowParams(Model):
    from_week: Number
    ideal_until_week: Number | None
    to_week: Number | None
    scope: Literal["every_pregnancy", "once_ever"]
    due_date_months: list[Number] | None


class PregnancyWindowRule(RuleBase):
    type: Literal["pregnancy_window"]
    params: PregnancyWindowParams


class CatchupRow(Model):
    age_band: str
    age_at_first_dose: str
    dose_count: str
    since_last_dose: str
    action: str


class CatchupMatrixParams(Model):
    rows: list[CatchupRow]
    refer_by_default: bool


class CatchupMatrixRule(RuleBase):
    type: Literal["catchup_matrix"]
    params: CatchupMatrixParams


class MedicalOrderException(Model):
    when_all: list[RuleCondition]
    citation: Citation


class MedicalOrderRequiredParams(Model):
    trigger: Literal[
        "immunodeficiency",
        "unknown_status_no_record",
        "pregnancy",
        "live_vaccine",
        "post_exposure",
        "catch_up_basic_dtp_polio",
        "mpox",
    ]
    when_any: list[RuleCondition]
    exceptions: list[MedicalOrderException]


class MedicalOrderRequiredRule(RuleBase):
    type: Literal["medical_order_required"]
    params: MedicalOrderRequiredParams


class ReferToDoctorParams(Model):
    when_any: list[RuleCondition]
    effect: Literal["refer", "postpone", "contraindicated"]


class ReferToDoctorRule(RuleBase):
    type: Literal["refer_to_doctor"]
    params: ReferToDoctorParams


class CoadministrationParams(Model):
    vaccines: list[VaccineOrAny]
    same_day_allowed: bool
    min_spacing_days: Number | None
    different_sites: bool


class CoadministrationRule(RuleBase):
    type: Literal["coadministration"]
    params: CoadministrationParams


class InsuranceCoverageParams(Model):
    setting: Literal["pharmacy_without_order", "medical_order_only", "not_covered"]
    when_all: list[RuleCondition]
    schedule: str | None
    limitations: list[Citation]
    sl_check_required: bool


class InsuranceCoverageRule(RuleBase):
    type: Literal["insurance_coverage"]
    params: InsuranceCoverageParams


class PharmacyPermissionParams(Model):
    canton: CantonCode
    excluded_situations: list[SituationFlag]
    unless_prescribed: list[SituationFlag]
    assumed_by_table_author: bool


class PharmacyPermissionRule(RuleBase):
    type: Literal["pharmacy_permission"]
    params: PharmacyPermissionParams


Rule = Annotated[
    Union[
        AgeRangeRule,
        RiskGroupRule,
        ExposureRule,
        SeasonalWindowRule,
        IntervalRule,
        DoseCountRule,
        BoosterEveryNYearsRule,
        ProductTransitionRule,
        PregnancyWindowRule,
        CatchupMatrixRule,
        MedicalOrderRequiredRule,
        ReferToDoctorRule,
        CoadministrationRule,
        InsuranceCoverageRule,
        PharmacyPermissionRule,
    ],
    Field(discriminator="type"),
]

# ───────────────────────────── Cantonal table ─────────────────────────────

PermissionCode = Literal["Y", "N", "F"]
PermissionLabel = Literal["Allowed", "Not in cantonal list", "Follow-up doses only"]
PrescriptionCode = Literal["none_if_general_conditions", "doctor_only", "doctor_first_dose"]
EvidenceCode = Literal[
    "cantonal_text",
    "cantonal_text+pharmasuisse",
    "pharmasuisse_only",
    "older_cantonal_text+pharmasuisse",
    "cantonal_text_prevails",
    "pharmasuisse_over_general_text",
]
CantonalVaccineLabel = Literal[tuple(C.VACCINE_LABELS)]  # type: ignore[valid-type]


class PharmaSuisseCell(Model):
    code: PermissionCode
    label: PermissionLabel
    agrees: bool


class CantonPermission(Model):
    key: NonEmptyStr
    canton: CantonCode
    canton_name: NonEmptyStr
    vaccine: VaccineId
    vaccine_label: CantonalVaccineLabel
    code: PermissionCode
    label: PermissionLabel
    first_dose_in_pharmacy: bool
    follow_up_in_pharmacy: bool
    min_age: Number | None
    prescription: PrescriptionCode
    prescription_raw: str
    note: str | None
    pharmasuisse: PharmaSuisseCell
    evidence: EvidenceCode
    status_raw: str
    source_ids: list[DocId]
    source_date: SourceDate
    conflict_ids: list[str]
    provenance: Provenance


class CantonFlags(Model):
    assumed_conditions: bool
    pre_reform_statement: bool


class CantonInfo(Model):
    canton: CantonCode
    name: NonEmptyStr
    general_conditions: str
    flags: CantonFlags
    status: str
    second_check: str
    source_id: DocId
    source_date: SourceDate
    provenance: Provenance


class NationalRuleItem(Model):
    id: str
    text: str


class NationalRule(Model):
    id: NonEmptyStr
    topic: str
    rule_text: str
    effective_from: IsoDate | None
    source_id: DocId
    source_raw: str
    items: list[NationalRuleItem] | None
    provenance: Provenance


# ───────────────────────────── Conflicts ─────────────────────────────

ConflictType = Literal[
    "cantonal_vs_pharmasuisse_status",
    "cantonal_vs_pharmasuisse_age",
    "inferred_from_general_text",
    "follow_up_only",
    "component_excluded",
    "age_per_product",
    "single_secondary_source",
    "older_cantonal_text",
    "provenance_mismatch",
    "pre_reform_statement",
    "assumed_general_conditions",
    "allowed_but_not_reimbursed",
    "document_vs_document",
    "language_versions_differ",
]
ConflictPolicy = Literal[
    "most_restrictive",
    "cantonal_text_prevails",
    "official_document_prevails",
    "newer_document_prevails",
    "show_both_refer",
    "info_only",
]


class ConflictValue(Model):
    source_id: DocId
    field: str
    value: str
    citation: Citation | None


class Conflict(Model):
    id: NonEmptyStr
    type: ConflictType
    severity: Literal["high", "medium", "info"]
    key: str | None
    canton: CantonCode | None
    vaccine: VaccineId | None
    values: list[ConflictValue]
    policy: ConflictPolicy
    resolution: str
    resolution_rule: str
    where_to_check: TemplateRef
    note_raw: str | None
    status: Literal["open", "resolved_by_policy", "confirmed_by_mentor"]
    provenance: Provenance


# ───────────────────────────── Booklet support tables ─────────────────────────────


class BrandMapping(Model):
    key: NonEmptyStr
    match_raw: list[str]
    label_descriptor_seen: str | None
    antigens: list[Antigen] | None
    product_class: str | None
    is_live_vaccine: bool | None
    status: Literal["TO_BE_SOURCED", "sourced", "label_descriptor", "do_not_resolve"]
    citations: list[Citation]
    notes: str | None


class GlossaryEntry(Model):
    id: NonEmptyStr
    term: LocalizedText
    patient_term: LocalizedText | None
    citation: Citation | None
    fr_verified: bool


class PatientExplainer(Model):
    vaccine: VaccineId
    protects_against: LocalizedText
    why_recommended: LocalizedText
    next_step: LocalizedText | None
    side_effects: LocalizedText | None
    citations: list[Citation]
    status: Literal["draft", "reviewed"]
    reviewed_by: str | None
    reviewed_at: IsoDate | None


class ChangeLogEntry(Model):
    version: NonEmptyStr
    date: IsoDate
    summary: LocalizedText
    rule_ids_changed: list[str]
    approved_by: str | None
    tests_passed: Number | None
    tests_total: Number | None


class TestScore(Model):
    __test__ = False  # not a pytest class

    passed: Number
    total: Number
    de_fr_identical: Number | None
    run_at: IsoDate


# ───────────────────────────── KnowledgeBase ─────────────────────────────


class KnowledgeBase(Model):
    schema_version: Literal[1]
    knowledge_version: NonEmptyStr
    sources_sha256: str
    data_freeze_date: IsoDate
    default_reference_date: IsoDate
    sources: list[Source]
    rules: list[Rule]
    canton_permissions: dict[str, CantonPermission]
    cantons: dict[CantonCode, CantonInfo]
    national_rules: list[NationalRule]
    conflicts: list[Conflict]
    brand_mappings: list[BrandMapping]
    glossary: list[GlossaryEntry]
    patient_explainers: list[PatientExplainer]
    quote_variants: Optional[list[QuoteVariant]] = None
    change_log: list[ChangeLogEntry]
    test_score: TestScore | None
