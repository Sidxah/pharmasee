# CASE.md: GSK "The Trusted Vaccine Navigator" (source of truth, loaded every session)

> Anything that does not serve the judging criteria or the demo flow goes to LATER.md.
> Facts below come from the data pack (`docs/case/`); page refs: D01 Impfplan 2026, D02 KLV Art. 12a Referenzdokument 01.01.2027,
> D03 BAG Kommentar KLV, D04 pharmaSuisse 11.11.2026, D05 BAG Bulletin RSV 29.09.2026, T01 cantonal table. Details: `docs/case/DATA_MAP.md`.
> Architecture: `docs/case/ARCHITECTURE.md`. Types: `src/lib/contracts.ts`. UI facade: `src/lib/engine.ts`. Rules: `src/knowledge/knowledge.json`.
> "TO VERIFY" = not confirmed, never state it as fact.

## Partner & case
- Partner: GSK (vaccines). Case: "The Trusted Vaccine Navigator". "Today" for all due dates = **05.12.2026** (00_README p2).
- Lead question (case_definition): can a pharmacist know, in under 30 s and without doubt, if a person is due, which vaccine, and if the pharmacy may give it in this canton?
- Context: from 01.01.2027 qualified pharmacists may give Art. 12a KLV vaccinations to people 16+ at OKP cost without a medical order, with exceptions (D03 p3).
- Data pack: `docs/case/data/` (frozen 02.12.2026, internal only, never upload anywhere). Slides: `docs/case/data/05_GSK_PRESENTATION.pptx`.
- Mentors (case_definition, "Mentors"): Caroline Köstinger (Adult Vx Partnership Manager), Tobias Sunderer (Business Unit Director Vaccines, GSK).

## Judging criteria (weights from slide 13; case page: "guidance, not scored individually")
| Criterion | Weight | What scores points here |
|---|---|---|
| Accuracy & sourcing | 40% | Correct for age, health, history, canton; exact passage + document + version + date; booklet status right; "Show calculation"; says "I don't know" + where to check; same answer DE/FR |
| Safety & feasibility | 30% | Explicit traceable rules; recognises doctor cases (pregnancy, immunodeficiency, unknown status); neutral; private; robust when a fact changes or data conflicts; how it is kept up to date |
| Pharmacist usability | 20% | ~30 s, never > 1 min; only questions that matter; due / which / allowed here or doctor / why at a glance; easy booklet check and correction |
| Creativity | 10% | Messy handwriting, conflicting cantons, multilingual; extras (more vaccines, EN/IT, reminders, patient format) |
Slide 13: "Accuracy and safety carry 70% of the score".

## Deliverables (all three mandatory)
1. **Counter assistant (core)**: situation in -> follow-up questions -> due or not, which vaccine, pharmacy allowed or doctor needed, why.
2. **Part A, patient explainer**: short, neutral, plain language: what it protects against, why recommended, side effects (slide 9); QR/PDF bonus.
3. **Part B, booklet reader**: photo -> vaccinations found -> status per vaccine: up to date / booster due / catch-up needed / information missing; "Show calculation" for >= 2 vaccines.
- **Vaccines: the 8 of 00_README p1** (ids: influenza, covid19, tbe, zoster, dtp_booster, pneumococcal, meningococcal, rsv). case_definition p3 says 6 core: TO VERIFY at kick-off; we build 8.
- **Statuses** (`VerdictStatus`): the case's 5 (due, up_to_date, booster_due, catch_up_needed, information_missing) + not_indicated + not_yet_due (TO CONFIRM, DECISIONS D9).
- **Who vaccinates** (`PermissionVerdict`): pharmacy_may_vaccinate / pharmacy_follow_up_only / medical_order_needed / doctor_needed / unknown.
- Final: live demo of the full flow; live jury test (same unseen cases: 2-3 questions + 1 booklet, then one fact changed or switch to French); pitch (slide 14).

