# The design system is Base UI under plain CSS with custom properties, handed to plugins by the host

The UI's components are built on Base UI where behaviour matters (focus, keyboard, dismissal), and every look comes from plain CSS. Every colour, size, radius and duration is a `--iv-` custom property, so a user's theme changes the whole app by overriding variables, with no build step.

Plugins get the same components as the built-in screens from the host, through the plugin API, without importing a UI library. The components take data rather than compound children, because a compound API cannot be passed through the host without exposing the library under it.

## Considered options

- **Tailwind**: rejected because it generates only the classes it finds at build time, so a plugin compiled on load would use classes that do not exist, and a user theme would have no stable class to target. Tailwind only inside the app would style built-in screens one way and plugins another.
- **CSS modules**: rejected because hashed class names cannot be targeted by a user theme.
- **Radix primitives**: rejected in favour of Base UI.
- **Plugins importing the components from the UI package**: rejected because one copy of each component must exist at runtime, and a plugin imports only the plugin API and React.

## Consequences

- Icons go through an `Icon` component by name, so a plugin names an icon without importing the icon set.
- The components with no app state, and the `--iv-` tokens, live in `@ivin/kit`, which depends only on React, Base UI and Phosphor. The window imports them from it, and `ivin app create` copies its source into a mini-app, so the mini-app's page looks like the window. A mini-app's page runs apart from the window and holds its own copy; plugins still get the components only from the host.
- Two colours stay outside the tokens: a harness's mark keeps its brand colour, which a recoloured mark would lose, and a file icon theme keeps its colours, by which users know a kind of file.
