---
name: technical-defense
argument-hint: init | build
description: Set up or produce the START Hack "technical defense" (LaTeX PDF in the style of the EPFL/QPFL doc, simple language, every decision justified by a measurement). Use "init" Friday night to install DECISIONS.md and the CLAUDE.md rule in the hack repo, then "build" Saturday evening to generate defense/defense.pdf from DECISIONS.md and the code.
---

# Technical defense: START Hack League Zürich 2026

Goal: a 6–10 page PDF that lets a non-specialist juror understand **what we built, why each choice, and the proof in numbers**, in the style of the document that won QPFL (EPFL Quantum Hackathon 2026):

- the problem in one sentence, then "why it's hard" with 3 figures, then the central idea and a pipeline diagram;
- one section per component: what it does → 3–6 lines of real code explained line by line → a table of the alternatives tested, with measurements → **Decision** box (green) → **Watch out** box (red, the trap avoided) → **Intuition** box (blue, an everyday analogy);
- a **baseline** that serves as the yardstick everywhere (at START Hack: what the persona does today, by hand);
- a "result that surprised us", honest limits (real vs simulated), conclusions, references.

Plus a **researcher layer**: each core choice applies a principle from the literature (purple "Research basis" box, a "Research foundations" section, numbered references). This is what makes the results credible to a technical jury, as at QPFL.

Files in this skill: `defense.tex` (the template; `\fillin{}` marks the gaps), `DECISIONS.md` (the live log), and `research_bank.md` (papers already verified, by theme, with BibTeX).

## Mode `init` (Friday, as soon as the hack repo exists)

1. Copy `${CLAUDE_SKILL_DIR}/DECISIONS.md` to the root of the hack repo (unless it already exists), and `${CLAUDE_SKILL_DIR}/defense.tex` to `defense/defense.tex`. `research_bank.md` is in `${CLAUDE_SKILL_DIR}/` (and copied to `docs/hack/` by the kit).
2. Add this rule to the hack repo's `CLAUDE.md`, under "Rules":
   `- After every non-trivial technical decision (model, architecture, rules, dropped data), append an entry to DECISIONS.md (format D<n>), with the measured number or "TO MEASURE". Never invent a number.`
3. Create `eval/` with a minimal script (`npm run eval` or `python -I eval/run.py`) that runs the case's sample questions through the pipeline and prints accuracy, p50 latency and valid-JSON rate. These are the numbers in the defense.
4. Commit `chore: defense kit`.

## Mode `build` (Saturday from 20:00, or after the feature freeze)

Mode = $ARGUMENTS.

1. Read `DECISIONS.md`, `CASE.md` if it exists, `README.md`, and the code files cited in the D<n> entries.
2. Run `eval/` again to get the final numbers. Note in the measurement log anything that changed.
3. **Research layer** (before writing):
   - for each core principle of the architecture (who decides, grounding, escalation to a human, explainability, security, evaluation), take 1–2 papers from `research_bank.md`;
   - if the case needs a domain paper that is not in the bank (e.g. HVAC fault detection, KYC), search arXiv / Semantic Scholar (`https://api.semanticscholar.org/graph/v1/paper/search?query=...&fields=title,year,authors,venue,externalIds`) and **open the abstract page before citing it**. A paper that has not been opened is never cited;
   - phrasing: "following [n], which shows X, we Y; on our data we measured Z". Never "we reproduce [n]" without a measurement. Paraphrase, no long quotes;
   - 6–12 references maximum. A juror should recognise 2–3 classics (e.g. ReAct, RAG, hallucination surveys) and see 2–3 recent ones.
4. Fill `defense/defense.tex`:
   - one `\section{Component k — …}` per real block of the pipeline (remove or rename the template's components if the architecture differs: no Voice section if there is no voice);
   - code: **real excerpts** from the repo (3–6 lines), path in a comment, then `\textbf{Line n}:` explanations in plain language;
   - every table of alternatives comes from a D<n> entry; every Decision box contains a number;
   - one Intuition box per component at most, with an everyday analogy (not jargon);
   - pipeline diagram: adapt the TikZ nodes to the real architecture;
   - "Research foundations" table: principle → paper → what the paper found → **our measurement**. Every row with no measurement of ours is rewritten as a qualitative design principle;
   - `\bibitem` entries built from the verified metadata in `research_bank.md` (authors, title, venue, year, arXiv/DOI).
5. **Absolute rule: no invented numbers or references.** If a measurement does not exist, either measure it now, or remove the row, or write it qualitatively. A `\fillin` left in is better than a false number, but no `\fillin` may remain at the end: `grep -n fillin defense/defense.tex` must return nothing.
6. Language: English by default (international jury). If the user asks for French, change the `\lbl...` labels and translate.
7. Compile: `cd defense && pdflatex -interaction=nonstopmode defense.tex && pdflatex -interaction=nonstopmode defense.tex` (twice, for the table of contents). Fix any `!` errors. Overfull boxes > 20pt must be fixed (shorten the line).
8. Render pages 1, 3 and the last page as PNG (`pdftoppm -r 60 -png -f 1 -l 3`), look at them, and fix any visual problems (overlaps, a table that spills over).
9. Consistency check against the pitch and the README: the same figures everywhere (time saved, accuracy, cost). Flag any discrepancy.
10. Commit `docs: technical defense`, and add a link to the PDF in the README and in the submission.

## Style (what made the QPFL doc work)

- Short sentences, no unexplained jargon. Every technical term gets a one-line definition the first time it appears.
- "Why not X?": show the alternatives we rejected and why, with a number. That is what tells the jury the choices were deliberate.
- Watch out boxes = the traps we avoided (hallucination → the rules decide; hard-coding → tested on unknown data; API key → server only). They answer the jury's Q&A in advance.
- Be honest about what is simulated: the 2026 juries ask probing questions.
- Researcher tone without jargon: "inspired by" + what we verified ourselves. The papers lend credibility to the **choices**; our measurements lend credibility to the **results**.
- Held-out evaluation: the examples used to measure are never the ones that served to write the prompts or rules (the equivalent of the train/val split in the QPFL doc).