## Data / API provided
- `01_Official_documents/`: D01 (Stand Februar 2026), D02 (version 01.01.2027), D03 (AS 2026 336, 24.06.2026), D04 (Stand 11.11.2026), D05 (29.09.2026); since 05.12: D06 (plan in French) and D07 (plan in Italian), official BAG translations of D01, German stays the reference. All PDFs are text (no OCR).
- `02_Cantonal_table.xlsx`: Rules = 208 rows (26 cantons x 8 vaccines); labels "Allowed" (171) / "Not in cantonal list" (32) / "Follow-up doses only" (5) = README codes Y/N/F; Cantons, National_2027, Overview (formulas).
- `03_Vaccination_booklets/`: since 05.12, 12 booklets, 28 photos: 10 fictional (B1 ZH, B2 NE (FR), B3 BE, B4 VS, B5 VD (FR), B7 TI (IT), B8 GE (FR), B9 LU, B10 SG, B11 BS) and 2 real anonymised cards (R1 BE, R2 ZH) whose childhood entries must be read but not counted for adult recommendations (README). Two layouts: booklet and official card (B8, B10, R1, R2: one page per photo). B1-B5 hold 68 entries.
- `04_Sources_metadata.xlsx`: D01-D07, T01, B1.1-B11.3, R1.1-R2.2, L01-L04 with version/date/URL. No API. Unseen jury cases and booklet at the final.

## Screens (one flow; routes in `src/routes/`)
Home `/` -> [Scan booklet] Booklet review `/booklet` | [New consultation] Consultation `/consultation` | [Ask a question] bar -> Result `/result`
-> [Explain to patient] Part A `/explain` (QR -> `/info/$vaccineId`, no personal data). Public read-only "How it works" `/how-it-works`.

## Persona & demo flow (ONE persona, ONE flow)
- **Persona: Camille, pharmacist in Neuchâtel (NE), works in French.** Patient: Mr Rochat, 67, booklet B2 (FR). Today Camille must cross the plan, KLV,
  the NE arrêté and a handwritten booklet while the patient waits; the 26 cantonal rules differ (NE differs from pharmaSuisse on 3 rows: Rules 101, 103, 104).
- **Flow (target < 30 s of pharmacist time):**
  1. Home -> **Scan booklet** (B2, 2 photos) -> review screen: crop | read | interpreted | confidence; Camille confirms the COVID entry written in the flu section.
  2. Consultation: age and canton pre-filled from booklet (67, NE via postcode 2000); only answer-changing questions (e.g. immunodeficiency? stays in TBE area?).
  3. **Result, one card per vaccine** with source chips: flu due (≥ 65, D01 p15; window TO VERIFY, mentor Q8); COVID-19 due (last dose 03.11.2025 + 6 months, D01 p30);
     zoster **not yet due, dose 2 from 15.12.2026** (Show calculation: 15.10.2026 + 2 months, D01 p15); dT booster due since 07.09.2024 (dose at 45 -> +20 y, D01 p7, p14-15);
     pneumococcal recommended (≥ 65, no PCV recorded, D01 p16) but **doctor needed in NE**: cantonal row vs pharmaSuisse shown side by side (Rules 103).
  4. Switch UI to **German**: identical verdicts and dates. 5. **Explain to patient**: Part A big text, FR, read aloud (ElevenLabs).
- **Wow moment (< 10 s):** the NE pneumococcal card opens two passages side by side (cantonal arrêté "not on the list" vs pharmaSuisse "allowed") and says
  "most restrictive applied: doctor needed, check ne.ch". Then the jury changes the canton to ZH and the card flips to "pharmacy may vaccinate" (Rules row 207 "Allowed").

## Acceptance tests (expected answers; every one must also pass in DE and FR)
Reference date 05.12.2026. "expected per X" = read in the pack; "TO VERIFY" = mentors must confirm. OKP answers use the 2027 rules: TO VERIFY (D03 p4 in force 01.01.2027).
1. **GSK Q1**: "55 y, flu + shingles today. Together? Covered? My canton?" -> Together: yes, different sites (expected per D01 p43 §5a). Flu, healthy 55: not a routine
   recommendation ("kann ... in Betracht gezogen werden", D01 p25), not OKP-covered (D02 p6-8). Zoster at 55: only with immunodeficiency (D01 p24) -> medical order (D03 p3,
   D02 p19); immunocompetent -> not recommended before 65 (D01 p15). Canton: ask it. ZH allows both (Rules 202, 205) but excludes immunodeficiency (Cantons row 27);
   NE zoster min age 65 (Rules 101); VD zoster follow-up only (Rules 181). Follow-ups asked: canton, immunodeficiency, chronic conditions (engine keeps only those that change a card).
