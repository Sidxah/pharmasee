# Prompt 6 — Patient explanations

## Patient view
- Replace `/explain` with the selected vaccines’ explanations, using `getPatientExplainers()` and displaying each DE/FR text unchanged.
- Add a large return button and a page-local DE/FR switch, initially matching the app language without changing or saving it.
- Use 28px+ vaccine headings, 22px+ body text, lines limited to 60 characters, meaningful block icons, source titles/dates and the specified general-information sentence.
- Show only the next-dose date already supplied by the stored result. Display draft labels on screen; missing side-effect text uses the supplied pharmacist sentence.
- No vaccines selected: show an empty state with a return to `/result`.

## QR, print and read-aloud
- Add only `qrcode.react`. Each vaccine’s QR dialog encodes the app’s absolute `/info/<vaccineId>?lang=<de|fr>` URL, with no patient information.
- The read-aloud prop receives the unchanged text and selected language; the default handler shows the bilingual “Voice will be connected” toast and the requested ElevenLabs TODO, with no audio or API connection.
- Print/PDF calls `window.print()`. A4 styling hides the app header, footer, controls and draft labels; prints black on white with canton and the result’s evaluation date at the top, sources and general information at the bottom.

## Anonymous vaccine page
- Replace `/info/$vaccineId` with the same shared explanation presentation for a validated vaccine ID.
- Language comes only from `lang`, defaulting to German for absent or invalid values. The page never reads patient result, dates, age or history.
- Keep page-specific metadata and make browser titles respect this page’s URL language.

## Technical boundaries and verification
- Components live in `src/components/patient/`; only the existing facade supplies medical content. LocalizedText fields are displayed directly, not converted into invented TemplateRefs.
- Mount Sonner once in the shared shell, preserve its Outlet and all protected files, and keep typography/print values in shared CSS tokens.
- Add tests for the NE age-67 → selected influenza/dTp/zoster flow, language isolation, exact read-aloud payload, QR privacy and anonymous info pages.
- Attempt tablet browser checks and A4 print verification; report any unavailable browser capability rather than claiming it passed.
- Record the presentation boundary in AGENTS.md and the decision log, update the roadmap and commit the implementation.