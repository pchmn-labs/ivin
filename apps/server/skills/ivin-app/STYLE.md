# A mini-app that looks like ivin

The rules for a page drawn with `@ivin/kit`, taken from ivin's `DESIGN.md`; each heading names the section it comes from. The kit's components and their props are in `lib/ivin-kit/index.ts` and `lib/ivin-kit/types.ts`; the tokens in `lib/ivin-kit/theme/tokens.css`.

## Tokens (DESIGN.md: Colors, The Token-Only Rule)

- Every colour, font, size, radius, duration and shadow in `src/styles.css` is a `var(--iv-*)`. A tint is a `color-mix()` on a token: `color-mix(in srgb, var(--iv-accent) 12%, transparent)`.
- Grounds, from back to front: `--iv-bg-window`, `--iv-bg-subtle`, `--iv-bg`, `--iv-bg-card`, `--iv-bg-raised`. Text: `--iv-text`, `--iv-text-muted`, `--iv-text-faint`. Lines: `--iv-border`, `--iv-border-strong`.

## One accent, three signals (DESIGN.md: The One Accent Rule, The Amber Asks, Blue Questions, Red Fails Rule)

- The accent (`--iv-accent`) marks focus, selection and the primary action, and nothing for decoration. It is the project hue `app.json` names as `accent`, else the accent of ivin's theme; with an `accent`, the `--iv-bg-*`, `--iv-border*` and `--iv-text*` tokens are tinted from that hue too; a page uses `--iv-accent`, never a `--iv-project-hue-*` for it.
- Amber (`--iv-attention`) marks only what needs the user; blue (`--iv-question`) only a question the agent asks; red (`--iv-danger`) only what failed.

## Type (DESIGN.md: Typography, The Native Type Rule)

- System type at the body size (`--iv-font-sans`, `--iv-text-md`), weights 400, 500 and 600 only (`--iv-weight-*`).
- Hierarchy comes from weight and muted tones; a title is the body size or `--iv-text-lg` in semibold.
- Mono (`--iv-font-mono`) for code, commands, paths and logs. Times, counts and costs take tabular figures (the `iv-tabular` class; `<time>` has them already).

## Space and depth (DESIGN.md: Layout, Elevation & Depth, The Overlays-Only Rule)

- Spacing is the 4px grid: `--iv-space-1` (4px) to `--iv-space-10` (40px).
- The page is flat: depth comes from the ground tones and hairlines. A shadow belongs only to what floats (menu, tooltip, dialog), and the kit draws those.
- Flat or Relief follows ivin's setting through the theme the template's page applies; the kit's controls already use the `--iv-depth-*` tokens, so a page of its own draws no shadow on a control.

## Buttons and rows (DESIGN.md: Rules that apply to several components)

- One `primary` button per surface. `ghost` buttons in toolbars and on rows; `secondary` elsewhere; `danger` for what destroys.
- A row's actions show on hover or keyboard focus, through `ListRow`'s `actions`.
- A destructive action asks first in a `Dialog`, whose primary action names what is lost.

## Long text (DESIGN.md: The Fade Rule)

- A single line too long for its place fades out at its end: `animation: iv-cut-fade-end linear both; animation-timeline: scroll(self inline);` with `overflow: hidden; white-space: nowrap`, as `ListRow` does. A path fades at its start (`iv-cut-fade-start` with `direction: rtl`), so it keeps the folder it ends in.
- A label cut this way shows in full in a `Tooltip`.

## Which component (DESIGN.md: Choosing a component)

| When the user… | Use |
|---|---|
| sets a value in a form, among a few fixed options | `Select` |
| runs one action from a short list behind a button | `Menu`, with an `IconButton` as trigger; `ContextMenu` for a right click |
| switches one view between two or three ways of showing the same thing | `Segmented` |
| narrows a list by its groups, each with a count | `Chips` |
| narrows a list by typing | `SearchField` above it |
| types a value | `TextField`, `TextArea` |
| turns a setting on or off, applied at once | `LabeledSwitch` |
| checks several rows of a list, for one action on all of them | `Checkbox` on each row |
| browses items to open or act on | `ListRow`, inside a `ListSection` when the list is grouped |
| reads why a list shows nothing | `EmptyMessage` in place of the list |
| sees that a load or an action failed | `ErrorMessage` with `onRetry`, in place of the list or under what failed |
| confirms what cannot be undone | `Dialog` |
| reads more of a cut label, or an icon button's name | `Tooltip` (`IconButton` has one) |
| reads code or a command's output | `CodeBlock` |
| sees a short status | `Pill`; `StatusDot` for a dot with a label |
| sees when something happened | `RelativeTime` |

Every control is a kit component: a native `<select>`, checkbox or styled `<button>` looks apart from ivin. An icon is `<Icon name="…" />`, by a name the kit's `IconName` lists.