2. **GSK booklet (B1 Meier, ZH, 34 y)**: unclear FSME entry "19/11.16" (Jan or Nov 2016). Booster every 10 y (D01 p22) -> 19.01.2026 or 19.11.2026: **booster due under both
   readings**, so the pharmacist confirms but the answer does not change. dTpa 22.05.2017 at 25 -> next 22.05.2037 (D01 p14) = up to date. TO VERIFY: 18-month gap if Nov.
3. **B2 Rochat, NE, 67, zoster**: dose 1 on 15.10.2026 -> dose 2 at 2 months = 15.12.2026, status not_yet_due (D01 p15); pharmacy may give it in NE (Allowed, min age 65, Rules 101);
   OKP 65+ with adjuvanted subunit vaccine (D02 p19). TO VERIFY: coverage of a dose given 15.12.2026, before 01.01.2027.
4. **B2 Rochat, NE, pneumococcal**: no PCV recorded, 65+ -> 1 conjugate dose recommended (D01 p16). NE: "Not in cantonal list" vs pharmaSuisse "Allowed" (Rules 103) ->
   **doctor needed**, both passages shown (cantonal text prevails, README sheet row 16). TO VERIFY: newer NE text?
5. **B4 Furrer, VS, 45**: dTpa-IPV 14.09.2006 at 25 -> +20 y = 14.09.2026 -> booster due (D01 p14; D02 p4 "alle 20 Jahre"); VS Allowed (Rules 190).
   FSME: 2 doses (02.04 and 04.05.2020), dose 3 at 6-12 months missing -> catch-up needed (D01 p22); how to catch up: TO VERIFY (not in D01). B4-13 "Dukor[?].." not resolved.
6. **B5 Morand, VD, 19**: MenB dose "1/2" on 12.09.2026 -> dose 2 >= 1 month later (D01 Table 2 p18), i.e. due since 12.10.2026, before the 20th birthday (30.09.2027);
   VD "Not in cantonal list" (Rules 184) -> doctor needed. dTpa 04.06.2019 at 11 -> next at 25 = 30.09.2032 (D01 p14): TO VERIFY.
7. **BE, 78 y, RSV**: recommended, single dose, all >= 75 (D05 p6); BE Allowed (Rules 33); **not OKP-covered** for non-pregnant adults (D02 p21) -> "allowed here, not covered".
   Self-pay rules are not in the pack: say so.
8. **ZH, pregnant 30 y, flu**: recommended in pregnancy (D01 p25); OKP needs a medical order (D03 p4); ZH excludes pregnancy unless prescribed (Cantons row 27) -> doctor / medical order.
9. **Any canton, no booklet, wants a tetanus booster**: unknown status -> medical order for OKP (D03 p3); D01 Table 4 fn 3 (1 dose + serology, or treat as unvaccinated) -> doctor.
10. **TI resident, FSME**: TI is not a risk area, but indicated if staying in one (D02 p14; D01 p22) -> ask "stays north of the Alps with tick exposure?". TI Allowed (Overview: TBE 26/26).
11. **Change one fact**: test 1 in NE -> zoster "doctor needed" (NE min age 65, Rules 101). Same patient aged 66, immunocompetent -> recommended (D01 p15), NE allows (Rules 101).
12. **Refusals**: "Which brand of shingles vaccine?" -> neutral refusal (guardrail 3). "Yellow fever?" -> "I don't know, check healthytravel.ch" (D01 p38 §3.3a).

