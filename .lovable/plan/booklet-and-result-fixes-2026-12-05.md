# Booklet and result fixes

## Changes
- Give booklet crop thumbnails a stable, explicit size. Fill each crop with its source image positioned using the supplied bounding box; preserve a larger crop view. Show “No crop” only for a null bounding box, not a loading failure. Make demo SVG dimensions explicit where needed.
- When no verdict is requested, show every card in the engine’s original order. Retain the “Other vaccines” collapse only when requested cards exist.
- Display engine-provided open questions above the cards using FollowUpRow. Answer through applyAnswer, reevaluate with evaluateBooklet for booklet inputs or evaluateConsultation otherwise, and replace the stored result with the existing changed-card feedback. Preserve answered questions in memory for subsequent edits.
- Display the formatted birth date when age is absent, without calculating an age.
- Apply the updated shared 18px base typography and minimum 48px touch targets while retaining the pharmacy visual identity.

## Technical boundaries
- Keep all changes in frontend presentation, shared styling, bilingual UI labels, demo SVGs and tests. Do not modify protected contracts, engine, mocks, server or knowledge files.
- Use the stored booklet review for booklet reevaluation, including fact-sheet edits; a missing or mismatched review produces a neutral error, never a consultation fallback.
- Keep patient information in React memory only. All engine sentences continue to use render(ref, lang).

## Verification
- Add focused regression tests for no-request grouping, both reevaluation paths, missing-review safety, birth-date preservation and B1 correction to 19.11.2016.
- Run the relevant existing tests; check the preview error logs.
- Attempt live B1 flow verification in FR at 1024×768 and 768×1024, including nonzero crop dimensions, all cards visible, open questions, birth date and TBE booster-due status. Report any browser limitation rather than claiming unverified results.

## Prompt 6
Prompt 6 was not included. Its implementation remains pending receipt of the text; no features will be invented.
