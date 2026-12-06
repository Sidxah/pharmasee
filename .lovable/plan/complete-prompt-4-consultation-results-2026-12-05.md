# Complete Prompt 4: consultation results

## Result page
- Keep the protected facade, contracts, mocks, and answer templates unchanged; render all engine sentences through `render(ref, lang)`.
- Add source chips with accessible popovers showing full citation metadata, untouched quotes, original-language tags, and available source links.
- Add expanded amber conflict banners for patient-impacting conflicts, collapsible summaries for non-impacting conflicts, and purple doctor banners with cited reasons.
- Complete verdict badges, coverage popovers, alternative next-dose dates, calculation details, warnings, refusal display, and coadministration information.
- Show requested vaccines first and keep other verdicts collapsed, retaining engine order within each group.

## Editing and patient-sheet selection
- Open “Change a fact” in a shadcn Sheet with age, canton, and engine-provided follow-up answers. Use `applyAnswer` for answers and `evaluateConsultation` on Apply.
- Compare only previous/new status and permission codes to briefly highlight changed cards and show their bilingual changed tag.
- Store selected vaccines only in AppState; initialise the four specified statuses as selected for a new consultation, preserve deliberate selections while editing, and provide a sticky explain/new-consultation bar.

## Language fixes
- Remove the repeated follow-up explanation, leaving only the rendered `whyAsked` sentence.
- Make page titles follow DE/FR instantly on every content screen, while retaining route-specific head metadata.
- Keep existing translation keys and pharmacy styling; use the existing amber/purple status tokens for the explicitly requested safety banners.

## Verification
- Add and run focused tests for selection defaults, requested ordering, sheet reevaluation, change detection, refusal handling, and citation interactions.
- Exercise the mock NE age-67 pneumococcal/zoster flow, then change NE to ZH and confirm the permission change and changed tag.
- Verify DE/FR titles, tablet layouts at 1024×768 and 768×1024, keyboard dismissal, privacy, and console/build diagnostics. Report any genuine environment blocker.

## Technical boundaries
- Only frontend presentation, AppState selection handling, UI translations, tests, and project documentation change.
- No new dependencies, server calls, persistence of patient facts, or UI-authored medical decisions.