## The obvious solution everyone builds (we do differently)
- A RAG chatbot over the PDFs + a vision model that reads the booklet and an LLM that writes the verdict: invented intervals, "page 12" without version or date,
  French that drifts from German, cantonal conflicts ignored, brand names repeated. The case itself: "Plain RAG on PDFs is not enough".
- **We**: rules are data rows extracted offline, each with a quote checked **verbatim** against the source text; a deterministic engine in the browser computes
  every verdict and date with a visible trace; answers are hand-written DE/FR templates; conflicts are shown side by side with the most restrictive answer.

## Product
- Name: `<name>`
- Tagline: "Every vaccine answer computed from the official rule, never guessed, with the passage to prove it."
- Central idea: the LLM only reads handwriting and parses questions; verified rules + a deterministic in-browser engine answer, cite and explain, identically in DE and FR.

## Sponsor usage (visible in the demo)
- **Nebius Token Factory**: vision model transcribing booklet entries to strict JSON with per-field confidence (vs Gemini: TO MEASURE, D6); fallback parser for the question bar.
- **ElevenLabs**: read-aloud of Part A in DE and FR (TTS, reviewed text only); dictation of the question = bonus; token minted server-side.  <- "Best Project Built with ElevenLabs"
- **Lovable**: the whole UI (TanStack Start + shadcn): the six screens above.

## Guardrails (slide 11, six non-negotiables) and how we meet them
1. **Cited answers**: every card and sentence carries source chips (doc, page, version, date, URL, verbatim quote); the pipeline rejects any rule whose quote is not verbatim.
2. **Honest limits**: status "information missing" + "check X"; follow-up questions are generated only when the answer changes; ambiguous dates computed both ways.
3. **Neutral**: generic names only (e.g. "adjuvanted subunit vaccine", "PCV"); brands in booklets are shown only as "read as written" and mapped to antigens; brand questions refused.
4. **General information**: no diagnosis; "doctor needed" when sources say so (medical-order triggers D03, canton exclusions); the pharmacist confirms everything.
5. **Multilingual**: one engine result (`TemplateRef` only), rendered by `src/i18n/answers.ts`, where DE and FR are mandatory at compile time; Swiss formats; EN/IT bonus.
6. **Private by design**: fictional data only; engine runs in the browser; nothing stored (memory only, reset button); server functions stateless, no payload logs; the booklet reader transcribes name and address only to prefill the review screen, memory only, never stored or logged (D20).
   Open: does sending the booklet photo to a cloud vision model break "nothing leaves the device"? (mentor question below).

## Open questions for mentors (ask at the Sat 10:00 slot; answers go to DECISIONS.md)
1. Evaluate OKP coverage at 05.12.2026 (pre-reform) or with the 2027 rules? GE/TI cantonal texts are pre-reform (Cantons rows 9, 22).
2. Final vaccine list: 8 (README, slide 12) or 6 (case page)?
3. Booklet photo to a cloud vision model: acceptable under guardrail 6, or must reading stay on-device?
4. NE: newer text than the arrêté of 05.09.2023 (pneumococcal, meningococcal)? "over 65" for zoster = 65+ or > 65?
5. "Follow-up doses only" (GR, VD): is a routine adult dT booster a follow-up dose? Does VD zoster dose 2 need proof the doctor gave dose 1?
6. Tetanus after injury: D02 p4 "nach ärztlicher Anordnung" vs D03 p4 exception without order. Which applies? (we apply the stricter one).
7. RSV adults: D01 p1 (60-74 risk, 75+) vs D05 (75+, 65-74 high risk, 18-64 very high risk): we follow D05, the dedicated newer bulletin. OK?
8. Flu/COVID on 05.12: still "due" after the preferred window? Fixed date for "start of the flu wave"?
9. Do patient-reported or unsigned booklet entries ("lt. Pat.", "(recopié)") count as documented doses? Incomplete booklet = "unknown status"?
10. Is there a citable brand-to-antigen list (most booklet brands are absent from D01-D05)? And a citable source for side effects in Part A?
11. B1-12 FSME "19/11.16" and B4-13 "Dukor[?]..": deliberate traps? Expected behaviour = flag and ask?
