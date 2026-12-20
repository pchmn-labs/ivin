# A plugin styles its own elements with one stylesheet limited by `@scope`

A plugin lays out what the kit does not draw with host layout primitives (`Split`, `ResizeHandle`, `Collapsible`) and one stylesheet its manifest names (`"ivin": { "style": "src/style.css" }`). The window wraps each of the plugin's contributions and views in an element with `data-plugin="<id>"` and `display: contents`, and loads the stylesheet inside `@scope ([data-plugin="<id>"]) to ([data-plugin]:not([data-plugin="<id>"]))`, so its selectors reach neither the app's elements nor another plugin's drawn inside it. `ivin plugin check` refuses colors, fonts and shadows written as raw values instead of `--iv-` variables, so a plugin follows the themes and the flat and relief setting, and refuses `@import` and `url()`, so a stylesheet stays one self-contained file. Lengths and layout properties are allowed.

`@scope` limits what the selectors match, not what the declarations do: a fixed or absolutely placed element, or a large size, still reaches outside the plugin's elements. That is acceptable because a plugin is code the user trusted ([ADR-0037](0037-an-external-plugin-runs-only-content-the-user-trusted-in-the-app.md)), whose UI half already runs in the window.

## Considered options

- **A lint against `url()` for network access**: rejected as the reason, because the window's content security policy already blocks outside images and fonts; `url()` is refused to keep the stylesheet self-contained.
- **CSS modules or class name prefixes**: rejected because they rely on the author's discipline or a build step, and `@scope` gives the same limit from the host.
