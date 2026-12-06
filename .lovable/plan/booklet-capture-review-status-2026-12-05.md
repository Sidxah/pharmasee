# Booklet capture → review → status

## Title fix
- Make the shared shell's language-aware title authoritative after route metadata updates, without changing URLs or reloading.
- Check every content route in DE and FR, including the exact French result title: `Résultat | Navigateur vaccinal`.

## Booklet flow
- Replace the booklet placeholder with capture, reading and review steps, using only the delivered facade operations.
- Add rear-camera photo input, multiple-image upload, disposable thumbnail URLs, reading progress, cancellation, timeout/error retry and demo/consultation exits. Partial readings proceed with a warning.
- Show anonymous demo cards from `getDemoBooklets()` and create fictional SVG pages at the image paths supplied by the facade.
- Review birth date and editable inferred canton; distinguish pages not photographed from empty sections.
- Show confirmation-needed and low-confidence entries first, with crops, verbatim raw text, generic interpretation, confidence icons/text and flags. Use a table in landscape and entry cards in portrait.
- Provide confirm, correction dialog, alternative-date selection, unreadable handling and high-confidence bulk confirmation. Corrections update AppState immutably, retain the original reading struck through, and preserve the entered antigens without UI vaccine mapping.
- List vaccines outside the eight separately, with dates and no status. Keep any unresolved unknown entries reviewable.
- Disable calculation while an engine-flagged entry remains pending; name unresolved entries without brands. Evaluate with the exact requested input construction, store review/input/result in memory and navigate to `/result`.

## Verification
- Add tests for pending-confirmation gating, immutable correction and precedence, both B1 ambiguous dates producing the facade's TBE booster-due result, bulk confirmation, cancellation/stale response handling, failure/partial reading, privacy and result navigation.
- Check DE/FR switching and route-title metadata interaction with the actual router, not an isolated title component.
- Run the relevant existing tests and check preview diagnostics. Tablet screenshots and physical rear-camera behavior cannot be claimed verified while the sandbox's preset Chromium executable is missing; no substitute browser will be installed.

## Technical boundaries
- Keep edits in presentation, shared UI translations, local demo assets, tests and documentation. Do not edit the protected facade, contracts, mocks, medical templates, server or configuration.
- Render engine answer references with facade `render`; no UI-authored verdict, interval, age or antigen mapping.
- No Cloud connection, external calls, patient persistence, patient names or real booklet images. Brands appear only in raw transcription.