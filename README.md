# PharmaSee

**Every vaccine answer computed from the official rule, never guessed, with the passage to prove it.**

PharmaSee is a counter assistant for Swiss pharmacists. It tells, for one person, which vaccinations are due, which vaccine, and whether the pharmacy may give it in this canton, with the cited passage for every statement.

Built by team **DeepSleep** at **START Hack League Zürich 2026** (4 to 6 December 2026) for the GSK case *"The Trusted Vaccine Navigator"*.

- Live app: https://pharmasee.sidahmedbouamama.workers.dev
- Demo video: https://www.youtube.com/watch?v=F4pZjyZXu0U
- Technical defense (why each choice, with the measurements): [`defense/defense.pdf`](defense/defense.pdf)
- Decision log (41 entries, every number we quote): [`DECISIONS.md`](DECISIONS.md)
- Case, judging criteria and acceptance tests: [`CASE.md`](CASE.md)
- Architecture: [`docs/case/ARCHITECTURE.md`](docs/case/ARCHITECTURE.md)

## The team

| Member | Role |
|---|---|
| Sid Ahmed Bouamama ([@Sidxah](https://github.com/Sidxah)) | Tech lead: architecture, integration, sources by language, read-aloud |
| Wilen Yaici ([@WilenYaici](https://github.com/WilenYaici)) | Booklet reader (vision models), question parser, server functions |
| Anis Ouaret ([@Anis843](https://github.com/Anis843)) | Front end, knowledge-base agent |
| Rayane Nasri ([@RayaneNasri](https://github.com/RayaneNasri)) | Rules, knowledge base, engine, contracts, evaluation |

## The challenge

From 1 January 2027, qualified Swiss pharmacists may give a set of vaccinations to people aged 16 and over at the cost of the basic insurance, without a medical order, with exceptions.

At the counter the pharmacist has seconds to answer three questions:

1. Is this person due?
2. For which vaccine?
3. May the pharmacy give it in this canton, or is a doctor needed?

The answer is spread across the Swiss vaccination plan, the federal insurance ordinance and its commentary, a professional-association table, 26 cantonal rules that differ, and a handwritten paper booklet.

GSK asked for three things:

- **Counter assistant**: situation in, follow-up questions, then due or not, which vaccine, pharmacy or doctor, and why.
- **Patient explainer**: short, neutral, plain language.
- **Booklet reader**: a photo in, the vaccinations found, and a status per vaccine with the calculation shown.

The case weighs accuracy and sourcing at 40 % and safety at 30 %. It also says: *"Plain RAG on PDFs is not enough"* and *"a wrong answer is worse than no answer"*.

## How we answered

The obvious solution is a chatbot over the PDFs with a vision model that reads the booklet and a language model that writes the verdict. It invents intervals, cites "page 12" without a version, drifts between German and French, and ignores cantonal conflicts.

We built the opposite. **No language model writes a verdict or a justification.**

```
Official sources (PDFs, cantonal table)
        │   offline pipeline (Python): extract, check every quote verbatim,
        │   detect conflicts, human review
        ▼
knowledge.json  (rules as data rows, each with its cited passage)
        │
        ▼
Rules engine in the browser (pure TypeScript, no network)
        │   computes status, date, permission, coverage, with a visible trace
        ▼
Hand-written answer templates, German and French
```

- **Rules are data rows.** Each rule carries the passage it comes from. The pipeline rejects a rule whose quote is not found word for word on the cited page, or whose numbers are not in the quote.
- **A deterministic engine decides.** It runs in the pharmacist's browser. A rule answers yes, no or unknown; a missing fact never becomes "no". "Show calculation" lists each step.
- **Only questions that change the answer are asked.** The engine replays the evaluation with "yes" and "no" and asks only when a card changes.
- **Conflicts are shown, not hidden.** When a cantonal text and another source disagree, the most restrictive answer is applied and both passages are shown side by side.
- **Same answer in German and French.** The engine returns template references; the sentences are written by hand in both languages. Cited passages follow the language of the screen, with the original one click away.
- **The language model only reads and parses.** Two vision models transcribe the booklet; code turns every disagreement between them into a warning the pharmacist must confirm. A parser turns a typed question into form fields. Neither writes an answer.
- **Honest limits.** "Information missing" plus where to check, when a fact or a rule is missing. Brand questions are refused; products are named by type only.

## What we built

| Part | What it does |
|---|---|
| Counter assistant | One page: fill the form or scan the booklet, answer the few questions that matter, read one card per vaccine with status, date, who may vaccinate, coverage and sources |
| Booklet reader | Photos to transcribed lines, per-field warnings, pharmacist confirmation, then a status per vaccine with the calculation |
| Patient sheet | Plain-language explainer per vaccine, on screen, as a PDF, behind a QR code that carries no consultation data, and read aloud |
| Question box | A typed question adds the facts it names (vaccine, age, canton, situation) to the input; the engine answers |
| How it works | Public page listing every source, rule, conflict, the measured test score and the change log |
| Knowledge-base agent | Detects a changed source file, proposes the rule change with its source, runs the test cases before and after; a named human accepts or rejects each change |

Scope: 8 vaccinations (influenza, COVID-19, tick-borne encephalitis, zoster, diphtheria-tetanus-pertussis booster, pneumococcal, meningococcal, RSV), 26 cantons, German and French.

## Measured

All figures come from [`DECISIONS.md`](DECISIONS.md), with the command that produced them.

| What | Value |
|---|---|
| Acceptance cases through the real engine | 16/16 cases, 38/38 expected fields, **0 safety errors** |
| Same dates and numbers in German and French | 16/16 cases |
| Knowledge base | 94 rules, 208 cantonal permissions, 108 conflicts, 634 citations checked verbatim, 0 issue |
| Engine time per evaluation | a few milliseconds on a laptop (target under 50 ms) |
| Booklet reader, held-out set (99 handwritten entries, 4 runs) | 99/99 found, 0 invented, **0 silent wrong date, product, lot or column** |
| Automated tests | 448 (vitest) plus the pipeline tests (pytest) |

## What is not finished

We prefer to say it here than to be asked.

- The 94 rules passed the automatic validator; none is approved by a pharmacist yet. Cards say "rule not yet reviewed".
- The patient explainer texts are drafts.
- The booklet reader is safe but slow and cautious: read time reached the 20 s limit under load, and it asks for confirmation more often than our target.
- Read-aloud is coded and tested with a stubbed service; no real audio was generated on the laptop that built it.
- Some cited passages have no official French text; we translated them ourselves and they were not reviewed by a pharmacist.
- Several readings of the sources are still to confirm with GSK (listed in `CASE.md`, "Open questions for mentors").
- The public address has no rate limit.

## Run it

Requirements: [bun](https://bun.sh) 1.x. For the knowledge pipeline only: Python 3.11.

```bash
git clone https://github.com/Sidxah/pharmasee.git
cd pharmasee
bun install
bun run dev
```

The form, the answers, the patient sheet and "How it works" run without any key: the engine and the rules are in the browser.

### Keys (optional)

Copy `.env.example` to `.env` and fill in the values. They are read on the server only and never reach the browser.

| Name | Needed for |
|---|---|
| `NEBIUS_API_KEY`, `NEBIUS_MODEL` | Booklet reading; question parsing when the local parser is unsure |
| `NEBIUS_MODEL_CHECK` (optional) | Second model that re-reads each booklet photo |
| `ELEVENLABS_API_KEY` | Read-aloud of the patient sheet |
| `ELEVENLABS_VOICE_ID`, `ELEVENLABS_MODEL` (optional) | Another voice or model |

### Commands

| Command | What it does |
|---|---|
| `bun run dev` | Development server |
| `bun run test` | Unit and screen tests |
| `bun run eval` | The 16 acceptance cases through the real engine; exits 1 on a safety error |
| `bun run build` | Production build (Cloudflare Worker) |
| `bun run demo:local` | Production build served locally by wrangler |
| `bun run deploy` | Build and deploy the Worker (needs `npx wrangler login`) |
| `bun run kb:setup` | Create the Python environment of the pipeline |
| `bun run kb:build` | Rebuild `src/knowledge/knowledge.json` from the sources, then check it |
| `bun run kb:validate` | Check every citation against its source page |
| `bun run kb:test` | Pipeline tests |
| `bun run kb:agent` | Local service behind the `/kb-agent` page |

## Repository map

| Path | Content |
|---|---|
| `src/engine/` | The rules engine: pure TypeScript, no I/O, no medical number in the code |
| `src/knowledge/knowledge.json` | The rules, permissions, conflicts and sources the engine reads |
| `src/lib/contracts.ts`, `src/lib/engine.ts` | Types (source of truth) and the single entry point the screens use |
| `src/i18n/` | Answer templates and screen labels, German and French |
| `src/components/`, `src/routes/` | Screens (TanStack Start, React 19, Tailwind) |
| `src/server/`, `src/routes/api/` | Three server functions: booklet reading, question parsing, read-aloud |
| `pipeline/` | Offline Python pipeline that builds and validates the knowledge base |
| `eval/` | Acceptance cases, the evaluation runner and the booklet reference |
| `docs/case/` | Architecture, data map, case definition and the GSK data pack |
| `defense/` | Technical defense (LaTeX and PDF) |
| `CLAUDE.md`, `AGENTS.md`, `.claude/`, `.lovable/` | How AI was used and framed (see below) |
| `docs/slides/` | Pitch slides |

## How we used AI to build it

AI wrote much of this code, under rules we kept in the repository. The files are left in on purpose: they show how the work was framed and checked.

| Path | What it is |
|---|---|
| `CLAUDE.md` | Project rules for the coding assistant: architecture principle, deadlines, "no invented number", "the model never decides", secrets on the server, data pack internal |
| `AGENTS.md` | Front-end rules, each with its reason |
| `.claude/agents/` | Four helper agents: `reviewer` (demo-breaking bugs, secrets, hard-coding), `judge` (scores against the case grid), `researcher` (verified papers and fresh API docs), `demo-scripter` (pitch and submission texts) |
| `.claude/skills/` | Repeatable procedures: `ideate`, `technical-defense`, `ship-check`, `kb-update` |
| `.claude/hooks/` | Guards run before every shell command: no reading of key files, no force push, no branch deletion |
| `.lovable/`, `.mcp.json` | The first interface template came from Lovable (dropped on Saturday morning for local development); documentation lookup for SDK calls |

What kept the AI honest:

- every change went through a pull request with tests; the 16 acceptance cases fail the run on any safety error;
- every decision and every number is logged in `DECISIONS.md` with the command that measured it, or marked "to measure";
- inside the product the same principle applies: the model reads and parses, code and a human decide.

## Data and privacy

- The patient's structured data (age, canton, history) never leaves the browser and is not stored. Only the interface language and the pharmacy canton are kept between visits.
- A booklet photo is sent to the vision models for transcription only; a typed question is sent only when the local parser does not understand it. Neither is stored or logged.
- All booklets and patients in this repository are fictional or anonymised.
- **The GSK data pack is internal to the hackathon and is not in this repository.** This is a filtered copy of the team repository, without history: the data pack, the case documents (`docs/case/`), the gold cases and the booklet references are left out, so the pipeline and the eval cannot be re-run from here. The deployed app contains only `knowledge.json` (short quotes and table rows).

## Acknowledgements

Case and data pack: GSK, with mentors Caroline Köstinger and Tobias Sunderer. Event: START Hack League Zürich 2026. Model hosting: Nebius Token Factory. Voice: ElevenLabs. Hosting: Cloudflare Workers.

This is a hackathon prototype for demonstration with fictional data. It is not a medical device and not for clinical use.
