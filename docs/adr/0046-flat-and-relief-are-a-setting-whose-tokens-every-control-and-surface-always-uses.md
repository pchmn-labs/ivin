# Flat and relief are a setting, whose tokens every control and surface always uses

ivin was flat: depth came only from ground tones and hairlines. The user wants controls with a slight thickness too, without losing the flat look. So the `window.surface` setting chooses **Flat** (the default) or **Relief**, and the window sets it as `data-surface` on the document root. Secondary buttons and select triggers always use `--iv-depth-control`, primary buttons `--iv-depth-primary`, the selected segment `--iv-depth-segment`, fields `--iv-depth-field`, and the composer, cards and the cards of Two panels `--iv-depth-surface`. In Flat these tokens are a transparent shadow; in Relief they take a value per theme. Menus, tooltips and dialogs keep `--iv-shadow-overlay` in both, so they still read as the only things that float.

## Considered options

- **Replace the flat look with relief**: rejected because the user wants to keep the flat look available.
- **A theme of its own for relief**: rejected because relief is independent of colours, and a theme per combination would double the themes.
- **Each component checks the mode**: rejected because the tokens make the mode a matter of the theme, and a plugin's components follow it without knowing it.

Revisit if: one of the two looks goes unused, or a third look is asked for.
