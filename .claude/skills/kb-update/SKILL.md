---
name: kb-update
description: Propose a knowledge-base update when an official source changes (today only the cantonal table T01), then let a human apply it. Use when someone says a source changed or asks to show the update flow.
---

# kb-update: the update agent proposes, a human approves (D8)

Never edit `src/knowledge/knowledge.json` by hand and never write in `docs/case/data/` (the data pack is read-only).

1. Put the new source file anywhere outside `docs/case/data/` (for the demo, a copy of the cantonal table with one row changed).
2. Propose:
   `bun run kb:update --doc T01 --file <path to new 02_Cantonal_table.xlsx> [--cases <gold cases updated to the new source>]`
   This builds a candidate in `pipeline/updates/<date>-T01/` (gitignored): `proposal.json`, `PROPOSAL.md`, `candidate/`, `candidate.log`, `eval-before/`, `eval-after/`.
   It does not touch `knowledge.json`.
3. Read `PROPOSAL.md` with the person: permissions changed, conflicts added or removed, rules changed, tests before and after, safety errors.
   - A safety error means a gold case disagrees with the new source. Do not "fix" the engine. Either the gold case is outdated (a human updates it, then rerun step 2 with `--cases`), or the update is wrong (stop).
4. Apply, **human only** (the person types their own name):
   `bun run kb:apply pipeline/updates/<date>-T01 --by <name>`
   Refused if the proposal has a safety error or was already applied. Writes the next `knowledgeVersion` and a DE/FR change-log entry.
   Auto mode (only if the person asks for it): `bun run kb:apply <folder> --auto` applies only when all gold tests are green with 0 safety errors; the version gets "+auto", `approvedBy` is null and changed rules go back to "validated", so the app shows them as not reviewed. A human still reviews it later.
5. Run `bun run test` and `bun run eval`, and commit `knowledge.json` with the message "working kb update <version>".
   Do **not** run `bun run kb:build` afterwards: it rebuilds from the data pack, which still holds the old table, and would undo the update (and `kb:test`'s rebuild check fails until the pack owner replaces the source file). Say this to the person.

Only T01 is supported. For a new PDF version (D01-D05) say so: rule proposals and the human review in `pipeline/review/` are needed.
