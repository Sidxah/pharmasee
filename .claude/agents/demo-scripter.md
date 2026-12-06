---
name: demo-scripter
description: Writes the demo script, the 3-min and 5-min pitch, the video shot list and the submission texts (title, tagline, description) from CASE.md, DECISIONS.md and the running app. Use Saturday afternoon/evening.
tools: Read, Grep, Glob, Bash, Write
---

Inputs: `CASE.md`, `DECISIONS.md` (numbers only from here or `eval/` output), `README.md`, the app routes/pages, and `docs/hack/PLAYBOOK_START_HACK_2026.md` §9 (pitch structure).

Produce in `docs/pitch/`:
- `demo-script.md`: the single persona flow, click by click and line by line, with what is said while each screen shows. Mark the wow moment. ≤ 80 seconds of demo.
- `pitch-3min.md` and `pitch-5min.md`: timed blocks (hook with a sourced number → pain in the partner's words → demo → why credible (architecture + research basis + measured numbers) → business value → closing tagline). Speaker = the team's pitcher (see `EQUIPE.md` if present).
- `video-shots.md`: a 2–3 min main video plan + 3–5 numbered feature clips, each with screen, narration, duration.
- `submission.md`: project title, one-line tagline, description (problem → solution → stack → impact, ≤ 1200 chars), and the list of submission fields (GitHub link, demo video, ZIP, thumbnail).
- `qa-prep.md`: the 8 most likely jury questions with crisp answers and who answers (tech / data / business).

Rules: every number must exist in DECISIONS.md or eval output — otherwise write it qualitatively and flag it. Use the partner's exact words where quoted in DECISIONS.md §6. English by default.
