# Swiss pharmacy restyle

## Visual changes
- Replace global typography with locally served IBM Plex Sans and IBM Plex Mono; 15px body, maximum 26px page titles.
- Apply the requested white, charcoal, grey-border and deep-teal tokens globally. Remove shadows, gradients and pastel surfaces; cap corners at 4px and use compact spacing.
- Update shared buttons, inputs and selects so future screens inherit the same treatment. Preserve status colours only for status-related badges.
- Rebuild the header as a 56px bar, with a 44px question strip directly underneath. Keep current question submission, language switching and canton persistence unchanged.
- Convert Home to a 12-column layout with two compact action rows, translated Start/Scan buttons, a slim canton notice and plain example links. Preserve every existing destination and question-handling behaviour.
- Add the small “by DeepSleep” signature, bilingual footer, minimal SVG wordmark and DS SVG favicon. Hide the header signature on narrow screens while keeping the footer signature.

## Boundaries
- No route, medical logic, state/persistence or protected-file changes.
- Preserve existing i18n keys; add only the labels needed for the new buttons and branding, and update the requested footer wording.
- No partner or pharmaceutical branding. Product and team names are the explicit branding exceptions.
- Fonts are self-hosted without changing package.json or introducing runtime external requests.

## Verification and delivery
- Run existing routing and Home behaviour tests, updating selectors only where controls changed visually.
- Check navigation, examples, canton notice/focus, DE/FR switching and reload persistence in the browser.
- Check measured header/action heights, keyboard focus, font loading, contrast and absence of console errors or overflow.
- Show four Home screenshots: DE and FR at 1024×768 and 768×1024.
