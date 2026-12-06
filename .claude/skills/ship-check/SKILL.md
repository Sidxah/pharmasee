---
name: ship-check
description: Pre-submission gate for START Hack (run Saturday ~23:00 and Sunday 06:00). Verifies the demo, secrets, numbers consistency, and prepares the submission package (ZIP, texts, links). Submission is done by the Team Leader on app.hackleague.org before Sunday 08:00.
disable-model-invocation: true
---

# Ship check

Run every step; report a checklist with ✅ / ❌ and the fix for each ❌. Do not add features.

1. **Build**: `bun run build` passes. Deployed URL loads in a private window (ask the user to confirm visually if you cannot open it).
2. **Demo flow**: walk CASE.md's flow against the deployed app or local dev server; every acceptance test from CASE.md answers correctly. If the browser tools are available, take screenshots of each step into `docs/pitch/shots/`.
3. **Secrets**: `git grep -nE "sk-[A-Za-z0-9]|xi-api-key|NEBIUS_API_KEY=|ELEVENLABS_API_KEY=" -- ':!*.md'` returns nothing; `.env*` is git-ignored; no secret in a `VITE_`/`NEXT_PUBLIC_` variable.
4. **Numbers**: every number in `README.md`, `docs/pitch/*`, and `defense/defense.tex` exists in `DECISIONS.md` or the latest `eval/` output, and they match each other. List mismatches.
5. **Defense**: `grep -n fillin defense/defense.tex` is empty; `defense/defense.pdf` compiled today; every `\bibitem` is in `docs/hack/research_bank.md` (verified).
6. **Honesty**: README has a short "Real vs simulated" section matching DECISIONS.md §5.
7. **Package**: `git archive -o submission.zip HEAD` (no node_modules, no .env); check size. Confirm presence of: project title, tagline, description (`docs/pitch/submission.md`), public GitHub link, demo video link (unlisted YouTube) + local MP4 path, 16:9 thumbnail, defense PDF link in README.
8. Print the final submission form values in one block, ready for the Team Leader to paste. Remind: submit at 07:30, screenshot the confirmation, then stop pushing to main.
