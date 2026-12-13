# Design rules

The platform is an operations tool people use all day, so it is designed for **Operate** mode:
precision and restraint, familiar patterns, nothing decorative that does not report state.
Sources: Impeccable (craft floor, Operate mode), Emil Kowalski's design-engineering skill
(motion), and the micro-interaction layer of Taste Skill. Taste Skill's page-level rules
(photography, hero scenes, effects) target marketing sites and are not applied here.

## Colour and type
- All colours live in `src/styles/theme.css` (brand values from outwardboundksa.com). Accent
  (navy) marks primary actions, the current item and state, not decoration.
- One family: Almarai (Arabic) with Poppins (Latin). No letter-spacing on Arabic text.
- Tables and figures use tabular numerals (`table`, `.tabular`, `tabular-nums`).

## Motion (`src/app/globals.css`)
- Tokens: `--ease-out` for entering/feedback, `--ease-in-out` for movement on screen,
  `--ease-drawer` for sheets. Never `ease-in`. Never `transition: all`: list the properties.
- Buttons and chips press to `scale(0.97)` (160 ms). Linked cards lift 2 px on hover, pointer
  devices only.
- Dialogs fade in and settle from `scale(0.96)` in 220 ms, centred; on phones they rise as a
  sheet. The phone menu slides in from its side. Toasts rise 12 px. Exits are instant.
- The loading indicator appears only after 300 ms, so fast pages never flash it.
- `prefers-reduced-motion` removes all of it.

## Do not
- A coloured bar down one side of a box: use a full border with a light tint instead.
- Gradient text, decorative glass/blur, emoji standing in for icons (icons come from lucide).
- Modals for work that does not need to interrupt; prefer inline editing.
- Browser defaults for selection, caret and focus ring: they are themed in `globals.css`.
