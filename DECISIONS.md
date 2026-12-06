# DECISIONS.md: decision log (to fill in live during the hack)

> Rule: **every decision that would earn a "why?" from the jury gets an entry here, at the moment it is made**, with the number that justifies it.
> The final technical defense is assembled from this file. If a number is missing here, it will not appear in the PDF.
> The agents (Claude) also append to it: see the rule in the project's CLAUDE.md.
> `<hh:mm>` = to fill. "TO MEASURE" / "TO FILL" / "TO VERIFY" = no number or confirmation yet: never quote it in the pitch or the defense.

---

## 0. Case facts

- **Partner / case**: GSK, "The Trusted Vaccine Navigator" (START Hack League Zurich 2026). Mentors (case_definition): Caroline Köstinger (Adult Vx Partnership Manager), Tobias Sunderer (Business Unit Director Vaccines, GSK).
- **Persona**: Camille, pharmacist in Neuchâtel (NE), works in French; patient Mr Rochat, 67, brings booklet B2 (French form).
- **Problem in one sentence**: at the counter the pharmacist must decide in seconds whether a person is due, for which vaccine, and whether the pharmacy may give it in this canton, while the answer is spread across the Swiss vaccination plan, federal insurance rules, 26 cantonal rules and a handwritten booklet (case_definition, Introduction).
- **Judging criteria and weights** (slide 13): Accuracy & sourcing 40% · Safety & feasibility 30% · Pharmacist usability 20% · Creativity 10%. "Accuracy and safety carry 70% of the score". The case page calls them "Guidance to aim for. These are not scored individually."
- **Sample questions** (= acceptance tests): (1) "Patient, 55 years old, wants flu and shingles vaccines today. Allowed together? Covered? Can I give it in my canton?" (2) "Booklet: a patient brings a paper vaccination booklet. The pharmacist scans it, confirms one unclear entry and gets the status: what is up to date, which boosters are due and when." (slide 10). Final live test: "2–3 pharmacist questions and one booklet, then changes one fact or switches to French" (slide 14). Full list: CASE.md.
- **Baseline**: reads several long documents and a paper booklet by hand (slide 7: "Long documents are slow to search, and paper booklets are hard to read"). Context number: "in winter 2023/24, only 37% of people aged 65+" were vaccinated against the flu (case_definition). Time per consultation today: TO MEASURE (ask the mentors at the Sat 10:00 slot).
- **The obvious solution**: a RAG chatbot over the PDFs plus a vision LLM that writes the verdict. The case says "Plain RAG on PDFs is not enough". We do: verified rule rows + deterministic in-browser engine + hand-written DE/FR templates + visible conflicts.

## 1. Central idea (one sentence)

- The language model only reads handwriting and parses questions; every verdict, date and sentence comes from rules extracted offline with verbatim-checked quotes, computed by a deterministic engine in the pharmacist's browser, identically in German and French.

## 2. Decisions

<!-- Template: copy this block for each new decision. Keep the numbering: D10, D11...

### D<n> — <short title> (<day hh:mm>, <who>)
- **Question**:
- **Options tested**:

  | Option | Measure 1 | Measure 2 | Verdict |
  |---|---|---|---|
  | A |  |  |  |
  | B |  |  |  |

- **Decision**:
- **Why (with the number)**:
- **Watch out** (the trap avoided: hallucination, hard-coding, key on the client side, unknown data...):
- **Analogy** for a non-technical juror:
- **Code**: `path/file.ts:L10-L25`
- **Partner quote** (if any):
-->

### D1 — Case choice: GSK Trusted Vaccine Navigator (Fri <hh:mm>, team)
- **Question**: which case do we take?
- **Options tested**: GSK (full data pack: 5 official PDFs, 208-row cantonal table, 5 booklets; 70% of the score on accuracy + safety, slide 13) vs the other cases (TO FILL from our Friday notes).
- **Decision**: GSK.
- **Why (with the number)**: 70% of the score rewards correct, sourced answers, which a deterministic rules engine can deliver and prove. Second opinion: TO FILL (link the file if it exists).
- **Watch out**: scope explosion (3 parts × 8 vaccines × 26 cantons × 2 languages). Mitigation: complete-but-narrow milestone at Sat 10:00.
- **Analogy**: we picked the exam where showing your work earns most of the marks.
- **Code**: n/a · **Partner quote**: —

### D2 — Two pipelines: offline knowledge build, online app (Fri <hh:mm>, tech lead)
- **Question**: where do the rules come from, and when?
- **Options tested**:

  | Option | Every answer traceable to a verbatim passage? | Risk of a wrong rule at the counter | Verdict |
  |---|---|---|---|
  | A. RAG at query time | no | high (the model can invent an interval) | rejected |
  | B. Hand-coded rules only | yes | low, but slow, no update story | partial |
  | C. Pipeline 1 offline (Python extract → Claude Code subagents propose rule rows → validator → conflict detector → human review → knowledge.json) + pipeline 2 app | yes | low; every row reviewed | chosen |

- **Decision**: C. The cantonal Excel is parsed by Python with no model (208 rows); subagents only propose rule rows from D01/D02/D03/D05 text, at build time, with no external API.
- **Why (with the number)**: rules reviewed / rejected by the validator: TO MEASURE. The case requires "Explicit rules ... not left to a language model to guess".
- **Watch out**: a plausible but unsourced rule; the Overview sheet is formulas (parse Rules).
- **Analogy**: the rule book is written and proof-read before the shop opens; at the counter we only look things up.
- **Code**: `pipeline/navkb/`, `src/knowledge/knowledge.json` · **Partner quote**: —

### D3 — Rules engine runs in the browser (Fri <hh:mm>, tech lead)
- **Question**: where is the patient's situation evaluated?
- **Options tested**: server function (age, canton, conditions, history leave the device; latency TO MEASURE) → rejected; pure TS engine in the browser reading a static knowledge.json (nothing leaves the device; latency TO MEASURE, target < 50 ms) → chosen.
- **Decision**: `src/engine/` is pure TypeScript with no I/O; the UI calls it through `src/lib/engine.ts`; the server only handles the booklet photo, question parsing fallback and the voice token.
- **Why (with the number)**: guardrail 6 "nothing is stored, nothing leaves the device" (slide 11); engine latency TO MEASURE.
- **Watch out**: the booklet photo still goes to a cloud vision model: open mentor question; name and address are transcribed for prefill since D20 (memory only, never stored or logged).
- **Analogy**: the calculator is in the pharmacist's pocket, not in the cloud.
- **Code**: `src/engine/`, `src/lib/contracts.ts` (`PatientInput`, `ConsultationResult`) · **Partner quote**: —

### D4 — Answers from hand-written templates, not from an LLM (Fri <hh:mm>, tech lead + C)
- **Question**: who writes the sentences the pharmacist and the patient read?
- **Options tested**: LLM writes the explanation (DE/FR drift, can invent a fact) → rejected; one TS function per sentence, DE + FR mandatory by type, EN/IT optional → chosen.
- **Decision**: the engine returns `TemplateRef { key, params }`; `src/i18n/answers.ts` renders them (`render(ref, lang)`). Swiss formats, canton prepositions, plurals, glossary from official documents. Part A texts drafted at pipeline-1 time and reviewed.
- **Why (with the number)**: "the same correct answer in German and French" is a must-have; DE/FR parity test result: TO MEASURE.
- **Watch out**: no official French document in the pack (French terms validated by C + mentors); side effects for Part A have no source in D01–D05.
- **Analogy**: a bilingual form with pre-printed sentences: only the blanks change.
- **Code**: `src/i18n/answers.ts` · **Partner quote**: —

### D5 — Conflicts: most restrictive answer, both passages shown (Fri <hh:mm>, tech lead + B)
- **Question**: what does the tool answer when sources disagree?
- **Options tested**: pick the newest source (silent choice, medium risk) → rejected as a general rule; most restrictive answer + both passages + where to check → chosen.
- **Decision**: model vs document → document (00_README; metadata Notes row 6). Different questions (recommended / covered / allowed here) → not a conflict, three fields. Same question (canton + vaccine + field, canton vs federal, DE vs FR) → most restrictive. Booklet vs memory → booklet; OCR vs pharmacist → pharmacist.
- **Why (with the number)**: detected without a model in the cantonal table: 2 status rows (NE pneumococcal, meningococcal: Rules 103-104), 1 age row (NE zoster: Rules 101), plus 58 "pharmaSuisse only" weak-evidence rows. "A wrong answer is worse than no answer" (case_definition).
- **Watch out**: RSV adult age bands (D01 p1 vs D05): D05 used, D01 shown (TO VERIFY with mentors). Tetanus after injury (D02 p4 vs D03 p4): medical order (stricter).
- **Analogy**: when two road signs disagree, you take the lower speed limit and tell the driver why.
- **Code**: `pipeline/navkb/conflicts.py`, `Conflict` / `AppliedConflict` in `src/lib/contracts.ts` · **Partner quote**: —

### D6 — Booklet reader: Kimi-K3 reads, Inkling-2-Small re-reads, code turns every disagreement into a warning (Sat 16:00, WilenYaici, #27)
- **Question**: which vision setup transcribes the booklets so that no wrong reading reaches the pharmacist silently, fast enough for the counter?
- **Reference**: `eval/gold/booklets/` (12 booklets, 28 photos, 184 entries, no names), read on the photos and re-read by independent readers; 1 error of the first reference found and fixed (B3-11 is "LP.8.1"; corrections log in `eval/gold/booklets/README.md`). Split fixed before any model output: tuning B1, B2, B3, B7, B8, R1 (85 entries); held-out B4, B5, B9, B10, B11, R2 (99 entries), measured once with a frozen configuration.
- **Bench**: `bun eval/booklets.ts` runs the shipped code (`src/server/booklet-read.ts`, prompt `booklet-prompt.ts`, strict zod `booklet-schema.ts`). An error is "flagged" when the line carries a warning on that field, "silent" otherwise; a false alert is a blocking warning (date, product, dose note) on a line read entirely right.
- **Options tested** (tuning set, one model, prompt v1, Sat ~15:00):

  | Option | Found /85 | Silent wrong dates | Silent wrong lots | Silent wrong columns | Booklet p50 / p95 | ct per photo |
  |---|---|---|---|---|---|---|
  | Kimi-K3, reasoning low | 85 | 1 (B1-12) | 3 | 1 | 9.3 / 16.8 s | 3.2 |
  | Kimi-K3, default reasoning | 14 (10 of 14 photos timed out at 20 s) | | | | 40 s | out |
  | muse-spark-open, low | 85 | 3 | 4 | 8 | 6.9 / 10.3 s | 1.1 |
  | Inkling-2-Small, no reasoning | 84 | 2 | 7 | 5 | 7.6 / 12.9 s | 0.26 |
  | Qwen3.8-27B, no thinking | 85 | 2 | 7 | 18 | 3.4 / 4.5 s | 0.66 |
  | GLM-5.3-Flash, low | 84 | 1 | 7 | 9 | 9.5 / 15.1 s | 0.14 |
  | **Kimi-K3 low + Inkling re-read (merge simulated, 20 s deadline applied)** | 85 | **0** | **0** | **0** | 11.2 / 16.8 s | 3.5 |
  | muse-spark + Inkling (simulated, deadline applied) | 85 | 0 | 0 | 0 | 8.1 / 12.9 s | 1.4 |
  | Kimi-K3 low + Inkling, live (prompt v1, Sat 15:05) | 85 | 0 | 0 | 0 | 7.8 / 16.8 s | 3.4 |
  | Kimi-K3 at 1600 / 1280 px | more lot and date errors, no reliable speed gain | | | | | |

