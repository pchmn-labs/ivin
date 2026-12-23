# A theme is a JSON file of colours, and two settings choose the dark one and the light one

A theme is a JSON file with a name and a `dark` variant, a `light` variant or both. The user's are the files of `~/.ivin/themes/`, and a theme's id is its file's name. A theme sets colours only: no font, size, radius or CSS. `window.darkTheme` and `window.lightTheme` each hold an id, forest by default, and `window.colorScheme` still decides which of the two applies. Flat and Relief stay a separate setting that works with every theme ([ADR-0046](0046-flat-and-relief-are-a-setting-whose-tokens-every-control-and-surface-always-uses.md)).

A variant must set the colours ivin cannot guess (a ground, a text, the accent, the two signals and the six project hues). ivin computes every other one it leaves out, and always computes the borders and the Relief shadows. A colour is written `#rrggbb`, because the terminal and a mini-app's accent mix colours outside CSS.

The file carries a `formatVersion`, so a later format can convert older files. A field the format does not know is an error, so a typing mistake is reported instead of ignored. One check, in `@ivin/contracts`, says what is wrong with a file, for the server and any command.

A theme that is missing or invalid gives forest, and Settings says which file and why. This differs from the other files of `~/.ivin/`, which keep their last valid version: after a launch there is no last valid theme to keep.

## Considered options

- **A CSS file per theme**: rejected because it could break the layout and could not be checked.
- **One setting for both schemes**: rejected because many themes have only a dark variant.
- **Every colour required**: rejected because a theme converted from another editor lacks some, and each new colour would make every file invalid.
