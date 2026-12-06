---
name: ideate
description: Friday 20:00 ideation for START Hack — turn the chosen case into 8-10 scored product ideas, pick one demo-able core loop, and fill CASE.md. Run once the case is known. Pass the case notes or the case repo URL as argument.
argument-hint: <case name + repo/API url + notes>
effort: max
disable-model-invocation: true
---

# Ideation: judge panel on the case's real grid

Case input: $ARGUMENTS

Time box: **45 minutes total**. The goal is one decision, not a report.

1. **Understand the case (10 min).** Read the case material (repo README, slides, API docs, photos of slides in `docs/case/` if any) and the notes above. Fill the CASE.md sections Partner, Judging criteria (exact weights), Deliverables, Data/API, Acceptance tests. Do not invent weights: if unknown, write "unknown — ask partner".
2. **Name the obvious solution** (what 80% of teams will build) and write it in CASE.md. Lesson from START Hack 2026: everyone built anomaly detection; the winners answered "what happens after the detection?".
3. **Generate 8-10 ideas** that each: serve one named persona; end in an action the persona takes; use the partner's own data/API on a visible widget; give ElevenLabs a central role (voice agent that acts in the UI → "Best Project Built with ElevenLabs" prize); use Nebius as the explaining brain; keep a deterministic engine deciding. For each: name, tagline, persona, 4-step flow, wow moment (≤10 s, filmable), the riskiest technical piece, a 36 h feasibility note. Use `docs/hack/PLAYBOOK_START_HACK_2026.md` §6 (archetypes) as a starting library, not a constraint.
4. **Score in parallel.** If a Workflow tool / ultracode is available, run a judge-panel workflow; otherwise spawn the `judge` subagent 3 times in parallel per idea (lenses: partner domain expert, investor, UX designer). Score on CASE.md's grid. Kill ideas whose riskiest piece cannot be smoke-tested in 2 hours.
5. **Recommend top 2** with weighted scores, the decisive difference between them, and what to ask the partner at matchmaking to break the tie. Stop there: the humans decide in 10 minutes.
6. After the human decision: complete CASE.md (Persona & flow, Product, Sponsor usage), write D1 "Idea choice" in DECISIONS.md with the scores table, and move runner-up ideas to LATER.md.