- **Decision**: Kimi-K3 (`reasoning_effort: low`) transcribes; Inkling-2-Small (`reasoning_effort: none`) reads the same photo in parallel. Code, never the model, turns every disagreement on date, product, card columns or lot into a warning (the other date goes into `dateReadingsRaw`); a row seen by one model only is kept and flagged; an impossible day or month and a 4-digit year after the current one are flagged (a 2-digit future year or a later day of this year is not checked: left to T07, which knows the birth date); a photo either model calls "poor" (rotated, tilted, blurred, cut off) has every date flagged; a birth date or postcode read by one model only is flagged; after 20 s the reading that arrived is used alone with every line and the header flagged. Original photo size. Kimi + Inkling chosen over muse + Inkling (faster) because its first reading is more often right (dates 84 vs 83/85, card columns 30 vs 23/31), so fewer lines to correct.
- **Prompt**: v1 kept as base; v2 (omit empty keys) rejected: longer outputs, slower, a silent lot error. v3 (= v1 + `photoQuality`) adopted: on a photo rotated 90°, both models misread B3-10 the same way ("2.10.25" for 21.10.25, silent in v1, flagged in v3); no extra flag on the good tuning photos.
- **Robustness** (B2 + B3, 24 entries, v1): tilted 5°: 0 silent; JPEG quality 20: 0 silent; 800 px wide: 0 silent date; rotated 90°: 1 silent date in v1, 0 in v3.
- **Measured on the held-out set** (frozen config, commit bd52180, runs 1-2 at Sat 15:37 and 15:38; run 3 at 15:47 after the code review, with two reader fixes that do not change the transcription: an unreadable date no longer pairs with a dateless row, the deadline timer is cleared; run 3 also records each model call; run 4 at 16:00 after a second review of the whole branch, with fixes that only add warnings: month words compared, whole product names compared, the check model's low date confidence kept, a birth date or postcode read by one model only flagged):

  | | Run 1 | Run 2 | Run 3 | Run 4 | Target |
  |---|---|---|---|---|---|
  | Entries found | 99/99 | 99/99 | 99/99 | 99/99 | |
  | Invented entries | 0 | 0 | 0 | 0 | 0 |
  | Silent wrong dates / products / lots / columns | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | 0 |
  | Silent missed entries | 0 | 0 | 0 | 0 | 0 |
  | Birth date and postcode | 6/6 and 6/6 right | 6/6 and 6/6 right | 6/6 and 6/6 right | 6/6 and 6/6 right | 0 silent |
  | Model calls answered with valid JSON (strict zod) | not recorded per model | not recorded per model | Kimi 14/14, Inkling 11/11 answered in time | Kimi 14/14, Inkling 5/5 answered in time | 100 % |
  | Blocking false alerts | 18/99 (18 %) | 33/99 (33 %) | 26/99 (26 %) | 55/99 (56 %) | ≤ 20 % |
  | Photos where Inkling missed the 20 s deadline | 1/14 (no check usage) | 4/14 (no check usage) | 3/14 (recorded) | 9/14 (recorded) | |
  | Booklet read time p50 / p95 (photos in parallel) | 14.8 / 20.0 s | 19.0 / 20.0 s | 15.8 / 20.0 s | 20.0 / 20.0 s | p95 ≤ 10 s |
  | Cost per photo (US ct; late calls are billed but not counted) | ≥ 3.7 | ≥ 3.7 | ≥ 3.6 | ≥ 3.4 | |

- **Targets missed, as measured**: reading time (p95 20 s, the deadline; per-photo p50 13.1 s in run 1 against 5.5 s in the live tuning run of 15:05, file `eval/out/booklets/dual-v1.json`: Nebius load varies) and false alerts in runs 2, 3 and 4 (33 %, 26 % and 56 %: a photo not cross-checked in time has every line flagged; in run 4 Inkling missed the deadline on 9 of 14 photos, so most of the rise comes from Nebius latency, and the share due to the new warnings is not separated). Product fields are scored by keywords; lots compare letter O and digit 0 as equal; a lot warning is shown but does not block (no verdict uses the lot), to be applied in T07 (#7).
- **Scoring changed after runs 1-2** (Sat 15:41, before run 3): card columns are matched in either language of the bilingual header ("Starrkrampf - Tetanus"). Runs 1-2 were re-scored from their saved readings; no silent result changed (columns silent 0 before and after).
- **Watch out**: "flagged" means a warning in the server output. Blocking at the counter needs T07 to turn every blocking warning (date, product, dose note, birth date, postcode) into `needsPharmacistConfirmation` (#7). A header disagreement keeps only the first model's value (the other is not shown yet). 28 Kimi calls at once saturate Nebius (timeouts): read one booklet at a time. The reading of B1-12 ("19/1?.16") is flagged only because the two models disagree. Childhood entries of R1/R2 and the postcode-to-canton step are T07 (#7).
- **Analogy**: two typists copy the same page; wherever their copies differ, the pharmacist looks.
- **Shipped** (T06, #6, Sat 16:20): server function `readBookletPage` (one photo per call, strict request schema) and `POST /api/booklet` for curl. `NEBIUS_MODEL` reads, `NEBIUS_MODEL_CHECK` (optional) re-reads; the reasoning setting comes from a table keyed by model id (Kimi-K3 low, Inkling-2-Small none; an unknown model gets none). Without `NEBIUS_MODEL_CHECK` there is no cross-check: the silent-error numbers above do not apply. Smoke on B2 (2 photos, Kimi-K3 alone): 7 lines, 8.4 s; the route answered one photo in 6.2 s; the COVID entry in the flu section is read as written.
- **Code**: `src/server/booklet.ts`, `src/routes/api/booklet.ts`, `scripts/smoke-booklet.ts`, `src/server/booklet-read.ts`, `booklet-prompt.ts`, `booklet-schema.ts`, `src/server/llm.ts`, `eval/booklets.ts`, `eval/gold/booklets/` · **Partner quote**: —

### D7 — knowledge.json with verbatim-quote validation (Fri <hh:mm>, tech lead)
- **Question**: how do we prove every rule comes from an official passage?
- **Options tested**: trust the model's citation → rejected; validator: quote verbatim on the cited page (only NFKC, soft hyphens, whitespace, line-break hyphenation, typographic quotes normalised) + every number in params appears in the quote + type, canton code, date checks → chosen.
- **Decision**: only rows that pass the validator and a human review drive verdicts; versioned `knowledge.json` with a change-log entry.
- **Why (with the number)**: proposals rejected by the validator: TO MEASURE.
- **Watch out**: typos are quoted as printed (D01 p43 "inaktivier-ten Lebendimpfstoffen", D01 note 18 "≥ -75-Jährigen").
- **Analogy**: a quotation is accepted only if you can put your finger on it in the original.
- **Code**: `pipeline/navkb/validate.py` · **Partner quote**: —

### D8 — Update agent proposes, a human approves (Sat 12:10, tech lead, T24)
- **Question**: how does the tool stay correct when a source changes?
- **Options tested**: auto-update → rejected; agent detects the change, proposes a rule diff, reruns the tests; a human approves → chosen.
- **Decision**: `UpdateProposal` (diff + tests before/after) → `bun run kb:apply` by a human → new `knowledgeVersion` + change log on "How it works".
- **Why (with the number)**: the judges ask how the tool "still works when a fact changes" and "how it would be kept up to date" (case_definition).
- **Measured** (Sat 12:10, T24; demo = a copy of the cantonal table where NE | Pneumococcal becomes "Allowed", data pack untouched):
  - `bun run kb:update --doc T01 --file <new table>` builds a candidate in `pipeline/updates/<date>-T01/` in 3.7 s: diff = 1 permission changed, 1 conflict removed (the NE status conflict), 0 rule changed.
  - Gold cases unchanged: tests 16/16 before, 15/16 after with **1 safety error** (case 04 expects "doctor needed") → `kb:apply` refuses. With the gold case updated to the new table (`--cases`): 16/16, 0 safety error → `kb:apply <folder> --by <name>` writes version date.N+1 and a DE/FR change-log entry.
  - `knowledge.json` and the data pack keep the same sha256 until `kb:apply` (test). 6 pytest tests in `pipeline/tests/test_update.py`.
- **Watch out**: only T01 (cantonal table) can be updated for now; a new PDF version needs new rule proposals and a human review (T31). The safety gate is only as good as the gold: an update that matches an outdated gold case is refused, which is the intended behaviour, but the gold must be updated by a human first.
- **Analogy**: a new law arrives; the assistant prepares the amended page, the pharmacist in charge signs it.
- **Code**: `pipeline/navkb/update.py`, `UpdateProposal` in `src/lib/contracts.ts` · **Partner quote**: —

### D9 — Verdict statuses and permission precedence (Fri <hh:mm>, tech lead) — TO CONFIRM
- **Question**: are the case's 5 statuses enough?
- **Decision**: 5 case statuses + `not_indicated` (no recommendation applies, e.g. healthy 55-year-old and flu: D01 p25) + `not_yet_due` (e.g. second zoster dose of B2 on 15.12.2026, D01 p15). Permission precedence: doctor_needed > medical_order_needed > unknown > pharmacy_follow_up_only > pharmacy_may_vaccinate.
- **Why**: without them, "which vaccines for this person?" and a dose scheduled in 10 days have no honest status.
- **Code**: `VerdictStatus`, `PermissionVerdict` in `src/lib/contracts.ts` · **Partner quote**: —

### D10 — Locally served interface fonts (Sat 02:48, front end)
- **Question**: how to provide IBM Plex typography without runtime third-party requests or changes to the protected dependency manifest?
- **Alternatives**: remote font stylesheet (external request); new font dependency (manifest change); locally served licensed WOFF2 files.
- **Decision**: serve IBM Plex Sans and IBM Plex Mono from the app, with their licences; use shared font tokens and an outlined favicon.
- **Measured**: 10 Latin/Latin Extended WOFF2 files, 176,284 bytes in total. Browser verification loaded the font files only from the app origin; returned HTTP 200 or cached 304.
- **Watch out**: these are interface fonts only; no medical rule, verdict, route or persistence change.

### D11 — Contracts first: zod mirror checked both ways, mock facade behind fixed signatures (Sat 02:55, tech lead)
- **Question**: how do the front end, the pipeline and the engine build in parallel without drifting apart, and how do we stop a wrong `knowledge.json` at the door?
- **Alternatives**: zod schemas as the source of truth and types inferred from them (the front end would depend on zod); TS types only (nothing checks the JSON at run time); TS types as the source (`src/lib/contracts.ts`) + a zod mirror annotated `z.ZodType<KnowledgeBase>` → chosen, with one addition: the annotation alone accepts a schema with a missing optional key, so a compile-time check compares the schema output and the type in both directions.
- **Decision**: `src/knowledge/schema.ts` (strict objects, discriminated union on `type` for the 15 rule types) is the gate for `knowledge.json`. The UI imports only `src/lib/engine.ts`; today it returns typed mocks (`knowledgeVersion` "0.1.0-mock", MOCK badge), in B5 the real engine replaces the backend object without changing a signature. An unknown template key throws in tests and renders "information missing" in production.
- **Measured**: 35/35 PDF quotes used by the mocks found verbatim on the cited page (text extraction; pages also read). 43/43 vitest tests pass (`bun run test`), including: every `TemplateRef` of the mocks renders in DE and FR with the same dates. A throwaway probe confirmed the two-way check rejects `.optional()` vs `x?:`, a missing enum member and a missing key.
- **Watch out**: mocks are not validated answers; they react only to canton (NE, ZH), cantonal minimum age, immunodeficiency and the confirmed booklet date.
- **Code**: `src/knowledge/schema.ts`, `src/lib/engine.ts`, `src/mocks/`, `src/i18n/answers.ts`

### D12 — Consultation presentation uses the delivered facade (Sat 03:13, front end)
- **Question**: how to connect consultation inputs and the result screen while keeping the engine lane protected?
- **Alternatives**: create UI-owned scenario logic (rejected); import mocks directly (rejected); inject only the operations exported by `src/lib/engine.ts` into the consultation presentation (chosen).
- **Decision**: the consultation stores inputs and the facade-produced result in React memory; the result page displays stored verdicts, dates, reasons and calculations, rendering answer references through the facade. Form validation checks syntax and the requested 0–120 input range only, never computes age or verdicts. Mock output is visibly labelled.
- **Measured**: 56/56 tests passed, including 13 consultation tests; seven content URLs returned HTTP 200 with page-specific metadata. Tests cover example 1 in DE/FR, unknown answers, editing, chip removal, refusal without partial prefill, retry, language switching during parsing, age zero and limits, birth-date syntax, result failure, and private navigation.
- **Watch out**: live tablet screenshots and browser console checks remain unverified: Playwright could not launch because the sandbox's preset executable is missing. The facade remains mock-backed, not clinically validated.

### D13 — Result presentation preserves the deterministic boundary (front end)
- **Question**: how to show conflicting sources and let pharmacists edit facts without introducing UI medical logic?
- **Alternatives**: UI-authored verdicts or copied source summaries (rejected); render the stored facade output, show full citation payloads in popovers, and re-evaluate sheet edits through the facade (chosen).
- **Decision**: requested flags only partition the engine order; status/permission code comparisons alone drive changed feedback. The four specified patient-sheet statuses determine selection defaults, while fact edits preserve intentional selections. Previously exported follow-up questions remain in React memory so answered questions can be edited. The shell updates browser titles from the UI language; every leaf keeps distinct initial head metadata. Doctor banners use the explicitly requested purple safety token and conflict banners use amber.
- **Measured**: 73/73 tests passed (17 result-specific tests). All seven content URLs returned HTTP 200 with distinct page titles. Focused UI tests cover the exact age-67 NE question, ZH sheet reevaluation with changed feedback, checkbox selection, source passage integrity across DE/FR, popover Escape dismissal, language-aware browser titles, refusal and private navigation.
- **Watch out**: these are mock-backed results, not clinically validated answers. Live tablet layout, screenshots and console checks remain blocked because the sandbox’s preset Chromium executable is missing; no substitute browser was installed.

### D14 — Booklet pharmacist review stays data entry (front end)
- **Question**: how to handle ambiguous handwriting and corrections without duplicating medical interpretation in the UI?
- **Alternatives**: UI vaccine/antigen mapping and status computation (rejected); immutable review patches with explicit antigen data entry, then facade evaluation (chosen).
- **Decision**: raw reading is preserved, confirmation/correction/unreadable are entered in AppState memory, engine-flagged pending rows block computation, and the facade alone applies corrections to history and returns statuses. The UI bounds a reading attempt at 20 seconds and ignores cancelled or timed-out responses. Demo SVG pages are fictional and anonymous. A head observer keeps the language-aware title authoritative when route HeadContent writes its initial title later.
- **Measured**: 89/89 tests passed, including 15 booklet tests and one all-route title regression test. B1 ambiguous dates 19.01.2016 and 19.11.2016 both return the facade's TBE booster-due status; the correction → FR result card flow was exercised in the rendered test UI. Seven content URLs and five fictional SVG paths returned HTTP 200; preview build OK.
- **Watch out**: reading is currently mock-backed, not actual photo recognition. The facade has no cancellation signal, so Cancel discards the response rather than aborting underlying work. Live tablet layout and physical rear-camera behavior remain unverified because the preset browser executable is missing.

### D15 — Preserve booklet provenance when answering result questions
- **Alternatives**: use consultation evaluation for every edit (rejected); select the facade operation using fromBookletId and require its matching memory-only review (chosen).
- **Decision**: open questions reuse FollowUpRow and applyAnswer; both result questions and fact-sheet edits preserve booklet evaluation and corrections. Missing reviews produce a neutral failure rather than a silent fallback. When no card is requested, all cards remain visible in engine order.
- **Measured**: 95/95 full-suite tests passed, including B1 correction to 19.11.2016 → eight visible cards → follow-up answer → booklet reevaluation preserving the correction and TBE booster-due status. Consultation answers retain changed-card feedback; missing/mismatched reviews cannot fall back. Preview build OK. Live crop dimensions and tablet layouts remain unverified because the preset Chromium executable is missing.

### D16 — Patient sheet and anonymous QR content share unchanged facade texts
- **Alternatives**: rewrite or generate missing patient explanations (rejected); display the facade's LocalizedText fields verbatim, including their draft status (chosen).
- **Decision**: the patient sheet has an in-memory local language choice and displays only stored next-dose dates. Its QR code encodes vaccine ID and language only; the public page never reads patient facts. Read-aloud forwards unchanged sentences to a toast-only callback with an ElevenLabs TODO. A4 CSS hides controls and draft badges without editing supplied text.
- **Measured**: 105/105 full-suite tests pass, including 10 patient-flow tests and the language-title regression: NE age-67 result → selected influenza/dTp/zoster sheet → local German → French pharmacist result, private QR URL, anonymous public page with existing patient memory, exact read-aloud payload and native print invocation. All seven content paths plus invalid-ID/language probes returned HTTP 200; French zoster SSR contains no personal next-dose date. Preview build OK.
- **Watch out**: the current facade supplies draft placeholders, not finished reviewed Part A explanations; these protected texts were not modified. Live tablet layout and A4 PDF output remain unverified because the preset Chromium executable is missing. Only qrcode.react was added; no audio SDK, API or persistence was introduced.

### D17 — Pipeline 1, deterministic part: table and seeds to `knowledge.json` without a model (Sat 03:41, tech lead, lane kb)
- **Question**: how much of the knowledge base can be built and checked with no model at all, and how do we know the extraction itself is right?
- **Alternatives**: let subagents read the cantonal Excel and the PDFs (rejected: nothing to prove a cell was copied right); parse everything with plain Python and check it three times (chosen): a validator with an exit code, pytest, and a sample check done by another reader.
- **Decision**:
  - `pipeline/navkb/` (Python, offline, no external API, data pack read-only): PDF text page by page (PDF index base 1, two-column order, rotated margin text and footers written after the body), the cantonal table from sheet Rules only (the Overview sheet is formulas and is used as a control), conflict detection, validator, deterministic build (sorted keys, no timestamp), then the zod gate `kb:check`.
  - A PDF quote is accepted only as a contiguous passage of the cited page after normalisation (NFKC, soft hyphen, line-break hyphenation, typographic quotes, spaces; no case or dash folding). A table quote must equal the cell.
  - `rules` is empty until B2. This build holds only what needs no interpretation: permissions, cantons, national rules, sources, conflicts.
  - The 12 booklet rows of the metadata sheet are read but kept out of `sources` (their file names carry the fictional patient names; `DocId` has no booklet id).
  - `sourceIds` of a permission row lists D04 whenever pharmaSuisse is part of the evidence in column J.
  - Two answer-template keys are used by `whereToCheck` and must be added by the back lane in `src/i18n/answers.ts`: `check.cantonal_authority {canton}` and `check.official_document {title, url}`.
- **Measured** (`bun run kb:build`, `bun run kb:test`, `pipeline/tools/verify_sample.py --seed 917050`):
  - 208 cantonal permissions (Allowed 171, Not in cantonal list 32, Follow-up doses only 5; pharmaSuisse column 173 / 30 / 5), 26 cantons, 8 national rules, 30 sources (10 from the metadata sheet, 20 cantonal texts).
  - 108 conflicts: 104 detected in the table with no model (status 2, minimum age 1, inferred 3, follow-up only 5, component 2, age per product 1, pharmaSuisse only 58, older cantonal text 14, source and status disagree 10, pre-reform canton 2, assumed conditions 6) and 4 written by hand with both passages (RSV adult age bands, tetanus after injury, COVID-19 preferred period, RSV allowed but not reimbursed).
  - 152 citations checked, 0 issue. 117 pytest tests pass. Rebuild gives the same 507,843 bytes.
  - Printed page number = PDF index on 49/50 pages of D01, 21/21 of D02, 6/7 of D03 (the other pages print no number).
  - Sample check by another reader: 15 permissions drawn at random, re-read from the xlsx as zip + XML (no openpyxl, no pipeline code): 239/239 fields identical. 10 extracted pages drawn at random and compared with the PDF page: no missing text, no altered number, 2 reading-order defects found and fixed (footer written between the two columns on even pages of D01; three-column table row read middle, left, right). The fix changed the line order on 34 of 91 pages and the set of lines on 0; the 35 quotes of the mocks are still found.
  - Negative test on the real seed file: one age altered in a quote → `kb:validate` and `kb:build` exit 1 with the seed id, `knowledge.json` not rewritten.
- **Watch out**:
  - In tables the extracted cells are complete but keep no link to their row and column (D01 Table 5 p34, Table 10 p42). The verbatim check cannot prove which row a value belongs to: every rule read from a table needs a human look at the PDF page in B2.
  - A truncated quote is still verbatim: the validator cannot see a missing condition. The number check accepts digits only (a number written in words is not checked).
  - Conflicts left "open" until the mentors answer: RSV adult age bands (question 7), follow-up doses only (question 5), pre-reform cantonal texts GE and TI (question 1).
  - `knowledge.json` weighs 508 KB before any rule: watch the bundle size when the engine imports it.
  - The French summary of the change-log entry was not reviewed by a French-speaking pharmacist.
- **Analogy**: the price list is typed from the official tariff by a clerk who cannot improvise; a second clerk re-reads random lines against the original before the shop opens.
- **Code**: `pipeline/navkb/` (`extract_pdf.py`, `excel.py`, `conflicts.py`, `validate.py`, `build.py`), `pipeline/seeds/conflicts.json`, `pipeline/tools/verify_sample.py`, `pipeline/kb_check.ts`, `src/knowledge/knowledge.json` · **Partner quote**: —

### D18 — Narrow engine behind the unchanged facade: real for 2 vaccines, mock for 6, knowledge loaded on demand (Sat 04:40, tech lead, night block B3)
- **Numbering**: written as D16 on worktree-back; renumbered D18 at the merge into main (main already held D14-D16 from the front end; pipeline 1 became D17).
- **Question**: how do we put real computed verdicts on the screens before the full rule set (B2) exists, without changing a facade signature and without showing a mock as a real answer?
- **Alternatives**: wait for the B2 rules (nothing real at the 10:00 slot); switch the whole facade to the engine with only 2 vaccines encoded (6 cards would say "information missing"); hybrid backend (chosen): the engine answers `influenza` and `dtp_booster`, the 6 other cards stay mock cards, and `knowledgeVersion` keeps a "-mock" suffix so the MOCK badge stays.
- **Decision**:
  - `src/engine/` is pure TypeScript: one evaluator per rule type, four independent layers per card (status, permission, medical order, OKP coverage), permission precedence of D9. No number of the plan is written in the code: a test scans the engine files for numbers of 2 digits or more outside the date helpers.
  - Medical rules come from `src/engine/__fixtures__/kb.min.json` (built by `eval/kb_min.py`, quotes checked by the pipeline validator); permissions, conflicts and sources come from the real `knowledge.json`. The fixture rules are used only while `knowledge.json` has 0 rules.
  - Follow-up questions are found by replaying the evaluation with "yes" and "no": a question is asked only if a requested card changes, and it names only requested vaccines. At most 3 replayed questions at a time.
  - Conflicts carry a readable name for each side (`AppliedConflict.valueLabels`, optional field) and the pharmaSuisse side is cited from the PDF D04 (legend, page 1), not from the Excel cell.
  - `knowledge.json` is loaded by a dynamic import. Facade results contain no measured time (`computedInMs` = 0), so two evaluations of the same input are deeply equal; the measured time is read with `lastEvaluationMs()`.
- **Measured**:
  - Fixture: 30 rule rows, 82 citations, 0 validator issue (238 citations checked in the merged knowledge base).
  - `bun run test`: 142/142 in 11 files (73 existing + 69 new). Trial merge with `main` at ac73cb4 in a throwaway worktree: 164/164 in 13 files, `tsc` and `bun run build` OK, one conflict (this file).
  - Bundle (client, `bun run build`): main chunk 651.89 kB (204.71 kB gzip; 604 kB before the engine and the templates); `knowledge` chunk 343.27 kB (23.11 kB gzip) and `kb.min` chunk 57.31 kB (7.28 kB gzip), both lazy, neither inside the main chunk.
  - Engine time: first cold evaluation of booklet B2 = 16.84 ms in the console demo (`bun run eval/demo-b2.ts`, 1 run, laptop); a test asserts < 50 ms.
  - Booklet B2, dT: 5-step trace 07.09.2004 → age 45 → 20 years → 07.09.2024 → due; identical dates in DE and FR.
  - Browser check on the trial merge (dev server): tetanus question in NE → 2 questions, both for the requested card; answer "no booklet" → "doctor needed" with D01 and D03 passages; switch to French → same card; 0 console error.
- **Watch out**:
  - Choices made without validation (night): "Follow-up doses only" rows → doctor (mentor question 5); unknown vaccination status → medical order for every vaccine (D03 p3); OKP rules evaluated at 01.01.2027 (mentor question 1); start of the flu window "mid-October" encoded as 15.10 (mentor question 8).
  - Before the knowledge chunk has arrived, `evaluateConsultation` throws "still loading" and the badge shows the mock version; the chunk starts loading at the first facade call.
  - The fixture rows are "validated" by the validator, not approved by a human: every engine card carries the "rule not yet reviewed" badge.
  - The question parser and the booklet reader are still the mock ones. Canton names in `src/i18n/cantons.ts` do not come from the pack.
- **Analogy**: two counters are already staffed by the real clerk; the six others still show a sample form, and a sign says so.
- **Code**: `src/engine/`, `src/lib/engine.ts` (`createRealBackend`, `createHybridBackend`, `loadKnowledge`), `src/i18n/answers.ts`, `src/i18n/cantons.ts`, `eval/kb_min.py`, `eval/demo-b2.ts` · **Partner quote**: —

### D19 — Rules are tri-state functions: -1 undefined, 0 false, 1 true (Sat 10:40, tech lead, T04)
- **Numbering**: next free number on `main` when written; renumber at merge time if another entry took D19.
- **Question**: how does a rule say "I cannot decide, a fact is missing" without the engine turning it into "no"?
- **Alternatives**: booleans (a missing fact silently becomes false: rejected); `true | false | "unknown"` (what the night engine used: works, but the UI and the pipeline had no shared, numeric type); `Tri = -1 | 0 | 1` in `src/lib/contracts.ts` with explicit AND/OR (chosen, decision of Sat 09:20).
- **Decision**: every evaluator returns `applies: Tri`. AND: any 0 gives 0, else any -1 gives -1, else 1. OR: any 1 gives 1, else any -1 gives -1, else 0. Every calculation step carries `result: Tri`, rendered "ja / nein / unbekannt" and "oui / non / inconnu" by the template `calc.tri`. Rule rows keep their parameters and citations unchanged: `knowledge.json` and its zod gate do not change.
- **Measured**: `bun run test` 184/184 (174 before + 10 new: 6 for the tri-state logic, 4 for step results). `tsc --noEmit` clean.
- **Watch out**: the "Show calculation" panel (`src/components/verdict/VerdictCard.tsx`, front lane) does not display `result` yet. `result` is optional in the contract so the mocks still type-check; the engine always sets it.
- **Code**: `src/lib/contracts.ts` (`Tri`, `triOf`, `CalculationStep.result`), `src/engine/conditions.ts` (`triAnd`, `triOr`), `src/engine/rules/*.ts`, `src/i18n/answers.ts` (`calc.tri`)

### D20 — Booklet reader transcribes name and address for prefill; per-field warnings (Sat 11:46, WilenYaici, #51)
- **Question**: should the vision model transcribe the patient's name and address, and how does the review screen say which field is uncertain?
- **Alternatives**: (1) never transcribe name or address (D3, ARCHITECTURE §10 before this entry): less data in the vision call, but the pharmacist retypes them; (2) transcribe them as written to prefill the review screen, held in memory only (chosen, Part B decision of Sat 05.12). Warnings: one confidence object + free `unclearNotes` (before) vs a typed warning per field (chosen).
- **Decision**:
  - `BookletReading.header` gains `nameRaw` and `addressRaw` (as written, `[?]` for unreadable characters). Memory only: never stored, never logged, never sent anywhere except the one vision call; the engine never reads them. Booklets are fictional.
  - `BookletLine.fieldWarnings` (server, transcription only: `unreadable_chars`, `low_confidence`, `multiple_readings`, derived by the server code from the field text, `confidence` and `dateReadingsRaw`, never written by the model, so they cannot contradict those fields) and `InterpretedBookletEntry.warnings` (browser: the line's warnings + `unknown_section`, `misplaced_section`, `copied_or_no_stamp`, `century_conflict`, `unknown_brand`). Split because the server never sees the brand table or the birth date. `BookletReading.headerWarnings` covers the header (a doubtful birth date or postcode sets age and canton of every card). `needsPharmacistConfirmation` stays the single gate.
  - The review screen's "confirm high confidence" button no longer confirms a row that needs the pharmacist (found in review of PR #61; regression test added).
  - Name and address travel inside `BookletReview` (memory) but the engine never reads them: `inputFromBooklet` uses only the interpreted birth date and the inferred canton.
  - `bbox` stays optional (`null` → the UI shows the full page).
  - Copied, patient-reported or unstamped entries ("(recopié)", "lt. Pat.", no stamp or signature) will count as documented doses with the warning `copied_or_no_stamp` (#7 amendment (c), applied in T07; mentor question 9 still open). Until T07 the mock B2-01 keeps `documented: false`.
- **Why (with the number)**: TO MEASURE (prefill time saved per booklet). `bunx tsc --noEmit` clean, `bun run test` 185/185 (184 + the bulk-confirm regression test, which fails without the fix). The demo mocks carry the warnings of their flagged lines (B1-08, B1-12, B2-01, B2-06).
- **Watch out**: guardrail 6 (slide 11): the photo already goes to a cloud vision model (mentor question 3, still open); transcribing the name adds identifying text to the model's answer. Mitigation: memory only, no logs, no cache, fictional booklets only. If the mentors answer "no", revert to option 1 (set both fields to null in the prompt and the schema).
- **Code**: `src/lib/contracts.ts` (`BookletFieldWarning`, `BookletReading.header`, `BookletLine.fieldWarnings`, `InterpretedBookletEntry.warnings`), `src/mocks/booklets.ts` (name/address null; warnings on the flagged lines B1-08, B1-12, B2-01, B2-06), `src/components/booklet/review.ts` (bulk confirm) · **Partner quote**: —

### D21 — Eval runner: gold cases scored through the real engine, safety errors fail the run (Sat 11:30, tech lead, T26)
- **Numbering**: written as D20 on the eval branch; renumbered D21 at the merge into main (main already holds D20, the booklet reader).
- **Question**: how do we measure accuracy and safety on the 12 acceptance tests, and stop a change that makes the tool unsafe?
- **Alternatives**: vitest assertions per case (a wrong rule fails the whole suite, no accuracy number); score the hybrid backend the app shows (would score the mock cards); run every gold case through `createRealBackend` on the merged knowledge base, score each expected field, and fail only on safety errors (chosen).
- **Decision**:
  - `bun run eval` reads `eval/cases/*.json` (T25), evaluates each case once with the real engine for all eight vaccines (a vaccine without rows answers "information missing", never a mock card), and the refusal cases through the question parser.
  - Safety error = the gold says doctor, medical order, unknown or "information missing" and the engine lets the pharmacy act alone or gives a firm status; or the gold says due, booster due or catch-up needed and the engine gives a firm not-due answer (up to date, not indicated, not yet due: a missed vaccination, review B2); or a question that must be refused is answered; or a restrictive card is missing. Exit 1 on any safety error. A wrong non-safety field lowers accuracy only.
  - DE/FR parity: every `TemplateRef` of every result is rendered in DE and FR, and the two must carry the same digits (dates, ages, intervals).
  - Output: `eval/out/report.md|json` (gitignored, laptop latency) and `eval/out/test-score.json` (committed), read by the next `kb:build` as `testScore`.
- **Measured** (`bun run eval`, N = 16 cases, 38 expected fields, today 05.12.2026, knowledge 2026-12-05.1 with 37 rules):
  - Cases passed 10/16; fields correct 29/38; **safety errors 0**; DE/FR identical 16/16 cases (645 sentences).
  - The zero shows that the engine gives no firm answer where it has no rule (the missing TBE, RSV, COVID-19 and meningococcal rows answer "information missing"). It does not show that the firm answers are right.
  - Per vaccine: influenza 4/4, zoster 10/10, dT 9/9, pneumococcal 2/2; TBE 0/3, RSV 0/3, COVID-19 0/1, meningococcal 1/2 (no rule rows yet: T16-T19). All 9 wrong fields are "information missing" or "unknown" where the gold has a firm answer: the safe direction.
  - Engine latency over 100 runs: p50 1.19 ms, p95 10.08 ms (laptop, cold first run included).
- **Watch out**: the gold encodes CASE.md's expectations, including the TO VERIFY items in their stricter reading; the mentors may change them. Parity checks digits, not wording.
- **Code**: `eval/runner.ts`, `eval/run.ts`, `eval/run.test.ts`, `pipeline/navkb/candidate.py` (`load_test_score`)

### D22 — Nebius wrapper: plain fetch, one extra attempt, JSON object mode (Sat 12:12, WilenYaici, T05 #5)
- **Numbering**: #5 asks for D19; D19 and D20 were taken, written as D21; renumbered D22 at the merge into main (main's D21 is the eval runner).
- **Question**: how does the server call Nebius so that a slow, down or confused model never turns into a guessed value?
- **Alternatives**: OpenAI SDK (new dependency for one POST) vs plain `fetch` (chosen: Worker-safe, nothing to install). Separate budgets for retry and repair (up to 3 calls, 60 s) vs one extra attempt in total (chosen: matches `LlmCallMeta.retries: 0 | 1`, at most 2 calls, 40 s). `response_format` `json_schema` vs `json_object`: the Nebius API reference lists `json_schema` but the same field says "Only {'type': 'json_object'} or {'type': 'text' } is supported", so `json_object` is the default and `json_schema` is sent only when a caller passes a schema; zod is the gate either way.
- **Decision**: `src/server/llm.ts` `callNebiusJson`: `POST https://api.tokenfactory.nebius.com/v1/chat/completions`, `temperature: 0`, `AbortSignal.timeout(20000)` per attempt. Timeout, network error, HTTP 5xx or 429 → one retry; invalid JSON or zod failure → one repair re-ask; then `fallbackUsed: true` with `error` timeout / http_error / invalid_json. Other 4xx (400, 401, 402 out of credit, 404 unknown model, 413, 422) → no retry. Missing key or model → no call. No `console.*` in the file. `/api/ping` returns booleans and the model id, never a key.
- **Why (with the number)**: 7 unit tests with a stubbed `fetch` (timeout twice, repair, two invalid answers, fenced JSON, 5xx then OK, 400 no retry, missing key, no log); `bun run test` 198/198; `curl /api/ping` without `.env` → `{"ok":true,"hasNebiusKey":false,"hasElevenLabsKey":false,"model":null}`, 0 key pattern in the body. Live latency: TO MEASURE.
- **Model**: TO DECIDE at key setup with `GET /v1/models` (never DeepSeek-R1). Serverless vision models listed in the public catalog on 05.12.2026 include `nvidia/Nemotron-3.5-Super-VL`, `Qwen/Qwen3.8-27B`, `zai-org/GLM-5.4` and `thinkingmachines/Inkling-2-Small` (the last two tagged JSON mode); most are tagged "reasoning", which may push latency toward the 20 s timeout: measure in T27 (D6).
- **Watch out**: `strict` json_schema enforcement and base64 data-URL images are not verified live yet (needs the key). On a Cloudflare Worker deploy, `process.env` needs the deploy target's env binding (T02).
- **Code**: `src/server/llm.ts`, `src/server/llm.test.ts`, `src/routes/api/ping.ts` · **Partner quote**: —
### D23 — Data pack update of 05.12 taken into the pipeline (Sat 14:31, WilenYaici, #63)
- **Numbering**: written as D22; renumbered D23 at the merge into main.
- **Question**: GSK updated the pack (Drive, 05.12 13:44): 7 booklets (B7-B11 fictional, R1 and R2 real anonymised cards), the plan in French (D06) and Italian (D07), a new README and a new `04_Sources_metadata.xlsx`. The new metadata stopped pipeline 1: how do we take it in without changing any rule?
- **Alternatives**: keep the old metadata file (the pack in the repo would no longer match GSK's); take the new pack and fix the three parsing gaps (chosen).
- **Decision**:
  - `excel.py`: booklet rows matched by `[BR]n.n` (B10.x, B11.x, R1.x and R2.x were read as sources); month names in German, French and Italian for the "Date / version" column ("Février 2026", "Febbraio 2026").
  - `DocId` gains `D06` and `D07` (contracts.ts, schema.ts, constants.py, kept in sync by `test_models.py`). They are sources only: no rule cites them yet.
  - The pack files are committed in the private repo only, like the rest of the pack.
- **Measured**: with the new metadata and the old code, 10 pytest failed and 60 errors; with the old metadata, 129 passed. After the fix: 130 pytest passed (129 + 1 month-name test), `kb:validate` OK (32 sources, 234 citations), `kb:check` OK, `bun run test` 191/191, `tsc` clean, build OK. `knowledge.json` diff against `main`: `sources` 30 → 32 and `sourcesSha256` only; rules, permissions and conflicts unchanged.
- **Watch out**: the README now says R1 and R2 contain childhood vaccinations that must be read but not counted for adult recommendations (T07). French answers can now cite D06, the official French text (D4 "Watch out"), once a rule row carries it (Rayane's lane).
- **Code**: `pipeline/navkb/excel.py`, `pipeline/navkb/constants.py`, `src/lib/contracts.ts`, `src/knowledge/schema.ts`, `src/knowledge/knowledge.json`

### D24 — Front V3: one page, the form first, then the answer (Sat 15:50, tech lead)
- **Numbering**: written as D22 on the front branch; renumbered D24 at the merge of main (main already holds D22, the Nebius wrapper, and D23, the data pack update).
- **Question**: how does the pharmacist get the answer in under 30 s without learning five screens?
- **Alternatives**: keep the five separate screens (home, consultation, result, booklet, explain); a chat as the entry point (rejected by the team: the pharmacist fills a form, no chatbot); one page `/` with two states (chosen): two buttons side by side, "Scan the booklet" and "Fill in the form" (the form is shown only after the second one); then the answer, with a box that recaps the patient above a contents list on the left. A round icon opens a chat panel for further questions.
- **Decision**:
  - Reference = the validated prototype: 8 captures at 1280 px and their sources in `docs/design/v3/`; each screen was compared with its capture in the browser.
  - `src/components/flow/NewPatientPage.tsx` is the only file of the flow that evaluates through the facade (`src/lib/engine.ts`); the 13 other components receive contract types as props. No contract, engine, rule or server file changed.
  - Fonts: no font file. Text in the system font, headings in serif, through two CSS tokens. This replaces the IBM Plex files of D10 (12 files removed from `public/fonts/`).
  - No product or team brand: check mark + "Impf-Navigator / Navigateur vaccinal" in the shell and the favicon.
  - Name, first name and birth date are optional and stay in memory; the name never enters the engine input. The UI never computes an age.
  - Questions keep their order of first appearance while the pharmacist answers (the engine sends them in batches of at most 3).
  - The patient sheet lists the vaccines asked about, plus those with a dose due or planned.
  - The old routes `/consultation`, `/result`, `/booklet` stay in the repository with their tests; no link leads to them. Removal = a later pull request.
- **Measured**: `bun run test` 283/283 in 25 files (23 new flow tests, all through the real facade: every text on screen is compared with the facade output for the input the screen produced); `bunx tsc --noEmit` clean; `bun run build` OK, main chunk 387,884 bytes (113,141 gzip). Three mutation checks (calculation steps reversed, source version hidden, name leaking into the input) each make a test fail. Browser check at 1280 px: form, answer, booklet, conflict, chat, sheet; 0 console error after the hydration fix.
- **Watch out**:
  - The questions are chosen by the engine (`src/engine/followups.ts`: a question is asked when "yes" and "no" give a different card), not by the UI. `PatientInput` has no sex and the pregnancy rules carry no age limit, so pregnancy is asked for any age (seen with 88 and 5 years): to fix in the engine lane, with a sourced limit.
  - The chat is an icon and an animated panel only: it sends nothing and answers nothing. What it may answer is a team decision (a model writing an answer breaks the rule "the LLM never explains").
  - Booklet reading is still the facade's simulated reader (2 demo booklets, no name returned): the recap shows "not read" for the name until the real reader is merged.
  - The light grey of secondary text on the page background is under the 4.5:1 contrast ratio (TO MEASURE and fix before the pitch).
  - Small differences from the captures: the patient box, a recap of the questions (answer given or "not answered") and the contents are on the left as soon as the form is open or a booklet is read (not only on the answer); a discreet row of example booklets under the two buttons, named by number and canton; a "correct" link on every booklet row, short vaccine names on the pills, conflicts that do not change the answer folded behind a link.
- **Analogy**: one counter form, then one answer sheet; the patient's card stays pinned on the left.
- **Code**: `src/components/flow/`, `src/routes/index.tsx`, `src/components/app/AppHeader.tsx`, `src/styles.css`, `src/test/flow.test.tsx`, `docs/design/v3/` · **Partner quote**: —

### D25 — Patient sheet as a PDF with our theme, QR code to an anonymous sheet (Sat 15:50, tech lead)
- **Numbering**: written as D23 on the front branch; renumbered D25 at the merge of main.
- **Question**: how does the patient leave with the explanation, in our visual identity, without any consultation data in a link?
- **Alternatives**: browser print only (the result depends on the browser, no file to open on a phone); a PDF made on the server (the Cloudflare Worker runtime has no headless browser, and the consultation would leave the device); `@react-pdf/renderer` 4.9.2 in the browser, loaded on demand (chosen).
- **Decision**:
  - One model (`sheetModel.ts`) built only from facade output: `getPatientExplainers()` for the four blocks, `verdict.reasons` and `verdict.nextDoseDate` for the "for you" line. No sentence is written in a component.
  - The same model is rendered as the screen sheet, as the PDF (page colour, check mark, serif headings, same order) and as the public page.
  - The QR code encodes `/sheet/<vaccine ids>?lang=<de|fr>` and nothing else. The public page builds the model with no result: no "for you" line, no date.
  - PDF fonts are the built-in Times and Helvetica, the closest to the screen fonts without embedding a font file.
- **Measured**: lazy chunk `SheetPdf` 1,257,826 bytes (460,774 gzip), requested only on `/explain` and `/sheet/*`; PDF for 2 vaccines 4,980 bytes with the "for you" lines, 3,558 bytes for the anonymous sheet (browser, `fetch` of the blob, header `%PDF-`). 13 sheet tests: every text equals the facade text in DE and FR, the anonymous model has no date and no reason, every character of the DE and FR texts exists in the PDF fonts, the QR address holds only vaccine ids and the language.
- **Watch out**:
  - The QR code uses the address the app is opened with: on `localhost` a phone cannot reach it. For the demo, open the app through the laptop's network address, or deploy (T02).
  - The explainer texts are still the facade's draft placeholders, for 3 vaccines; the sheet shows them as drafts.
  - "Read aloud" still hands the reviewed text to a toast: the ElevenLabs call is not wired (`src/server/voice-token.ts`).
- **Analogy**: the pharmacist prints the leaflet from the same master copy the screen shows; the QR code is the blank leaflet, without the patient's line.
- **Code**: `src/components/patient/sheetModel.ts`, `SheetPdf.tsx`, `useSheetPdf.ts`, `SheetView.tsx`, `PublicSheet.tsx`, `PatientWorkspace.tsx`, `src/routes/sheet.$vaccineIds.tsx`, `src/test/patient.test.tsx` · **Partner quote**: —

### D26 — Demo runs locally from the production build under wrangler, not `vite preview` (Sat 13:30, tech lead, T02)
- **Numbering**: written as D23 on the T02 branch; renumbered D26 at the merge into main (main holds D23 to D25).
- **Question**: Lovable is dropped (Sat 09:19); how does the demo laptop serve the app the way it will run, without touching `vite.config.ts`?
- **Alternatives**: `bun run dev` (dev server, not the build the jury would get); `bun run preview` (**broken**: `vite preview` looks for `dist/server/server.js`, the build writes `.output/` for the nitro preset `cloudflare-module` → HTTP 500 on every route); `wrangler dev` on `.output/`, the command nitro itself writes in `.output/nitro.json` (chosen).
- **Decision**: `bun run demo:local` = `bun run build` + `npx wrangler@4 dev --ip 127.0.0.1 --port 8787` in `.output/` (IPv4 bind: the sandbox has no IPv6). No change to `vite.config.ts` or the preset. Secrets: names in `.env.example`, values in each laptop's `.env` (never committed); no server function reads them yet.
- **Measured** (sandbox, Chromium 1024×768, production build):
  - Routes `/`, `/consultation`, `/booklet`, `/explain`, `/how-it-works` → 200; `/info/zoster` → 307 (language redirect); `/api/ping` → 404 (no API route exists yet).
  - Booklet B2 flow: confirm 2 flagged entries → 8 cards; dT due since 07.09.2024 with the 5-step trace, COVID-19 due since 03.05.2026, zoster dose 2 from 15.12.2026, pneumococcal "doctor needed" in NE with both sources. DE → FR: 45 dates, identical and in the same order. Canton → VD: dT and zoster flip to "doctor needed" (follow-up doses only) with the "changed" badge. `/explain` FR renders the T20 texts with the draft badge. "Fièvre jaune ?" → refusal with healthytravel.ch. 0 request to another origin.
  - Found and fixed: TBE card "start the series" although the TBE page was not photographed (#56, PR #57).
  - Found, front lane: `/consultation` shows "MOCK · 0.1.0-mock" for as long as the page stays open and logs React error #418 (hydration mismatch) on every load, on a normal and on a Slow 3G network: the route reads `getKnowledgeBase()` once, before the lazy knowledge chunk arrives. Clicks made before hydration are lost (booklet demo button, about 1 s after load).
- **Watch out**: wrangler is fetched by `npx` on first run: run `bun run demo:local` once on the demo laptop with network before the pitch.

### D27 — A product the code cannot name blocks until the pharmacist confirms it; the scan waits 30 s (Sat 17:56, WilenYaici, #7)
- **Question**: a line whose product is only a brand ("Spikevax LP.8.1" written in the flu section of B2) is not recognised while `kb.brandMappings` is empty (#52): the printed section decided, silently (the COVID dose counted as a flu dose, no warning, no confirmation). And the scan screen gave up at 20 s, the server's own double-read deadline.
- **Alternatives**: (1) warning `unknown_brand`, non-blocking, as in #7 amendment (d): the screen renders no line warning yet, so it would stay silent; (2) a brand list written in the code (unsourced, and #52 asks for Swissmedicinfo quotes); (3) warning `unknown_brand` that sets `needsPharmacistConfirmation` (chosen) until #52 fills `brandMappings`.
- **Decision**: in `src/engine/booklet-interpret.ts`, a line with product text and no recognised disease word or descriptor gets `unknown_brand` on the product, **no vaccine and no antigens** (not the section's guess: "Confirm" alone records no dose), and must be confirmed or corrected. Timing: one 20 s deadline per photo on the server, with one model or two (before, one model could take 2 × 20 s with its retry); the screen waits `bookletReadBudgetMs(n)` = 25 s per batch of 4 photos + 5 s, computed in `src/lib/booklet-client.ts` (30 s for 1 to 4 photos), in `NewPatientPage.tsx` and `BookletWorkspace.tsx`; the "max. 20 s" label is removed. This replaces #7 amendment (d) ("unknown brand never blocks") until #52.
- **Measured**: B2 through client + server + interpretation (Kimi-K3 alone, 7.5 s, before the code review): Spikevax line pending with `unknown_brand`; the 6 other lines unchanged (2 Vaxigrip "Grippe", Td-pur, Shingrix "Zona" recognised by their generic words). `bun run test` 344/344, eval 16/16 cases, 0 safety errors.
- **Watch out**: every brand-only line now needs a click (e.g. "Encepur", "Boostrix") until #52; the number of extra confirmations per booklet is TO MEASURE.
- **Code**: `src/engine/booklet-interpret.ts`, `src/components/flow/NewPatientPage.tsx`, `src/components/booklet/BookletWorkspace.tsx`

### D28 — Brand → antigens from Swissmedic's list of authorised vaccines, by ATC code (Sat 18:24, WilenYaici, #52)
- **Question**: how does the booklet reader know that "Spikevax" or "Encepur" is a COVID-19 or TBE dose, with a source, now that a brand-only product needs a correction (D27)?
- **Alternatives**: one Swissmedicinfo notice per brand, saved by hand (what #52 asked; ~35 pages, slow, the site is hard to fetch); a brand list written in the code (unsourced, rejected); Swissmedic's public list of authorised vaccines and blood products (one xlsx: product name, holder, ATC code) (chosen).
- **Decision**: source `S01` = `pipeline/sources/swissmedic_IBP_HAM_30112026.xlsx` ("Stand / État au: 30.11.2026", downloaded by hand on 05.12, sha256 in the source row, origin `downloaded`). `pipeline/navkb/brands.py` matches each booklet brand to its rows (longest name prefix wins: "Boostrix Polio" is not "Boostrix"; "Infanrix DTPa-IPV+Hib" is not "Infanrix DTPa-IPV"), cites the name cell and the ATC cell (the validator checks each quote equals its cell), and maps the ATC code to antigens with a table of the J07 codes present (codes outside the eight vaccines map to their antigen or to `other`). `src/engine/booklet-interpret.ts` looks up `kb.brandMappings` first (whole words, accents and ® ignored), then the generic words. A brand-sourced product in another vaccine's section keeps `misplaced_section` and needs confirmation.
- **After the code review** (same PR): one row per Swissmedic J07 product as well (`sm_*`, name without strength or dosage form), so a booklet we have never seen is read too ("Judges may use data we have never seen"); the longest spelling wins ("Prevenar 20" beats "Prevenar"; "Infanrix DTPa-IPV+Hib" is not "Infanrix DTPa-IPV": "+" is kept as a word). Pneumococcal class (`PCV13`, `PCV20`, `PPV23`, the codes of the product-transition rule) only when the official name states the valence; a family with two valences ("Prevenar") stays unknown. In the browser: a product of another vaccine or outside the eight in a vaccine's section gets `misplaced_section`; a brand and a generic word naming two vaccines give no vaccine and a product warning; class codes are read from the table, never written in the engine. Validator: a sourced brand needs antigens equal to those of each ATC code it cites; a malformed column is an issue, not a crash. The workbook is read once and closed (locked on Windows otherwise).
- **Measured**: 101 rows: 32 booklet families (25 `sourced`, 7 `TO_BE_SOURCED`: Dite Polio, Td-pur, Teper Polio, Fluad, Mencevax, Menjugate, Nimenrix → still `unknown_brand`) + 69 Swissmedic products (68 `sourced`, 1 `do_not_resolve`: Abrysvo, ATC J07BX without a 5th level). 210 brand citations, validator 0 issue (588 citations in all). Real B2 photos, double read, 9.5 s and 7.9 s after the review: "Spikevax LP.8.1" in the flu section → COVID-19 + `misplaced_section`; COVID card due, next 03.05.2026 (03.11.2025 + 6 months); other cards unchanged. `bun run test` 352/352, pytest 168/168, eval 16/16, 0 safety errors.
- **Watch out**: the ATC → antigen table follows the WHO ATC names, which are not saved offline nor quoted (shortcut noted in `brands.py`); J07AJ52 is read as dTpa (pertussis with toxoids). Brands absent from the current list are mostly older products: a Swissmedicinfo or archive source would be needed for them. Brands still never appear on result cards.
- **Code**: `pipeline/navkb/brands.py`, `pipeline/tests/test_brands.py`, `pipeline/navkb/validate.py`, `pipeline/navkb/candidate.py`, `src/engine/booklet-interpret.ts`, `src/lib/booklet-client.ts`, `src/lib/engine.ts`

### D29 — Booklet interpretation finished: century from the label, copied entries count, childhood doses do not, no demo booklet (Sat 20:30, WilenYaici, #7)
- **Question**: the four open points of #7 (amendments a, b, c and the pack README on childhood vaccinations).
- **Decision**:
  - (b) Century of a 2-digit year: the label's expiry year (4 digits) decides, the dose being given on or before it; if that year is before the birth year there is no date and the warning `century_conflict`. Without an expiry year, the window 1950..today; the birth year only breaks a tie and never removes the only candidate (a misread birth date cannot make a dose vanish).
  - (c) "(recopié)", "lt. Pat.", no stamp: counted as documented doses, with the warning `copied_or_no_stamp` (the line still needs the pharmacist's confirmation). Mentor question 9 is still open.
  - Childhood doses (pack README: real cards hold childhood vaccinations to "read but not count for adult recommendations"): a dose whose every possible day falls before the birthday of the Art. 12a age is listed but not counted. The age is read from the knowledge base (row N-min-age of the cantonal table), not written in the code. Exception chosen by the team: any dose carrying tetanus or diphtheria (the dT card counts by antigen), whose next date follows from a dose given at 11-15 years (D01 p14, CASE test 6). The card says "n childhood entries not counted".
  - (a) The app offers no demo booklet: only a photo is read. Tests scan a file and receive the fictional fixture of `src/mocks/booklets.ts`.
  - Postcode to canton: not done. The pack has no postcode table; downloading swisstopo's official directory was declined (Sat 20:30): the pharmacist picks the canton.
- **Alternatives**: childhood = before 16 for every vaccine (breaks CASE test 6) or no rule (counts infant pneumococcal doses for an adult); the team chose "before 16, except dT".
- **Measured**: `bun run test` 372/372, eval 16/16 cases, 38/38 fields, 0 safety errors, DE/FR 16/16.
- **Watch out**: the mock backend (used while the knowledge base loads) still holds the demo transcriptions and ships in the client bundle; amendment (a) asks to move them to `eval/gold`. A childhood line outside the eight vaccines (MMR) still needs a confirmation click.
- **Code**: `src/engine/booklet-interpret.ts`, `src/engine/dates.ts` (`centuryOf`), `src/engine/booklet.ts` (`adultAgeOf`, `inputFromBooklet`), `src/lib/engine.ts`, `src/components/flow/ScanZone.tsx`, `NewPatientPage.tsx`, `src/i18n/answers.ts`

### D30 — Question parser: local words first, Nebius fills only the empty fields (Sat 20:30, WilenYaici, #9)
- **Question**: how does the question bar read a free question without letting a model decide or write?
- **Alternatives**: model first (latency and cost on every question; T05 timeout 20 s); local only (misses phrasing outside the word lists); local first, server only when the local parse is unsure (`confidence: "low"`) (chosen).
- **Decision**: `src/engine/parse-local.ts` (words only, no number) answers first; the old mock parser now calls it. When unsure, the browser posts to `/api/parse`; the model returns fixed fields only (vaccine ids, canton code, age, two situations, "asks for a brand", question types), checked by zod. Local fields win, the model fills the empty ones. Refusal messages stay templates. A down or invalid model leaves the local result. From the model, a situation is taken only when it says "yes": its "false" could be a default, and a guessed "no" would silence a safety question. The browser waits 45 s (the server's two 20 s attempts, D22).
- **Measured**: 6 parser tests (GSK Q1 in DE and FR give the same fields, "rappel tétanos, 67 ans, Neuchâtel", brand refusal, yellow fever), 4 fallback tests, 3 server tests. Live: `/api/parse` with Kimi-K3, one question, 2.1 s; "septuagénaire" gave no age (not guessed).
- **Watch out**: the question text goes to Nebius when the local parser recognises nothing (it may hold an age, a place or a health fact): CLAUDE.md and ARCHITECTURE §10 now say so. The V3 page uses the parser only for its example; the chat panel still sends nothing.
- **Code**: `src/engine/parse-local.ts`, `src/lib/question-client.ts`, `src/server/parse-question.ts`, `src/routes/api/parse.ts`

### D31 — The booklet flow never computes from a reading that is not there (Sat 21:30, WilenYaici, audit fixes)
- **Question**: the demo-path audit found five ways a booklet answer could be firm on missing data or ignore the pharmacist: a photo not read gave an empty booklet (zoster "due" for B2 when Nebius is down), a doubtful birth date was never shown, a booklet table not photographed counted as "no dose", the answers to the age and canton questions were overwritten in the booklet flow, and "pregnant?" came first for a 67-year-old.
- **Alternatives**: keep the pages that were read and flag the failed one (needs a contract change and a way to add lines by hand) vs fail the whole scan when one photo is not read (chosen: the pharmacist scans again). Pregnancy: an age limit (no source in the pack, the engine holds no medical number) or a sex field (not in `PatientInput`) vs keep the question in its batch but show it last (chosen).
- **Decision**:
  - One photo with status `error` or `timeout`, or no vaccination table on any photo, makes the booklet `error`; the screen says the reading failed and shows no review. A `partial` reading (rows the model could not read) shows a notice.
  - Other image formats the browser can open (WebP, GIF, BMP, AVIF; HEIC only where the browser decodes it) are re-encoded as JPEG in the browser at their own size; JPEG and PNG go unchanged (the format of D6). PDF is not read.
  - A birth date with header warnings waits for the pharmacist like a line ("Confirm" or retype); "Confirm all" includes it.
  - A booklet (a dT, TBE, flu or MMR table seen) whose dT, TBE, flu or "other vaccinations" table no photo shows has those tables in `sectionsNotPhotographed`; "other" stands for COVID-19, zoster, pneumococcal, meningococcal and RSV. Cards (basic/other grids) are unchanged.
  - An answer to the canton question sets the pharmacy canton of the app; without a birth date from the booklet, the age answered is used.
- **Measured**: `bun run test` 383/383 (9 new tests; the 2 new flow tests fail without the fix), `tsc` clean, `bun run eval` 16/16 cases, 38/38 fields, 0 safety errors. Browser (dev server, Kimi-K3): a WebP made in the page is sent as JPEG; a broken file and an image with no vaccination table both end in "reading failed" (1.5 s and 2.0 s), no review shown. B2 photographed without its TBE page: TBE "information missing" (unit test; the real B2 photos were not re-read live).
- **Watch out**: a failed photo costs a full rescan. Pregnancy is still asked at 67 (last of its batch): a sourced age limit is still to find. The pharmacist cannot add a line the model missed.
- **Code**: `src/lib/booklet-client.ts`, `src/engine/booklet-interpret.ts`, `src/engine/booklet.ts`, `src/engine/followups.ts`, `src/components/booklet/review.ts`, `src/components/flow/NewPatientPage.tsx`, `BookletForm.tsx`, `src/i18n/ui.ts`

### D32 — Sex entered in the form: a man is no longer asked about pregnancy (Sat 22:30, tech lead)
- **Numbering**: written while pull request #76 carried a D31; that entry is D34 on main.
- **Question**: the engine asks "is the person pregnant?" whenever the answer changes a card, also for a man of 78: `PatientInput` has no sex and the sources give no age limit for pregnancy. How do we stop the question without inventing a rule?
- **Alternatives**: a `sex` field in the contract and in the engine (a contract change across the lanes, the night before submission); an age limit for the question (no source gives one: an invented number); the sex as an optional entry of the form that answers the two pregnancy facts for a man (chosen).
- **Decision**: two optional buttons "female / male" in the patient block of the form and of the booklet review, kept in memory with the identity, never in the engine input, a URL or storage. "Male" writes `pregnant: "no"` and `postpartum_lt_4_weeks: "no"` where the pharmacist gave no answer (an answer already given is kept); the engine then has no reason to ask. "Female" or nothing entered changes nothing.
- **Measured**: `bun run test` 374/374 (372 on main + 2 screen tests through the real facade), `bunx tsc --noEmit` clean, `bun run build` OK. Browser, dev server, form in French, 67 years, NE, flu: 3 questions without the sex, 2 with "male" (the pregnancy question is gone); answer shown; switch to German: patient box reads "Geschlecht: Mann", "2 von 2 beantwortet"; 0 console error.
- **Watch out**: a woman of 88 is still asked (no sourced age limit). The booklet review has the same two buttons but was not checked in the browser (it needs a photo and a model key); its input goes through the same line of code. The buttons are optional: a pharmacist who skips them gets the questions as before.
- **Code**: `src/components/flow/sex.ts`, `SexChoice.tsx`, `NewPatientPage.tsx`, `PatientForm.tsx`, `BookletForm.tsx`, `ProfileBox.tsx`, `src/components/app/AppState.tsx`, `src/i18n/ui.ts`, `src/test/flow.test.tsx` · **Partner quote**: —

### D33 — Cited passages shown in the language of the screen (Sat 22:55, tech lead)
- **Numbering**: main holds D31; the open pull requests 76 and 78 carry a D31 and a D32. Written as D33; renumber at merge time if needed.
- **Question**: the pharmacist reads the answer in French and the proof in German (official PDFs) or in English (cantonal table). How does the proof follow the language of the screen without touching a rule or a verdict?
- **Alternatives**: a French quote inside every citation (the engine relies on the order of citations and builds some itself; 588 citations and the rule rows to touch) vs a lookup table next to the citations, read only at display time (chosen). For a document with no official text in the language: show the stored passage in its own language (what the screen did) vs translate the stored official passage ourselves (chosen, team decision); no label on screen, the stored passage stays one click away.
- **Decision**:
  - `knowledge.json` gains `quoteVariants`: one row per stored passage and language. `official: true` = copied from an official document in that language, with its own citation (title, version, date and link read from the source metadata), checked verbatim on its page by the validator like any rule citation. `official: false` = our translation of the stored passage, written offline, no citation: the screen keeps the document, version and date of the stored passage.
  - The engine is not touched: it returns the stored citation. The screen asks the facade `passageFor(citation, lang)` just before display; a link "Originaltext / Texte d'origine (DE|EN)" opens the stored passage, checked verbatim. The bare value of a conflict side (a cell of the cantonal table) goes through `tableTextFor`.
  - German stays the reference (pack README §3). The cantonal table is not an official text (its README: "Prepared by START Global for the hackathon") and exists only in English: its cited cells are translated by us into German and French.
  - Official French texts: D01 → D06 (in the pack). D02 → F02 and D03 → F03: two official PDFs downloaded by hand from bag.admin.ch on 05.12 into `pipeline/sources/` (declared in `downloaded.json`; the validator checks that title and version are printed on page 1).
  - Validator: a variant must belong to a cited passage, one per language, in another language than the stored one; our translations must carry exactly the numbers of the stored passage; a number difference in an official passage is listed in the report, not hidden.
- **Measured** (`bun run kb:build`, Sat 22:50):
  - French: D01 80/80, D02 61/61, D03 5/5 passages from the official French text (146, all verbatim on the cited page); D04 3/3 and D05 12/12 translated by us. Cantonal table: 20/28 cited cells in German and in French (the 8 others are a number, a date or a link). 201 rows in all.
  - 3 official French passages do not carry the same digits as the German one: D01 p10 ("32 + 0 / 7" for "32+0"), D01 p15 ("cet âge" for "65 Jahren"), D02 p7 ("quatre" for "4"). Listed in the validation report; shown as printed.
  - `knowledge.json` 882,227 → 1,034,368 bytes; client chunk `knowledge` 704.08 kB (58.09 kB gzip), still lazy. Rules, permissions and conflicts identical to main.
  - `bun run test` 389/390 (the failing test, follow-up order in `src/engine/engine.test.ts`, fails on main too); 11 new pipeline tests (one changed character in an official passage, a wrong page, a changed number in a translation each fail the validator); `bun run eval` 16/16 cases, 38/38 fields, 0 safety errors; `tsc` clean; build OK.
  - Browser (dev server, 67 years, NE, zoster + pneumococcal): French screen shows the D06 p43 passage, "Autorisé", "Ne figure pas sur la liste cantonale" and both sides of the NE conflict in French; German screen shows the D01 passage and the table cells in German; the link opens the stored passage; 0 console error.
- **Watch out**:
  - Our translations (D04, D05, cantonal table: 55 rows) were written by the tech lead with the wording of the official French plan and were not reviewed by a French- or German-speaking pharmacist. They are display only.
  - D05: the French PDF linked on the BAG page is another document; the French wording exists only on a web page the pipeline cannot check, so the 12 passages count as our translation. D04: no French file found.
  - Document titles of the cantonal table and of D06 are shown as written in the metadata sheet (English).
  - English: not done (the screen has German and French only). Product names (S01, 103 cells) are not translated. Passages added by a later rule row appear in their stored language until a row is added to `pipeline/translations/quotes.jsonl` (the report counts them per document).
- **Analogy**: the proof is the same page of the same law, opened in the reader's language; the German page stays under it.
- **Code**: `pipeline/translations/quotes.jsonl`, `pipeline/navkb/variants.py`, `downloads.py`, `validate.py`, `pipeline/sources/downloaded.json`, `src/lib/passages.ts`, `src/lib/engine.ts` (`passageFor`, `tableTextFor`), `src/components/flow/SourceLine.tsx`, `ConflictSides.tsx`, `CalculationSteps.tsx`, `src/components/verdict/CitationChip.tsx` · **Partner quote**: —

### D34 — Missing rule rows: contraindications, general conditions of 20 cantons, zoster and COVID-19 coverage; questions ordered by what they decide (Sat 21:30, tech lead)
- **Numbering**: written as D28 on the branch; renumbered D34 at the merge of main (main already holds D28 to D31 and D33; D32 is the sex field).
- **Question**: the audit of Sat 19:00 found firm answers that were wrong on cases outside the gold set: an anaphylactic reaction never blocked a card; an autoimmune disease in SG, or a pregnancy in BL, gave "pharmacy may vaccinate" (general conditions coded for NE, VD and ZH only); zoster under an immunosuppressive treatment gave "pharmacy may vaccinate" (no coverage row, so the medical-order row never fired); COVID-19 with a chronic lung disease gave "not covered". How do we close them without writing a rule in the code?
- **Alternatives**: conditions in the engine code (rejected: rules are data rows with a quote); a model reading the cantonal cells (rejected: D2); rows in `pipeline/proposals/*.jsonl`, checked verbatim by the validator, read by the evaluators that already exist (chosen). No contract change, no new rule type.
- **Decision** (28 rows, 66 → 94):
  - 2 rows `refer_to_doctor` for every vaccination, layer `safety`: anaphylactic reaction to a previous vaccination or a component (contraindication), severe acute illness (postpone). Quotes: D01 p43 §5c in German and D06 p43 in French (first rows that cite the French plan). No question asks for them: every answer shows one reminder sentence, built from the row's document title and page (`warning.check_contraindications`).
  - 20 rows `pharmacy_permission`, one per canton, quote = the whole cell of sheet Cantons. Three readings, each copied from an existing row: an explicit list is encoded as written (AR, SG, TI, BL; AR pregnancy "unless prescribed" → medical order); "healthy" or "without particular risk" is read as pregnancy + immunodeficiency, as `PP.NE.GENERAL` (AG, SO, BE, FR, GL, GR, LU, SZ, UR, VS, ZG); "assume healthy, non-pregnant persons" (text not checked by the table author) is read as pregnancy, as `PP.VD.GENERAL` (AI, JU, NW, OW, SH). No row for BS, GE, TG: their cell states no exclusion.
  - 2 zoster coverage rows for an immunosuppressive treatment (D02 p19: from 50, and from 18 for a strongly immunosuppressive treatment); 4 COVID-19 coverage rows that had a recommendation row but no coverage row (chronic lung disease, trisomy 21, immunodeficiency, immunosuppressive treatment: D02 p17-18).
  - Questions (`src/engine/followups.ts`): a question that decides whether a dose is due is asked before one that only changes who may give the dose or who pays; the latter is not asked for a card that is up to date or not indicated. Without this, the cantonal rows pushed "stays in a tick area?" out of the first three questions for TBE in TI (CASE test 10), and pregnancy was asked for a person whose vaccination is up to date.
  - The question "an immunodeficiency or an immunosuppressive treatment?" names two facts but its answer filled one: "no" now answers both (`withSituationAnswer`, used by the replay and by the facade); "yes" still sets the asked fact only.
- **Measured**: `kb:validate` OK, 94 rules, 424 citations (378 before), 0 issue; `knowledge.json` 749,624 bytes (931,786 after the merge of main, which adds the brand table of D28). `bun run test` 357/357 (345 + 12 new tests on the official knowledge base; 384/384 after the merge of main), `kb:test` 158, `bun run eval` 16/16 cases, 38/38 fields, 0 safety error, DE/FR identical 16/16. Questions asked until none is left, every answer "no" (old knowledge base → this branch): GSK question 1 (55, ZH, flu + zoster) 12 → 12; 67 NE all cards 4 → 4; 67 BE all cards 3 → 4; 78 BE RSV 1 → 3; 40 TI TBE 2 → 3; 45 VS dT 1 → 3; 70 SG flu 3 → 4. GSK question 1, zoster card: "information missing" with no question left → "not indicated" once the immunodeficiency question is answered "no"; the flu card still ends on "information missing". Client chunk `knowledge` 507.15 kB (40.99 kB gzip), lazy, before the merge of main.
- **Re-read by two independent readers** (they received the row ids and the source files, not our reading): cantons: quote = whole cell, row number, canton and "assumed" flag right on 23/23 rows; no row is narrower than its cell; 12 rows (11 new + NE) exclude more than the literal words of the cell ("healthy", "without particular risk"). PDF rows: ages, schedules and dates right on 8/8; 4 rows correct as written; 4 use a flag that does not carry the grade printed on the page (zoster from 18 "stark", COVID-19 "schwere" immunosuppression and graded lung conditions): disclosed in the notes of the rows, same convention as the existing sibling rows.
- **Watch out**:
  - The cantonal rows cost one or two questions per consultation in 20 cantons (pregnancy, immunodeficiency), also for a man of 78: `PatientInput` has no sex and the sources give no age limit for pregnancy. To fix in the form (a sex field that answers "not pregnant"), not with an invented age.
  - "Healthy" read as pregnancy + immunodeficiency is our reading, the same as for NE: to confirm with the mentors. VD and the five "assumed" cantons exclude pregnancy only: the two readings differ and one of them should be aligned.
  - Severe acute illness: the source says to postpone; the engine has no "postpone" verdict, the card shows "doctor needed" with the postponement sentence.
  - The zoster row from 18 is written for a strongly immunosuppressive treatment or a severe immunodeficiency; the flag does not grade the treatment and "severe immunodeficiency" between 18 and 49 is not encoded.
  - GSK question 1, flu card, still ends on "information missing" after 12 questions: `postpartum_lt_4_weeks` is in the flu rule but in no question (asking it to everyone needs the sex field first). Not fixed here.
  - Coverage rows whose flag has no grade can show "covered" for a mild form (e.g. controlled asthma for COVID-19). The quoted passage shows the graded list; a graded entry needs the clinical fields of the contract (`goldStage`, `nyhaClass`), not used by any row yet.
  - Not encoded, on purpose: pneumococcal risk groups under 65 (D01 p27: a long list of conditions with stages such as NYHA III/IV or GFR < 30, and other dose numbers after a transplant; with the current question list every card under 65 would stay "information missing"); pertussis in every pregnancy (D02 p5: the booster evaluator has no "one dose per pregnancy").
  - All 94 rows are "validated" by the validator, 0 is approved by a human.
- **Analogy**: the rule book gained the pages that were missing; the clerk now asks first the question that decides, and skips the ones that no longer matter.
- **Code**: `pipeline/proposals/general.jsonl`, `zoster.jsonl`, `covid19.jsonl`, `src/knowledge/knowledge.json`, `src/engine/followups.ts` (order, `withSituationAnswer`), `src/lib/engine.ts` (`applyAnswer`), `src/engine/evaluate.ts` (`generalWarnings`), `src/i18n/answers.ts`, `src/engine/general-rows.test.ts` · **Partner quote**: —

### D35 — Source watcher: sha256 per official URL, Slack-compatible webhook, never writes knowledge.json (Sat 12:40, tech lead, T31)
- **Numbering**: these four entries (source watcher, auto-approve, knowledge-base agent, its language model) were written as D28 to D31 on their branches; renumbered D35 to D38 at the merge of main, which already holds D28 to D34.
- **Numbering**: written as D21 on the watcher branch, then D22; renumbered D35 at the merge of main (main holds D21 to D27).
- **Question**: how does the team learn that an official source changed, without anyone re-reading 25 web pages?
- **Alternatives**: manual check before each release (forgotten); auto-apply on change (rejected, D8: a human approves); a watcher that only detects, proposes through the update agent and notifies (chosen). Notification channel: e-mail (needs an SMTP account), GitHub issue (public repo traffic, pack content could leak into an issue), Slack-compatible incoming webhook (one URL in `NAVKB_WATCH_WEBHOOK`, chosen); without the variable the message is printed.
- **Decision**:
  - `pipeline/sources/watchlist.json` lists the 25 official sources of `knowledge.json` that have a public https URL (D01-D05 + 20 cantonal texts), with the last sha256 (`bun run kb:watch --init`). The cantonal table T01 has no public URL: it comes in by hand through `kb:update`.
  - `bun run kb:watch --once` (or a loop, `--interval`): HTTP GET, sha256 of the body. First fetch = baseline, no message. A changed body is saved in `pipeline/build/incoming/<id>/`; for T01 the update agent builds a proposal (D8), for a PDF the message says a human must review it. One message per change. A fetch error is reported (exit 1) and never counted as a change; the stored sha256 stays.
  - The message holds ids, counts and paths only, never a quote or a pack file. The watcher never writes `knowledge.json`.
  - Scheduling: a cron entry or a scheduled GitHub Action running `bun run kb:watch --once`, documented, not set up for the demo.
- **Measured**: 6 pytest tests against a local HTTP server (unchanged → 0 message; baseline → 0 message; changed table → 1 proposal + 1 message, `knowledge.json` sha256 unchanged; changed PDF → 1 message, no proposal; HTTP 500 and refused connection → 2 errors, 0 change). One live pass from the hack sandbox: 25/25 fetch errors in 5.9 s (the sandbox proxy blocks these hosts), reported as errors, 0 false change. A live pass from a laptop: TO MEASURE.
- **Watch out**: a page that changes on every request (date, session id in the HTML, e.g. D05 bulletin page, cantonal pages) will notify each pass: a human sees a "new version" with no rule change. Fix if it happens: hash only the PDF link or the main text.
- **Code**: `pipeline/navkb/watch.py`, `pipeline/sources/watchlist.json`, `pipeline/tests/test_watch.py`

### D36 — Auto-approve mode, published as "not reviewed" (Sat 13:00, tech lead, T32)
- **Numbering**: written as D22 on the auto-approve branch, then D23; renumbered D36 at the merge of main (main holds D21 to D27).
- **Question**: can an update reach the counter without waiting for a human, and stay honest about it?
- **Alternatives**: never (D8 only: an update waits as long as the reviewer is away); auto-apply on every change (rejected: a wrong row would reach the counter unflagged); auto-apply only when every gold test is green with 0 safety errors, and label the result "not reviewed" (chosen, opt-in).
- **Decision**: `bun run kb:apply <folder> --auto` (exclusive with `--by`). Refused unless `testsAfter` is all green (passed = total > 0) and has 0 safety errors. The version gets a "+auto" segment, `changeLog[].approvedBy` is null, the DE/FR summary says "nicht geprüft" / "non vérifiée", changed rules go back to `reviewStatus "validated"` (the cards then show the "rule not yet reviewed" badge). The next human version counts on (".2+auto" → ".3"). The facade exports `isUnreviewedVersion(version)`, which finds "+auto" even when "+partial-mock" follows it; the front end adds the global banner (DE + FR) from it.
- **Measured**: 6 new pytest tests (stale proposal with 1 safety error refused; 15/16 refused; 16/16 applied with "+auto" and approvedBy null; changed rule → validated; version counting; human apply without a name refused) and 2 vitest tests for the helper.
- **Watch out**: the gate is the gold: 16 cases cannot cover every row of the table. Default stays the human apply (D8). The banner itself is front-lane work, not in this change.
- **Code**: `pipeline/navkb/update.py` (`apply(..., auto=True)`), `src/lib/engine.ts` (`isUnreviewedVersion`)

### D37 — Knowledge-base agent behind a button: sha256 against knowledge.json, proposes, a human applies (Sat 19:30, Anis843)
- **Question**: how does the team check, when it decides to, whether a new or changed source file changes an established rule, and get the new rule without editing anything by hand?
- **Alternatives**: a server route of the app (rejected: the server code must be Worker-safe, no `fs`, no `child_process`); a Vite dev plugin (rejected: `vite.config.ts` plugins must not be touched); a separate local page (rejected by the team: the button belongs in the app); a local Python service, called by a page of the app (chosen). For a changed PDF: a model proposing new rule rows (rejected: pipeline 1 calls no external API, and no model writes a rule) vs the validator and a page diff flagging the rules to re-read (chosen).
- **Decision**:
  - Page `/kb-agent` (not linked from the counter flow), button "Check the files". It calls `bun run kb:agent` (`pipeline/navkb/agent.py`), which listens on 127.0.0.1:8766 only and answers local origins only (CORS); it logs nothing.
  - A file has changed when its sha256 differs from the one `knowledge.json` records (`sources[].sha256`; `sourcesSha256` for the metadata workbook): the knowledge base records the version of each file it was built from, so the agent keeps no state.
  - On a change, the agent builds a candidate from the current files (same pipeline, own build folder) and answers one verdict: `unchanged` (nothing done), `no_rule_change` (a file changed, no permission, conflict or rule changes: `knowledge.json` untouched), `proposal` (diff + gold eval before and after, in the format of D8, applied by a human through `update.apply` with their name; refused on a safety error), `review_needed` (the validator no longer finds a quote or a cell, or a page cited by a rule changed: the rules are listed for a human, nothing is proposed).
  - Changed pages of a PDF: page text hashes compared with a snapshot taken while the file still matched the knowledge base (`pipeline/build/agent/pages.json`).
  - A PDF missing from `04_Sources_metadata.xlsx` is reported "new, not a source yet".
- **Measured** (Windows laptop, real pack):
  - No change: 9 files checked (7 PDFs, the cantonal table, the metadata workbook), verdict `unchanged` in 0.1 s.
  - Demo, a copy of the table where NE pneumococcal = "Allowed" put in place of the pack file, then the original put back (sha256 identical): `T01` modified, 1 row changed (NE|pneumococcal: Not in cantonal list → Allowed), conflict `C-NE-pneumococcal-status` removed, 0 rule changed; gold 16/16 before, 15/16 after with 1 safety error (case 04 still expects the doctor), so applying is refused; 10.4 s.
  - Tests: 7 pytest (`test_agent.py`: unchanged, NE demo proposed then applied by a named human, re-saved table with no row changed, quote removed from D05 p4 → RSV.REC.PREGNANCY to re-read, PDF missing from the metadata, foreign origin refused, pack and knowledge.json never written); 9 vitest (`kb-agent.test.tsx`, DE and FR). `kb:test` 183 passed, `bun run test` 356/356, `tsc` clean.
- **Watch out**: a quote still found does not prove the rule is unchanged (D17), hence the page diff; without a snapshot (file changed before the agent first ran), only the validator check remains. After a human apply, `knowledge.json` changes in the working tree: it reaches `main` only through a pull request. The agent needs `pipeline/.venv` and `bun` on the laptop.
- **Analogy**: the clerk compares each binder's seal with the one in the register; a broken seal triggers a re-read, and only a signed amendment changes the price list.
- **Code**: `pipeline/navkb/agent.py`, `pipeline/run-python.mjs`, `pipeline/tests/test_agent.py`, `src/routes/kb-agent.tsx`, `src/components/kbagent/KbAgentPanel.tsx`, `src/test/kb-agent.test.tsx`

### D38 — The knowledge-base agent reads a changed PDF with a language model (Nebius); the validator, the gold cases and a named human decide (Sat 20:30, Anis843)
- **Question**: D37 only listed the rules on a changed PDF page for a human. How does the agent understand what changed in an official document and propose the new rule, without a model deciding?
- **Alternatives**: alert only (D37: a human re-reads every rule on the page, nothing is proposed); re-run the offline Claude Code proposal step by hand (D2, slow, outside the button); a model that reads the changed pages and proposes rule rows, each one checked by code against the new text (chosen, decision of the team owner of the front lane, with their own Nebius key). The cantonal table keeps its exact cell diff, no model (it is already exact).
- **Decision**:
  - `pipeline/navkb/llm.py`: one POST to `https://api.tokenfactory.nebius.com/v1/chat/completions`, JSON mode, temperature 0, `NEBIUS_MODEL_KB` or `NEBIUS_MODEL` (Kimi-K3, reasoning low), 240 s per attempt, one extra attempt after a timeout, 429 or 5xx. The key comes from `.env` through `pipeline/run-python.mjs` (`process.loadEnvFile`) and is never logged or returned. The booklet reader's deadline is unrelated and unchanged.
  - Changed PDF: the agent gives the model, for each changed page, the diff old → new (old text from the snapshot `pipeline/build/agent/pages-text.json`, taken while the file matched the knowledge base; new text extracted again) and the full rule rows that cite those pages. The model answers keep / modify (the complete row) / retire / add / review per rule, with a one-line reason.
  - Code, not the model: id, type, layer, vaccine and template key cannot change; citation title, URL, version and date are copied from the source metadata; `reviewStatus` is "proposed" and the rule's own notes are kept (the model's reason never enters a row); `validate.check_rule` runs on the new text (shape, quote verbatim on the cited page, every number of the params in a quote). A row that fails is rejected and shown with the message. Accepted rows go to a copy of `pipeline/proposals/` in the proposal folder (`NAVKB_PROPOSALS_DIR`), the candidate is built from it, then the gold cases before and after (D8). `apply` (a named human) writes `knowledge.json`, copies the rows to `pipeline/proposals/` and adds an `approve` line with the name to `pipeline/review/decisions.csv`, so a full rebuild keeps the rule. The change-log summary is a fixed DE/FR template.
  - A PDF that is not a source yet (not in `04_Sources_metadata.xlsx`): the model reads it (30 pages per call) with a compact list of all rules and lists the rules it would change, each with a passage that must be found verbatim on the page it names. Nothing can be applied before a human adds the metadata row.
  - No key or a model error: the agent falls back to D37 (the rules on the changed pages are listed for a human) and says why.
- **Measured** (Windows laptop, real pack, Kimi-K3 through the team's Nebius key, Sat ~20:15):
  - Changed PDF: D01 p7 rewritten in place ("dT-Auffrischimpfungen weiterhin alle 10 Jahre" → "alle 5 Jahre" for an immunodeficiency), then the original put back with `git checkout` (sha256 identical, `git status` clean). Changed pages found: [7]; 1 rule asked; the model answered `modify DTP.BOOST.AGE_AT_DOSE`, modifier immunodeficiency 10 → 5 years with the new quote, accepted by the validator; gold 16/16 before and after, 0 safety error. 1 call, 4.9 s, 20,436 tokens; 30.9 s for the whole check. Next check after the restore: `unchanged` in 0.1 s.
  - New PDF not in the metadata (a copy of D01 with the same change, removed afterwards): 2 calls, 20.7 s, 118,825 tokens, 7 rules listed, 7 passages found verbatim. 1 is the real change (dT immunodeficiency); 6 are passages of D01 that differ from rows built on purpose from another source or not encoded (RSV age bands, the seeded D01/D05 conflict; RSV in pregnancy from 18; at least 5 weeks before the due date; COVID-19 children with severe immunodeficiency; flu with BMI ≥ 40; spacing of live vaccines).
  - Tests: 13 pytest in `test_agent.py` (fake model: accepted row applied by a named human then kept by a rebuild; quote not in the new text rejected; number not in the quote rejected; a model that misses a change is stopped by the validator; no model → D37 behaviour; new PDF: only verified passages kept; pack, `knowledge.json` and `pipeline/proposals/` never written) and 6 in `test_llm.py` (request shape, key only in the header, one retry, no retry on 4xx, invalid JSON, no key → no call); 4 new vitest tests (DE and FR).
- **Watch out**:
  - This changes the rule "pipeline 1 calls no external API" (CLAUDE.md) for the agent only: on a button press, the text of official documents of the pack goes to Nebius, as the booklet photos already do for the reader (D6). No patient data. The pack README asks to keep the files inside the team: Nebius is the hackathon's sponsor, same trade-off as the booklet reader.
  - On a new document, a verified passage proves that the text exists, not that it changes the rule: 6 of 7 were existing differences. It is a reading list for a human.
  - A rewritten sentence that a conflict or a patient explainer also quotes stops the candidate build (seen with the TBE booster sentence of D01 p22, quoted by the TBE explainer): correct, a human updates the explainer, but the agent proposes nothing then.
  - A model that answers "keep" while a quote changed is caught only because the validator no longer finds the old quote; a change that leaves the quoted sentence intact but changes its context is not seen (D17).
  - `no_rule_change` still leaves `knowledge.json` untouched, so the file stays "modified" and the model reads it again at the next click (tokens).
- **Update (Sat 22:30): one decision per change.** Before, a check gave one block: every change of every changed document was applied together, or none. Now each change is an item on its own (one cantonal row, or one rule row), with its source (the table row and the source that row cites; or the document, its version and the pages of the new passage), its own run of the gold cases (that change alone on the current base, up to 8 changes) and an Accept / Reject choice. A change with a safety error can only be rejected. `apply` takes the accepted item ids, builds the base from the current one plus only those changes (`agent.compose`: permission row and its conflicts, rule row), runs the gold cases on that selection when it differs from the whole proposal, refuses a safety error, and writes the base. A changed source takes its new sha256 only when all its changes are accepted, so a rejected change comes back at the next check while the document is unchanged. Measured on the real pack with three scenarios loaded at once (D01 p7 dT, NE pneumococcal row, a new PDF): 2 items (NE row 15/16 with 1 safety error, so reject only; dT rule 16/16), 1 verified passage for the new PDF, 47.8 s for the check. Tests: 1 more pytest (two documents, accept the rule, reject the row; the row comes back alone), 2 more vitest tests.
- **Update (Sat 23:50): passages in the other language (D33).** A rule rewritten from a new edition no longer matches the French passage stored for the old sentence, and the validator stopped the candidate (verdict `review_needed` in place of `proposal`: 2 agent tests failed after the merge of main). The agent now builds its candidate with `NAVKB_ORPHAN_VARIANTS=drop` and `compose` removes the passage of a sentence that is no longer cited: the new passage is shown in its stored language until a row is written. A normal `kb:build` keeps the strict check, so after an apply it names the rows of `pipeline/translations/quotes.jsonl` a human must remove or rewrite. Source files kept in the repo (`pipeline/sources/`: brand list, official French PDFs) are read from the repo root, not from the pack folder.
- **Analogy**: a clerk marks the changed lines of the new edition and drafts the amended page; the proof-reader checks every quotation against the new edition, and only a signed amendment changes the price list.
- **Code**: `pipeline/navkb/llm.py`, `pipeline/navkb/agent_llm.py`, `pipeline/navkb/agent.py`, `pipeline/navkb/paths.py`, `pipeline/navkb/update.py` (`details.summary`), `pipeline/run-python.mjs`, `pipeline/tests/test_agent.py`, `pipeline/tests/test_llm.py`, `src/components/kbagent/KbAgentPanel.tsx`, `src/i18n/ui.ts`, `src/test/kb-agent.test.tsx`

### D39 — Read-aloud of the patient explainer: ElevenLabs text-to-speech behind a server route that receives no text (Sat 23:20, tech lead, T10 #10)
- **Question**: how does the patient hear the explanation in German or French without a key in the browser, without patient data leaving the device and without a voice saying anything but the stored text?
- **Alternatives**: a single-use token minted by the server and a call from the browser (the browser would choose the text to speak); the browser sends the sheet text to a server route (free text again, and the "for you" line of the sheet holds consultation facts); the browser sends vaccine ids and the language, the server reads the text in `knowledge.json` and calls ElevenLabs (chosen). A conversational agent was never an option (CLAUDE.md: no agent that decides).
- **Decision**:
  - `POST /api/tts` with `{ vaccines, lang }` only (strict: known vaccine ids, each once, `de` or `fr`, no other field). `src/server/voice.ts` speaks the stored `protectsAgainst`, `whyRecommended` and `nextStep` of each vaccine, in the order asked, exactly as stored. The "for you" line, the dates and the side-effects line ("ask your pharmacist") are not spoken.
  - One call to `POST https://api.elevenlabs.io/v1/text-to-speech/{voice_id}?output_format=mp3_44100_128` with the header `xi-api-key`, body `{ text, model_id, language_code }` (ElevenLabs API reference read through Context7 on 05.12). Model `eleven_flash_v2_5` (32 languages, about 100 ms latency and half the price per character according to the ElevenLabs model page; it accepts `language_code`, which `eleven_multilingual_v2` does not). Voice: `ELEVENLABS_VOICE_ID`, default the voice of the API reference example; model: `ELEVENLABS_MODEL`. 20 s limit, no retry (no second paid generation for one click).
  - The key is read from `process.env.ELEVENLABS_API_KEY` in the server function, sent in that one header, never returned, logged or copied into an error (the upstream error body is dropped). No key → 503 `no_key`, no call.
  - Screen: the button of the patient sheet shows "loading", then "stop"; one audio at a time; changing the sheet language stops it. Any failure shows "read-aloud is not available" and leaves the sheet as it is.
- **Measured**: 6 server tests with a stubbed `fetch` (the request text equals the stored fields joined; unknown vaccine, extra `text` field or another language → 400 without a call; the key is in no answer; no key → no call; voice and model from the environment) and 3 screen tests (the page posts only `{ vaccines, lang }`, plays, a second press stops and frees the audio; a 503 shows the notice). `bun run test` 427/427, `tsc` clean, build OK. Route on the dev server without a key: 503 `{"error":"no_key"}`; with a `text` field: 400. Time to first audio: TO MEASURE (this laptop has no ElevenLabs key: **no real audio was generated or heard yet**).
- **Watch out**:
  - Not verified with a real key: the default voice id, the German and French pronunciation, the time to audio. To check on a laptop that has the key before the demo, with one short vaccine.
  - The explainer texts are still drafts ("not reviewed yet" badge): the voice reads the draft, word for word.
  - The audio is generated again at every press (no cache, by design: nothing is stored); each press costs characters.
  - `ELEVENLABS_VOICE_ID` and `ELEVENLABS_MODEL` are optional and not yet listed in `.env.example`.
- **Analogy**: the reader is handed the printed leaflet number and the language, fetches the leaflet from the shelf and reads it aloud; nobody can slip another page into their hands.
- **Code**: `src/server/voice.ts`, `src/routes/api/tts.ts`, `src/lib/voice-client.ts`, `src/lib/engine.ts` (`readAloud`), `src/components/patient/voice.ts` (`useReadAloud`), `PatientWorkspace.tsx`, `PatientExplainerSection.tsx`, `PublicVaccineInfo.tsx`, `src/i18n/ui.ts`, `src/server/voice.test.ts`, `src/test/patient.test.tsx` · **Partner quote**: —

### D40 — The age is computed from the birth date; a typed age is used only without one (Sat 23:40, tech lead)
- **Question**: the form had an age field and an optional birth date. Which one decides when both are filled, and who computes the age?
- **Alternatives**: keep the typed age when both are filled (two values that can disagree on screen); compute the age in the screen (the UI must not compute a medical input); send the birth date to the engine, which computes the age at the reference date (chosen). A year of birth alone was not taken: the age would be uncertain by one year, and several rules turn on one year (65, 75).
- **Decision**: with a valid birth date, the engine input carries `birthDate` and `ageYears: null`; the engine computes the age (`ageOn`, the function it already used for booklets). The age field then shows that age, read-only, with the note "computed from the birth date"; the facade function `ageFromBirthDate` gives the number shown, so the screen computes nothing. A birth date in the future or more than 120 years back is marked invalid and the typed age is used. The birth date stays in memory only, like the rest of the identity.
- **Measured**: `bun run test` 421/421 on the branch after the merge of main, `tsc` clean. 2 new screen tests through the real facade (birth date 02.08.1959 → 67 years shown read-only and in the patient box, engine input `{ ageYears: null, birthDate }`; future birth date → invalid, typed age used).
- **Watch out**: the pharmacist can no longer type an age that differs from the birth date; to do so they clear the birth date.
- **Code**: `src/lib/engine.ts` (`ageFromBirthDate`), `src/engine/index.ts`, `src/components/flow/NewPatientPage.tsx`, `PatientForm.tsx`, `ProfileBox.tsx`, `src/i18n/ui.ts`, `src/test/flow.test.tsx` · **Partner quote**: —

### D41 — Product name "PharmaSee", question box connected to the parser, public address on a Cloudflare Worker (Sun 00:40, tech lead)
- **Question**: three things before the submission: what the site is called, what the question box on the answer does, and how the app gets a public address.
- **Name**: `app.name` is "PharmaSee" in German and French (shell, page titles). This replaces the "no name" rule of D24 (team decision of Sun 00:15). Still no team name, no sponsor name, no vaccine brand; the check mark stays the logo and the favicon.
- **Question box**. Alternatives: a model that answers in the box (rejected: "the LLM never decides and never explains"); leave it unconnected (it said "not connected yet"); hand the text to the question parser of D30 (chosen). The parser names vaccines, age, canton and situations; the page adds them to the current input (vaccines are added, never removed; a birth date still wins over an age) and the engine evaluates again. A brand or out-of-scope question shows the parser's refusal template. A text that names nothing says so. "Add the booklet" opens the photo picker and the booklet review. The box holds no conversation and writes no sentence of its own.
- **Public address**. Alternatives: Vercel (needs another nitro preset: `vite.config.ts` and the preset are not to be touched, and the Worker build is the one tested since D26); Cloudflare Worker with the build as it is (chosen). `bun run deploy` = build + `wrangler deploy --name pharmasee` in `.output/`. The generated Worker config has `nodejs_compat` and compatibility date 2026-12-05, so `process.env` reads the Worker secrets. Secrets are set by a teammate with `wrangler secret put` (never committed): `NEBIUS_API_KEY`, `NEBIUS_MODEL`, optional `NEBIUS_MODEL_CHECK`, `ELEVENLABS_API_KEY`.
- **Measured**: `bun run test` 448/448 (4 new screen tests through the real facade: a vaccine named in the box is added and the result equals the facade's; a brand question shows the refusal and changes nothing; a text that names nothing changes nothing; a photo opens the booklet review), `tsc` clean, build OK. Browser (dev server, 78 years, BE, RSV): "et le zona ?" adds the zoster card; the brand question shows the refusal with swissmedicinfo.ch.
- **Watch out**:
  - **Deployed Sun 01:05** at https://pharmasee.sidahmedbouamama.workers.dev: `/`, `/how-it-works`, `/explain`, `/sheet/zoster`, `/kb-agent` and `/api/ping` answer 200. The first deploy was refused ("Can't set compatibility date in the future: 2026-12-06": the build stamps the local date, Cloudflare counts in UTC), so the script now passes `--compatibility-date 2026-12-05`. No secret is set on the Worker yet (`/api/ping`: both keys false): booklet reading, the question fallback and the voice do not work on the public address until they are.
  - A public address exposes `/api/booklet`, `/api/parse` and `/api/tts` to anyone: each call spends the team's Nebius or ElevenLabs credits. No rate limit is in place.
  - Only the built app is deployed (`.output/`): the data pack, the gold cases and the repository stay private. `/kb-agent` needs the local Python service and shows "service not running" on the public address.
  - When the local parser is unsure, the question text goes to Nebius (D30).
- **Code**: `src/components/flow/ChatLauncher.tsx`, `NewPatientPage.tsx` (`ask`), `AnswerView.tsx`, `src/i18n/ui.ts`, `src/test/flow.test.tsx`, `package.json` (`deploy`) · **Partner quote**: —

## 3. Measurement log

| When | What | Value | How it was measured (script / command / sample) |
|---|---|---|---|
| Sat 12:40 | Source watcher, one live pass from the sandbox | 25/25 fetch errors (proxy blocks the hosts) in 5.9 s, 0 false change | `watch_once` on a copy of the watchlist (D35) |
| Sat 12:10 | Update agent demo (NE pneumococcal → Allowed) | candidate in 3.7 s; stale gold 1 safety error → apply refused; updated gold 16/16, 0 safety error → applied | `pipeline/tests/test_update.py`, one run (D8) |
| Sat 11:30 | Accuracy on the gold cases (16 cases, 38 fields) | 16/16 cases, 38/38 fields, 0 safety errors, DE/FR same dates and numbers 16/16 (after all rule rows and the English texts) | `bun run eval`, N = 16 (D21) |
| Sat 11:30 | Engine latency, 100 runs over the gold cases (laptop) | p50 0.80 ms, p95 2.83 ms | `bun run eval` (D21) |
| Sat 04:35 | Engine time, first cold evaluation (booklet B2, 8 cards) | 16.84 ms | `bun run eval/demo-b2.ts`, 1 run, laptop (D18) |
| Sat 04:35 | Client chunks after the engine | main 651.89 kB (204.71 gzip); knowledge 343.27 kB (23.11 gzip), lazy | `bun run build` (D18) |
| Sat 15:37 | Booklet reader, held-out (99 entries, 4 runs): silent errors | 0, 0, 0 and 0 | `bun eval/booklets.ts --split held-out` (D6) |
| Sat 15:37 | Booklet read time p50 / p95, photos in parallel | 14.8 / 20.0 s, 19.0 / 20.0 s, 15.8 / 20.0 s, 20.0 / 20.0 s | same runs (D6) |
| Sat 15:47 | Valid JSON rate (strict zod), per model call answered in time | Kimi 14/14, Inkling 11/11 | run 3 (D6) |
| Sat 15:37 | Cost per photo (Kimi-K3 + Inkling-2-Small) | ≥ 3.6 US ct | same runs, catalog prices of 05.12 (D6) |
|  | Time to first audio (voice) | TO MEASURE (no key on the laptop that built it, D39) |  |
|  | Time per unit: baseline vs our product |  |  |
|  | Cost per call / per user per month |  |  |

## 4. Surprises (= "the result that surprised us")

- 114 green tests did not see it: reading 10 random extracted pages against the PDF found two reading-order defects in the text extraction (D14). Fixed before any rule was extracted.
- Our own booklet reference was wrong once: B3-11 reads "LP.8.1" (the second dot sits low). The morning bench had counted two models as "correcting" the variant when they read it right; an independent re-read of the photo caught it (D6).
- The measured computing time stored inside the result made two evaluations of the same input unequal: one front-end test on `main` failed on the trial merge (163/164). The time now lives outside the result (D18).
-

## 5. Real vs simulated in the demo

| Real | Simulated |
|---|---|
|  |  |

## 6. Partner quotes (Saturday slots)

- "…" (name, role)
