# A mini-app's accent tints its whole page

A mini-app whose `app.json` names an `accent` gets ivin's theme with two changes: the project hue replaces the theme's accent on the accent tokens, and every tinted neutral (backgrounds, borders, text, lit edges, tinted shadows, backdrop) moves to the hue's OKLCH hue at the same lightness and alpha. The chroma stays too, except for a pale colour, which loses some when it has more than forest's: a cream ground moved to blue at its own chroma is a vivid pastel. A colour counts as a tinted neutral when its OKLCH chroma is at most 0.06; amber, red, the diff colours and the project hues are above it and keep their hue; a theme whose project hues are paler keeps them too. Without an `accent`, the page keeps the window's theme.

The server applies the change to the computed tokens before sending them on the mini-app's channel, so the window and the kit's stylesheet stay as they are, and a change of `accent` while the mini-app runs re-tints the page.

## Considered options

- **The accent tokens only**: rejected because a blue or ochre mini-app kept the window's green neutrals, and users expect the hue to change the whole page.
- **A list of neutral token names**: rejected because computed tokens such as the depth shadows and the lit edges embed neutrals in their text, and a list would miss each new token.
- **Neutrals generated per hue in `tokens.css`**: rejected because it multiplies the palette by six, in light and dark, for one use.
